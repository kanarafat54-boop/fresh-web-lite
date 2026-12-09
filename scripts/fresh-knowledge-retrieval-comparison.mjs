/**
 * Same-corpus retrieval comparison for the 428-question PostgreSQL knowledge benchmark.
 * Input files are exported by test-fresh-knowledge-retrieval.sh from its disposable Postgres.
 * No network, provider, production database, or serving-path access.
 */
import fs from "node:fs";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";

const STOP = new Set("a an and are as at be by for from has have how i in is it of on or that the this to was what when where which who why with your".split(" "));
export function tokenize(value) {
  return String(value ?? "").normalize("NFKC").toLowerCase().match(/[\\p{L}\\p{N}]+/gu)?.filter(t => t.length > 1 && !STOP.has(t)) ?? [];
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
  return fs.readFileSync(file, "utf8").split(/\\r?\\n/).filter(Boolean).map((line, i) => {
    try { return JSON.parse(line); } catch { throw new Error(`Invalid JSONL ${file} line ${i + 1}`); }
  });
}
function metrics(examples, rankings, label) {
  let hit1 = 0, hit4 = 0, reciprocal = 0;
  const misses = [];
  for (const row of examples) {
    const rank = (rankings.get(row.id)?.findIndex(item => row.goldIds.includes(item.id)) ?? -1) + 1;
    if (rank === 1) hit1++;
    if (rank > 0 && rank <= 4) hit4++;
    if (rank > 0) reciprocal += 1 / rank;
    if (!rank || rank > 4) misses.push({ id: row.id, goldId: row.goldId, rank: rank || null });
  }
  return {
    method: label,
    hitAt1: Number((hit1 / examples.length).toFixed(6)),
    hitAt4: Number((hit4 / examples.length).toFixed(6)),
    mrr: Number((reciprocal / examples.length).toFixed(6)),
    missesAt4: misses.length,
  };
}
export function compareRetrievers(examples, corpus, ftsRows) {
  if (!examples.length || !corpus.length) throw new Error("Evaluation and corpus must be non-empty");
  const byContent = new Map();
  for (const doc of corpus) byContent.set(doc.content, [...(byContent.get(doc.content) ?? []), doc.id]);
  const ftsById = new Map(ftsRows.map(row => [row.id, row.ranked ?? []]));
  const gold = examples.map(row => {
    const goldIds = byContent.get(row.reference);
    if (!goldIds?.length) throw new Error("Gold reference is absent from exported retrieval corpus: " + row.id);
    if (!ftsById.has(row.id)) throw new Error("Missing PostgreSQL FTS ranking for query: " + row.id);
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
  return {
    schema: "fresh-knowledge-same-corpus-comparison-v1",
    exampleCount: gold.length,
    corpusDocumentCount: corpus.length,
    metrics: [
      metrics(gold, fts, "postgresql-fts"),
      metrics(gold, lexical, "bm25"),
      metrics(gold, hybrid, "rrf-k60"),
    ],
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
  process.stdout.write(JSON.stringify(report, null, 2) + "\\n");
}
