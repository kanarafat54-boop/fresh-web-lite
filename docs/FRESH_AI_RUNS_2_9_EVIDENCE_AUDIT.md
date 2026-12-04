# Fresh AI Runs 2–9: evidence audit and evaluation recovery plan

**Status:** evidence audit / no training run authorized  
**Source of record:** original Google Drive manifests, evaluation reports and the existing Runs 6–9 experiment registry  
**Serving boundary:** unchanged; no checkpoint promotion or runtime switch

## Purpose

This document consolidates source-reported findings for Runs 2, 4 and 5 with the Runs 6–9 registry in [FRESH_AI_COLAB_RUNS_6_9.md](FRESH_AI_COLAB_RUNS_6_9.md). It distinguishes training execution, artifact integrity, benchmark validity and generated-answer quality. These are separate gates.

## Findings from original Drive artifacts

| Run | Source-reported result | Evaluation status | Decision |
|---|---|---|---|
| 2 | 1,476 steps; manifest reports 0 tokens seen and NaN final train loss | Invalid metric record | Exclude from performance comparisons |
| 4 | 654 steps; 21,430,272 tokens; recall pass rate 47/224 | Report explicitly labels it run4-leaky-reference; sample answers are corrupted/repetitive | Historical leaky reference only |
| 5 | 654 steps; 21,430,272 tokens; recall pass rate 0/224 | Exact-overlap audit is reported as passed, but output quality and benchmark validity are not cleared | Do not promote or claim functional recall |
| 6–7 | Evaluation-only / readiness gatebook | Run 7 is prepared, not executed | No readiness pass |
| 8 | 34/80 taught-fact questions; 0/80 passage-grounding; reported Dolly +7.9% and Wikipedia-Swahili +5.2% retention regressions | Candidate-specific evaluation still incomplete; held-out metric validity not cleared | Do not promote |
| 9 | 5/80 taught-fact questions; 1/80 passage-grounding; reported retention regressions below 5% | No demonstrated capability gain; held-out metric validity not cleared | Do not promote |

The full machine-readable historical source audit is in [fresh-unified-1-runs-2-9-audit-v1.json](../training/runs/fresh-unified-1-runs-2-9-audit-v1.json). Runs 6–9 detailed records remain in [colab-experiment-registry-v1.json](../training/runs/colab-experiment-registry-v1.json).

## Critical distinctions

1. **Training/validation leakage:** exact overlap checks over the specific files and normalization rules they audited.
2. **Benchmark contamination:** whether evaluation questions, answers, paraphrases, source documents or templates were exposed during training, curation, prompt construction or checkpoint selection.
3. **Output quality:** whether generated answers are readable, non-repetitive, instruction-following and supported by supplied context.
4. **Artifact integrity:** whether checkpoint, tokenizer, data, configuration and source-commit hashes match.
5. **Production readiness:** whether capability, safety, grounding, abstention, reliability, observability and rollback gates pass.

Run 5's evidence index reports a clean exact-overlap audit and all listed technical integrity gates passed. Its recall report nevertheless records 0/224 passes and visibly corrupted sample outputs. These statements are not logically inconsistent: exact-overlap and artifact-integrity gates do not measure task quality or prove that a benchmark is semantically independent.

Run 4 is explicitly labelled a leaky reference. Run 4 and Run 5 also point to the same recall-evaluation file path. Before comparing their recall scores, verify the exact bytes of the evaluation file used by each run, the prompt template, decoding settings, tokenizer/special-token handling and evaluation script version.

Run 2's manifest contains a non-finite value (NaN). The machine-readable audit represents that value as JSON null and preserves the original literal in rawFinalTrainLoss; this avoids invalid JSON while preserving provenance.

## Why held-out loss and perplexity are not sufficient

Loss and perplexity measure token-level prediction on a particular corpus and tokenization. They do not establish factual recall, passage-grounded answering, instruction following, answer readability, calibrated abstention or safety. Run 5's lower held-out loss/perplexity than Run 4 coexists with a 0/224 recall pass rate in its report. Do not select a checkpoint from perplexity alone.

## Recovery plan — no new training yet

### 1. Freeze and fingerprint the evidence

- Preserve original Drive files; do not rewrite historical reports.
- Independently download and SHA-256 hash the exact notebook, manifest, evaluation JSON, data files, tokenizer, model configuration and checkpoint bytes where available.
- Record the source commit, seed, optimizer/scheduler, precision, decoding parameters, prompt template and evaluation harness version.
- Keep checkpoint binaries outside Git; commit only manifests, fingerprints and reproducibility metadata.

### 2. Reconstruct the benchmark

- Recreate the exact 224-question file used by Runs 4 and 5 and hash it.
- Confirm whether both reports used identical file bytes, expected answers, prompt templates and generation settings.
- Inspect train, validation and evaluation corpora using exact normalized matching plus near-duplicate / n-gram checks; report the scope and limitations of every check.
- Split by source document, entity or time period—not by randomly splitting near-identical question rows.
- Keep a private, versioned test set untouched during training, prompt tuning and checkpoint selection.

### 3. Build a clean benchmark suite

Use separate slices for:
- **In-domain language modelling:** fixed corpus, no target-answer leakage.
- **Fresh knowledge recall:** independently authored questions and gold answers, with source provenance.
- **Unseen-fact negative controls:** facts absent from all training and validation sources.
- **Passage-grounded QA:** answerable and unanswerable prompts with supplied evidence and explicit abstention expectations.
- **Instruction following:** format, constraint and multi-step compliance.
- **Regression:** Dolly, English Wikipedia, Swahili Wikipedia and other approved retained-capability sets.
- **Safety and privacy:** reviewed adversarial cases, refusal and data-boundary tests.

### 4. Deterministic gates before any model judge

Fail or quarantine outputs that are empty, malformed, truncated, prompt-echoing, dominated by repeated n-grams, excessively repetitive, non-finite, or outside the expected output schema. Verify tokenizer IDs, special tokens, prompt formatting, decoding parameters and maximum output length. Only compare against human-verified gold answers; do not score the six FutureAGI samples against their placeholder expected_output field.

### 5. Re-evaluate existing artifacts

Run the deterministic harness on existing checkpoints only after artifact hashes and the benchmark are reconstructed. Use an LLM judge only for cases where deterministic checks cannot decide, and retain judge prompt, model version, raw output and human adjudication. Do not run another training job until the benchmark, decoding path and regression gates are trusted.

## Gemini review note

A Gemini review was used as an advisory second opinion on the distinction between exact-overlap audits, benchmark validity and output quality. It is not a source of training metrics or a substitute for the source artifacts and human review.

## Current decision

**No candidate is approved. No new training run is started by this change. No production weights, runtime routes, database state or deployments are modified.**
