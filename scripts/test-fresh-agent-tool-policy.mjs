import assert from "node:assert/strict";
import { resolveFreshAgentTool } from "../src/core/ara6/agents/freshAgentToolPolicy.mjs";

const tools = [
  { id: "search", enabled: true },
  { id: "reasoning", enabled: true },
  { id: "wallet", enabled: true },
  { id: "disabled", enabled: false },
];
assert.deepEqual(resolveFreshAgentTool({ agentToolIds: ["search"], tools }), { allowed: true, toolId: "search" });
assert.deepEqual(resolveFreshAgentTool({ agentToolIds: ["search", "wallet"], requestedToolId: "wallet", tools }), { allowed: true, toolId: "wallet" });
assert.equal(resolveFreshAgentTool({ agentToolIds: ["search"], requestedToolId: "wallet", tools }).code, "tool-outside-agent-allowlist");
assert.equal(resolveFreshAgentTool({ agentToolIds: ["disabled"], tools }).code, "no-enabled-agent-tools");
assert.equal(resolveFreshAgentTool({ agentToolIds: [], tools }).code, "empty-agent-allowlist");
assert.equal(resolveFreshAgentTool({ agentToolIds: ["search", "reasoning"], tools }).code, "ambiguous-agent-tools");
assert.equal(resolveFreshAgentTool({ agentToolIds: ["missing"], requestedToolId: "missing", tools }).code, "tool-unavailable");
assert.equal(resolveFreshAgentTool({ agentToolIds: ["search"], requestedToolId: "search", tools: [] }).allowed, false);
console.log("Fresh AI explicit agent tool allowlist tests: PASS");
