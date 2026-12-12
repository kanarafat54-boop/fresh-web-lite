# Fresh AI action execution receipts

Status: implementation added to PR #335; feature-branch migration only. No production database migration, deployment or merge was performed.

## Purpose

The action-bound approval gate proves that an authenticated user approved a specific tool, action, payload digest, request and task, and that its one-time nonce was consumed. That approval alone does not prove what the handler subsequently did. The receipt ledger adds separate execution evidence.

## Event lifecycle

1. The registry verifies the signed approval and atomically consumes its durable nonce.
2. Before invoking the side-effect handler, the registry requires the server to append an `authorized` receipt. If this write fails, the handler is not invoked.
3. After the handler returns a structured result, the registry asks the server to append a `completed` receipt linked to the same user, request, task, tool, action, payload digest and nonce hash.
4. If the completion event cannot be recorded, the authorization event remains and the API result carries an explicit audit warning. The caller must reconcile the provider effect before retrying.

## Data minimization

The ledger stores the output digest, a bounded allowlisted summary, selected provider reference and outcome. It does not store the raw input payload, raw output, arbitrary error strings, credentials, or full customer records. The summary helper records only selected operational identifiers and numeric/currency fields.

## Database boundary

The feature migration creates a table with RLS enabled and no direct grants, plus a service-role-only append function. A trigger rejects UPDATE and DELETE. The append function checks that a completion event has a matching prior authorization event and enforces one event of each type per request/task.

This is application-level append-only evidence, not a cryptographic hash chain or external timestamp authority. A database owner or privileged migration operator can still alter database objects or bypass ordinary application controls. Stronger tamper evidence would require separately controlled export/anchoring and key management.

## Trust-provenance handoff correction

Agent handoff envelopes expose upstream source text as bounded `excerpt` fields. A downstream agent boundary must accept both `text` and `excerpt`; otherwise a second handoff can silently replace inherited source excerpts with empty strings. The feature branch now preserves that representation in the shared envelope helper and agent runtime, with a regression assertion in the trust-propagation test. This preserves provenance markers and excerpts; it does not make the underlying content trustworthy or neutralize instructions embedded in it.

## Timeout and crash ambiguity

A timeout or cancellation after a live side-effect handler has started is not proof that the provider rejected the operation. The handler may ignore cancellation or the network response may be lost after the provider commits. The registry now returns `reconciliation-required` for this case, marks the result non-retryable, records an explicit safety warning in the completion receipt, and directs callers to reconcile provider-authoritative state before retrying. This is a fail-closed classification, not automatic provider reconciliation: an operation without a provider reference may require lookup by the provider idempotency key or operator review. The durable operation-intent gate now blocks reuse of the same server idempotency key, including after a process restart, but it does not create a global lock across separately approved previews and does not yet provide a provider-specific reconciliation worker.

## Durable operation-intent foundation

The next feature migration adds a durable operation-intent record keyed by authenticated user, tool, action and a server-supplied hash of the stable idempotency key. The reservation RPC is atomic: only the first reservation returns success, so a repeated request using the same key cannot create a second intent. The stored record binds the operation to its request/task and exact payload digest.

Intent states are deliberately conservative: `started`, `reconciliation-required`, `completed`, and `failed-confirmed-no-effect`. A failed/no-effect terminal state is accepted only with an explicit authoritative-confirmation flag. Resolution is limited to unresolved states; completed records require an output digest. The table has RLS enabled, no direct grants, and service-role-only RPCs.

**Current boundary:** the migration and API/ToolRegistry integration together form an active durable reservation gate. The action endpoint and ToolRegistry call the reservation RPC after consuming the one-time approval and recording authorization, but before invoking the provider handler. If reservation fails or the key already exists, execution is blocked. After the handler returns, the API resolves the intent to `completed` (handler returned successfully, not provider-settlement proof) or `reconciliation-required` (any non-completed result). The API derives the key from the exact request/task/tool tuple, so a fresh, separately approved preview is a distinct operation. Provider-specific read-only reconciliation adapters and operator recovery workflows are still not implemented. Do not treat the intent gate as proof that distinct previews represent the same real-world business operation.

## Validation still required

- Run the dedicated receipt test, operation-intent contract test, action approval tests, route contract tests, typecheck and build in CI.
- Apply the migration only through the normal reviewed database migration process after approval.
- Exercise a provider sandbox and reconcile receipt references against provider-side transaction state.
- Test crash windows, timeout ambiguity, duplicate provider callbacks, and a completion-write outage.
- Confirm retention, privacy and operator access requirements before production use.

A handler returning `completed` is not equivalent to a provider-confirmed payment, settlement or refund. Those states must remain distinct and be reconciled against the provider's authoritative reference.
