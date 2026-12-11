import assert from "node:assert/strict";
import { toolRegistry } from "../src/core/ara6/toolRegistry.ts";
import { issueFreshActionApproval } from "../src/core/ara6/freshActionApproval.mjs";

const secret = "fresh-action-registry-test-secret-with-32-bytes-minimum";
let calls = 0;
const toolId = "test-action-bound-side-effect";
toolRegistry.register({
  id: toolId, name: "Approval test", category: "test", description: "Synthetic side-effect test only",
  version: "1", enabled: true, executionMode: "live",
  policy: { sideEffect: true, requiresApproval: true },
  inputPolicy: { allowedInputKeys: ["amountMinor"], maxBytes: 1024 },
  handler: async (input, context) => { calls += 1; return { amountMinor: input.input.amountMinor, hasUntrustedContext: Boolean(context.untrustedContext) }; },
});
const expected = { userId: "user-test", toolId, action: "create-charge", input: { amountMinor: 2500 }, requestId: "request-0001", taskId: "task-0001" };
const context = { agentId: "wallet", ...expected, approved: true, idempotencyKey: "user-test:request-0001:task-0001:test-action-bound-side-effect", untrustedContext: { trust: "untrusted", stage: "agent-handoff" } };
const direct = await toolRegistry.execute(toolId, { action: expected.action, input: expected.input }, context);
assert.equal(direct.status, "rejected");
assert.equal(calls, 0, "ordinary registry execution must never run a side effect");

const approval = await issueFreshActionApproval({ secret, ...expected, nonce: "registry-nonce-0000000000000000000001" });
const used = new Set();
const consumeNonce = async ({ nonceHash }) => { if (used.has(nonceHash)) return false; used.add(nonceHash); return true; };
const receiptWriter = { recordAuthorized: async () => true, reserveOperationIntent: async () => true, resolveOperationIntent: async () => true, recordResult: async () => true };
const approved = await toolRegistry.executeWithApproval(toolId, { action: expected.action, input: expected.input }, context, approval, { secret, consumeNonce, ...receiptWriter });
assert.equal(approved.status, "completed");
assert.equal(calls, 1);
assert.equal(approved.outputTrust, "untrusted");
assert.equal(approved.untrustedOutput.trust, "untrusted");
assert.equal(approved.untrustedOutput.upstream.stage, "agent-handoff");

const replay = await toolRegistry.executeWithApproval(toolId, { action: expected.action, input: expected.input }, context, approval, { secret, consumeNonce, ...receiptWriter });
assert.equal(replay.status, "rejected");
assert.equal(calls, 1, "replayed approval must not invoke the handler");

const mismatched = await toolRegistry.executeWithApproval(toolId, { action: expected.action, input: { amountMinor: 2501 } }, context, approval, { secret, consumeNonce: async () => true, ...receiptWriter });
assert.equal(mismatched.status, "rejected");
assert.equal(calls, 1, "changed action payload must not invoke the handler");

const expired = await issueFreshActionApproval({ secret, ...expected, nonce: "registry-nonce-0000000000000000000002", now: 1_000_000 });
const expiredResult = await toolRegistry.executeWithApproval(toolId, { action: expected.action, input: expected.input }, context, expired, { secret, consumeNonce: async () => true, ...receiptWriter });
assert.equal(expiredResult.status, "rejected", "expired approval must not execute");
assert.equal(calls, 1);
toolRegistry.unregister(toolId);
console.log("Fresh ARA6 action-bound registry tests: PASS");
