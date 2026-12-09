import assert from "node:assert/strict";
import { toolRegistry } from "../src/core/ara6/toolRegistry.ts";
import { issueFreshActionApproval } from "../src/core/ara6/freshActionApproval.mjs";
import { createFreshActionExecutionReceiptEvent } from "../src/core/ara6/freshActionExecutionReceipt.mjs";

const event = createFreshActionExecutionReceiptEvent({
  status: "completed",
  durationMs: 42,
  output: {
    provider: "test-provider",
    providerReference: "pay_ref_123",
    status: "settled",
    amountMinor: 2500,
    currency: "UGX",
    secret: "must-not-be-recorded",
    customerEmail: "private@example.test",
  },
});
assert.match(event.outputDigest, /^[a-f0-9]{64}$/);
assert.equal(event.outcome, "completed");
assert.equal(event.summary.executionStatus, "completed");
assert.equal(event.providerReference, "pay_ref_123");
assert.equal(event.summary.amountMinor, 2500);
assert.equal(event.summary.currency, "UGX");
assert.equal(event.summary.providerStatus, "settled");
assert.equal("secret" in event.summary, false);
assert.equal("customerEmail" in event.summary, false);
assert.equal(JSON.stringify(event.summary).includes("private@example.test"), false);

const secret = "receipt-test-secret-with-more-than-32-bytes";
const toolId = "test-action-receipt-side-effect";
let handlerCalls = 0;
const order = [];
toolRegistry.register({
  id: toolId, name: "Receipt test", category: "test", description: "Synthetic receipt test",
  version: "1", enabled: true, executionMode: "live",
  policy: { sideEffect: true, requiresApproval: true, maxRetries: 0 },
  inputPolicy: { allowedInputKeys: ["amountMinor"], maxBytes: 1024 },
  handler: async input => {
    order.push("handler");
    handlerCalls += 1;
    return { amountMinor: input.input.amountMinor, providerReference: "receipt-ref-1" };
  },
});
const expected = {
  userId: "receipt-user", toolId, action: "create-charge",
  input: { amountMinor: 2500 }, requestId: "receipt-request-1", taskId: "receipt-task-1",
};
const approval = issueFreshActionApproval({
  secret, ...expected, nonce: "receipt-nonce-00000000000000000001",
});
const context = {
  agentId: "receipt-test", userId: expected.userId, requestId: expected.requestId,
  taskId: expected.taskId, approved: true, idempotencyKey: "receipt-idempotency-1",
};
const receiptStore = {
  secret,
  consumeNonce: async () => true,
  recordAuthorized: async record => {
    order.push("authorized");
    assert.equal(record.userId, expected.userId);
    assert.equal(record.toolId, toolId);
    assert.equal(record.action, expected.action);
    assert.match(record.payloadDigest, /^[a-f0-9]{64}$/);
    assert.match(record.nonceHash, /^[a-f0-9]{64}$/);
    return true;
  },
  recordResult: async record => {
    order.push("completed");
    assert.equal(record.result.status, "completed");
    return true;
  },
};
const result = await toolRegistry.executeWithApproval(
  toolId, { action: expected.action, input: expected.input }, context, approval, receiptStore,
);
assert.equal(result.status, "completed");
assert.equal(result.evidence?.some(item => item.id === "execution-receipt-authorization-recorded"), true);
assert.equal(result.evidence?.some(item => item.id === "execution-receipt-completion-recorded"), true);
assert.equal(handlerCalls, 1);
assert.deepEqual(order, ["authorized", "handler", "completed"]);

const blockedExpected = { ...expected, requestId: "receipt-request-2", taskId: "receipt-task-2" };
const blockedApproval = issueFreshActionApproval({
  secret, ...blockedExpected, nonce: "receipt-nonce-00000000000000000002",
});
const blocked = await toolRegistry.executeWithApproval(
  toolId, { action: blockedExpected.action, input: blockedExpected.input },
  { ...context, requestId: blockedExpected.requestId, taskId: blockedExpected.taskId, idempotencyKey: "receipt-idempotency-2" },
  blockedApproval,
  { ...receiptStore, recordAuthorized: async () => false },
);
assert.equal(blocked.status, "rejected");
assert.equal(handlerCalls, 1, "handler must not run if the authorization receipt cannot be persisted");

const missingCompletion = await toolRegistry.executeWithApproval(
  toolId, { action: expected.action, input: expected.input },
  { ...context, requestId: "receipt-request-3", taskId: "receipt-task-3", idempotencyKey: "receipt-idempotency-3" },
  issueFreshActionApproval({ secret, ...expected, requestId: "receipt-request-3", taskId: "receipt-task-3", nonce: "receipt-nonce-00000000000000000003" }),
  { ...receiptStore, recordResult: async () => false },
);
assert.equal(missingCompletion.status, "completed");
assert.ok(missingCompletion.evidence?.some(item => item.id === "execution-receipt-authorization-recorded"));
assert.ok(missingCompletion.evidence?.some(item => item.id === "execution-receipt-completion-unrecorded"));
assert.equal(missingCompletion.evidence?.some(item => item.id === "execution-receipt-completion-recorded"), false);
toolRegistry.unregister(toolId);
console.log("Fresh action execution receipt and pre-side-effect audit gate tests: PASS");
