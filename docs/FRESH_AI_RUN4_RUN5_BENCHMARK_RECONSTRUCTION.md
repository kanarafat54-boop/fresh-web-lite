# Fresh AI Runs 4–5: benchmark reconstruction

**Status:** original-artifact reconstruction completed; no new training or model evaluation run started  
**Decision:** Run 4's reported recall score is contaminated. Run 5 is exact-answer-disjoint but source-document-overlapping. Neither score is approved for candidate selection.

## 1. The shared benchmark was byte-identical

Both reports use the same 224-row `fresh-knowledge-recall-v1.jsonl` file. I downloaded both Drive copies and independently computed the same SHA-256:

```text
5b032f54e6ce05bc00f2737829b1c8221174b8dfc371aaf461c47f1aee697c26
```

The file has 224 prompt rows but only 112 unique reference answers. Each answer has two question-template variants (112 rows per template), so the 224 rows are not 224 independent facts.

The two reports also share:
- evaluator source commit: `485cd62f50b114a0de6ee4aa10966e5b2e0f25b5`
- tokenizer SHA-256: `dc820bac32dd5f3bc0b47eac545d4baa33cde93da05014b2d90d0903b0c7b06c`
- model specification SHA-256: `0296b679c303c2c0d3f000ef40c26ffdfb852cbfd5f51afe7ee7c5e68bc4319f`
- evaluation validation-data SHA-256: `0fffea314f4765b85e4f5e06b659cf26e8aa0c8ce9c6717d0e3ac78d4787e446`

Run 4 and Run 5 report files and fingerprints are separately hashed in the machine-readable [benchmark audit](../training/runs/fresh-unified-1-run4-run5-benchmark-audit-v1.json).

## 2. Run 4: contaminated

| Evidence | Result |
|---|---:|
| Training rows | 19,044 |
| Validation rows | 315 |
| Evaluation references found exactly in training targets | **112 / 224** |
| Evaluation references found exactly in validation targets | **11 / 224** |
| Evaluation questions found exactly in training inputs | 0 / 224 |
| Evaluation source documents also in training metadata | 24 / 24 |
| Reported keyword pass rate | 47 / 224 (20.98%) |

The exact overlaps were independently reproduced from the original Run 4 compressed training and validation JSONL files, using normalized answer-body comparison. This is direct answer contamination, not merely similar question wording.

The Run 4 notebook also contains an earlier audit over a different 428-question file; that audit recorded 428/428 reference-answer overlaps. Its recall-file hash differs from the later 224-row benchmark and must not be conflated with it.

The later `eval-run4.json` report is explicitly labelled `run4-leaky-reference`. Its 47/224 score is not a valid generalization or candidate-selection result.

## 3. Run 5: exact-answer-disjoint, but not document-disjoint

| Evidence | Result |
|---|---:|
| Training rows | 17,096 |
| Validation rows | 277 |
| Exact reference-answer overlap with training targets | **0 / 224** |
| Exact reference-answer overlap with validation targets | **0 / 224** |
| Exact question overlap with training inputs | 0 / 224 |
| Evaluation source documents also in training metadata | **23 / 24** |
| Evaluation prompts from those shared source documents | **214 / 224** |
| Metadata-source-disjoint slice | 10 prompts / 5 unique answers |

Run 5's generator deterministically splits normalized answer chunks before creating six training templates and two evaluation templates. The exact-answer split worked: the saved Run 5 audit and an independent reconstruction both show zero exact reference-answer and question overlap.

However, the split is by answer chunk, not by source document. Most evaluation prompts come from documents that also occur in training. The only source path absent from Run 5 training metadata is `docs/FRESH_FLOW_MEDIA_ARCHITECTURE.md`; it contributes only 10 prompt rows and 5 unique reference answers. This is too small for a reliable standalone benchmark, and metadata absence does not by itself prove that equivalent content is absent from other training sources.

A same-source token-overlap screen found 8/214 prompts with a maximum token-set Jaccard score of at least 0.30 and 16/214 with at least 50% reference-token containment in a same-source training target. These are screening signals, not proof of semantic leakage.

Run 5's report records 0/224 keyword passes and mean keyword recall 0.0329. Its sample outputs contain garbled or repetitive text. It is a methodological improvement over Run 4's exact-answer contamination, but it is not evidence of document-independent generalization or useful capability.

## 4. The comparison is not a controlled training ablation

Although the evaluation reports use the same 224-row benchmark and evaluation code revision, the training procedures and corpora differ:
- Run 4 notebook training commit: `6d3dfbfdea8f7a103cb54e43661deac3bda71f69`
- Run 5 notebook training commit: `485cd62f50b114a0de6ee4aa10966e5b2e0f25b5`
- Run 4 and Run 5 training JSONL hashes differ, as do their training-row counts and validation corpora.

Therefore, the change from 47/224 to 0/224 cannot be attributed solely to the removal of answer overlap. Run 4's result is contaminated; Run 5's result is the cleaner exact-answer test, but remains source-document-overlapping and suffers output-quality failure.

## 5. Evaluation implementation and metric limits

The shared evaluator uses greedy next-token argmax decoding, a 120-token generation cap and a 1,024-token context setting. It reports keyword recall and a pass threshold of at least 50% of the row's keywords. The saved fingerprint records the code commit and data hashes but does not explicitly record the decoding strategy, generation cap or context length.

Keyword recall is not a semantic or grounding metric:
- correct paraphrases can fail because they use different words;
- incoherent output can contain keywords and pass;
- hallucinations are not penalized by keyword presence alone;
- the two prompt variants for each reference answer are paired examples, not independent facts.

Gemini was used as an advisory second reviewer. It independently agreed on the distinction between exact-answer and source-document overlap, recommended document-disjoint testing and output-quality gates, and highlighted keyword-metric limitations. Its suggestion to change decoding is not adopted as a unilateral fix: any decoding experiment must be applied identically to every checkpoint and fully fingerprinted.

## 6. Recovery plan — no training yet

1. Create a document-disjoint evaluation set from source documents absent from every training source, with enough distinct documents and reference answers to support a stable score.
2. Audit exact, normalized, sliding-window n-gram and near-duplicate overlap across all training inputs and targets, not only rows whose metadata source matches.
3. Evaluate both question templates separately and retain paired per-answer results.
4. Add deterministic output-quality checks for empty, truncated, malformed, prompt-echoed and repetitive generations.
5. Re-evaluate existing checkpoints under one locked, fully recorded decoding configuration. Do not change decoding for only one checkpoint.
6. Add human-verified references, source citations, unanswerable cases and abstention checks before using any LLM judge.

**No checkpoint is approved. No new training run, checkpoint promotion, runtime switch, database change or production deployment is part of this reconstruction.**
