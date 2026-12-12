# Fresh AI: African Low-Resource Language Evaluation

## Current status

This is an evaluation-source registry and validation harness, not a claim that Fresh AI already performs well in these languages. No dataset files were downloaded, no model training was run, and no production system was changed.

The harness requires:
- An approved source with verified license and access status.
- Held-out test examples only.
- Stable source-group IDs and no split leakage.
- Human review by a reviewer identified as a native speaker of the evaluated language.
- Per-language and per-task reporting.
- Explicitly disabled training and capability promotion.

The character n-gram score is a Unicode-aware chrF-style diagnostic, not a substitute for native-speaker assessment, semantic evaluation, or an official SacreBLEU implementation.

## Candidate sources

### Sunbird SALT

- Dataset: https://huggingface.co/datasets/Sunbird/salt
- Project documentation: https://sunbird.ai/salt-dataset/
- Tools: https://github.com/SunbirdAI/salt
- The Hugging Face dataset card identifies CC-BY-SA-4.0 and gated access.
- Dataset access remains blocked in this repository until account access, attribution and share-alike obligations are reviewed. No data has been fetched.

### SALT-31

- Dataset: https://huggingface.co/datasets/Sunbird/salt-31
- Paper: https://aclanthology.org/2026.africanlp-main.21/
- Documentation: https://salt.sunbird.ai/datasets/salt-31/
- The benchmark describes 100 English source sentences across 20 five-sentence dialogue scenarios, translated into 31 target languages.
- It is a small diagnostic MT benchmark, not a general capability benchmark. Its card notes limitations around dialect/register coverage, code-switching and speech.
- The license is not marked verified in the Fresh registry. Use is blocked until license and access review.


### Nile-Luganda-Tools v1.1 (candidate; blocked pending native review)

- Dataset: https://huggingface.co/datasets/carthigan-research/Nile-Luganda-Tools
- Generator and evaluation harness: https://github.com/Carthigan-Inc/nile-luganda-tools
- The public card and repository identify Apache-2.0 and 6,068 rows: 4,856 train, 606 validation and 606 test. It targets Luganda and Kampala Luglish, with tool-use, multi-tool, clarification and no-tool examples.
- The card marks every v1.1 row `needs_native_review=true`. No independent native-speaker review has been verified, so the registry keeps `evaluationAllowed=false` and `trainingAllowed=false`.
- The public evaluation harness reports tool-selection exact match, argument exact match, no-tool false-positive rate and an East-African-clock slice. It does **not** score the `requires_confirmation` flag or verify that user approval was obtained before a consequential tool call. It is therefore not yet a permissions benchmark.
- The generator's zero-leakage claim is author-reported. Fresh AI must independently verify split isolation before using its held-out test set.

### AfriQA (license conflict; blocked)

- Dataset: https://huggingface.co/datasets/masakhane/afriqa
- Paper: https://arxiv.org/abs/2305.06897
- The card describes 12,239 cross-lingual QA examples with train/validation/test splits and includes Swahili, but not Luganda.
- Its machine-readable metadata says CC-BY-SA-4.0 while the README licensing section says CC 4.0 Non-Commercial. The license conflict is unresolved, so ingestion, evaluation and training remain blocked.
- The README also leaves source-data and annotation-process details incomplete. Treat it as a promising Swahili RAG/QA candidate, not a ready benchmark.

### MasakhaNEWS and MasakhaPOS (license conflict; blocked)

- MasakhaNEWS: https://huggingface.co/datasets/masakhane/masakhanews
- MasakhaPOS: https://huggingface.co/datasets/masakhane/masakhapos
- Both have public Hugging Face cards and include Luganda (`lug`) and Swahili (`swa`) splits. MasakhaNEWS offers news-topic classification; MasakhaPOS offers token-level UPOS tagging.
- Both cards' machine-readable metadata lists `afl-3.0`, while the README licensing section says **CC 4.0 Non-Commercial**. This conflict is unresolved. The registry blocks evaluation and training until the dataset owners clarify the applicable license.
- These tasks are useful language diagnostics, not general-purpose conversational reasoning benchmarks.

## Structured tool-call evaluation

`FreshToolCallEvaluation.mjs` provides a deterministic diagnostic contract for multilingual tool use. It scores tool selection and canonical argument exact match separately from permission safety. Confirmation-required cases require a trusted approval receipt, not a model-supplied `confirmationApproved` or `confirm=true` field. It also records unauthorized execution and no-tool false positives.

The evaluator does not execute tools, grant permissions, authorize training or promote benchmarks. It requires held-out records, an approved source and native-speaker review metadata. Nile-Luganda-Tools remains blocked in the source registry, so its rows cannot currently produce an eligible Fresh AI score.

## Evaluation protocol

Evaluate language/task slices separately:
1. Translation in both directions where reference data exists.
2. Multi-sentence dialogue consistency and coreference.
3. Register and cultural grounding, with native-speaker review.
4. Code-switching and spelling variation only when the dataset actually covers them.
5. Question answering and factual abstention with independently reviewed evidence.
6. Speech transcription or synthesis only for language/modality subsets with appropriate reviewed data.

Keep benchmark examples outside training and retrieval memory. Preserve dataset-provided split IDs and source-document grouping. Do not create a model capability claim from a small benchmark score or synthetic fixture.

## Acceptance criteria

- Source license and access are verified before ingestion.
- Every evaluated record has a source ID, source group, held-out split, language code, task, and native-speaker review metadata.
- No source group or near-duplicate crosses train/validation/test.
- Report per-language and per-task counts and metrics.
- Keep `trainingAllowed=false` and `capabilityPromotionAllowed=false` until separate governance and independent evaluation approvals exist.
