import assert from "node:assert/strict";
import { compareRetrievers, tokenize } from "./fresh-knowledge-retrieval-comparison.mjs";

assert.deepEqual(tokenize("Luganda — Fresh AI; FRESH!"), ["luganda", "fresh", "ai", "fresh"]);
const corpus = [
  { id: "doc-a", title: "Fresh AI retrieval", content: "Fresh AI retrieves platform knowledge with grounded evidence." },
  { id: "doc-b", title: "Robotics systems", content: "Robotics and computer vision use embedded devices." },
  { id: "doc-c", title: "Data integrity", content: "Training data provenance and evaluation benchmarks." },
];
const examples = [
  { id: "q-a", input: "Fresh AI platform knowledge retrieval", reference: corpus[0].content, source: "docs/a.md" },
  { id: "q-b", input: "computer vision robotics", reference: corpus[1].content, source: "docs/b.md" },
];
const fts = [
  { id: "q-a", ranked: [{ id: "doc-a", rank: 1 }, { id: "doc-c", rank: 2 }] },
  { id: "q-b", ranked: [{ id: "doc-c", rank: 1 }, { id: "doc-b", rank: 2 }] },
];
const report = compareRetrievers(examples, corpus, fts);
assert.equal(report.schema, "fresh-knowledge-same-corpus-comparison-v2");
assert.equal(report.exampleCount, 2);
assert.equal(report.corpusDocumentCount, 3);
assert.equal(report.sourceCount, 2);
assert.equal(report.comparisonContract.sameCorpus, true);
assert.equal(report.comparisonContract.sameGoldLabels, true);
assert.equal(report.comparisonContract.preprocessingMatched, false);
assert.match(report.comparisonContract.interpretation, /End-to-end retrieval pipeline comparison/);
assert.deepEqual(report.metrics.map(x => x.method), ["postgresql-fts", "bm25", "rrf-k60"]);
assert.equal(report.metrics[0].hitAt1, 0.5);
assert.equal(report.metrics[1].hitAt1, 1);
assert.equal(report.metrics[2].hitAt1, 1);
assert.equal(report.sourceMetrics["docs/a.md"].exampleCount, 1);
assert.equal(report.sourceMetrics["docs/b.md"].metrics[0].hitAt4, 1);

assert.throws(() => compareRetrievers([{ ...examples[0], reference: "not in corpus" }], corpus, fts), /Gold reference is absent/);
assert.throws(() => compareRetrievers(examples, corpus, [fts[0]]), /Missing PostgreSQL FTS ranking/);
assert.throws(() => compareRetrievers([{ ...examples[0] }, { ...examples[0] }], corpus, fts), /Duplicate evaluation example identifier/);
assert.throws(() => compareRetrievers(examples, [{ ...corpus[0] }, { ...corpus[0] }], fts), /Duplicate corpus document identifier/);
assert.throws(() => compareRetrievers(examples, corpus, [{ ...fts[0] }, { ...fts[0] }, fts[1]]), /Duplicate PostgreSQL FTS query identifier/);
assert.throws(() => compareRetrievers(examples, corpus, [
  { id: "q-a", ranked: [{ id: "doc-a" }, { id: "doc-a" }] }, fts[1],
]), /Duplicate ranked document/);
assert.throws(() => compareRetrievers(examples, corpus, [
  { id: "q-a", ranked: [{ id: "not-in-corpus" }] }, fts[1],
]), /outside comparison corpus/);
assert.throws(() => compareRetrievers(examples, corpus, [
  { id: "q-a", ranked: "doc-a" }, fts[1],
]), /ranking must be an array/);
assert.throws(() => compareRetrievers(examples, corpus, [
  fts[0], fts[1], { id: "unexpected-query", ranked: [] },
]), /Unexpected PostgreSQL FTS ranking/);
process.stdout.write("Fresh same-corpus retrieval comparison v2 contract: PASS\\n");
