# Fresh AI Run 9 — row-level source attribution audit — 2026-12-08

**PR:** #323 — keep OPEN, DRAFT, and UNMERGED  
**Run 9 notebook commit:** `485cd62f50b114a0de6ee4aa10966e5b2e0f25b5`  
**Run 9 notebook SHA-256:** `416dcca7add4d3c9e89bc20c463ec7f209762703debd92e16280313c94a5f06f`  
**Candidate:** 18,096 train / 324 validation; original split assignments preserved.

## Result

A row-level attribution index was generated for every retained candidate row.

- **18,420 / 18,420 rows mapped** to an original source record or the internal authorization registry.
- **0 missing mappings.**
- Normalized duplicate IDs retain their original row ID and duplicate occurrence in the index.
- The index contains the source record ID, split, source/license metadata, and source evidence references.

Retained source counts:

| Source | Rows |
|---|---:|
| OpenAssistant/oasst1 | 6,349 |
| Databricks Dolly 15k | 3,364 |
| Wikimedia Wikipedia | 5,282 |
| Fresh internal docs and synthetic sources | 3,425 |
| **Total** | **18,420** |

The Wikipedia rows resolve to **977 English** and **4,305 Swahili** source records.

## Exact Run 9 source-corpus binding

The original notebook pins the Fresh Web Lite repository commit above. The following screened corpus Git blob IDs were checked at that exact commit and match the corpus files used for source-row reconciliation:

| Corpus file | Git blob SHA-1 |
|---|---|
| `data/fresh-training/wikipedia-en.screened.jsonl.gz` | `8793c772fd2279e30d7c48fabf58e0ddb190a5b7` |
| `data/fresh-training/wikipedia-sw.screened.jsonl.gz` | `9e3d5669b5a25437514ea2ba3d666bdaadae6d14` |
| `data/fresh-training/dolly.screened.jsonl.gz` | `5529bc7f461abfd30cca80d969d938efe10dbfe5` |
| `data/fresh-training/oasst1.screened.jsonl.gz` | `6b18e5f3d311e6bc9ffb58d92fa63f595a51c892` |

Run 9 pinned these repository files, not upstream Hugging Face commit SHAs. Current upstream repository revisions were checked as corroborating references only; they are **not** claimed as the historical ingestion pins.

## Source attribution and licence notes

### Wikimedia Wikipedia — 5,282 retained rows

Each retained row maps to exactly one English or Swahili source row, source record/page ID, title, article URL, and article-history URL. The source configurations are `20231101.en` and `20231101.sw`.

The [Wikimedia Wikipedia dataset card](https://huggingface.co/datasets/wikimedia/wikipedia) describes the 2023-11-01 dump configurations and identifies original textual content as CC BY-SA 3.0 and GFDL, with some content available only under CC BY-SA. The source schema does not include article revision IDs or per-page imported-content licence flags. The index therefore supplies page/history links but does not claim a revision-level or page-specific imported-content audit.

### Databricks Dolly 15k — 3,364 retained rows

Every retained Dolly row maps to its original Dolly source record ID. The [canonical Dolly dataset card](https://huggingface.co/datasets/databricks/databricks-dolly-15k) identifies CC BY-SA 3.0, requests Databricks attribution, and states that some context passages were copied from Wikipedia.

**976 retained rows contain embedded Wikipedia context.** The original Dolly source records do not provide individual Wikipedia article URLs for those passages. Their attribution is therefore recorded at dataset level, with credit to Databricks and Wikipedia editors/contributors and the CC BY-SA 3.0 share-alike notice preserved. This is not represented as page-level attribution.

### OpenAssistant — 6,349 retained rows

Rows map to their original OASST message-pair identifiers. The source dataset card identifies Apache-2.0: https://huggingface.co/datasets/OpenAssistant/oasst1.

### Fresh internal sources — 3,425 retained rows

Internal documentation rows link to their exact repository document path at the pinned Run 9 commit. Internal synthetic rows link to the Fresh corpus authorization registry and the candidate's materialized authorization evidence.

## Artifact

- [Download the attribution-indexed Run 9 candidate v2](https://drive.google.com/file/d/189lA8itf-VNnQbRVSXQvcpCx1kTTwX94/view)
- Outer ZIP SHA-256: `8e9bd8b6794c07bc89ad36468fcb9c491766a9adf367adeb66670d0b74d65233`
- Compressed row-attribution index SHA-256: `dbc793de75c547726264b7b22e30b90b1685ac55c4a52e35e03d1849e801064d`

The package contains the retained candidate data, token streams, quarantine ledger, updated manifests, compressed row-attribution index, attribution summary, and this audit's source/licence notes.

## Gate status

- Row/source identity mapping: **PASS — 18,420 / 18,420**
- Wikipedia article/history links: **PASS — 5,282 / 5,282**
- Dolly source-row identity: **PASS — 3,364 / 3,364**
- Dolly context page-specific URLs: **NOT PROVIDED BY SOURCE — 976 rows; dataset-level attribution retained**
- Wikipedia article revision IDs and page-specific imported-content flags: **NOT PRESENT IN SOURCE SCHEMA**
- Legal conclusion or page-by-page imported-content clearance: **NOT CLAIMED**
- Training: **NOT STARTED**
- Checkpoint: **NOT CREATED**
- Production/runtime changes: **NONE**

This is a source-traceability record, not legal advice or a legal opinion. The remaining licence limitations must stay visible in the model card and any dataset redistribution review. The existing trainer validate-only result remains applicable because the candidate rows and token streams were not changed; this update adds attribution metadata only.

**No training is authorized by this report. Bring the exact training configuration for explicit approval before starting.**
