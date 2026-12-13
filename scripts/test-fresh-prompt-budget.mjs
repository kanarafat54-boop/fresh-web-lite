import assert from "node:assert/strict";
import { buildFreshBudgetedPrompt, selectFreshBudgetedSections } from "../src/core/fresh-ai/FreshPromptBudget.ts";

const required = [
  "Core system policy.",
  "Safety and approval instructions.",
  "Current time metadata.",
];
const optional = [
  "Retrieved evidence.",
  "Retrieved memory.",
  "Recent conversation history.",
  "Untrusted provenance metadata.",
];
const selected = selectFreshBudgetedSections(required, optional, "Explain the result.", 12000);
assert.deepEqual(selected.required, required);
assert.deepEqual(selected.optional, optional);
assert.equal(selected.userRequest, "Explain the result.");

const normal = buildFreshBudgetedPrompt(required, optional, "Explain the result.", 12000);
assert.ok(normal.includes("Core system policy.\n\nSafety and approval instructions."));
assert.ok(normal.includes("Retrieved evidence.\n\nRetrieved memory."));
assert.ok(normal.endsWith("User request:\nExplain the result.\n\nAnswer:"));
assert.ok(!normal.includes("Core system policy.,Safety and approval instructions."), "sections must use explicit separators");

const longRequest = "U".repeat(4000);
const bounded = buildFreshBudgetedPrompt(
  ["Mandatory policy.".padEnd(1000, "P")],
  ["E".repeat(6500), "M".repeat(3000), "H".repeat(1000)],
  longRequest,
  12000,
);
assert.ok(bounded.length <= 12000, "prompt must fit the configured character budget when required sections fit");
assert.ok(bounded.endsWith("User request:\n" + longRequest + "\n\nAnswer:"), "the complete user request must be preserved");
assert.ok(bounded.includes("Mandatory policy."), "mandatory safety context must be retained");
assert.ok(bounded.includes("E".repeat(6500)), "highest-priority optional evidence should be retained");
assert.ok(!bounded.includes("M".repeat(3000)), "a lower-priority section must be omitted whole when it does not fit");
assert.ok(!bounded.includes("H".repeat(1000)), "later context must not leapfrog a section that did not fit");

const constrained = buildFreshBudgetedPrompt(["Mandatory safety policy."], ["optional context"], "preserve this request", 10);
assert.ok(constrained.includes("Mandatory safety policy."), "mandatory instructions must not be dropped under a small budget");
assert.ok(constrained.includes("User request:\npreserve this request"), "the user request must never be truncated");

assert.throws(
  () => buildFreshBudgetedPrompt([], [], "X".repeat(4001), 12000),
  /must not exceed 4,000 characters/,
  "prompt builder must enforce the same request-size boundary as the API route",
);

const noContext = buildFreshBudgetedPrompt([], [], "hello", 12000);
assert.equal(noContext, "User request:\nhello\n\nAnswer:");

console.log("Fresh AI prompt budget contract: PASS (mandatory policy, whole optional sections, evidence priority, request preservation)");
