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
