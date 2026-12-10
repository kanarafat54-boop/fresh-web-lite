import assert from "node:assert/strict";
import { rankFreshEvidence } from "../src/core/fresh-ai/FreshEvidenceReranker.mjs";

const now = "2026-12-10T00:00:00.000Z";
const rows = [
  { id: "fresh-a", source: "https://alpha.example/research", claim: "Luganda language speech recognition and translation corpus.", confidence: 0.9, freshnessStatus: "current", sourcePublishedAt: "2026-12-01T00:00:00.000Z" },
  { id: "fresh-b", source: "https://beta.example/paper", claim: "Speech recognition models support Luganda language transcription.", confidence: 0.8, freshnessStatus: "unknown" },
  { id: "stale", source: "https://old.example/archive", claim: "Luganda language speech recognition dataset.", confidence: 1, freshnessStatus: "stale", sourcePublishedAt: "2020-01-01T00:00:00.000Z" },
  { id: "conflict", source: "https://conflict.example/page", claim: "Luganda language speech recognition dataset.", confidence: 1, freshnessStatus: "conflict" },
  { id: "unrelated", source: "https://other.example/page", claim: "Volcanic geology and tectonic plate boundaries.", confidence: 1, freshnessStatus: "current" },
  { id: "fresh-a", source: "https://duplicate.example/page", claim: "Luganda speech recognition.", confidence: 1, freshnessStatus: "current" },
  { id: "bad", source: "", claim: "Luganda speech recognition.", confidence: 1 },
];
const ranked = rankFreshEvidence("Luganda speech recognition", rows, { now, limit: 4 });
assert.deepEqual(ranked.map((row) => row.id), ["fresh-a", "fresh-b"]);
assert.ok(ranked.every((row) => row.trust === undefined || row.trust === "untrusted"));
assert.deepEqual(rankFreshEvidence("unrelated astronomy question", rows, { now }), []);
assert.deepEqual(rankFreshEvidence("Luganda speech recognition", [], { now }), []);
assert.deepEqual(rankFreshEvidence("Luganda speech recognition", rows, { now, limit: 1 }).map((row) => row.id), ["fresh-a"]);

const sameSource = [
  { ...rows[0], id: "one", source: "https://same.example/a" },
  { ...rows[1], id: "two", source: "https://same.example/b" },
  { ...rows[1], id: "three", source: "https://same.example/c" },
  { ...rows[1], id: "four", source: "https://other.example/d" },
];
assert.equal(rankFreshEvidence("Luganda speech recognition", sameSource, { now, limit: 4, perSourceLimit: 1 }).length, 2);
assert.equal(rankFreshEvidence("Luganda speech recognition", [{ id: "x", source: "https://x.example", claim: "Luganda speech", confidence: 99 }], { now }).length, 1);
console.log("Fresh evidence reranker tests: PASS");
