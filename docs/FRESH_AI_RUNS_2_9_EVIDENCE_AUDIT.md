# Fresh AI Runs 2–9 evidence audit

**Audit date:** 2026-12-11  
**Source:** FutureAGI dataset `Fresh AI — Runs 2–9 Evidence & Regression Evaluation`  
**Dataset ID:** `5d02695a-0d23-4008-ad3b-d1cdfbd4b941`  
**Snapshot:** exact, snapshot-bound read; 6 rows.

## Observed dataset contents

The six rows contain three selected grounded-answer cases from Run 8 and the same three task categories from Run 9:

| Run | Checkpoint SHA-256 | Task | Source case |
|---|---|---|---|
| Run 8 | `b8b101363996609a1a754d58258e004865ec17c3159b38f43f23a446c26ce96d` | Artifact contract | `fresh-grounded-66488f388a5fa651` |
| Run 8 | same | Capability matrix | `fresh-grounded-041ada56be8e32e1` |
| Run 8 | same | Evaluation gate | `fresh-grounded-862e71cdf52af405` |
| Run 9 | `327184a3212c25a1073429f5106f54010d02e9256c04890549e9f52fe7733e29` | Artifact contract | `fresh-grounded-66488f388a5fa651` |
| Run 9 | same | Capability matrix | `fresh-grounded-041ada56be8e32e1` |
| Run 9 | same | Evaluation gate | `fresh-grounded-862e71cdf52af405` |

## Integrity findings

1. All six `fresh_ai_system_groundedness` evaluation cells have status `error`; the stored value is `error`, and the reason is `No reasoning available. Please rerun the evaluation.`
2. The `expected_output` field is not an independently authored gold answer. It says `Not independently authored yet; source excerpt is in context.`
3. The recorded outputs contain visible repetition, truncation and malformed text in multiple rows. Examples include repeated phrases such as “more complex” and “more efficient”, and duplicated safety/capability fragments.
4. The evaluation notes explicitly say these are original model responses and selected samples, not new inference. Source report keyword scores are only 0 or 0.125 in the six selected rows.
5. The dataset has six datapoints, zero registered experiments and zero derived datasets. It cannot establish generalization or a stable benchmark result.

## Decision

**Do not use this dataset as a passing benchmark, model-promotion signal, or evidence of groundedness improvement.** The evaluator failed, and the expected answers are placeholders rather than gold labels. The outputs remain useful as qualitative failure examples only.

## Remediation backlog

- [ ] Author independent reference answers for each case, with source spans and claim-level acceptance criteria.
- [ ] Preserve the exact input excerpt and document/version hash used by each case.
- [ ] Repair or replace the failed groundedness evaluator; require an explicit successful evaluator status before aggregating scores.
- [ ] Add negative controls for unsupported claims, answer repetition, truncation, and source mismatch.
- [ ] Expand to a held-out, independently reviewed set with enough examples per task and language.
- [ ] Record model checkpoint, tokenizer, inference configuration, retrieval snapshot, evaluator version and raw response for every run.
- [ ] Keep benchmark promotion disabled until independent review and repeatable runs pass.

No dataset rows were modified, no evaluations were rerun, and no model or production system was changed during this audit.
