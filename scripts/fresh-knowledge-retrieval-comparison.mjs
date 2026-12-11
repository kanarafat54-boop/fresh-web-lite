/**
 * Same-corpus retrieval pipeline comparison for the held-out PostgreSQL knowledge benchmark.
 * Input files are exported by test-fresh-knowledge-retrieval.sh from its disposable Postgres.
 * The methods share the exact corpus and gold labels, but retain their native preprocessing:
 * PostgreSQL English FTS/stemming versus this BM25 implementation's Unicode tokenization.
 * Therefore this is an end-to-end pipeline comparison, not an isolated ranking-algorithm test.
 * No network, provider, production database, or serving-path access.
 */
import fs from "node:fs";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";

const STOP = new Set("a an and are as at be by for from has have how i in is it of on or that the this to was what when where which who why with your".split(" "));
export function tokenize(value) {
  return String(value ?? "").normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter(t => t.length > 1 && !STOP.has(t)) ?? [];
}
function bm25(query, document, corpus, { k1 = 1.2, b = 0.75 } = {}) {
  const terms = [...new Set(tokenize(query))], tokens = tokenize(document);
  if (!terms.length || !tokens.length) return 0;
  const tf = new Map();
  for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
  const docs = corpus.map(d => tokenize(d.title + " " + d.content));
  const avgdl = docs.reduce((n, d) => n + d.length, 0) / docs.length || 1;
  let score = 0;
  for (const term of terms) {
    const df = docs.reduce((n, d) => n + (d.includes(term) ? 1 : 0), 0);
    if (!df) continue;
    const idf = Math.log(1 + (docs.length - df + 0.5) / (df + 0.5));
    const freq = tf.get(term) ?? 0;
    score += idf * (freq * (k1 + 1)) / (freq + k1 * (1 - b + b * tokens.length / avgdl));
  }
  return score;
}
function jsonl(file) {
  return fs.readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean).map((line, i) => {
    try { return JSON.parse(line); } catch { throw new Error(`Invalid JSONL ${file} line ${i + 1}`); }
  });
}
function metrics(examples, rankings, label) {
  let hit1 = 0, hit4 = 0, reciprocal = 0;
  const misses = [];
  for (const row of examples) {
    const ranked = rankings.get(row.id) ?? [];
    const index = ranked.findIndex(item => row.goldIds.includes(item.id));
    const rank = index < 0 ? null : index + 1;
    if (rank === 1) hit1++;
    if (rank !== null && rank <= 4) hit4++;
    if (rank !== null) reciprocal += 1 / rank;
    if (rank === null || rank > 4) misses.push({ id: row.id, goldIds: row.goldIds, rank });
  }
  return {
    method: label,
    hitAt1: Number((hit1 / examples.length).toFixed(6)),
    hitAt4: Number((hit4 / examples.length).toFixed(6)),
    mrr: Number((reciprocal / examples.length).toFixed(6)),
    missesAt4: misses.length,
  };
}
function validateUnique(values, label) {
  const seen = new Set();
  for (const value of values) {
    if (typeof value !== "string" || !value.trim()) throw new Error(`Invalid ${label} identifier`);
    if (seen.has(value)) throw new Error(`Duplicate ${label} identifier: ${value}`);
    seen.add(value);
  }
  return seen;
}
export function compareRetrievers(examples, corpus, ftsRows) {
  if (!Array.isArray(examples) || !Array.isArray(corpus) || !Array.isArray(ftsRows) || !examples.length || !corpus.length) {
    throw new Error("Evaluation and corpus must be non-empty arrays");
  }
  const corpusIds = validateUnique(corpus.map(doc => doc?.id), "corpus document");
  for (const doc of corpus) {
    if (typeof doc.title !== "string" || typeof doc.content !== "string") throw new Error("Corpus documents require title and content strings");
  }
  const exampleIds = validateUnique(examples.map(row => row?.id), "evaluation example");
  for (const row of examples) {
    if (typeof row.input !== "string" || !row.input.trim()) throw new Error("Evaluation query is missing input: " + row.id);
    if (!corpus.some(doc => doc.content === row.reference)) throw new Error("Gold reference is absent from exported retrieval corpus: " + row.id);
  }
  const ftsIds = validateUnique(ftsRows.map(row => row?.id), "PostgreSQL FTS query");
  for (const id of exampleIds) if (!ftsIds.has(id)) throw new Error("Missing PostgreSQL FTS ranking for query: " + id);
  for (const id of ftsIds) if (!exampleIds.has(id)) throw new Error("Unexpected PostgreSQL FTS ranking for query: " + id);

  const byContent = new Map();
  for (const doc of corpus) byContent.set(doc.content, [...(byContent.get(doc.content) ?? []), doc.id]);
  const ftsById = new Map();
  for (const row of ftsRows) {
    if (!Array.isArray(row.ranked)) throw new Error("PostgreSQL FTS ranking must be an array: " + row.id);
    const rankedIds = validateUnique(row.ranked.map(item => item?.id), `ranked document for query ${row.id}`);
    for (const id of rankedIds) if (!corpusIds.has(id)) throw new Error(`PostgreSQL FTS returned document outside comparison corpus: ${id}`);
    ftsById.set(row.id, row.ranked);
  }
  const gold = examples.map(row => {
    if (typeof row.input !== "string" || !row.input.trim()) throw new Error("Evaluation query is missing input: " + row.id);
    const goldIds = byContent.get(row.reference);
    if (!goldIds?.length) throw new Error("Gold reference is absent from exported retrieval corpus: " + row.id);
    return { ...row, goldIds };
  });
  const fts = new Map(), lexical = new Map(), hybrid = new Map();
  for (const row of gold) {
    const ftsRanked = ftsById.get(row.id).map(x => ({ id: x.id }));
    fts.set(row.id, ftsRanked);
    const bmRanked = corpus.map(doc => ({ id: doc.id, score: bm25(row.input, doc.title + " " + doc.content, corpus), title: doc.title }))
      .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
    lexical.set(row.id, bmRanked);
    const fused = new Map();
    for (const list of [ftsRanked, bmRanked]) {
      list.forEach((item, index) => fused.set(item.id, (fused.get(item.id) ?? 0) + 1 / (60 + index + 1)));
    }
    hybrid.set(row.id, [...fused].map(([id, score]) => ({ id, score }))
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)));
  }
  const bySource = {};
  for (const row of gold) {
    const source = typeof row.source === "string" && row.source.trim() ? row.source : "__unspecified__";
    bySource[source] ??= [];
    bySource[source].push(row);
  }
  const sourceMetrics = Object.fromEntries(Object.entries(bySource).sort(([a], [b]) => a.localeCompare(b)).map(([source, rows]) => [
    source,
    {
      exampleCount: rows.length,
      metrics: [
        metrics(rows, fts, "postgresql-fts"),
        metrics(rows, lexical, "bm25"),
        metrics(rows, hybrid, "rrf-k60"),
      ],
    },
  ]));
  return {
    schema: "fresh-knowledge-same-corpus-comparison-v2",
    comparisonContract: {
      sameCorpus: true,
      sameGoldLabels: true,
      preprocessingMatched: false,
      interpretation: "End-to-end retrieval pipeline comparison; PostgreSQL English FTS/stemming and BM25 Unicode tokenization differ. Do not attribute all differences to ranking alone.",
      bm25: "Unicode NFKC lowercase tokens; fixed stopword list; title and content concatenated.",
      postgresql: "Uses the deployed migration's English text-search configuration and generated search_tsv.",
      hybrid: "Reciprocal-rank fusion of PostgreSQL FTS and BM25, k=60.",
    },
    exampleCount: gold.length,
    corpusDocumentCount: corpus.length,
    sourceCount: Object.keys(sourceMetrics).length,
    metrics: [
      metrics(gold, fts, "postgresql-fts"),
      metrics(gold, lexical, "bm25"),
      metrics(gold, hybrid, "rrf-k60"),
    ],
    sourceMetrics,
  };
}
function sha256(value) { return crypto.createHash("sha256").update(value).digest("hex"); }
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [evalPath, corpusPath, ftsPath] = process.argv.slice(2);
  if (!evalPath || !corpusPath || !ftsPath) throw new Error("Usage: node scripts/fresh-knowledge-retrieval-comparison.mjs <eval.jsonl> <corpus.jsonl> <fts.jsonl>");
  const evalRaw = fs.readFileSync(evalPath, "utf8");
  const corpusRaw = fs.readFileSync(corpusPath, "utf8");
  const ftsRaw = fs.readFileSync(ftsPath, "utf8");
  const report = compareRetrievers(jsonl(evalPath), jsonl(corpusPath), jsonl(ftsPath));
  report.evaluationSha256 = sha256(evalRaw);
  report.corpusSha256 = sha256(corpusRaw);
  report.ftsExportSha256 = sha256(ftsRaw);
  process.stdout.write(JSON.stringify(report, null, 2) + "\n");
}
