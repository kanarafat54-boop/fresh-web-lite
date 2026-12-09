import assert from "node:assert/strict";
import { toolRegistry } from "../src/core/ara6/toolRegistry.ts";
import { issueFreshActionApproval, verifyAndConsumeFreshActionApproval } from "../src/core/ara6/freshActionApproval.mjs";
const secret = "test-only-secret-with-more-than-32-bytes";
const expected = { userId: "user-1", toolId: "wallet", action: "create-payment", input: { amountMinor: 2500, currency: "UGX" }, requestId: "req-1", taskId: "task-1" };
const approval = issueFreshActionApproval({ secret, ...expected, nonce: "nonce-0000000000000000000000000001", now: 1_000_000 });
const used = new Set();
const consumeNonce = async ({ nonceHash }) => { if (used.has(nonceHash)) return false; used.add(nonceHash); return true; };
const accepted = await verifyAndConsumeFreshActionApproval({ secret, approval, expected, now: 1_001_000, consumeNonce });
assert.equal(accepted.allowed, true);
assert.equal((await verifyAndConsumeFreshActionApproval({ secret, approval, expected, now: 1_001_000, consumeNonce })).allowed, false);
const altered = { ...approval, input: { amountMinor: 2501, currency: "UGX" } };
assert.equal((await verifyAndConsumeFreshActionApproval({ secret, approval: altered, expected, now: 1_001_000, consumeNonce })).allowed, false);
assert.equal((await verifyAndConsumeFreshActionApproval({ secret, approval, expected: { ...expected, action: "delete-account" }, now: 1_001_000, consumeNonce: async () => true })).allowed, false);
assert.equal((await verifyAndConsumeFreshActionApproval({ secret, approval, expected, now: 1_400_000, consumeNonce: async () => true })).allowed, false);
assert.equal((await verifyAndConsumeFreshActionApproval({ secret, approval, expected, now: 1_001_000 })).allowed, false);

let sideEffectCount = 0;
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
  handler: async (input) => { sideEffectCount += 1; return { accepted: true, amountMinor: input.input.amountMinor }; },
});
const toolExpected = { userId: "user-1", toolId: "test-action-bound-side-effect", action: "transfer", input: { amountMinor: 500, currency: "UGX" }, requestId: "req-tool-1", taskId: "task-tool-1" };
const toolApproval = issueFreshActionApproval({ secret, ...toolExpected, nonce: "tool-nonce-000000000000000000001" });
const toolUsed = new Set();
const executionArgs = {
  toolId: toolExpected.toolId,
  input: { action: toolExpected.action, input: toolExpected.input },
  context: { agentId: "test", userId: toolExpected.userId, requestId: toolExpected.requestId, taskId: toolExpected.taskId, approved: true },
  token: toolApproval,
  verify: async ({ token, expected }) => verifyAndConsumeFreshActionApproval({ secret, approval: token, expected, consumeNonce: async ({ nonceHash }) => { if (toolUsed.has(nonceHash)) return false; toolUsed.add(nonceHash); return true; } }),
};
const executed = await toolRegistry.executeWithApproval(executionArgs.toolId, executionArgs.input, executionArgs.context, executionArgs.token, executionArgs.verify);
assert.equal(executed.status, "completed");
assert.equal(sideEffectCount, 1);
const replayed = await toolRegistry.executeWithApproval(executionArgs.toolId, executionArgs.input, executionArgs.context, executionArgs.token, executionArgs.approval);
assert.equal(replayed.status, "rejected");
assert.equal(sideEffectCount, 1, "replayed approval must not invoke the handler");
const mismatched = await toolRegistry.executeWithApproval(executionArgs.toolId, { action: "transfer", input: { amountMinor: 501, currency: "UGX" } }, executionArgs.context, executionArgs.token, async ({ token, expected }) => verifyAndConsumeFreshActionApproval({ secret, approval: token, expected, consumeNonce: async () => true }));
assert.equal(mismatched.status, "rejected");
assert.equal(sideEffectCount, 1, "payload mismatch must not invoke the handler");
const missingStore = await toolRegistry.executeWithApproval(executionArgs.toolId, executionArgs.input, executionArgs.context, executionArgs.token, async ({ token, expected }) => verifyAndConsumeFreshActionApproval({ secret, approval: token, expected }));
assert.equal(missingStore.status, "rejected");
assert.equal(sideEffectCount, 1);
console.log("Fresh action-bound approval contract and tool execution tests: PASS");