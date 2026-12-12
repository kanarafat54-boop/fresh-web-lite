# Fresh AI evaluation integrity audit v2

**Status:** source-disjoint SFT fixtures regenerated and committed; final Run 5 mix audit remains to be independently checked by CI. No model training was run.

The existing answer-level audit was strengthened to fail closed on:
- source-document group overlap when source identifiers are present in every compared split;
- deterministic whole-document train/evaluation assignment for the internal Fresh docs QA fixture (no chunk from a held-out document enters training);
- normalized answer overlap between recall evaluation and training or validation;
- normalized question overlap between recall evaluation and training or validation;
- record-ID collisions across splits and duplicate IDs within a split;
- duplicate normalized reference answers inside the recall set (these prompts do not add independent answer coverage and otherwise overweight repeated facts);
- missing/non-string required fields and explicit contamination flags.

The JSON report records row counts, unique answer counts, duplicate prompt counts, answer/question/record/source-group overlap counts, sample diagnostics, and SHA-256 hashes of the exact input files. Source-group checks are marked not applicable rather than guessed when source identifiers are missing. The CLI exits non-zero when any gate fails.

## Run

From the repository root:

\`\`\`bash
python -m unittest discover -s training -p 'test_fresh_eval_leakage.py' -v

python training/audit_fresh_eval_leakage.py \\
  --train /path/to/final/train.jsonl.gz \\
  --validation /path/to/final/validation.jsonl.gz \\
  --recall-eval data/fresh-eval/fresh-knowledge-recall-v1.jsonl \\
  --out /path/to/evidence/recall-integrity-v2.json
\`\`\`

Run only after the final train/validation mix is built, and before tokenization or training. Preserve the JSON report and all input hashes with the experiment record.

## Important interpretation

A passing audit establishes only the checked split-integrity properties. It does not establish answer correctness, semantic non-contamination, safety, grounding, instruction following, or general capability. Near-duplicate answers and semantic paraphrases can evade exact normalized-text checks and require a separate semantic/manual review. Duplicate answer references are deliberately rejected because prompt count must not be mistaken for independent factual coverage.


## Retrieval result on the independent fixture

The isolated PostgreSQL 16 retrieval workflow passed on the source-disjoint 112-question fixture: **Hit@1 81.3%** and **Hit@4 100.0%**, against unchanged floors of 72% and 97%. The search v3 migration ranks exact document, section, and chunk-part matches ahead of broad document-level matches. This is a retrieval-location metric, not answer correctness, model capability, or production performance. CI run: https://github.com/kanarafat54-boop/fresh-web-lite/actions/runs/48965114360.

## Current internal-docs QA fixture

The generated fixture now holds out entire source documents using a stable source-path hash, rather than hashing each answer independently. The committed snapshot contains 618 training prompt rows from 12 source documents and 112 held-out recall examples from 12 different source documents. The regenerated files have zero exact normalized-answer overlap and zero source-document overlap. These counts describe the synthetic documentation fixture only; they are not model-quality results or proof of semantic independence. CI must verify the generator and audit before this snapshot is treated as accepted.

No model training, checkpoint promotion, production runtime, or database behavior is changed by this package.
