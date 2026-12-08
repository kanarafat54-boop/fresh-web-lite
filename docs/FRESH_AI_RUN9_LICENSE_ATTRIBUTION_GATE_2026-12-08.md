# Fresh AI Run 9 source licence and attribution gate — 2026-12-08

## Decision

**Do not start training from the full Run 9 candidate until the source-attribution requirements below are reconciled.** The technical preflight passed, but a registry authorization flag is not itself proof that the candidate carries every attribution record needed for redistribution or model documentation.

## Source counts in the repaired candidate

| Source | Train | Validation | Recorded licence |
|---|---:|---:|---|
| OpenAssistant/oasst1 | 6,225 | 124 | Apache-2.0 |
| databricks/databricks-dolly-15k | 3,313 | 51 | CC-BY-SA-3.0 |
| wikimedia/wikipedia | 5,192 | 90 | CC-BY-SA-3.0 / GFDL |
| Fresh internal docs and synthetic rows | remainder | remainder | internal-synthetic |

The repository authorization registry marks all four source groups as eligible and records verified training and derivative-model permissions. It also records Fresh's acceptance of Dolly and Wikipedia attribution/share-alike obligations on 2026-10-27, including a requirement to credit Databricks and Wikipedia contributors and keep derived dataset releases under CC-BY-SA-3.0.

## Public source evidence checked

- OpenAssistant's current Hugging Face dataset card labels `OpenAssistant/oasst1` Apache-2.0: https://huggingface.co/datasets/OpenAssistant/oasst1
- The canonical Databricks dataset card says the dataset is CC BY-SA 3.0, permits academic and commercial use subject to that licence, and asks users to cite Databricks: https://huggingface.co/datasets/databricks/databricks-dolly-15k
- Wikimedia's current Terms of Use say contributor text is licensed under CC BY-SA 4.0 and GFDL, with exceptions for imported text that may be CC BY-SA-only. They require attribution by a link to the page or an equivalent stable copy, and share-alike terms for adapted text: https://foundation.wikimedia.org/wiki/Terms_of_Use
- Wikipedia's reuse guidance says the applicable licence may vary by page and imported material; page footers, histories, and discussion pages may need review: https://en.wikipedia.org/wiki/Wikipedia:Reusing_Wikipedia_content

## Concrete provenance gap

The Run 9 Wikipedia rows generally contain a title and a broad source label. Some rows have a `copySourceId`, but many do not. The current row metadata does not consistently carry the source language, canonical article URL, revision ID, or a stable attribution record. Titles alone are not enough to safely identify the correct article across language editions or determine whether imported content has extra restrictions.

Dolly rows carry the dataset name and category, but do not carry row-level attribution URLs. The canonical dataset card supplies dataset-level attribution, but any embedded Wikipedia passages still need to be treated consistently with the source's stated provenance and licence.

This report does not conclude that the datasets cannot be used. It concludes that the current candidate package does not yet demonstrate a complete attribution chain for every reused text passage.

## Required before full-corpus training

1. Pin the exact Hugging Face dataset revisions/configurations used for Dolly and Wikipedia, including language subsets and source snapshots.
2. Build a deterministic attribution index from source row IDs to original dataset records and, for Wikipedia, page URLs and revision/history references where available.
3. Check whether each Wikipedia record is CC BY-SA-only, dual-licensed, or includes imported material with additional terms; quarantine records whose source cannot be resolved.
4. Carry the attribution index and required licence notices into the dataset documentation and model card. Preserve the registry's Databricks/Wikipedia credit and share-alike restrictions.
5. Re-run the dataset hashes and trainer validate-only gate after any provenance-only quarantine or metadata enrichment.

## Current gate state

- Structural trainer preflight: PASS (18,096 train / 324 validation; zero overlength rows at sequence length 1,024).
- Authorization-registry validation: PASS (zero row errors).
- Focused tests: 23 passed, 0 failed.
- Full-corpus attribution completeness: NOT ESTABLISHED.
- Training: NOT STARTED.
- Checkpoint: NOT CREATED.
- Production/runtime changes: NONE.

No legal conclusion is made here; the source licences' legal effect on model weights and redistribution requires appropriate human review. Keep PR #323 open, draft, and unmerged.
