# Fresh AI deterministic and autonomous architecture adoption

## Purpose
Adopt the three Fresh Tech architecture specifications as an incremental, evidence-gated implementation programme inside the existing Fresh AI runtime. This is an adoption record, not a claim that every capability is already complete.

## Existing foundations confirmed on the current main branch
- `/api/ai/ask` routes through `FreshAIIntelligenceGateway`; provider-independent Fresh reasoning and native inference boundaries already exist.
- `FreshAIArchitecture` defines truth states, evidence, pipeline stages, and governed execution policy.
- `FRESH_AI_READINESS_AUDIT.md` explicitly distinguishes code foundations from production-ready capabilities.
- `FRESH_AI_LEARNING_LOOP.md` requires explicit training consent and owner review before global knowledge promotion.
- `FRESH_AI_CONTINUOUS_LEARNING_LOOP.md` keeps offline training, evaluation, and checkpoint promotion behind provenance and approval gates.
- The current model checkpoint remains `training-required`; deterministic software capabilities must not be presented as proof that the foundation model is trained.

## Adoption principles
1. **Kernel before retrieval:** resolve supported deterministic computations before external research or language-model inference.
2. **Exactness with bounded scope:** arithmetic uses a parsed AST and exact rational arithmetic; unsupported syntax falls through rather than being guessed.
3. **Evidence labels stay precise:** deterministic arithmetic is `VERIFIED_COMPUTATION`; lexical lookup is `VERIFIED_LEXICAL`; neither label is used for unsourced external facts.
4. **Autonomy is risk-tiered:** reads, calculations, drafts, local reversible edits, and validation can run automatically. Publishing, messaging, financial transfers, permission changes, destructive operations, global knowledge promotion, and model/checkpoint promotion require explicit intent or a pre-authorized policy, plus audit and rollback where applicable.
5. **Learning is not silent model training:** personal preferences remain private and scoped; global knowledge promotion retains consent, safety screening, evidence and review; training candidates remain offline and opt-in.
6. **No unsafe execution:** never use `eval`, `Function`, or dynamic code execution to evaluate user-supplied mathematical expressions.
7. **Capability claims require runtime proof:** a module, route, test, or registry entry alone does not establish production readiness.

## Implementation sequence
### Phase 1 — deterministic kernel
- Add safe arithmetic parsing/evaluation with exact rational results.
- Intercept supported arithmetic at the Fresh AI request boundary before retrieval.
- Add regression tests for precedence, parentheses, decimal exactness, fractions, powers, modulo, malformed input and division by zero.

### Phase 2 — native context and language
- Inject trusted server clock and explicit timezone context.
- Add bounded English number normalization and structured word-problem parsing.
- Add an offline lexical index only after licensing, size, versioning and provenance are documented.
- Add deterministic grammar checks as suggestions; never silently rewrite user-authored content.

### Phase 3 — TRUEMODE evidence resolution
- Preserve Tier 1 kernel/system state, Tier 2 authoritative sources and Tier 3 general sources as distinct evidence classes.
- Reconcile only genuinely comparable facts; preserve unresolved contradictions and source attribution.
- Never treat majority vote or source count alone as proof.

### Phase 4 — governed autonomy
- Automate low-risk, reversible work under the existing permission model.
- Keep external/destructive actions gated by explicit intent or pre-authorized workflow policy.
- Preserve feedback consent, personal-vault scoping, global review, audit logs and rollback.
- Do not automatically promote unverified corrections or self-modify security policy.

### Phase 5 — memory and action readiness
- Fix E2EE hydration only against the existing client encryption contract; do not fabricate decryption or render pending ciphertext as plaintext.
- Enable Create/Build/Act controls only where real typed tool boundaries, permissions, tests, audit and failure handling exist.

## Non-goals and exclusions
- This programme does not remove the existing Fresh model training pipeline.
- It does not claim that deterministic rules replace broad open-ended language understanding.
- It does not apply production database migrations, alter production data, or deploy automatically.
- It does not weaken user consent, privacy, administrator review, or high-impact action controls.

## Completion evidence
Each phase must have focused tests and a runtime integration test. Production status changes only after configured end-to-end verification, observable results, and truthful degraded behavior are demonstrated.
