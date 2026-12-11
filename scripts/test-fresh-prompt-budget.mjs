import assert from "node:assert/strict";
import { buildFreshBudgetedPrompt } from "../src/core/fresh-ai/FreshPromptBudget.ts";

const sections = [
  "Core system policy.",
  "Current time metadata.",
  "Recent conversation history.",
  "Retrieved evidence.",
  "Retrieved memory.",
];
const normal = buildFreshBudgetedPrompt(sections, "Explain the result.", 12000);
assert.ok(normal.includes("Core system policy.\n\nCurrent time metadata."));
assert.ok(normal.includes("Retrieved evidence.\n\nRetrieved memory."));
assert.ok(normal.endsWith("User request:\nExplain the result.\n\nAnswer:"));
assert.ok(!normal.includes("Core system policy.,Current time metadata."), "sections must use explicit separators");

const longRequest = "U".repeat(4000);
const bounded = buildFreshBudgetedPrompt([
  "P".repeat(7000),
  "E".repeat(3000),
  "H".repeat(1000),
], longRequest, 12000);
assert.ok(bounded.length <= 12000, "prompt must fit the configured character budget");
assert.ok(bounded.endsWith("User request:\n" + longRequest + "\n\nAnswer:"), "the complete user request must be preserved");
assert.ok(bounded.includes("P".repeat(7000)), "highest-priority complete context section should be retained");
assert.ok(!bounded.includes("E".repeat(3000)), "a lower-priority section must be omitted whole when it does not fit");
assert.ok(!bounded.includes("H".repeat(1000)), "later context must not leapfrog a section that did not fit");

const tinyBudget = buildFreshBudgetedPrompt(["context"], "preserve this request", 10);
assert.ok(tinyBudget.includes("User request:\npreserve this request"), "the user request must never be truncated even if the configured budget is too small");

const noContext = buildFreshBudgetedPrompt([], "hello", 12000);
assert.equal(noContext, "User request:\nhello\n\nAnswer:");

console.log("Fresh AI prompt budget contract: PASS (whole-section context, explicit separators, request preservation, bounded length)");
