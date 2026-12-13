/**
 * Evidence reranking for Fresh AI's read-only knowledge retrieval.
 *
 * This is a relevance and freshness heuristic, not a truth detector.
 * Retrieved material remains untrusted and must pass the existing truth,
 * provenance, and action-approval boundaries.
 */
const STOP = new Set("a an and are as at be been being but by can could did do does doing for from had has have he her hers him his how i if in into is it its may might more most of on or our ours she should so than that the their theirs them then there these they this those to was we were what when where which who why will with would you your".split(" "));
const tokenize = (value) => String(value ?? "").normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter((term) => term.length > 1 && !STOP.has(term)) ?? [];
const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const sourceKey = (source) => {
  try { return new URL(source).hostname.toLowerCase(); } catch { return String(source).trim().toLowerCase() || "unknown-source"; }
};
function bm25(queryTerms, documentTerms, corpusTerms) {
  if (!queryTerms.length || !documentTerms.length || !corpusTerms.length) return 0;
  const frequencies = new Map();
  for (const term of documentTerms) frequencies.set(term, (frequencies.get(term) ?? 0) + 1);
  const averageLength = corpusTerms.reduce((sum, terms) => sum + terms.length, 0) / corpusTerms.length || 1;
  const uniqueQuery = [...new Set(queryTerms)];
  let score = 0;
  for (const term of uniqueQuery) {
    const documentFrequency = corpusTerms.reduce((sum, terms) => sum + (terms.includes(term) ? 1 : 0), 0);
    if (!documentFrequency) continue;
    const idf = Math.log(1 + (corpusTerms.length - documentFrequency + 0.5) / (documentFrequency + 0.5));
    const tf = frequencies.get(term) ?? 0;
    if (!tf) continue;
    const k1 = 1.2, b = 0.75;
    score += idf * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * documentTerms.length / averageLength));
  }
  return score;
}
function freshnessScore(item, nowMs) {
  const status = item.freshnessStatus;
  if (status === "stale" || status === "superseded" || status === "not-yet-effective" || status === "conflict") return 0;
  const observed = Date.parse(item.sourcePublishedAt ?? item.observedAt ?? "");
  if (!Number.isFinite(observed) || observed > nowMs + 5 * 60_000) return status === "current" ? 0.8 : 0.55;
  const ageDays = Math.max(0, (nowMs - observed) / 86_400_000);
  const recency = Math.exp(-ageDays / 365);
  return status === "current" ? Math.max(0.65, recency) : recency * 0.8;
}
/**
 * Rank a retrieved shortlist using BM25 relevance, source freshness and the
 * provider's bounded confidence estimate. Invalid and duplicate records are
 * discarded. A source contributes at most two results to reduce source
 * monopolization. No evidence is upgraded to trusted or verified.
 */
export function rankFreshEvidence(query, evidence = [], options = {}) {
  const queryTerms = tokenize(query);
  if (!queryTerms.length || !Array.isArray(evidence)) return [];
  const now = options.now instanceof Date ? options.now.getTime() : Number.isFinite(Date.parse(options.now)) ? Date.parse(options.now) : Date.now();
  const maxResults = Number.isInteger(options.limit) ? clamp(options.limit, 1, 20) : 4;
  const perSourceLimit = Number.isInteger(options.perSourceLimit) ? clamp(options.perSourceLimit, 1, 5) : 2;
  const seenIds = new Set();
  const candidates = evidence.filter((item) => {
    if (!item || typeof item.id !== "string" || !item.id.trim() || typeof item.source !== "string" || !item.source.trim() || typeof item.claim !== "string" || !item.claim.trim()) return false;
    if (seenIds.has(item.id)) return false;
    seenIds.add(item.id);
    return true;
  });
  if (!candidates.length) return [];
  const documents = candidates.map((item) => tokenize([item.sourceTitle, item.sourceSnippet, item.claim].filter(Boolean).join(" ")));
  const rawScores = documents.map((terms) => bm25(queryTerms, terms, documents));
  const maxScore = Math.max(0, ...rawScores);
  if (maxScore <= 0) return [];
  const ranked = candidates.map((item, index) => {
    const lexical = rawScores[index] / maxScore;
    const freshness = freshnessScore(item, now);
    const confidence = Number.isFinite(Number(item.confidence)) ? clamp(Number(item.confidence)) : 0.5;
    const score = lexical * 0.7 + freshness * 0.15 + confidence * 0.15;
    return { item, score, source: sourceKey(item.source), lexical, rawScore: rawScores[index] };
  }).filter((candidate) => candidate.lexical > 0 && candidate.item.freshnessStatus !== "stale" && candidate.item.freshnessStatus !== "superseded" && candidate.item.freshnessStatus !== "not-yet-effective" && candidate.item.freshnessStatus !== "conflict")
    .sort((a, b) => b.score - a.score || b.lexical - a.lexical || a.item.id.localeCompare(b.item.id));
  const sourceCounts = new Map();
  const selected = [];
  for (const candidate of ranked) {
    const count = sourceCounts.get(candidate.source) ?? 0;
    if (count >= perSourceLimit) continue;
    sourceCounts.set(candidate.source, count + 1);
    selected.push({ ...candidate.item, score: Math.round(candidate.rawScore * 10_000) / 1_000 });
    if (selected.length >= maxResults) break;
  }
  return selected;
}

const REQUEST_WORDS = new Set("investigate research verify latest newest recent advances advance provide include give list show find sources source references links evidence publication dates please about study studies paper papers explain summarize summary report happen happens happened happening news today current currently right now tell".split(" "));
const stem = (term) => term.length > 3 && term !== "news" ? term.replace(/s$/, "") : term;
// "uganda" and "ugandan" are the same subject; very short terms must match exactly.
const sameSubject = (a, b) => a === b || (Math.min(a.length, b.length) >= 5 && (a.startsWith(b) || b.startsWith(a)));
/**
 * Drop search results that share no subject word with the question. It only judges questions with at least two
 * subject words, and keeps everything when nothing matches (for example a question in another language).
 */
export function filterFreshRelevantSources(query, sources = []) {
  const subject = [...new Set(tokenize(query).filter((term) => !REQUEST_WORDS.has(term)).map(stem))];
  if (subject.length < 2) return sources;
  const relevant = sources.filter((source) => tokenize(`${source.title ?? ""} ${source.snippet ?? ""}`).map(stem).some((term) => subject.some((wanted) => sameSubject(wanted, term))));
  return relevant.length ? relevant : sources;
}
