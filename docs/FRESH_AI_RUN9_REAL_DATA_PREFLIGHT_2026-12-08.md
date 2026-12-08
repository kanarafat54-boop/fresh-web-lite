# Fresh AI Run 9 — real-data example-stream preflight

**Date:** 2026-12-08  
**PR:** #323 — keep OPEN, DRAFT, and UNMERGED  
**Reviewed source revision:** \`a4fa927fec62f59a7187e3442a9fea361b2a270a\`  
**Status:** \`encoded-and-hash-verified; validate-only blocked by overlength rows\`

## Scope and safety

This was a read-only inspection of the existing Run 9 source exports, followed by temporary local conversion into the new boundary-preserving format and the trainer's \`--validate-only\` command.

- No Colab notebook was executed.
- No training loop, optimizer step, model forward pass, or evaluation was run.
- No checkpoint was created, loaded, promoted, or modified.
- No Drive file was modified.
- The trainer's output directory was confirmed absent after both failed preflight attempts.

## Source artifacts and hash binding

| Artifact | Drive file | SHA-256 |
|---|---|---|
| Run 9 train JSONL.GZ | \`train.jsonl.gz\` | \`5dfdba643b8732f22b57815c526049966083cf282fce401435283c91655ec1c5\` |
| Run 9 validation JSONL.GZ | \`validation.jsonl.gz\` | \`9c849a5d3ca7177f8e3560e13b5e642ab9b2991b16ef52b7c51f38fec6b0ddce\` |
| Tokenizer v2 JSON | \`tokenizer-v2.json\` | \`dc820bac32dd5f3bc0b47eac545d4baa33cde93da05014b2d90d0903b0c7b06c\` |

The source export hashes match the Run 9 mix manifest. The tokenizer hash matches the Run 9 checkpoint manifest and tokenizer manifest. The required model spec is \`training/model_spec_v2.json\`; the default \`model_spec.json\` is v1 and has a tokenizer-ID mismatch, so it must not be used for this Run 9 validation.

## Boundary-preserving encoding

Used \`tokenizers==0.23.3\` with the already-trained tokenizer. The tokenizer was not retrained.

| Split | Rows | Encoded tokens | Rejected | Truncated |
|---|---:|---:|---:|---:|
| Train | 20,069 | 7,719,186 | 0 | 0 |
| Validation | 358 | 135,722 | 0 | 0 |

The encoded token-stream SHA-256 values exactly match the legacy Run 9 bin hashes recorded in its checkpoint manifest:

- Train: \`23adbefdeebcff290d91d78cf4058c4c2d002c0ab158506b922a3684cba83986\`
- Validation: \`e3e6711c51eb8d7c598f493e99a86a9c02f5c1f9e65afa4b7e82aaa8072945bf\`

This establishes that the new encoder preserves the existing token sequence while storing explicit example boundaries and offsets.

## Independent split check

A second pass over the raw JSONL exports found:

- 0 normalized-target SHA-256 overlaps between train and validation.
- 0 example-ID overlaps between train and validation.
- 3,494 repeated normalized targets within train and 54 within validation. These are within-split duplicates/replays, not cross-split overlap; the mix recipe includes intentional source repetition.

The prior Run 9 data-audit file also records its own A/B/C evaluation separation checks as passed. This report does not claim that all possible semantic leakage has been ruled out.

## Preflight result — blocked

The trainer was run with \`--validate-only\`, which exits before model construction, training, output-directory creation, or checkpoint creation.

| Sequence limit | Train rows over limit | Validation rows over limit |
|---|---:|---:|
| 1,024 (Run 9's recorded training length) | 1,973 | 34 |
| 2,048 (model spec maximum context) | 159 | 4 |

Longest encoded example: 5,160 tokens in train and 2,437 in validation.

At 1,024 tokens, most overlength rows originate from Wikimedia Wikipedia examples (1,884 train rows); the remainder are OASST (51), Dolly (36), and two Fresh documentation rows. At 2,048 tokens, 152 train rows are Wikimedia, three are OASST, and four are Dolly; all four overlength validation rows are Wikimedia.

Both preflight attempts exited non-zero and explicitly reported that no rows were truncated. The output/checkpoint directory remained absent.

## Provenance and authorization caveats

Run 9 row metadata identifies these public-source licences:

- OpenAssistant/oasst1: Apache-2.0
- databricks/databricks-dolly-15k: CC-BY-SA-3.0
- wikimedia/wikipedia: CC-BY-SA-3.0 / GFDL
- Fresh documentation and synthetic rows: marked internal-synthetic

The export contains 240 train rows and one validation row with source type \`synthetic-starter\` but no \`authorizationId\`. This needs provenance reconciliation. The presence of a licence string in row metadata is not a substitute for reviewing the source dataset card, source-level terms, attribution obligations, and intended use.

The Run 9 mix manifest says \`productionTrainingEligible: false\`; the Run 9 checkpoint manifest says \`productionReady: false\`. This validation does not override either gate.

## Code regression checks

Against the latest PR head `1e572518b780faf051400a2447777b147027152b`:

- Python syntax compilation passed for the packer, tokenizer, model, checkpoint helper, evaluator, trainer, and focused tests.
- Focused CPU regression suite: **34/34 passed**, including a new test using the real `tokenizers` library.
- `train_fresh_unified_full.py --help` exposes both example-stream flags and `--validate-only`.
- `training/requirements.txt` now pins `tokenizers==0.23.3`, the version used for this real-data conversion.

These are local isolated checks, not a GitHub Actions run. The current head has Vercel/Netlify checks in progress, but no `fresh-training-contracts` Actions run was returned.

## Required next engineering decision

Do not relax the overlength check, silently truncate, or silently drop rows. Before any training is considered, define and test a documented policy for long examples. Candidate approaches include source-aware segmentation for passage-copy rows and explicit rejection/quarantine for examples that cannot be segmented without changing their meaning. Rebuild both splits under a new manifest, then repeat the cross-split leakage audit and no-training preflight. Resolve the missing authorization IDs before any training approval.

**Conclusion:** Run 9's existing source exports and tokenizer are correctly bound, and the new encoder reproduces the exact historical token streams. The boundary-preserving trainer correctly refuses the current dataset because too many examples exceed both the original 1,024-token limit and, for 163 total rows, the model's 2,048-token maximum. No training is authorized or has occurred.
