# Fresh AI Runs 2–9: evidence audit and evaluation recovery plan

**Status:** evidence audit / no training run authorized  
**Source of record:** original Google Drive manifests, evaluation reports, training corpora and the Runs 6–9 experiment registry  
**Serving boundary:** unchanged; no checkpoint promotion or runtime switch

## Purpose

This document consolidates source-reported findings for Runs 2, 4 and 5 with the Runs 6–9 registry in [FRESH_AI_COLAB_RUNS_6_9.md](FRESH_AI_COLAB_RUNS_6_9.md). It separates training execution, artifact integrity, benchmark validity and generated-answer quality.

## Findings from original Drive artifacts

| Run | Source-reported result | Evaluation status | Decision |
|---|---|---|---|
| 2 | 1,476 steps; manifest reports 0 tokens seen and NaN final train loss | Invalid metric record | Exclude from performance comparisons |
| 4 | 654 steps; 21,430,272 tokens; 47/224 reported recall passes | Independent reconstruction found 112/224 exact reference answers in training and 11/224 in validation | Contaminated; do not use for candidate selection |
| 5 | 654 steps; 21,430,272 tokens; 0/224 reported recall passes | Zero exact answer overlap, but 23/24 evaluation source documents also occur in training metadata; output quality failed | Not a document-independent benchmark; do not promote |
| 6–7 | Evaluation-only / readiness gatebook | Run 7 is prepared, not executed | No readiness pass |
| 8 | 34/80 taught-fact questions; 0/80 passage-grounding; reported Dolly +7.9% and Wikipedia-Swahili +5.2% retention regressions | Candidate-specific evaluation still incomplete; held-out metric validity not cleared | Do not promote |
| 9 | 5/80 taught-fact questions; 1/80 passage-grounding; reported retention regressions below 5% | No demonstrated capability gain; held-out metric validity not cleared | Do not promote |

The Run 4/5 reconstruction is documented in [FRESH_AI_RUN4_RUN5_BENCHMARK_RECONSTRUCTION.md](FRESH_AI_RUN4_RUN5_BENCHMARK_RECONSTRUCTION.md) and the machine-readable [fresh-unified-1-run4-run5-benchmark-audit-v1.json](../training/runs/fresh-unified-1-run4-run5-benchmark-audit-v1.json). The historical source audit remains in [fresh-unified-1-runs-2-9-audit-v1.json](../training/runs/fresh-unified-1-runs-2-9-audit-v1.json). Runs 6–9 detailed records remain in [colab-experiment-registry-v1.json](../training/runs/colab-experiment-registry-v1.json).

## Critical distinctions

1. **Training/validation exact overlap:** literal normalized text shared by the specific train, validation and evaluation files.
2. **Source-document overlap:** evaluation facts may come from documents also represented in training, even when the exact answer chunk is held out.
3. **Benchmark contamination:** evaluation questions, answers, paraphrases, source documents or templates may have been exposed during training, curation, prompt construction or checkpoint selection.
4. **Output quality:** generated answers must be readable, non-repetitive, instruction-following and supported by evidence.
5. **Artifact integrity:** checkpoint, tokenizer, data, configuration and source-commit hashes must match.
6. **Production readiness:** capability, safety, grounding, abstention, reliability, observability and rollback gates must pass.

Run 5's exact-answer split is a real improvement over Run 4, but it is not a document-disjoint test. The 224 prompts represent 112 unique answers, and 214 prompts come from source documents that also occur in Run 5 training metadata. The 10-prompt metadata-source-disjoint slice is too small for a reliable standalone score.

## Why held-out loss, perplexity and keyword recall are not sufficient

Loss and perplexity measure token-level prediction on a particular corpus and tokenization. They do not establish factual recall, passage-grounded answering, instruction following, answer readability, calibrated abstention or safety.

Keyword recall can false-fail correct paraphrases, false-pass incoherent output containing target terms, and does not penalize hallucinations. It should be one diagnostic metric, not a model-quality verdict.

## Recovery plan — no new training yet

1. Freeze and fingerprint notebooks, manifests, reports, raw data, tokenizer, model configuration, source commits and checkpoint artifacts. Keep checkpoint binaries outside Git.
2. Build a document-disjoint benchmark from source documents absent from every training source, with enough unique documents and reference answers to support stable evaluation.
3. Inspect exact, normalized, sliding-window n-gram and near-duplicate overlap across all training inputs and targets.
4. Measure the two question templates separately and retain paired per-answer results.
5. Add deterministic output-quality gates for empty, malformed, truncated, prompt-echoed and repetitive generations.
6. Re-evaluate existing checkpoints with one locked, fully fingerprinted decoding configuration. Do not change decoding for only one checkpoint.
7. Use LLM judges only for unresolved cases, preserving judge prompts, model version, raw output and human adjudication.

## Gemini review

Gemini was used as an advisory second reviewer of the Run 4/5 reconstruction. Its review agreed that Run 4 is contaminated, Run 5 is exact-answer-disjoint but source-document-overlapping, and keyword pass rate is insufficient by itself. Its suggestion to change decoding is not adopted as a one-sided fix; any decoding experiment must be paired across checkpoints.

## Current decision

**No candidate is approved. No new training run is started. No production weights, runtime routes, database state or deployments are modified.**
