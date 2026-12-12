import assert from "node:assert/strict";
import { toolRegistry } from "../src/core/ara6/toolRegistry.ts";
import { issueFreshActionApproval, verifyAndConsumeFreshActionApproval } from "../src/core/ara6/freshActionApproval.mjs";
const secret = "test-only-secret-with-more-than-32-bytes";
const expected = { userId: "user-1", toolId: "wallet", action: "create-payment", input: { amountMinor: 2500, currency: "UGX" }, requestId: "req-1", taskId: "task-1" };
const approval = await issueFreshActionApproval({ secret, ...expected, nonce: "nonce-0000000000000000000000000001", now: 1_000_000 });
const used = new Set();
let consumedRecord;
const consumeNonce = async (record) => { consumedRecord = record; if (used.has(record.nonceHash)) return false; used.add(record.nonceHash); return true; };
const accepted = await verifyAndConsumeFreshActionApproval({ secret, approval, expected, now: 1_001_000, consumeNonce });
assert.equal(accepted.allowed, true);
assert.equal(consumedRecord.userId, expected.userId);
assert.equal(consumedRecord.toolId, expected.toolId);
assert.equal(consumedRecord.action, expected.action);
assert.equal(consumedRecord.payloadDigest, approval.payloadDigest);
assert.equal(consumedRecord.requestId, expected.requestId);
assert.equal(consumedRecord.taskId, expected.taskId);
assert.equal((await verifyAndConsumeFreshActionApproval({ secret, approval, expected, now: 1_001_000, consumeNonce })).allowed, false);
const altered = { ...approval, input: { amountMinor: 2501, currency: "UGX" } };
assert.equal((await verifyAndConsumeFreshActionApproval({ secret, approval: altered, expected, now: 1_001_000, consumeNonce })).allowed, false);
assert.equal((await verifyAndConsumeFreshActionApproval({ secret, approval, expected: { ...expected, action: "delete-account" }, now: 1_001_000, consumeNonce: async () => true })).allowed, false);
for (const [field, value] of [
  ["userId", "other-user"], ["toolId", "other-tool"],
  ["requestId", "other-request"], ["taskId", "other-task"],
]) {
  let consumed = false;
  const result = await verifyAndConsumeFreshActionApproval({
    secret, approval, expected: { ...expected, [field]: value }, now: 1_001_000,
    consumeNonce: async () => { consumed = true; return true; },
  });
  assert.equal(result.allowed, false, field + " mismatch must be rejected");
  assert.equal(consumed, false, field + " mismatch must not consume a nonce");
}
assert.equal((await verifyAndConsumeFreshActionApproval({ secret, approval, expected, now: 1_400_000, consumeNonce: async () => true })).allowed, false);
assert.equal((await verifyAndConsumeFreshActionApproval({ secret, approval, expected, now: 1_001_000 })).allowed, false);

let sideEffectCount = 0;
let operationReserved = false;
let operationResolved = false;
toolRegistry.register({
  id: "test-action-bound-side-effect",
  name: "Test side effect",
  category: "finance",
  description: "Test-only side effect",
  version: "1",
  enabled: true,
  executionMode: "live",
  policy: { sideEffect: true, requiresApproval: true, maxRetries: 0 },
  inputPolicy: { allowedInputKeys: ["amountMinor", "currency"], maxBytes: 1024 },
  handler: async (input) => { assert.equal(operationReserved, true, "durable operation intent must be reserved before the handler"); sideEffectCount += 1; return { accepted: true, amountMinor: input.input.amountMinor }; },
});
const toolExpected = { userId: "user-1", toolId: "test-action-bound-side-effect", action: "transfer", input: { amountMinor: 500, currency: "UGX" }, requestId: "req-tool-1", taskId: "task-tool-1" };
const toolApproval = await issueFreshActionApproval({ secret, ...toolExpected, nonce: "tool-nonce-000000000000000000001" });
const executionContext = {
  agentId: "test", userId: toolExpected.userId, requestId: toolExpected.requestId,
  taskId: toolExpected.taskId, approved: true, idempotencyKey: "idempotency-test-0001",
};
const unapprovedExecution = await toolRegistry.execute(
  toolExpected.toolId,
  { action: toolExpected.action, input: toolExpected.input },
  { ...executionContext, approved: true },
);
assert.equal(unapprovedExecution.status, "rejected", "a model-visible tool call cannot bypass the signed approval route");
assert.equal(sideEffectCount, 0, "unapproved execution must not invoke the side-effect handler");

const toolUsed = new Set();
const consumeToolNonce = async ({ nonceHash }) => { if (toolUsed.has(nonceHash)) return false; toolUsed.add(nonceHash); return true; };

const missingHumanGate = await toolRegistry.executeWithApproval(
  toolExpected.toolId,
  { action: toolExpected.action, input: toolExpected.input },
  { ...executionContext, approved: false },
  toolApproval,
  { secret, consumeNonce: async () => { throw new Error("nonce must not be consumed"); } },
);
assert.equal(missingHumanGate.status, "rejected", "signed tokens cannot be used without the trusted approval context");
assert.equal(sideEffectCount, 0);

const approvalStore = {
  secret,
  consumeNonce: consumeToolNonce,
  recordAuthorized: async () => true,
  reserveOperationIntent: async (record) => { assert.equal(record.payloadDigest, toolApproval.payloadDigest); operationReserved = true; return true; },
  resolveOperationIntent: async (record) => { assert.equal(operationReserved, true); assert.equal(record.result.status, "completed"); operationResolved = true; return true; },
  recordResult: async () => true,
};
const executed = await toolRegistry.executeWithApproval(
  toolExpected.toolId,
  { action: toolExpected.action, input: toolExpected.input },
  executionContext,
  toolApproval,
  approvalStore,
);
assert.equal(executed.status, "completed");
assert.equal(sideEffectCount, 1);
assert.equal(operationReserved, true);
assert.equal(operationResolved, true);
assert.equal(executed.untrustedOutput?.trust, "untrusted");
const replayed = await toolRegistry.executeWithApproval(
  toolExpected.toolId, { action: toolExpected.action, input: toolExpected.input },
  executionContext, toolApproval, approvalStore,
);
assert.equal(replayed.status, "rejected");
assert.equal(sideEffectCount, 1, "replayed approval must not invoke the handler");
const mismatched = await toolRegistry.executeWithApproval(
  toolExpected.toolId, { action: "transfer", input: { amountMinor: 501, currency: "UGX" } },
  executionContext, toolApproval, approvalStore,
);
assert.equal(mismatched.status, "rejected");
assert.equal(sideEffectCount, 1, "payload mismatch must not invoke the handler");
const noReceiptApproval = await issueFreshActionApproval({
  secret, ...toolExpected, requestId: "req-no-receipt", taskId: "task-no-receipt",
  nonce: "tool-nonce-no-receipt-0000000000001",
});
const noReceipt = await toolRegistry.executeWithApproval(
  toolExpected.toolId,
  { action: toolExpected.action, input: toolExpected.input },
  { ...executionContext, requestId: "req-no-receipt", taskId: "task-no-receipt", idempotencyKey: "idempotency-no-receipt" },
  noReceiptApproval,
  { secret, consumeNonce: async () => true },
);
assert.equal(noReceipt.status, "rejected", "approved side effects require both durable receipt writers");
assert.equal(sideEffectCount, 1, "missing receipt writers must not invoke the handler");
const missingStore = await toolRegistry.executeWithApproval(
  toolExpected.toolId, { action: toolExpected.action, input: toolExpected.input },
  executionContext, toolApproval, { secret },
);
assert.equal(missingStore.status, "rejected");
assert.equal(sideEffectCount, 1);

let ambiguousHandlerCalls = 0;
let ambiguousReserved = false;
let ambiguousResolved;
toolRegistry.register({
  id: "test-ambiguous-side-effect",
  name: "Ambiguous side effect",
  category: "finance",
  description: "Test-only ambiguous provider failure",
  version: "1",
  enabled: true,
  executionMode: "live",
  policy: { sideEffect: true, requiresApproval: true, maxRetries: 0 },
  inputPolicy: { allowedInputKeys: ["reference"], maxBytes: 1024 },
  handler: async () => {
    ambiguousHandlerCalls += 1;
    throw new Error("connection reset after provider accepted request");
  },
});
const ambiguousExpected = {
  userId: "user-1", toolId: "test-ambiguous-side-effect", action: "submit-payment",
  input: { reference: "payment-123" }, requestId: "req-ambiguous", taskId: "task-ambiguous",
};
const ambiguousApproval = await issueFreshActionApproval({
  secret, ...ambiguousExpected, nonce: "ambiguous-nonce-0000000000000000001",
});
const ambiguousStore = {
  secret,
  consumeNonce: async () => true,
  recordAuthorized: async () => true,
  reserveOperationIntent: async () => { ambiguousReserved = true; return true; },
  resolveOperationIntent: async ({ result }) => { ambiguousResolved = result.status; return true; },
  recordResult: async () => true,
};
const ambiguousResult = await toolRegistry.executeWithApproval(
  ambiguousExpected.toolId,
  { action: ambiguousExpected.action, input: ambiguousExpected.input },
  { ...executionContext, requestId: ambiguousExpected.requestId, taskId: ambiguousExpected.taskId, idempotencyKey: "ambiguous-key" },
  ambiguousApproval,
  ambiguousStore,
);
assert.equal(ambiguousReserved, true);
assert.equal(ambiguousHandlerCalls, 1);
assert.equal(ambiguousResult.status, "reconciliation-required", "an unclassified provider exception must remain ambiguous");
assert.equal(ambiguousResolved, "reconciliation-required");
assert.equal(ambiguousResult.retryable, false);
assert.ok(ambiguousResult.evidence?.some((item) => item.id === "provider-reconciliation-required"));
console.log("Fresh action-bound approval contract and tool execution tests: PASS");