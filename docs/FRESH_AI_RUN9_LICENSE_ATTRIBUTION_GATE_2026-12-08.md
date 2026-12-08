# Fresh AI Run 9 source licence and attribution gate — 2026-12-08

## Decision

The source-row traceability work is complete for the retained candidate, but the remaining attribution limitations must remain explicit. **Do not start training until the owner reviews the residual source/licence caveats and explicitly approves the final training configuration.**

## Completed reconciliation

The original Run 9 notebook was recovered and inspected. It pins Fresh Web Lite commit `485cd62f50b114a0de6ee4aa10966e5b2e0f25b5`. The four screened source-corpus files used by that commit have matching Git blob IDs at that exact commit.

A deterministic attribution index now covers every retained candidate row:

- 18,420 retained rows indexed.
- 0 missing source mappings.
- Train/validation assignments preserved.
- Normalized duplicate IDs retain their original row ID and duplicate occurrence.
- Every Wikipedia row maps to one English or Swahili source record, page ID, title, article URL, and history URL.
- Every Dolly row maps to an original Dolly source record.
- OASST rows map to their original message-pair identifiers.
- Internal documentation rows map to exact repository paths; synthetic rows map to the internal authorization registry.

See [the complete row-level attribution audit](FRESH_AI_RUN9_ATTRIBUTION_INDEX_2026-12-08.md) and the [attribution-indexed candidate v2](https://drive.google.com/file/d/189lA8itf-VNnQbRVSXQvcpCx1kTTwX94/view).

## Residual limitations

1. The Wikimedia source schema provides article IDs, URLs, titles, and text, but not article revision IDs or per-page imported-content licence flags. The index includes page and history URLs; it does not claim revision-level or page-specific imported-content clearance.
2. The canonical Dolly dataset card identifies Wikipedia as a source for some context passages, but the Dolly source rows do not include individual Wikipedia page URLs. 976 retained Dolly rows contain such context. Their attribution is preserved at dataset level, including Databricks and Wikipedia editors/contributors credit and the CC BY-SA 3.0 share-alike notice; this is not page-level attribution.
3. Run 9 pinned the Fresh Web Lite repository commit and screened corpus blobs, not upstream Hugging Face commit SHAs. Current upstream revisions are corroborating references, not historical ingestion pins.
4. This report is not a legal opinion. Any model-card claims or dataset redistribution must preserve the source notices and share-alike requirements and receive appropriate human review.

## Current gate state

| Gate | Result |
|---|---|
| Source-row mapping | PASS — 18,420 / 18,420 |
| Wikipedia article/history links | PASS — 5,282 / 5,282 |
| Dolly source-row mapping | PASS — 3,364 / 3,364 |
| Dolly embedded Wikipedia page URLs | NOT PROVIDED — 976 rows |
| Wikipedia revision IDs / imported-content flags | NOT PRESENT IN SOURCE SCHEMA |
| Trainer validate-only | PASS — 18,096 train / 324 validation; zero overlength rows |
| Proposed training configuration validate-only | PASS — 4,524 steps; zero dropped rows; no training |
| Focused tests | PASS — 23 passed, 0 failed |
| Training | NOT STARTED |
| Checkpoint | NOT CREATED |
| Production/runtime changes | NONE |

The exact proposed training configuration and verified Run 3 checkpoint/tokenizer hashes are recorded in [the training config proposal](FRESH_AI_RUN9_TRAINING_CONFIG_PROPOSAL_2026-12-08.md). This configuration has only been run with `--validate-only`; it has not been trained or GPU-benchmarked.

Keep PR #323 OPEN, DRAFT, and UNMERGED. No training, checkpoint promotion, runtime switch, or production change is authorized by this report.
