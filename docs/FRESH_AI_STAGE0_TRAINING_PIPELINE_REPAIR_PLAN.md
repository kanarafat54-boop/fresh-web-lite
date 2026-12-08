# Fresh AI Stage 0 — Training and Evaluation Repair Plan

**Status:** Proposed implementation plan; no training or evaluation run authorized  
**Target:** PR #323, branch `feat/fresh-ai-colab-runs-6-9-evidence`  
**Baseline head at preparation:** `969dc6a47ff211d25f233a79f9c100caf628f028`

## Guardrails

- Keep PR #323 open, draft, and unmerged.
- Do not start a training run, evaluate/promote a checkpoint, change production inference, deploy, or mutate a production database.
- Preserve historical Run 3–9 artifacts and their original input-format semantics.
- Do not silently reinterpret existing flat `.bin` streams as if they retained example boundaries.
- New training-data formats must be versioned, manifested, deterministic, and opt-in.
- All changes must be covered by CPU-only unit tests before any optional GPU experiment is considered.

## Findings confirmed in source

1. `training/fresh_tokenizer_v2.py` serializes each row as BOS + encoded input + SEP + encoded target + EOS, then concatenates all rows into a flat uint16 stream.
2. `training/fresh_pack.py` slices that stream into fixed-length blocks. The stream does not retain row offsets, so a block can start or end inside an example or cross an example boundary.
3. `training/train_fresh_unified_full.py` passes shifted labels directly to the model. It does not mask prompt-token labels, although `FreshUnifiedLM.forward` supports `ignore_index=-100`.
4. `training/fresh_model.py` uses causal attention but does not accept a padding or per-example attention mask.
5. `training/eval_fresh_model.py` loads checkpoints with `torch.load` without explicitly requesting `weights_only=True`.

## Design decision: do not patch the flat stream in place

A naive change that masks labels until the first SEP in each fixed-length stream block is unsafe: blocks can begin in the middle of an answer, contain multiple SEP tokens, or span multiple source rows. Similarly, adding a global causal mask does not prevent attention from crossing unrelated examples already concatenated into the same sequence.

Historical flat-stream artifacts must remain readable for reproducibility. The repair should introduce an explicit, versioned example-aware path rather than silently changing the meaning of old artifacts.

## Implementation sequence

### Stage 0A — Safe checkpoint loading and evaluator regression

- Change checkpoint loading in `eval_fresh_model.py` to request `weights_only=True`.
- Add a small test around the loading helper so future changes cannot silently restore unrestricted deserialization.
- Confirm the supported checkpoint payload contains tensors and primitive metadata only; if a legitimate legacy payload is incompatible, fail closed with a clear migration instruction rather than retrying unrestricted loading.

### Stage 0B — Versioned example-aware packing

- Add a new example-aware packing format with an explicit schema/version marker and deterministic manifest.
- Preserve each source row boundary through tokenization and batching.
- Construct each batch element from one source example only. Never concatenate unrelated rows into the same attention sequence.
- Create shifted labels with prompt positions through SEP set to `-100`; retain target tokens and EOS as supervised positions.
- Pad batches explicitly and mask padding positions from both loss and attention.
- Do not silently discard overlength rows. Record counts and reasons, and make any truncation policy explicit in the manifest.
- Keep the existing flat-stream encoder and block iterator available for historical reproduction until the new path has independent test coverage.

### Stage 0C — Attention-mask support

- Extend the model attention interface to accept an optional attention mask while preserving the current no-mask behavior and state-dict parameter names.
- For the new example-aware batch path, combine the causal mask with the valid-key/padding mask so padded positions cannot influence valid tokens.
- Keep examples isolated by batch dimension; no block-diagonal cross-example mask is needed when one example occupies each batch element.
- Test causal behavior, padding isolation, batch isolation, output shapes, finite loss, and state-dict compatibility.

### Stage 0D — Deterministic CPU-only regression suite

Required tests before considering any training run:

1. Prompt labels are ignored through SEP and target/EOS labels remain active.
2. Two source examples never share an attention sequence.
3. Padding contributes neither loss nor attention.
4. An overlength row follows the declared policy and is counted in the manifest.
5. Empty input/target and malformed rows fail clearly or follow an explicitly tested policy.
6. Packing is deterministic for a fixed tokenizer, input, sequence length, and seed.
7. Existing flat-stream tests and historical artifact readers remain unchanged.
8. New and old model paths preserve checkpoint state-dict key compatibility.
9. Evaluator checkpoint loading uses `weights_only=True`.

## Acceptance gates

- All focused CPU-only tests pass.
- Existing training-packer tests continue to pass unchanged.
- The new data manifest records schema, tokenizer hash, source hash, row counts, token counts, truncation/rejection counts, and packing parameters.
- A negative test proves no prompt tokens are included in SFT loss.
- A negative test proves no source-row boundary can be crossed by attention.
- No checkpoint is trained, evaluated for promotion, or attached to production inference as part of Stage 0.

## Explicitly deferred

- KV-cache implementation and latency benchmarking.
- FutureAGI evaluator repair and independent gold-reference creation.
- Dataset authorization changes or new dataset ingestion.
- Tokenizer-v3 or Luganda/Luglish training.
- RAG architecture changes.
- Any new training run, paid evaluation, checkpoint promotion, deployment, or production mutation.

## Why this sequence

The flat-stream format has already lost information required to correctly mask prompts and isolate source examples. The first repair must preserve that information at encoding time. Only then can the trainer apply a valid loss mask and the model enforce attention isolation. Safe checkpoint loading is independent and can be addressed as a small, separately tested hardening change.

## Implementation progress — 2026-12-08

**Current status:** Stage 0B format and packer implementation committed; Stage 0C attention-mask support committed; trainer integration and safe-loader hardening remain pending. No training, evaluation, checkpoint promotion, deployment, or production mutation has been performed.

### Implemented on the PR branch

- \`training/fresh_pack.py\`: added \`fresh-example-token-stream-v1\`, stored as \`tokens.u16\` plus \`offsets.u64\`, with a manifest, SHA-256 hashes, row counts, and strict offset/hash validation.
- \`training/fresh_tokenizer_v2.py\`: added the opt-in \`encode-examples\` command. The historical \`encode\` command and flat-stream format remain unchanged.
- \`training/fresh_pack.py\`: added example-aware collation with prompt/SEP loss masking, explicit padding masks, and fail-closed overlength rejection.
- \`training/fresh_model.py\`: added optional padding-aware causal attention. The no-mask path remains the original fused causal-attention call. No parameters or persistent buffers were added.
- Added tests for stream round-tripping, corruption detection, tokenizer export, loss masking, malformed/overlength rows, attention-mask behavior, and state-dict key compatibility.
- Added the new test modules to the existing training-contract workflow.

### Validation performed

- Python syntax compilation: passed for the changed packer, tokenizer, and model/test modules.
- Torch-free legacy packer + new example-stream + tokenizer-export tests: **15/15 passed** in an isolated Python environment against the exact committed source.
- PyTorch attention tests are present but were not executed in that environment because PyTorch is not installed there. The repository's training requirements install CPU PyTorch, and the workflow command includes the attention tests, but no GitHub Actions workflow run has yet been confirmed for this branch head.
- Existing legacy flat-stream tests passed unchanged.

### Remaining gates

1. Execute the attention-mask and strict state-dict tests in a PyTorch-enabled environment.
2. Execute the complete relevant CI test command and resolve any failures.
3. Add the independent safe checkpoint-loading helper and tests (\`weights_only=True\`) as Stage 0A.
4. Only after all tests pass, wire the new example-stream loader/collator into a separately selectable trainer path. Keep legacy trainer behavior as the default until an explicit migration decision.
5. Record overlength rejections in the manifest before any trainer integration; currently the collator rejects an overlength example with a clear exception rather than generating a partial batch.

The trainer has **not** been connected to the new format. Existing Run 3–9 artifacts and training inputs remain unchanged.
