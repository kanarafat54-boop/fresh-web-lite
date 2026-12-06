import assert from "node:assert/strict";
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { FRESH_AI_COLAB_EXPERIMENTS, FRESH_AI_COLAB_EXPERIMENT_POLICY } from "../src/core/fresh-ai/FreshAIColabExperimentRegistry.ts";
import { ALLOWLIST, DENYLIST } from "./generate-fresh-knowledge-from-docs.mjs";

const registry = JSON.parse(readFileSync("training/runs/colab-experiment-registry-v1.json", "utf8"));
const candidate = JSON.parse(readFileSync("training/runs/fresh-ai-document-disjoint-candidate-audit-v1.json", "utf8"));

// Node's native TypeScript stripper does not remap a .js specifier to a .ts source file.
// Import an adjacent temporary copy with only that extension adjusted, then remove it.
const pipelineUrl = new URL("../src/core/fresh-ai/FreshAITrainingPipeline.ts", import.meta.url);
const pipelineSource = readFileSync(pipelineUrl, "utf8");
const verifyUrl = new URL("../src/core/fresh-ai/.FreshAITrainingPipeline.verify.ts", import.meta.url);
assert.ok(pipelineSource.includes('export { FRESH_AI_COLAB_EXPERIMENTS, FRESH_AI_COLAB_EXPERIMENT_POLICY }'));
writeFileSync(verifyUrl, pipelineSource.replace(
  'from "./FreshAIColabExperimentRegistry.js"',
  'from "./FreshAIColabExperimentRegistry.ts"',
));
let trainingPipeline;
try {
  trainingPipeline = await import(verifyUrl.href + `?verification=${Date.now()}`);
} finally {
  unlinkSync(verifyUrl);
}

assert.equal(registry.schema, "fresh-ai-colab-experiment-registry-v1");
assert.equal(registry.modelId, "fresh-unified-1");
assert.equal(registry.baseline.runId, "fresh-unified-1-run3");
assert.equal(registry.policy.promotionAllowed, false);
assert.equal(registry.policy.runtimeSwitchAllowed, false);
assert.equal(registry.runs.length, 4);
assert.equal(FRESH_AI_COLAB_EXPERIMENTS.length, 4);
assert.equal(FRESH_AI_COLAB_EXPERIMENT_POLICY.servingCheckpointUnchanged, true);
assert.equal(FRESH_AI_COLAB_EXPERIMENT_POLICY.autoPromotion, false);
assert.equal(trainingPipeline.FRESH_AI_COLAB_EXPERIMENTS, FRESH_AI_COLAB_EXPERIMENTS);
assert.equal(trainingPipeline.FRESH_AI_COLAB_EXPERIMENT_POLICY, FRESH_AI_COLAB_EXPERIMENT_POLICY);

const candidatePaths = new Set(candidate.documents.map((doc) => doc.path.replace(/^docs\//, "")));
for (const path of candidatePaths) {
  assert.ok(!ALLOWLIST.includes(path), `candidate document is training-generator allowlisted: ${path}`);
  assert.ok(!DENYLIST.includes(path), `candidate document is training-generator denylisted: ${path}`);
}

for (const run of registry.runs) {
  assert.ok([6, 7, 8, 9].includes(run.run));
  assert.equal(run.promotionEligible, false);
  assert.ok(run.sourceNotebook.endsWith(".ipynb"));
}
const runtimeByRun = new Map(FRESH_AI_COLAB_EXPERIMENTS.map((run) => [run.run, run]));
for (const run of registry.runs) {
  const runtime = runtimeByRun.get(run.run);
  assert.ok(runtime, `runtime registry missing Run ${run.run}`);
  assert.equal(runtime.runId, run.runId);
  assert.equal(runtime.status, run.status);
  assert.equal(runtime.promotionEligible, false);
}
const run7 = registry.runs.find((run) => run.run === 7);
assert.equal(run7.status, "prepared-not-executed");
assert.equal(run7.manualReviewEntries, 0);
const run8 = registry.runs.find((run) => run.run === 8);
assert.equal(run8.evaluation.taughtFacts.passed, 34);
assert.deepEqual(run8.evaluation.retentionRegressionGroups, ["dolly", "wikipedia-sw"]);
assert.equal(run8.checkpoint.productionReady, false);
assert.equal(run8.checkpoint.initFromSha256, registry.baseline.checkpointSha256);
const run9 = registry.runs.find((run) => run.run === 9);
assert.equal(run9.evaluation.taughtFacts.passed, 5);
assert.equal(run9.evaluation.passageGrounding.passed, 1);
assert.equal(run9.checkpoint.productionReady, false);
assert.equal(run9.checkpoint.initFromSha256, registry.baseline.checkpointSha256);
console.log("Fresh AI Colab registry: PASS (runtime exports imported; candidate paths cross-checked; Runs 6–9 remain unpromoted).");
