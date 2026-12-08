import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import path from "node:path";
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

// Candidate-pool integrity: validate per-document accounting, source bytes,
// aggregate counts, and policy locks before trusting the audit summary.
assert.equal(candidate.schema, "fresh-ai-document-disjoint-candidate-audit-v1");
assert.equal(candidate.status, "candidate-pool-only");
assert.match(candidate.source_revision, /^[a-f0-9]{40}$/);
assert.equal(candidate.training_corpus.allowlisted_document_count, ALLOWLIST.length);
assert.equal(candidate.candidate_selection.document_count, 20);
assert.equal(candidate.candidate_selection.available_chunks, 308);
assert.equal(candidate.candidate_selection.max_chunks_per_document, 16);
assert.equal(candidate.candidate_selection.selected_unique_chunks, 221);
assert.equal(candidate.candidate_selection.question_variants_per_chunk, 2);
assert.equal(candidate.candidate_selection.resulting_question_rows_if_expanded, 442);
assert.match(candidate.candidate_selection.selected_chunk_hashes_sha256, /^[a-f0-9]{64}$/);
assert.equal(candidate.documents.length, candidate.candidate_selection.document_count);

const candidatePaths = new Set();
let candidateChunkTotal = 0;
let selectedChunkTotal = 0;
for (const doc of candidate.documents) {
  assert.equal(typeof doc.path, "string");
  assert.match(doc.path, /^docs\/[A-Z0-9_]+\.md$/);
  const relative = doc.path.replace(/^docs\//, "");
  const folded = relative.toLocaleLowerCase("en-US");
  assert.ok(!candidatePaths.has(folded), \`duplicate candidate path: \${doc.path}\`);
  candidatePaths.add(folded);
  assert.ok(!ALLOWLIST.includes(relative), \`candidate document is training-generator allowlisted: \${relative}\`);
  assert.ok(!DENYLIST.includes(relative), \`candidate document is training-generator denylisted: \${relative}\`);
  assert.match(doc.sha256, /^[a-f0-9]{64}$/);
  assert.ok(Number.isSafeInteger(doc.candidate_chunks) && doc.candidate_chunks >= 0);
  assert.ok(Number.isSafeInteger(doc.selected_chunks) && doc.selected_chunks >= 0);
  assert.ok(doc.selected_chunks <= Math.min(doc.candidate_chunks, candidate.candidate_selection.max_chunks_per_document));
  assert.equal(doc.selected_chunks, Math.min(doc.candidate_chunks, candidate.candidate_selection.max_chunks_per_document));
  const bytes = readFileSync(path.join("docs", relative));
  const actualHash = createHash("sha256").update(bytes).digest("hex");
  assert.equal(actualHash, doc.sha256, \`candidate source document changed: \${doc.path}\`);
  candidateChunkTotal += doc.candidate_chunks;
  selectedChunkTotal += doc.selected_chunks;
}
assert.equal(candidateChunkTotal, candidate.candidate_selection.available_chunks);
assert.equal(selectedChunkTotal, candidate.candidate_selection.selected_unique_chunks);
assert.equal(candidate.training_corpus.rows, 17096);
assert.equal(candidate.training_corpus.unique_targets, 14947);
assert.equal(candidate.training_corpus.unique_inputs, 11804);
assert.match(candidate.training_corpus.sha256, /^[a-f0-9]{64}$/);
assert.deepEqual(Object.keys(candidate.promotion).sort(), [
  "benchmark_ready", "candidate_selection_allowed", "checkpoint_promotion_allowed",
  "production_changes_allowed", "runtime_switch_allowed", "training_run_authorized",
].sort());
assert.ok(Object.values(candidate.promotion).every((value) => value === false));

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
