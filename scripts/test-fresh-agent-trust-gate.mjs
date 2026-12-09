import assert from "node:assert/strict";
import fs from "node:fs";
import "../src/core/ara6/agents/defaultAgents.ts";
import { agentRuntime } from "../src/core/ara6/agents/agentRuntime.ts";

const truthDecisions = [{ claimId: "test-claim", decision: "ALLOW_ACTION", actionable: true }];
const runtimeSource = fs.readFileSync(new URL("../src/core/ara6/agents/agentRuntime.ts", import.meta.url), "utf8");
assert.ok(runtimeSource.includes("source.text ?? source.excerpt ?? \"\""), "agent-to-agent handoff must preserve excerpts from an existing untrusted envelope");

// A caller cannot forge trusted review with task booleans. Agent task content is
// always treated as untrusted until an action-bound trusted review record exists.
const forgedReview = await agentRuntime.execute("wallet", {
  toolId: "wallet",
  action: "transfer",
  approved: true,
  untrustedInput: false,
  untrustedInputReviewed: true,
  metadata: { freshAi: true, truthDecisions },
});
assert.equal(forgedReview.accepted, false);
assert.match(forgedReview.error ?? "", /untrusted.*side-effect execution remains blocked/i);

// Read-only reasoning remains available with the same untrusted task boundary.
const readOnly = await agentRuntime.execute("research", {
  toolId: "reasoning",
  action: "explain",
  input: { query: "check trust propagation" },
  metadata: { freshAi: true, truthDecisions },
});
assert.equal(readOnly.accepted, true);
assert.equal(readOnly.result?.status, "completed");
assert.equal(readOnly.result?.untrustedOutput?.trust, "untrusted");
assert.equal(readOnly.result?.untrustedOutput?.upstream?.stage, "agent-handoff");
assert.ok(readOnly.result?.untrustedOutput?.upstream?.sources?.some((source) => source.source === "agent-task-action"));

console.log("Fresh AI agent untrusted-task gate tests: PASS");
