import assert from "node:assert/strict";
import { compareRetrievers, tokenize } from "./fresh-knowledge-retrieval-comparison.mjs";

assert.deepEqual(tokenize("Luganda — Fresh AI; FRESH!"), ["luganda", "fresh", "ai", "fresh"]);
const corpus = [
  { id: "doc-a", title: "Fresh AI retrieval", content: "Fresh AI retrieves platform knowledge with grounded evidence." },
  { id: "doc-b", title: "Robotics systems", content: "Robotics and computer vision use embedded devices." },
  { id: "doc-c", title: "Data integrity", content: "Training data provenance and evaluation benchmarks." },
];
const examples = [
  { id: "q-a", input: "Fresh AI platform knowledge retrieval", reference: corpus[0].content },
  { id: "q-b", input: "computer vision robotics", reference: corpus[1].content },
];
const fts = [
  { id: "q-a", ranked: [{ id: "doc-a", rank: 1 }, { id: "doc-c", rank: 2 }] },
  { id: "q-b", ranked: [{ id: "doc-c", rank: 1 }, { id: "doc-b", rank: 2 }] },
];
const report = compareRetrievers(examples, corpus, fts);
assert.equal(report.schema, "fresh-knowledge-same-corpus-comparison-v1");
assert.equal(report.exampleCount, 2);
assert.equal(report.corpusDocumentCount, 3);
assert.deepEqual(report.metrics.map(x => x.method), ["postgresql-fts", "bm25", "rrf-k60"]);
assert.equal(report.metrics[0].hitAt1, 0.5);
assert.equal(report.metrics[1].hitAt1, 1);
assert.equal(report.metrics[2].hitAt1, 1);
assert.throws(() => compareRetrievers([{ ...examples[0], reference: "not in corpus" }], corpus, fts), /Gold reference is absent/);
assert.throws(() => compareRetrievers(examples, corpus, [fts[0]]), /Missing PostgreSQL FTS ranking/);
process.stdout.write("Fresh same-corpus retrieval comparison contract: PASS\n");
