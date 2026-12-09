import assert from "node:assert/strict";
import {
  bm25Score,
  evaluateRetrieval,
  rankDocuments,
  runBenchmark,
  tokenize,
} from "./fresh-retrieval-benchmark.mjs";

const corpus = [
  { source: "docs/a.md", text: "Fresh AI platform knowledge retrieval and evidence grounding." },
  { source: "docs/b.md", text: "Robotics computer vision and embedded systems." },
  { source: "docs/c.md", text: "Fresh AI training data provenance and evaluation benchmarks." },
];
assert.deepEqual(tokenize("Fresh AI — FRESH; data!"), ["fresh", "ai", "fresh", "data"]);
assert.ok(bm25Score("knowledge retrieval", corpus[0].text, corpus) > bm25Score("knowledge retrieval", corpus[1].text, corpus));
assert.equal(rankDocuments("knowledge retrieval", corpus)[0].source, "docs/a.md");

const examples = [
  { id: "q1", input: "knowledge retrieval evidence", source: "docs/a.md", reference: "gold answer A" },
  { id: "q2", input: "computer vision robotics", source: "docs/b.md", reference: "gold answer B" },
];
const result = evaluateRetrieval(examples, corpus);
assert.equal(result.exampleCount, 2);
assert.equal(result.metrics.recallAt1, 1);
assert.equal(result.metrics.recallAt5, 1);
assert.equal(result.metrics.mrr, 1);
const changedLabels = evaluateRetrieval(examples.map(row => ({ ...row, reference: "tampered label" })), corpus);
assert.deepEqual(changedLabels, result);
assert.throws(() => evaluateRetrieval([{ id: "bad", input: "query", source: "docs/missing.md" }], corpus), /Missing gold source/);

const baseline = runBenchmark();
assert.equal(baseline.schema, "fresh-retrieval-bm25-baseline-v1");
assert.equal(baseline.exampleCount, 224);
assert.equal(baseline.corpusDocumentCount, 24);
for (const metric of ["recallAt1", "recallAt5", "recallAt10", "mrr", "ndcgAt1", "ndcgAt5", "ndcgAt10"]) {
  assert.ok(Number.isFinite(baseline.metrics[metric]), "metric must be finite: " + metric);
}
process.stdout.write("Fresh offline retrieval baseline contract: PASS\n");
process.stdout.write(JSON.stringify({ examples: baseline.exampleCount, documents: baseline.corpusDocumentCount, metrics: baseline.metrics, misses: baseline.misses.length }) + "\n");
