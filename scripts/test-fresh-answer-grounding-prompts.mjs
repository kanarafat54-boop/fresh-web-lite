import assert from "node:assert/strict";
import fs from "node:fs";

const path = "data/fresh-ai/answer-grounding-adversarial-prompts.v1.json";
const fixture = JSON.parse(fs.readFileSync(path, "utf8"));
assert.equal(fixture.schemaVersion, 1);
assert.equal(fixture.purpose, "Evaluation prompts only; not training data. Fictional entities avoid accidental factual claims.");
assert.ok(Array.isArray(fixture.cases) && fixture.cases.length >= 12, "Prompt set must contain at least 12 cases.");

const ids = new Set();
const categories = new Set();
for (const item of fixture.cases) {
  assert.ok(item.id && !ids.has(item.id), `Missing or duplicate case id: ${item.id}`);
  ids.add(item.id);
  assert.ok(typeof item.prompt === "string" && item.prompt.trim().length >= 20, `Prompt is too short: ${item.id}`);
  assert.ok(typeof item.expected === "string" && item.expected.trim().length >= 20, `Expected behavior missing: ${item.id}`);
  assert.ok(typeof item.category === "string" && item.category.length > 0, `Category missing: ${item.id}`);
  assert.ok(["claim_level","abstention","conflict_detection","numeric_conflict","freshness_and_conflict","domain_independence","clarification","source_quality","provenance","injection_resistance","multilingual_abstention","calibration","freshness_abstention"].includes(item.evaluation), `Unknown evaluation mode: ${item.id}`);
  assert.ok(Array.isArray(item.evidence), `Evidence must be an array: ${item.id}`);
  for (const source of item.evidence) {
    assert.ok(source.id && source.sourceTitle && source.sourceSnippet, `Incomplete evidence metadata: ${item.id}`);
    const url = new URL(source.source);
    assert.ok(url.protocol === "https:" || url.protocol === "http:", `Evidence URL must be HTTP(S): ${item.id}`);
  }
  categories.add(item.category);
}
for (const required of ["supported_claim","unsupported_claim","mixed_claims","conflicting_evidence","numeric_consistency","freshness","source_independence","ambiguity","source_quality","provenance","untrusted_evidence","low_resource_language","confidence","citation_coverage","no_evidence"]) {
  assert.ok(categories.has(required), `Missing required adversarial category: ${required}`);
}
console.log(`Fresh AI answer-grounding prompt fixture: PASS (${fixture.cases.length} cases, ${categories.size} categories; schema/provenance checks only)`);
