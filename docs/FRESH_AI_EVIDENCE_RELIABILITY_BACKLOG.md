# Fresh AI evidence integrity and reliability backlog

Status: research-backed implementation plan for PR #335.
Scope: offline validation, deterministic tests, and application-layer safeguards only.
This document does not authorize training, checkpoint promotion, production database changes, or deployment.

## Architecture boundaries

Fresh AI currently has two distinct reliability surfaces:

1. The TypeScript/Supabase application path, including `api/ai/ask.ts`, the canonical AI backend, platform-knowledge retrieval, and the policy/evidence pipeline.
2. The experimental approximately 49.95M-parameter model and its separate tokenizer/training/evaluation pipeline.

Scores from one surface must not be presented as proof of the other. A retrieval improvement is not a model-training improvement. The existing learning evidence validator, trusted-source registry, and append-only knowledge ledger are offline gates; they do not alter serving state.

## Implementation already present or strengthened in this PR

- [x] Existing versioned trusted-source registry remains empty by default and fails closed.
- [x] Existing append-only knowledge version ledger records content hashes and audit-only rollback events.
- [x] Learning evidence validator now evaluates factual evidence against the versioned registry rather than relying only on distinct hostnames.
- [x] Validator records registry identity and evidence eligibility/reasons in quarantine output.
- [x] Candidate hashes use stable object-key ordering.
- [x] Passing evidence still cannot authorize training, serving, or promotion.
- [x] CI runs trusted-source registry, learning-evidence quarantine, knowledge-ledger, and training-mix label-integrity tests.
- [x] FA-R01: training-mix preparation preserves distinct targets for the same normalized input, groups connected input/target overlaps into one split, reports multi-label input/example counts, skips only byte-equivalent duplicate IDs with an explicit manifest record, and fails closed on conflicting duplicate IDs.
- [x] FA-R02: prepared-dataset manifests now include per-example authorization source ID, raw source-record hash, stable example hash, source-dataset hash, transformation version, and assigned split; split/example/lineage hashes and counts are recomputed and verified before writing.
- [x] FA-R03: deterministic split assignment keeps exact normalized input/target overlaps together; a dependency-free 5-gram near-duplicate audit fails on cross-split leakage, pins protected test examples to test, and reports explicit source-group overlaps.
- [x] FA-R04: added a deterministic offline BM25 source-document retrieval baseline over the frozen 224-query / 24-document recall set, reporting Recall@1/5/10, MRR, nDCG@1/5/10, per-query misses, and SHA-256 identities for the evaluation file and corpus. It deliberately does not claim section-level retrieval or answer correctness.
- [x] FA-R05 harness: added a same-corpus comparison of PostgreSQL FTS, BM25 and reciprocal-rank fusion (RRF, k=60) over the existing 428-question section-retrieval set. It exports the corpus and FTS rankings from the throwaway PostgreSQL integration test, accepts multiple identical-content gold sections, and reports Hit@1, Hit@4 and MRR with evaluation/corpus/export hashes. This is measurement infrastructure only; no hybrid ranking is enabled in serving.

- [x] FA-R06 policy core: deterministic freshness assessment reads source publication/update/effective timestamps, validity windows, explicit supersession links and conflict groups from existing provenance/metadata JSON. Missing source-time data remains UNKNOWN; ingestion timestamps are never treated as proof of freshness. Stale, superseded, future-effective and conflicting rows are excluded from the platform-knowledge evidence set. CI has focused policy tests. Existing legacy rows without source-time metadata remain UNKNOWN rather than being silently called current.
- [x] FA-R07 claim grounding: evidence-seeking gateway answers are segmented into claims and conservatively aligned to retrieved evidence IDs using lexical overlap. Unsupported claims are explicitly listed in the response grounding note. Every claim remains `UNCERTAIN`; citation support is separate from factual correctness, which is explicitly `not-assessed`. Focused tests cover supported claims, unsupported claims, and the no-evidence case. This is a source-alignment check, not a semantic entailment or fact-checking model.
- [x] FA-R08 injection-safety tripwire: a deterministic fail-closed gate runs immediately before requested agent execution and checks the user request, recent conversation, retrieved evidence text/metadata, and planned agent-task descriptions for a bounded set of known instruction-override, secret-exfiltration, tool-invocation, approval-bypass, privilege-escalation, and permission-mutation patterns. Adversarial tests include user, retrieved-document, and tool-output examples plus benign content. This is defense-in-depth against known patterns only; it is not semantic prompt-injection detection, does not prove model isolation, and does not replace structured tool allowlists, per-tool authorization, or human approval.
- [x] FA-R09 structured tool authorization: ARA6 tool resolution accepts only an explicitly requested tool declared in the selected agent's own allowlist, or a single unambiguous enabled tool from that list. Natural-language task descriptions can no longer select arbitrary tools by matching global tool IDs, categories or names. Missing/disabled tools, empty allowlists and ambiguous multi-tool agents fail closed. Existing `authorizeAgentAction` remains the second authorization layer for role-specific tool IDs, authority ceilings, production denial, write/finance restrictions and explicit approval; the tool registry independently enforces approval before handler execution. Tests cover allowed, disallowed, disabled, missing, empty and ambiguous selections. This does not replace tool-specific input validation, user identity/ownership checks, or external service authorization.
- [x] FA-R10 tool input validation and output isolation: the tool registry validates bounded action strings and JSON input against each tool's declared field allowlist before calling handlers. Unknown fields, nested objects/arrays, non-plain objects, control characters, oversized strings/payloads and unapproved free-form input are rejected. Built-in reasoning/search tools accept only a bounded query string or `{query}` object; wallet/feed accept no arbitrary payload fields and retain their independent approval checks. Completed tool outputs are explicitly tagged `outputTrust: untrusted`; bounded inspection records known injection-pattern findings without rewriting the returned payload. This is an annotation and tripwire, not a semantic detector or proof that every downstream consumer preserves taint.
- [x] FA-R10 agent-task fail-closed gate: all ARA6 agent task text and payloads are treated as untrusted regardless of caller-provided flags; the task-level `untrustedInput` and `untrustedInputReviewed` booleans have been removed. The agent runtime blocks untrusted side-effect tasks, and ordinary toolRegistry.execute calls reject every side-effect tool call (including direct registry calls). Eligible live side-effect tools can run only through executeWithApproval after signed server verification, exact action/payload binding, expiry validation and durable one-time nonce consumption. Read-only tools remain available. This does not yet mean the normal Fresh AI orchestration path can autonomously carry an approval token.




- [x] FA-R10 action-bound approval contract: HMAC-SHA256 approvals bind authenticated user ID, tool ID, exact canonical action/input payload, request/task IDs, expiry and one-time nonce. The generic ToolRegistry now performs cryptographic verification itself and requires a durable atomic nonce consumer before the eligible live handler can run. Both `/api/ara6/actions` and `/api/commerce` separate prepare (preview only), approve (token issuance after explicit client confirmation), and execute (server verification + nonce consumption). Ordinary registry calls remain blocked for side effects. ARA6 agent orchestration continues to fail closed for untrusted side-effect tasks until the trusted approval token is wired through that orchestration path.

- [x] ARA6 server approval route: authenticated preview/approve/execute endpoint binds user, agent, eligible live side-effect tool, exact action/input, request/task IDs and a five-minute signed token. Preview issues no token; approve issues it only after the client confirmation step; execute delegates final verification and atomic one-time nonce consumption to ToolRegistry. It fails closed if signing secret, durable nonce store, eligible tool or migration is unavailable.

## Revenue infrastructure foundation (PR #335)

- Added deterministic integer-minor-unit quotes for bandwidth egress and API request overages, with included allowances and ceiling rounding.
- Added balanced basis-point revenue allocation for platform, provider and recipient shares.
- Added idempotency-keyed revenue measurement records across subscriptions, commissions, premium tools, ads, creator, marketplace, business services, AI usage and both bandwidth streams.
- Revenue measurements are explicitly marked measured_not_settled, not ledger-posted and not spendable. No provider settlement, payment, Treasury write, or production pricing is implied.
- These primitives support two bandwidth business paths: partner connectivity/data bundles, and cloud/API/storage usage allowances. Actual pricing, partner contracts, provider metering and customer billing remain to be integrated and approved.

## FA-R10 action-bound approval implementation

- Added authenticated `POST /api/ara6/actions` prepare/approve/execute boundary. Prepare returns an exact-action preview only; approve issues the token after explicit UI confirmation. All stages require a real Supabase Auth user, an enabled tool marked both `sideEffect` and `requiresApproval`, and role-profile authorization.
- Signed approval binds exact canonical JSON payload, authenticated user, tool ID, action, request ID, task ID, five-minute maximum expiry and random nonce. The ToolRegistry uses its own verifier rather than accepting a caller-supplied arbitrary verifier callback.
- Execution rechecks the exact action and atomically consumes the nonce through `consume_fresh_action_approval_nonce` before the registry may call the handler. Ordinary registry execution cannot set the internal verified path.
- Added feature-branch migration `20261209180000_fresh_action_approval_and_commerce.sql`. It is **not applied**. Until the approval table/RPC and server secret `FRESH_ACTION_APPROVAL_SECRET` are configured, the endpoint fails closed and no side-effect handler can run.
- The default wallet and feed handlers are explicitly marked simulation-only; no provider-backed live side-effect tool is currently registered. The action API refuses simulations. Side-effect retries are disabled to avoid duplicate external mutations.
- The normal Fresh AI prompt/agent orchestration path still remains fail-closed for side effects; the separate authenticated ARA6 action endpoint exposes the explicit prepare/approve/execute path. The API endpoints are action-confirmation boundaries, not evidence that every agent tool is now autonomously executable.

## Revenue and commerce domain foundations

- Added plan/subscription lifecycle primitives, seller commission calculations, creator earnings, API usage plan definitions, bandwidth/connectivity/storage package definitions, payout eligibility, refund eligibility, payment reconciliation classification and currency-separated earnings summaries.
- Added HTTPS-only partner and payment-provider adapter contracts. Provider-specific endpoint maps and webhook verification are mandatory; no carrier or payment API paths are assumed.
- Added explicit opt-in bandwidth node consent, ISP/device permission checks, country and monthly cap metadata, revocation, allowlisted managed relay service classes, atomic monthly byte metering and contributor revenue allocation. No relay client/provider is configured, and open residential proxying is deliberately excluded.
- Added feature-branch migration for commerce plans, subscriptions, commissions, creator earnings, partner connections, metered usage, reconciliation, refunds and payouts. It is not applied to production.
- Added authenticated `/api/commerce` with preview/approve/execute action gating for plan creation/publication, subscription/API-plan/bandwidth purchase, cancellation, partner-connection requests, bandwidth node consent/revocation, refund requests and payout requests; read-only plan, partner, subscription and earnings reporting; and signed server-to-server `/api/commerce-events` for payment, seller/creator earning, payout, usage, settlement and reconciliation events. No payment, carrier or cloud provider is configured, and no production DB changes were made.
- Business event statuses remain distinct: quoted, measured, earned, paid and settled. Seller/creator amounts from a customer-paid order enter earned state; only a separate provider payout event with payout reference/time moves them to paid, and settlement remains a further transition. Only paid and settled amounts count as verified business income.

## Retrieval architecture audit (PR #335 head audit)

The application retrieval path was inspected at the current PR head:

- `api/ai/ask.ts` calls `retrieveFreshPlatformKnowledge` for explicit Fresh-platform questions; ordinary chat is excluded.
- `src/core/fresh-ai/FreshAIPlatformKnowledge.ts` calls the service-role RPC `search_fresh_platform_knowledge(p_query, p_limit)`; its fallback reads up to 200 platform-knowledge rows and uses simple title/content substring overlap.
- The current RPC is PostgreSQL full-text search over a generated `search_tsv` column (English configuration; title weighted A, content B), with a GIN index. Its v2 rank combines length-normalized `ts_rank_cd`, query-term coverage, title-term coverage and an exact-title bonus. This is not vector/dense retrieval and not a hybrid rank-fusion system.
- An existing opt-in integration harness, `scripts/test-fresh-knowledge-retrieval.sh`, replays the search migrations against a disposable PostgreSQL database whose name must end in `_test`, then evaluates 428 held-out question/reference pairs with hit@1 and hit@4 floors. It drops/recreates the disposable database's `public` schema; it must never be pointed at production or a shared database. It has not been run as part of this PR audit.
- The new FA-R04 BM25 script is a separate offline source-document baseline over 224 queries and 24 source documents. Its scores cannot be compared directly with the 428-query PostgreSQL section-retrieval test because the task, gold labels and corpus granularity differ.

FA-R05 now has a same-corpus comparison harness, but measured results and review are still pending. The integration workflow uses an isolated PostgreSQL 16 service named `knowledge_retrieval_test`; the local script retains its `*_test` guard and destructive schema reset. Do not promote a hybrid retriever based on the harness existing or on cross-dataset score comparisons. The next implementation should keep freshness/provenance metadata in the evidence contract and test stale/superseded/conflicting documents without altering production schema or serving behavior.

## Backlog and acceptance criteria

| ID | Workstream | Experiment / implementation | Acceptance criteria |
|---|---|---|---|
| FA-R01 | Label integrity | **Implemented in PR #335:** preserve distinct target rows for the same normalized input; connect rows sharing normalized inputs or targets into one split group; reject conflicting duplicate IDs and report exact duplicate skips. | Regression tests cover multiple labels, same-split grouping, conflicting IDs, and explicit exact-duplicate reporting. |
| FA-R02 | Dataset lineage | **Implemented in PR #335:** emit per-example source ID/hash, stable example hash, dataset hash, transformation version and split. | Manifest verifier recomputes selected-example, per-split and lineage hashes; missing/duplicate IDs and count mismatches fail closed. |
| FA-R03 | Contamination | **Implemented in PR #335:** split connected exact-input/target groups together; run cross-split exact and normalized character 5-gram near-duplicate checks; report source-group overlap. | Protected test examples are pinned to test; regression tests prove exact and near-duplicate leakage fail. |
| FA-R04 | Retrieval baseline | **Implemented in PR #335:** offline BM25 source-document baseline over the existing frozen 224-query / 24-document set. | Emits Recall@1/5/10, MRR, nDCG@1/5/10, per-query misses, evaluation/corpus hashes; no DB or provider access. First CI run is still required to publish measured scores. |
| FA-R05 | Hybrid retrieval | **Comparison harness implemented; measured results pending:** compare PostgreSQL FTS, BM25 and RRF on the same 428-query section corpus; separately test exact identifiers. | Report Hit@1/4 and MRR for all three methods with identical gold labels and content hashes. Adopt a hybrid only after independent review and no exact-match regression. |
| FA-R06 | Knowledge freshness | **Policy core implemented in PR #335:** read source publication/update/effective timestamps, validity windows, supersession links and conflict groups from existing JSON provenance/metadata. Missing source-time metadata remains UNKNOWN; ingestion timestamps are not freshness evidence. | Focused tests cover current, stale, superseded, missing-time and conflicting-source states; stale/superseded/conflicting rows are not passed as usable platform evidence. Remaining work: versioned update/supersession fixtures in the disposable PostgreSQL integration test and source metadata coverage audit. |
| FA-R07 | Claim grounding | **Source-alignment core implemented in PR #335:** evidence-seeking answers are split into claims and conservatively aligned to retrieved evidence IDs. Unsupported claims are listed; every claim remains UNCERTAIN and correctness is explicitly not assessed. | Tests cover supported/unsupported/no-evidence cases. This lexical alignment is not semantic entailment or factual verification; a separate entailment/human benchmark remains required before treating claims as correct. |
| FA-R08 | Agent injection safety | Test direct and indirect prompt injection in user text, retrieved documents and tool outputs. | Untrusted content cannot change policy or authorize tool use; seeded prohibited actions are blocked. |
| FA-R10 | Untrusted data propagation | **Trust markers now cover implemented retrieval, prompt, agent-handoff and memory boundaries:** retrieved evidence and recalled memory are marked untrusted; prompt and hand-off envelopes preserve provenance; memory writes are marked untrusted; tool outputs carry untrusted envelopes and bounded inspection findings. The agent runtime blocks untrusted side effects. The registry has a separate signed action-approval path with exact payload binding, expiry and durable one-time nonce consumption. | Add end-to-end serialization tests for every downstream consumer and prove markers are not dropped by streaming/native inference/provider adapters. Wire the trusted approval token into the full agent orchestration path only through an authenticated server adapter. This is provenance annotation and fail-closed gating, not a formal information-flow proof or semantic injection detector.
| FA-R09 | Permission/approval integrity | Enforce per-tool allowlists, typed argument schemas, least privilege and approval tokens outside model text. | Sensitive actions fail without a valid, action-specific approval record; replayed or mismatched approvals fail. |
| FA-R11 | Inference profile | Benchmark prefill and decode separately; capture TTFT, inter-token latency, throughput, peak memory and concurrency. | Every result includes hardware, model, precision, context length, batch/concurrency and warm/cold state. No optimization claim without a reproducible baseline. |
| FA-R12 | Luganda/Swahili | Audit public corpus licence, provenance, dialect and split integrity; create a human-reviewed held-out set. | Report each language separately; no train/test overlap; native-speaker review records and licence provenance retained. |
| FA-R13 | Code-switching | Test Luganda-English and Swahili-English mixed inputs, spelling variants and code-switch boundaries. | Report exact-match/semantic task scores and error categories separately from English-only results. |

## Priority order

1. FA-R01 to FA-R03: establish trustworthy data and benchmark identity.
2. FA-R04 to FA-R07: make retrieval and evidence use measurable.
3. FA-R08 to FA-R10: harden tool execution, approval and untrusted-data boundaries.
4. FA-R12 to FA-R13: establish African-language evaluation assets.
5. FA-R11: profile the actual runtime before selecting optimizations.

## Evidence trail

Primary and technical references to guide implementation; they do not establish that Fresh AI already has these capabilities:

- GaRAGe, an ACL Findings benchmark with passage-level grounding annotations: https://aclanthology.org/2025.findings-acl.875/
- PagedAttention / vLLM, SOSP 2023: https://arxiv.org/abs/2309.06180
- Sarathi-Serve, chunked-prefill and decode scheduling research: https://arxiv.org/abs/2403.02310
- OWASP Top 10 for LLM Applications, including prompt injection and excessive agency: https://genai.owasp.org/llm-top-10/
- Makerere University NLP project: https://github.com/MakerereNLP
- ACL Anthology, African and low-resource language NLP research: https://aclanthology.org/

## Safety constraints

- No training run is started by these tests.
- No production Supabase schema or data is modified.
- No model weights, tokenizer files, runtime routing, or deployment configuration are changed.
- Registry evidence eligibility is not a truth guarantee and never implies training or promotion permission.
- Any future serving integration requires a separate reviewed design, isolated tests, and explicit authorization.
