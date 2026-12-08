# Fresh AI Run 9 pre-training candidate repair — 2026-12-08

## Status

**Validation-only gate: PASS. Training: NOT STARTED.** This is a prepared candidate data package, not a checkpoint or a production-ready model.

- PR: https://github.com/kanarafat54-boop/fresh-web-lite/pull/323
- Working branch: `feat/fresh-ai-colab-runs-6-9-evidence`
- PR was verified open, draft, and unmerged at base revision `69599d0b7b66f6e32eb28907661d48ee4c435632`. Keep it open, draft, and unmerged.
- Run 9 tokenizer: `fresh-unified-tokenizer-v2`, SHA-256 `dc820bac32dd5f3bc0b47eac545d4baa33cde93da05014b2d90d0903b0c7b06c`, vocabulary 32,000.
- Model spec: `training/model_spec_v2.json`.
- Sequence length: 1,024.

## Source artifacts

Original Drive exports were read without modification.

| Split | Source rows | Source SHA-256 |
|---|---:|---|
| Train | 20,069 | `5dfdba643b8732f22b57815c526049966083cf282fce401435283c91655ec1c5` |
| Validation | 358 | `9c849a5d3ca7177f8e3560e13b5e642ab9b2991b16ef52b7c51f38fec6b0ddce` |

## Repair policy

1. No truncation, semantic segmentation, prompt rewriting, target rewriting, or train/validation reassignment.
2. Quarantine every row whose trainer prediction-position count exceeds 1,024.
3. Preserve all repeated training examples and their multiplicity. There were 108 training IDs with five identical copies each (540 rows, 432 additional occurrences); no conflicting payloads were found. Each copy now has a deterministic unique ID and carries `originalId` plus `duplicateOccurrence`.
4. Resolve the 241 missing materialized authorization IDs only for rows whose metadata already identified `sourceType=synthetic-starter` and `license=internal-synthetic`, using the eligible repository registry entry `fwl-internal-synthetic-v1`. Its registry entry records verified training and derivative-model permissions and evidence reference `repo-authored-synthetic-v1`. The derived rows carry the authorization ID and evidence reference. The source exports remain untouched.
5. Preserve the original split assignments.

## Results

| Split | Kept rows | Quarantined overlength |
|---|---:|---:|
| Train | 18,096 | 1,973 |
| Validation | 324 | 34 |
| **Total** | **18,420** | **2,007** |

- Quarantine reason: over sequence limit only.
- Quarantine ledger: 2,007 row-level entries; SHA-256 `b447898a66bae60a42ef8dd98df9122834d9d188f59285c2c4f22e121d25cd3c`.
- Authorization validator: 0 errors in either split.
- Unique IDs: 18,096 train and 324 validation.
- Cross-split ID overlap: 0.
- Cross-split normalized target-hash overlap: 0.
- Duplicate training occurrences were retained, not deduplicated.

## Encoded example streams

Both splits were encoded independently with the pinned Run 9 tokenizer into `fresh-example-token-stream-v1` format. Row boundaries are preserved.

| Split | Rows | Tokens | Token-file SHA-256 | Offset-file SHA-256 |
|---|---:|---:|---|---|
| Train | 18,096 | 4,256,823 | `153a95ebe2b521f5991604845d7b3de491858ea7655d27adaa2ca74b2aa1bec5` | `2b5472204a17b365da771728acf3880ac0284d5a7ca3cc114e3c66d0f6144bb3` |
| Validation | 324 | 72,359 | `0a9d67a4f38dc3a16f608a5c3c182da59a21d61c31431db6d26e85c05a232869` | `7ec7e7287a51f243a737c672f57755ccaf4a49377d3a27bfe299b781deac37ec` |

## Actual trainer preflight

The repository's `training/train_fresh_unified_full.py` was run with both example-stream directories, the Run 9 tokenizer, `model_spec_v2.json`, `--seq-len 1024`, `--micro-batch 1`, `--accum 1`, and `--validate-only`.

Result:

- Exit code: 0.
- Status: `validated-no-training`.
- Train audit: 18,096 rows, 0 overlength.
- Validation audit: 324 rows, 0 overlength.
- Dropped training rows per epoch at the validation batch configuration: 0.
- Checkpoint created: false.
- Training started: false.
- Output directory created: false.

Focused regression suite: **23 passed, 0 failed** across `test_fresh_pack`, `test_fresh_pack_examples`, `test_fresh_tokenizer_v2_examples`, and `test_fresh_unified_example_trainer`.

## Preserved artifacts

- Candidate package (ZIP): https://drive.google.com/file/d/1Vlgdpg_nEPMg1gFq3g3ooSm0xvn6uLsf/view
- Standalone manifest: https://drive.google.com/file/d/1py4xdflnqkbmi5rb2LK8N8XbJBwJ4hx2/view
- Manifest SHA-256: `26e78633989f0dda2eca662c3764247f7c488649000263d37d4957e9ad69eb05`
- ZIP SHA-256: `a7fe1737d268e6c5d2c64e9c85fd7029c2fadf2e33f46aa4f655d568d7d7217f`

The ZIP contains the repaired JSONL.GZ splits, both encoded example-stream directories (manifests, token files and offset indexes), the row-level quarantine ledger, and the final manifest.

## Remaining gate before any training

This preflight proves structural validity, authorization-registry compatibility, tokenizer binding, and split-level hash disjointness. It does **not** prove semantic benchmark decontamination, general-corpus representativeness, model capability, or complete source-level licensing/attribution compliance. Those need final human review before training use.

No model forward pass, optimizer step, training run, checkpoint save/load/promotion, production change, or original Drive source mutation occurred. No training approval is implied by this report.
