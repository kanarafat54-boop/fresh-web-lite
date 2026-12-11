/**
 * Fresh AI low-resource language evaluation gate.
 * This module scores only explicitly approved, human-reviewed evaluation records.
 * It never authorizes training, data ingestion, or capability promotion.
 */
const TASKS = new Set([
  "translation","dialogue-context","coreference","register-consistency","cultural-grounding",
  "code-switching","spelling-variation","transliteration","question-answering",
  "abstention","speech-transcription","speech-synthesis"
]);
const normalize = (value) => String(value ?? "").normalize("NFKC").replace(/\s+/gu, " ").trim();
function ngramCounts(value, n) {
  const chars = Array.from(normalize(value).toLocaleLowerCase());
  const counts = new Map();
  if (chars.length < n) return counts;
  for (let i = 0; i <= chars.length - n; i += 1) {
    const gram = chars.slice(i, i + n).join("");
    counts.set(gram, (counts.get(gram) ?? 0) + 1);
  }
  return counts;
}
/** Unicode-aware chrF-style diagnostic score; not a substitute for human review. */
export function computeFreshChrF(reference, hypothesis, options = {}) {
  const ref = normalize(reference), hyp = normalize(hypothesis);
  if (!ref && !hyp) return 1;
  if (!ref || !hyp) return 0;
  const maxN = Number.isInteger(options.maxN) ? Math.max(1, Math.min(6, options.maxN)) : 6;
  const beta = Number.isFinite(options.beta) ? Math.max(0.1, Math.min(5, options.beta)) : 2;
  const betaSquared = beta * beta;
  const scores = [];
  for (let n = 1; n <= maxN; n += 1) {
    const reference = ngramCounts(ref, n), predicted = ngramCounts(hyp, n);
    const referenceTotal = [...reference.values()].reduce((sum, count) => sum + count, 0);
    const predictedTotal = [...predicted.values()].reduce((sum, count) => sum + count, 0);
    if (!referenceTotal || !predictedTotal) continue;
    let overlap = 0;
    for (const [gram, count] of predicted) overlap += Math.min(count, reference.get(gram) ?? 0);
    const precision = overlap / predictedTotal;
    const recall = overlap / referenceTotal;
    const denominator = betaSquared * precision + recall;
    scores.push(denominator ? (1 + betaSquared) * precision * recall / denominator : 0);
  }
  return scores.length ? Number((scores.reduce((sum, score) => sum + score, 0) / scores.length).toFixed(6)) : 0;
}
export function validateFreshLanguageEvaluationRecords(manifest, records, options = {}) {
  const errors = [];
  if (!manifest || manifest.schema !== "fresh-ai-african-language-evaluation-sources-v1") errors.push("manifest-schema-invalid");
  if (manifest?.evaluationOnly !== true || manifest?.trainingAllowed !== false || manifest?.productionPromotionAllowed !== false) errors.push("evaluation-only-policy-invalid");
  if (!Array.isArray(records) || records.length === 0) errors.push("evaluation-records-empty");
  const languageCodes = new Set((manifest?.languages ?? []).map(item => item?.code).filter(code => typeof code === "string"));
  const sources = new Map((manifest?.sources ?? []).filter(item => item && typeof item.id === "string").map(item => [item.id, item]));
  const seenIds = new Set(), groupSplits = new Map();
  const now = options.now instanceof Date ? options.now.getTime() : Number.isFinite(Date.parse(options.now)) ? Date.parse(options.now) : Date.now();
  for (const [index, record] of (Array.isArray(records) ? records : []).entries()) {
    const prefix = "record-" + (index + 1) + ":";
    if (!record || typeof record !== "object" || Array.isArray(record)) { errors.push(prefix + "record-invalid"); continue; }
    if (typeof record.id !== "string" || !record.id.trim() || seenIds.has(record.id)) errors.push(prefix + "id-missing-or-duplicate");
    else seenIds.add(record.id);
    if (!languageCodes.has(record.languageCode)) errors.push(prefix + "language-not-registered");
    if (!TASKS.has(record.task)) errors.push(prefix + "task-not-supported");
    if (record.split !== "test") errors.push(prefix + "evaluation-record-not-held-out");
    if (typeof record.sourceGroupId !== "string" || !record.sourceGroupId.trim()) errors.push(prefix + "source-group-missing");
    else {
      const previous = groupSplits.get(record.sourceGroupId);
      if (previous && previous !== record.split) errors.push(prefix + "source-group-cross-split");
      groupSplits.set(record.sourceGroupId, record.split);
    }
    const source = sources.get(record.sourceId);
    if (!source) errors.push(prefix + "source-not-registered");
    else if (source.evaluationAllowed !== true || source.licenseStatus !== "verified" || source.accessStatus !== "approved") errors.push(prefix + "source-not-approved-for-evaluation");
    if (record.humanReviewed !== true || record.reviewerRole !== "native-speaker" || record.reviewerLanguageCode !== record.languageCode || typeof record.reviewerId !== "string" || !record.reviewerId.trim()) errors.push(prefix + "native-speaker-review-required");
    const reviewedAt = Date.parse(record.reviewedAt ?? "");
    if (!Number.isFinite(reviewedAt) || reviewedAt > now + 5 * 60_000) errors.push(prefix + "review-timestamp-invalid");
    for (const field of ["prompt","reference","prediction"]) {
      if (typeof record[field] !== "string" || !record[field].trim() || record[field].length > 12000) errors.push(prefix + field + "-invalid");
    }
  }
  return { eligible: errors.length === 0, errors, recordCount: Array.isArray(records) ? records.length : 0, sourceGroupCount: groupSplits.size };
}
export function evaluateFreshLowResourceLanguages(manifest, records, options = {}) {
  const gate = validateFreshLanguageEvaluationRecords(manifest, records, options);
  if (!gate.eligible) return {
    status: "blocked",
    reasons: gate.errors,
    exampleCount: gate.recordCount,
    trainingAllowed: false,
    capabilityPromotionAllowed: false,
  };
  const byLanguage = {}, byTask = {};
  const scores = records.map(record => {
    const score = computeFreshChrF(record.reference, record.prediction);
    const entry = { languageCode: record.languageCode, task: record.task, score, exactMatch: normalize(record.reference) === normalize(record.prediction), fixtureOnly: record.fixtureOnly === true };
    byLanguage[record.languageCode] ??= [];
    byLanguage[record.languageCode].push(score);
    byTask[record.task] ??= [];
    byTask[record.task].push(score);
    return entry;
  });
  const average = values => Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(6));
  return {
    status: "diagnostic-only",
    exampleCount: records.length,
    languageCount: Object.keys(byLanguage).length,
    taskCount: Object.keys(byTask).length,
    meanChrF: average(scores.map(item => item.score)),
    exactMatchRate: average(scores.map(item => item.exactMatch ? 1 : 0)),
    byLanguage: Object.fromEntries(Object.entries(byLanguage).sort(([a],[b]) => a.localeCompare(b)).map(([key,values]) => [key,{exampleCount:values.length,meanChrF:average(values)}])),
    byTask: Object.fromEntries(Object.entries(byTask).sort(([a],[b]) => a.localeCompare(b)).map(([key,values]) => [key,{exampleCount:values.length,meanChrF:average(values)}])),
    fixtureOnlyCount: scores.filter(item => item.fixtureOnly).length,
    trainingAllowed: false,
    capabilityPromotionAllowed: false,
    note: "Character n-gram scores are diagnostic only. Native-speaker review and independent task-specific evaluation remain mandatory.",
  };
}
