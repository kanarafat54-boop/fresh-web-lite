# Fresh AI Run 9 pre-training candidate — 2026-12-08

## Status

**Technical validate-only gate: PASS. Training: NOT STARTED.** This is a prepared candidate dataset, not a checkpoint or production-ready model.

- PR: https://github.com/kanarafat54-boop/fresh-web-lite/pull/323
- Working branch: `feat/fresh-ai-colab-runs-6-9-evidence`
- Keep PR #323 open, draft, and unmerged.
- Run 9 notebook pins Fresh Web Lite commit `485cd62f50b114a0de6ee4aa10966e5b2e0f25b5`.
- Tokenizer: `fresh-unified-tokenizer-v2`, SHA-256 `dc820bac32dd5f3bc0b47eac545d4baa33cde93da05014b2d90d0903b0c7b06c`, vocabulary 32,000.
- Model spec: `training/model_spec_v2.json`.
- Sequence length: 1,024.

## Original source exports

The original Drive train and validation exports were read without modification.

| Split | Source rows | Retained | Quarantined |
|---|---:|---:|---:|
| Train | 20,069 | 18,096 | 1,973 |
| Validation | 358 | 324 | 34 |
| **Total** | **20,427** | **18,420** | **2,007** |

Quarantine reason: trainer prediction-position count exceeds 1,024. No truncation, segmentation, prompt rewriting, target rewriting, or split reassignment was performed.

The row-level quarantine ledger has 2,007 entries; SHA-256: `b447898a66bae60a42ef8dd98df9122834d9d188f59285c2c4f22e121d25cd3c`.

## Repair and integrity

- 108 training IDs had five identical copies each: 540 rows, with 432 extra occurrences preserved.
- Repeated examples were not deduplicated. Deterministic unique IDs were assigned, with `originalId` and `duplicateOccurrence` preserved.
- 241 missing authorization IDs were materialized only for rows already marked `sourceType=synthetic-starter` and `license=internal-synthetic`, using `fwl-internal-synthetic-v1` and evidence reference `repo-authored-synthetic-v1`.
- Authorization validator: 0 errors in either split.
- Cross-split ID overlap: 0.
- Cross-split normalized target-hash overlap: 0.
- Original source exports remain untouched.

## Encoded example streams

Both splits use `fresh-example-token-stream-v1`, with example boundaries preserved.

| Split | Rows | Tokens | Token file SHA-256 | Offset file SHA-256 |
|---|---:|---:|---|---|
| Train | 18,096 | 4,256,823 | `153a95ebe2b521f5991604845d7b3de491858ea7655d27adaa2ca74b2aa1bec5` | `2b5472204a17b365da771728acf3880ac0284d5a7ca3cc114e3c66d0f6144bb3` |
| Validation | 324 | 72,359 | `0a9d67a4f38dc3a16f608a5c3c182da59a21d61c31431db6d26e85c05a232869` | `7ec7e7287a51f243a737c672f57755ccaf4a49377d3a27bfe299b781deac37ec` |

## Trainer validate-only and tests

The repository trainer `training/train_fresh_unified_full.py` was run with the two example-stream directories, tokenizer v2, `model_spec_v2.json`, sequence length 1,024, micro-batch 1, accumulation 1, and `--validate-only`.

Result: exit code 0; status `validated-no-training`.

- Train audit: 18,096 rows, 0 overlength.
- Validation audit: 324 rows, 0 overlength.
- Dropped train rows per epoch: 0.
- Checkpoint created: false.
- Training started: false.
- Output directory created: false.

Focused regression tests: **23 passed, 0 failed** across `test_fresh_pack`, `test_fresh_pack_examples`, `test_fresh_tokenizer_v2_examples`, and `test_fresh_unified_example_trainer`. These were isolated workbench tests, not GitHub Actions CI.

The proposed training batch shape was then separately validated: micro-batch 1, accumulation 12, 3 epochs, learning rate `5e-5`, warmup 20, evaluation every 100 steps, save every 50, and evaluation over all 324 validation examples. Result: 1,508 batches/epoch, 4,524 steps, zero dropped training rows, `validated-no-training`. No GPU benchmark or training run was performed.

## Source attribution

The original Run 9 notebook pins commit `485cd62f50b114a0de6ee4aa10966e5b2e0f25b5`. The four screened source-corpus Git blob IDs at that exact commit were verified to match the files used for reconciliation.

The retained candidate has a deterministic row-level attribution index:

- 18,420 / 18,420 retained rows mapped; 0 missing mappings.
- 6,349 OASST1 rows.
- 3,364 Dolly rows.
- 5,282 Wikipedia rows (977 English, 4,305 Swahili).
- 3,425 Fresh internal docs/synthetic rows.
- Duplicate-normalized IDs retain their original row ID and occurrence.

See [the row-level attribution audit](FRESH_AI_RUN9_ATTRIBUTION_INDEX_2026-12-08.md) and [the updated attribution gate](FRESH_AI_RUN9_LICENSE_ATTRIBUTION_GATE_2026-12-08.md).

The source mapping has known limitations: Wikipedia article revision IDs and per-page imported-content licence flags are absent from the source schema. 976 retained Dolly rows contain embedded Wikipedia context, but the Dolly source does not provide individual article URLs; those are credited at dataset level, not page level. The Run 9 notebook pins the repository and screened corpus blobs, not upstream Hugging Face commit SHAs. This is a traceability record, not legal clearance or a legal opinion.

## Proposed training configuration

The exact proposed command, verified Run 3 checkpoint/tokenizer hashes, batch-size rationale, and approval boundary are recorded in [the Run 9 training configuration proposal](FRESH_AI_RUN9_TRAINING_CONFIG_PROPOSAL_2026-12-08.md). It is **not** executed or approved yet.

## Preserved artifact

- [Attribution-indexed candidate v2 (Google Drive)](https://drive.google.com/file/d/189lA8itf-VNnQbRVSXQvcpCx1kTTwX94/view)
- Outer ZIP SHA-256: `8e9bd8b6794c07bc89ad36468fcb9c491766a9adf367adeb66670d0b74d65233`
- Compressed attribution index SHA-256: `dbc793de75c547726264b7b22e30b90b1685ac55c4a52e35e03d1849e801064d`

The package contains repaired train/validation JSONL.GZ, encoded example streams, the quarantine ledger, updated manifests, and the row-level attribution index and notes.

## Training gate

No model forward pass, optimizer step, training run, checkpoint save/load/promotion, or production change occurred. The candidate is technically preflighted and source-row indexed, but the residual source/licence limitations remain explicit. **Training is not authorized by this report; the exact training configuration must be explicitly approved before any run starts.**
