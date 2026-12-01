# Fresh AI continuous learning: guarded implementation contract

## Purpose

Fresh AI should improve from research outcomes, user corrections, tool failures, and evaluation results. Improvement is a measured loop, not a claim that the deployed model silently retrains itself after every conversation.

## Runtime learning loop

1. **Understand:** interpret the actual request and use recent conversation context only where relevant.
2. **Research:** when facts are external, current, disputed, or explicitly requested with sources, use a configured research service; retain source URLs, dates, snippets, and provenance.
3. **Synthesize and verify:** rank relevant evidence, compare independent sources, detect contradictions, and preserve unknowns. Platform architecture documents are not evidence for unrelated public facts.
4. **Collect feedback safely:** feedback can become a training candidate only after explicit training opt-in and human review. Ordinary private chats are not training data by default.
5. **Prepare candidates:** `scripts/prepare-fresh-learning-candidates.mjs` validates consent, review status, provenance, IDs, size, and obvious credential leakage, then emits JSONL plus a hash manifest.
6. **Evaluate:** add reviewed failures to repeatable regression tests; evaluate baseline and candidate behavior on factuality, grounding, instruction-following, safety, and task completion.
7. **Train offline:** run the existing Fresh dataset/tokenizer/training pipeline against an authorized dataset. A prepared dataset is not a trained model.
8. **Promote only after gates:** verify checkpoint provenance, reproducibility, regression/safety evaluations, rollback readiness, and explicit promotion approval before serving new weights.

## What self-improvement can do now

- Learn operationally through retrieval, authorized durable memory, corrected knowledge, and regression tests.
- Build a reviewed training-candidate dataset and use the repository's existing tokenizer/training scripts.
- Generate measurable improvement proposals from failures and evaluation results.

## What it must not claim yet

- It must not say that a conversation changed model weights.
- It must not train on private chats without explicit opt-in and review.
- It must not self-promote untested checkpoints or rewrite safety/security policy.
- It must not say that live research happened unless a real research tool returned usable sources.
- It must not present the starter corpus or one-step smoke checkpoint as a production-quality trained foundation model.

## Current gaps

- The application needs a dependable, monitored research provider in its deployment environment; the existing API intentionally returns no evidence when retrieval is unavailable.
- The authenticated `POST /api/ai/feedback` endpoint handles ordinary ratings and versioned explicit-consent training corrections in one serverless function, records the consent ledger row, and creates a preference pair marked for human review. This consolidation also avoids adding another Vercel serverless function. It does not update model weights.
- The consent migration has been applied to the connected Fresh Web Lite Supabase project, and the table/RLS state was verified. New environments must still apply repository migrations. The Fresh AI UI asks for explicit confirmation before sending training consent; no client should send consent implicitly.
- The reviewed candidate preparer is a guarded offline stage, not an autonomous online training daemon.
- Fresh-native production model weights and a serving backend must be built, evaluated, and deployed separately.

## Evidence validation and quarantine (new offline stage)

Run the evidence gate with an exported JSONL candidate file:

```sh
npm run validate:fresh-learning-evidence -- --input candidates.jsonl --quarantine quarantine.jsonl --manifest quarantine-manifest.json
npm run test:fresh-learning-evidence
```

Each factual candidate must carry at least two HTTPS evidence records, excerpts, retrieval timestamps, and distinct hostnames. Deterministic candidates must carry a passing Fresh deterministic-kernel verification and test ID. The validator checks consent, existing review status, candidate shape, freshness, URL validity, sensitive credential patterns, and instruction-like content.

**Important limitation:** distinct hostnames do not prove independent ownership, source authority, or truth. No versioned trusted-source registry is currently configured. Therefore every accepted-shape candidate is still marked `quarantined`, with both `promotionAllowed` and `trainingAllowed` set to false. The tool never writes to Supabase, changes shared knowledge, starts training, or modifies model weights. Secret-bearing claims are excluded from the quarantine text output.

This is a safety and evidence-intake stage, not autonomous knowledge promotion. A later implementation must add a reviewed, versioned source-trust registry, claim-level contradiction handling, calibrated evidence policies, durable audit/version records, and rollback before any automatic promotion can be considered.

## Trusted-source registry foundation (v1)

The repository now contains a versioned, fail-closed registry contract at
`data/fresh-ai/trusted-source-registry.v1.json` and an evaluator in
`scripts/fresh-trusted-source-registry.mjs`. Registry entries must explicitly identify
a publisher host, authority tier, publisher-verification state, lifecycle status,
freshness window, and an independence group. Two hostnames owned by the same publisher
group count as one source, not two independent sources.

The evaluator checks registered publisher identity, authority threshold, HTTPS evidence,
retrieval freshness, independent publisher groups, and explicit support/contradiction
stances for a supplied claim key. Contradictions prevent eligibility. The registry is
intentionally empty at bootstrap: no publisher has been silently declared trusted.
The evaluator is a policy decision aid only; it does not write knowledge, alter retrieval,
train a model, or promote candidates. `promotionAllowed` remains false even when evidence
passes. Registry population requires a separately reviewed source-ownership and authority
assessment, and integration with durable provenance/version/rollback records remains a
later gate.

Run `npm run test:fresh-trusted-source-registry` to test empty-registry fail-closed
behavior, same-owner source grouping, stale evidence, unregistered publishers, and
contradiction detection.

## Immutable knowledge provenance and rollback ledger (v1)

`scripts/fresh-knowledge-version-ledger.mjs` provides an offline, append-only audit artifact
for candidate knowledge versions. It records a content SHA-256, candidate ID, trusted-registry
version ID, evidence URLs and retrieval timestamps, and a hash-linked event history. A later
rollback event references an earlier immutable version; it does not delete or rewrite prior
records. Tampered history fails closed. Credential-shaped content is rejected before recording.

Example (local review artifact only):

```sh
node scripts/fresh-knowledge-version-ledger.mjs --ledger ./artifacts/knowledge-ledger.jsonl --record ./candidate-version.json
node scripts/fresh-knowledge-version-ledger.mjs --ledger ./artifacts/knowledge-ledger.jsonl --rollback kv-<version-id> --reason "Evidence superseded"
npm run test:fresh-knowledge-version-ledger
```

This ledger is deliberately not connected to Supabase, runtime retrieval, or model training.
A recorded version remains `quarantined`; `servingEligible`, `trainingEligible`, and
`promotionAuthorized` remain false. A rollback event is an audit record only and does not
change production serving state. A future runtime integration requires a reviewed database
schema, authenticated owner authorization, transaction-safe promotion/rollback, audit
retention, and isolated migration/RLS tests.
