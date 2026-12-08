# Fresh AI document-disjoint candidate pool audit

**Status:** candidate pool only — not a validated benchmark  
**Source revision:** `485cd62f50b114a0de6ee4aa10966e5b2e0f25b5` (the Run 5 training/evaluation source revision)  
**Machine-readable record:** [fresh-ai-document-disjoint-candidate-audit-v1.json](../training/runs/fresh-ai-document-disjoint-candidate-audit-v1.json)

## Decision

The audit found a promising document-disjoint candidate pool, but it is **not approved for checkpoint scoring, training selection, or promotion**.

Twenty documents outside Run 5's explicit training-document allowlist were fetched from the pinned source revision. None of their paths appear in the Run 5 training-row `metadata.source` values. Using the training generator's cleaning and paragraph-packing rules, the 20 candidate documents produce 308 chunks. A deterministic cap of 16 chunks per document yields 221 selected candidate chunk records.

This is materially better than Run 5's previous 224 prompt rows representing only 112 unique answers from 24 documents, where 23/24 evaluation source documents also appeared in training metadata. The 221 selected records are not yet 221 independent facts: chunks from one document may be correlated. This remains a candidate pool, not proof of semantic or pretraining independence.

## Training corpus verified

The original Run 5 `mix/train.jsonl.gz` archive was downloaded from Drive and its bytes independently checked:

- SHA-256: `9266acb220e90fb67a6e88fe0c57d8616a9c18acd447429a6f1424bd6a2c6291`
- Rows: 17,096
- Unique target strings: 14,947
- Unique input strings: 11,804
- Combined unique input/target texts: 26,750

The archive hash matches the previously recorded Run 5 training fingerprint.

## Candidate document inventory

The selected count is capped at 16 chunks per document. Shorter documents retain all available chunks.

| Document | Available chunks | Selected chunks |
|---|---:|---:|
| FRESH_AI_ASTRA_ARCHITECTURE.md | 7 | 7 |
| FRESH_AI_AGENT_ROLES.md | 4 | 4 |
| FRESH_AI_CONTINUOUS_LEARNING_LOOP.md | 6 | 6 |
| FRESH_AI_MULTIMODAL_CORPUS_EXPANSION.md | 7 | 7 |
| FRESH_AI_SHARED_ENGINE_FABRIC.md | 5 | 5 |
| FRESH_RESEARCH_SEARCH_EXPERIENCE_AND_EVIDENCE_CONTRACT.md | 14 | 14 |
| FRESH_PLATFORM_WHOLE_CAPABILITY_BASELINE.md | 18 | 16 |
| FRESH_FLOW_UNIVERSAL_MEDIA_ARCHITECTURE.md | 48 | 16 |
| FRESH_DISTRIBUTED_COMPUTE_ARCHITECTURE.md | 8 | 8 |
| FRESH_AI_COGNITIVE_DIVERSITY_AND_UNKNOWN_MINDS.md | 24 | 16 |
| FRESH_AI_HUGGING_FACE_DATASET_CANDIDATES.md | 6 | 6 |
| FRESH_AI_LUGANDA_CORPUS_REVIEW_20261027.md | 8 | 8 |
| FRESH_AI_NATIVE_IMAGE_MODEL_PLAN.md | 9 | 9 |
| FRESH_ARCHITECTURE_ADOPTION_AND_FUTURE_SYSTEMS.md | 20 | 16 |
| FRESH_FLOW_LANDING_AND_SYSTEM_EXPERIENCE_SPEC.md | 19 | 16 |
| FRESH_FLOW_NAVIGATION_MODEL.md | 13 | 13 |
| FRESH_FLOW_RUNTIME_FABRIC.md | 6 | 6 |
| FRESH_PLATFORM_CONSTITUTION.md | 22 | 16 |
| FRESH_STUDIO_FANTASY_CINEMA_ARCHITECTURE.md | 22 | 16 |
| FRESH_AI_UI_UX_DESIGN_CONSTITUTION.md | 42 | 16 |
| **Total** | **308** | **221** |

The 221 selected chunks are candidate records, not adjudicated independent reference units. If two wording variants are later created for each chunk, that would produce 442 prompt rows — **not 442 independent facts**. Results must retain pairing by source chunk and be aggregated at document level as well as overall. Related chunks from the same source document may also be correlated. The 16-per-document SHA-256 cap is reproducible but not a quality ranking; human review must check whether it under-represents particular sections in longer documents.

For this screening pass, the chunker replicated the training generator's cleaning and packing behavior: split at H1–H3 headings, remove fenced code blocks and config-like lines, strip Markdown, discard cleaned sections shorter than 120 characters, then pack paragraph text into chunks up to 1,100 characters. The 120-character threshold applies before packing; a final packed fragment may be shorter than 120 characters under the historical generator behavior. This aligns candidate preparation with the existing training generator, but cleaning may remove useful technical context; every selected chunk needs human inspection.

The deterministic selection rule sorts each document's candidate chunks by SHA-256 of `docs/<path>\n<heading>\n<chunk text>` and keeps the first 16. The selected-chunk hash manifest digest is:

```text
1b9b2dd298d6d1ea7811a8f6e403e3575c91efcdc8701ef2836fbf1b74e87c36
```

Per-document source SHA-256 values and chunk counts are recorded in the JSON audit.

## Overlap screening

The following checks were run against the complete Run 5 training archive:

| Check | Result |
|---|---:|
| Candidate paths in the 24-file generator allowlist | 0 |
| Candidate paths in training-row `metadata.source` | 0 |
| Exact normalized candidate-chunk matches against training inputs or targets | 0 |
| Candidate chunks before per-document cap | 308 |
| Selected candidate chunks | 221 |\n| Unique training input/target texts | 26,750 |
| Hashed five-word-shingle comparisons | 5,911,750 |
| Maximum five-gram containment | 0.1406 |
| Maximum five-gram Jaccard | 0.0545 |
| Candidate chunks with containment ≥ 0.20 | 0 |

The five-gram pass used a (2^{22})-feature hashing space. It is an exhaustive pairwise *hashed lexical screen* across the candidate chunks and unique training texts, not an exhaustive semantic comparison. Hash collisions and lexical screening limits remain relevant.

**What this supports:** no exact normalized chunk match was found, candidate source paths are absent from the recorded training allowlist and metadata, and the hashed five-gram screen found no high surface-form overlap at the 0.20 containment threshold.

**What this does not support:** a claim of semantic independence, absence of paraphrase-level overlap, absence from external/base-model pretraining, or a claim that any checkpoint has learned or can answer these facts.

## Document status must remain explicit

The candidate pool deliberately contains different kinds of source material: architecture contracts, implementation descriptions, proposals, pre-implementation design authority, and dated status snapshots. These must not be blended into one undifferentiated score.

Before annotation, each selected chunk must receive a human-reviewed status tag such as:

- implemented/verified;
- contracted but not production-verified;
- proposed or planned;
- pre-implementation;
- dated snapshot;
- discovery/review-only.

Questions and references must preserve the source's status and date. A proposal must not be converted into a claim that a capability is live. Dated inventories must be evaluated as statements about that snapshot, not as current runtime truth.

## Independent review

Gemini was asked to review the supplied audit summaries and candidate-selection design. It recommended retaining the set as a candidate pool until every selected chunk is human-verified, status classes are separated, abstention cases are added, and the evaluation harness passes a known-good sanity check. Its updated review also flagged possible context loss from Markdown/config cleaning, possible selection bias from the per-document cap, the small document-level sample size, and the need for semantic-neighbor screening. Gemini did not independently inspect the underlying repository or training archive; its review is advisory.

## FutureAGI integration and evaluator status

The FutureAGI workspace currently returns **zero GitHub-sourced agents** from its GitHub-source agent listing. The workspace does not yet show a GitHub-sourced agent; this does not by itself prove the account connection failed. Repository/agent discovery through FutureAGI is not yet verified, even though the separate GitHub connector can read the repository.

The existing six-row Fresh AI dataset has a dataset-level status of `Completed`, but all six groundedness metric cells are in an error state. There is no valid groundedness score from that run. Do not use that status as evidence that the evaluator is healthy.

## Required gates before benchmark use

1. Human-review all 221 selected chunks and their questions; confirm each is answerable from the supplied source excerpt alone.
2. Author concise, human-verified reference answers rather than treating raw source chunks as unquestionable gold answers.
3. Tag source status, date, document domain, and source lineage; keep proposed/pre-implementation/datetime-snapshot material in separate sub-suites.
4. Add unanswerable and abstention cases, including questions about features explicitly absent, unverified, or not yet implemented.
5. Keep two question variants paired to one reference unit; report per-document and per-domain results and uncertainty, not only one aggregate score.
6. Repair the FutureAGI groundedness evaluation path and validate it with known-good, negative, and malformed-output controls. All result cells must return valid scores and reasons, not errors.
7. Add deterministic output-quality checks for empty, truncated, malformed, repetitive, and prompt-echoed outputs.
8. Only then run a controlled evaluation of existing checkpoints under one locked and fully fingerprinted inference configuration. Any compute or paid evaluation requires separate authorization.

**No training run, checkpoint promotion, runtime switch, production database change, or deployment is authorized by this audit.**
