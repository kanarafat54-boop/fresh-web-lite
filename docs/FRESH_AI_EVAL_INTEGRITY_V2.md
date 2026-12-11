# Fresh AI evaluation integrity audit v2

**Status:** implementation candidate; not yet independently reviewed or run against a completed final Run 5 mix.

The existing answer-level audit was strengthened to fail closed on:
- normalized answer overlap between recall evaluation and training or validation;
- normalized question overlap between recall evaluation and training or validation;
- record-ID collisions across splits and duplicate IDs within a split;
- duplicate normalized reference answers inside the recall set (these prompts do not add independent answer coverage and otherwise overweight repeated facts);
- missing/non-string required fields and explicit contamination flags.

The JSON report records row counts, unique answer counts, duplicate prompt counts, overlap counts, sample diagnostics, and SHA-256 hashes of the exact input files. The CLI exits non-zero when any gate fails.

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

No model training, checkpoint promotion, production runtime, or database behavior is changed by this package.
