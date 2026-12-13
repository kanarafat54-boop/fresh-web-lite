# Fresh AI evaluation and benchmark integrity

Fresh AI evaluation must separate model behavior from evaluator bias and benchmark contamination.

## Judge calibration contract

`FreshJudgeCalibration.mjs` checks:
- At least 30 calibration pairs.
- A hash-bound human label set and explicit judge version.
- Domain-expert human labels.
- Candidate identity masking.
- Invariance when candidate presentation order is reversed.
- Stability under length-only perturbations.
- Stability when candidate identity labels are swapped.
- Repeatability across at least three judgments per case.
- At least 80% agreement with the human reference labels.

The calibration is specific to a judge version and label-set hash. A passing result permits assisted evaluation only; it does not authorize benchmark promotion. Synthetic fixtures are reported as fixtures, never as measured judge performance.

## Retrieval and answer grounding

Retrieval evaluation validates the gold reference against the exported corpus before checking ranking exports, so a malformed benchmark reports the primary data error. Current-answer retrieval excludes stale, superseded, conflicting and not-yet-effective evidence by default. Claim-level grounding remains separate from retrieval ranking.

## Promotion policy

A benchmark result is not a capability claim. Promotion requires held-out data, source provenance, contamination checks, evaluator calibration, independent human review and reproducible run artifacts. No judge or synthetic fixture can independently promote a model.
