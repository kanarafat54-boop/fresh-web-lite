/**
 * Offline, deterministic BM25 baseline for Fresh's held-out knowledge-recall set.
 * Measures source-document retrieval only; it does not call Supabase or an AI provider.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import crypto from "node:crypto";

const ROOT = process.cwd();
const STOP = new Set("a an and are as at be by for from has have how i in is it of on or that the this to was what when where which who why with your".split(" "));
export function tokenize(value) {
  return String(value ?? "").normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter(token => token.length > 1 && !STOP.has(token)) ?? [];
}
export function bm25Score(query, document, corpus, { k1 = 1.2, b = 0.75 } = {}) {
  if (!Array.isArray(corpus) || corpus.length === 0) throw new Error("BM25 corpus must not be empty");
  if (!(k1 > 0) || !(b >= 0 && b <= 1)) throw new Error("Invalid BM25 parameters");
  const q = [...new Set(tokenize(query))];
  const tokens = tokenize(document);
  if (!q.length || !tokens.length) return 0;
  const tf = new Map();
  for (const token of tokens) tf.set(token, (tf.get(token) ?? 0) + 1);
  const docs = corpus.map(item => tokenize(item.text));
  const avgdl = docs.reduce((sum, item) => sum + item.length, 0) / docs.length || 1;
  let score = 0;
  for (const term of q) {
    const df = docs.reduce((sum, item) => sum + (item.includes(term) ? 1 : 0), 0);
    if (!df) continue;
    const idf = Math.log(1 + (docs.length - df + 0.5) / (df + 0.5));
    const freq = tf.get(term) ?? 0;
    score += idf * (freq * (k1 + 1)) / (freq + k1 * (1 - b + b * tokens.length / avgdl));
  }
  return score;
}
export function rankDocuments(query, corpus) {
  return corpus.map(doc => ({ source: doc.source, score: bm25Score(query, doc.text, corpus) }))
    .sort((a, b) => b.score - a.score || a.source.localeCompare(b.source));
}
export function evaluateRetrieval(examples, corpus, ks = [1, 5, 10]) {
  if (!examples.length || !corpus.length) throw new Error("Evaluation examples and corpus are required");
  const sources = new Set(corpus.map(doc => doc.source));
  const misses = [];
  const reciprocalRanks = [];
  const hitCounts = Object.fromEntries(ks.map(k => [k, 0]));
  const ndcgSums = Object.fromEntries(ks.map(k => [k, 0]));
  for (const example of examples) {
    if (!example.id || !example.input || !example.source) throw new Error("Each evaluation row needs id, input and gold source");
    if (!sources.has(example.source)) throw new Error("Missing gold source document: " + example.source);
    const ranked = rankDocuments(example.input, corpus);
    const rank = ranked.findIndex(item => item.source === example.source) + 1;
    reciprocalRanks.push(1 / rank);
    for (const k of ks) {
      if (rank <= k) hitCounts[k] += 1;
      if (rank <= k) ndcgSums[k] += 1 / Math.log2(rank + 1);
    }
    if (rank > Math.max(...ks)) misses.push({ id: example.id, goldSource: example.source, rank, topSources: ranked.slice(0, Math.max(...ks)).map(item => item.source) });
  }
  const n = examples.length;
  const metrics = {};
  for (const k of ks) {
    metrics[`recallAt${k}`] = Number((hitCounts[k] / n).toFixed(6));
    metrics[`ndcgAt${k}`] = Number((ndcgSums[k] / n).toFixed(6));
  }
  metrics.mrr = Number((reciprocalRanks.reduce((a, b) => a + b, 0) / n).toFixed(6));
  return { exampleCount: n, corpusDocumentCount: corpus.length, metrics, misses };
}
function sha256(value) { return crypto.createHash("sha256").update(value).digest("hex"); }
export function runBenchmark(root = ROOT) {
  const evalPath = path.join(root, "data/fresh-eval/fresh-knowledge-recall-v1.jsonl");
  const raw = fs.readFileSync(evalPath, "utf8");
  const examples = raw.split(/\r?\n/).filter(Boolean).map((line, index) => {
    try { return JSON.parse(line); } catch { throw new Error(`Invalid JSONL at line ${index + 1}`); }
  });
  const sourcePaths = [...new Set(examples.map(row => row.source))].sort();
  const corpus = sourcePaths.map(source => ({ source, text: fs.readFileSync(path.join(root, source), "utf8") }));
  const result = evaluateRetrieval(examples, corpus);
  return {
    schema: "fresh-retrieval-bm25-baseline-v1",
    method: "BM25 k1=1.2 b=0.75; Unicode NFKC lowercase tokenization; fixed stopword list",
    task: "source-document retrieval only; not section-level retrieval or answer correctness",
    evaluationSha256: sha256(raw),
    corpusSha256: sha256(corpus.map(doc => doc.source + "\n" + sha256(doc.text)).join("\n")),
    ...result,
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const report = runBenchmark();
  process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  if (report.misses.length) process.exitCode = 1;
}
