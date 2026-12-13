import { createHash } from "node:crypto";
/**
 * Fresh AI evaluator calibration contract.
 * Human-reviewed labels are the reference; this module never promotes a benchmark automatically.
 */
const WINNERS = new Set(["A", "B", "tie"]);
export function evaluateFreshJudgeCalibration(calibration, options = {}) {
  const errors = [];
  if (!calibration || calibration.schema !== "fresh-judge-calibration-v1") errors.push("calibration-schema-invalid");
  if (typeof calibration?.judgeVersion !== "string" || !calibration.judgeVersion) errors.push("judge-version-missing");
  if (typeof calibration?.humanLabelSetHash !== "string" || !/^[0-9a-f]{64}$/.test(calibration.humanLabelSetHash)) errors.push("human-label-set-hash-invalid");
  if (!Array.isArray(calibration?.cases) || !calibration.cases.length) errors.push("calibration-cases-empty");
  const cases = Array.isArray(calibration?.cases) ? calibration.cases : [];
  const ids = new Set();
  let humanMatches = 0, orderStable = 0, lengthStable = 0, identityStable = 0, repeatStable = 0;
  for (const [index, item] of cases.entries()) {
    const prefix = "case-" + (index + 1) + ":";
    if (!item || typeof item !== "object" || Array.isArray(item)) { errors.push(prefix + "case-invalid"); continue; }
    if (typeof item.id !== "string" || !item.id.trim() || ids.has(item.id)) errors.push(prefix + "id-missing-or-duplicate");
    else ids.add(item.id);
    for (const field of ["humanWinner","order1Winner","order2Winner","lengthPerturbationWinner","identitySwapWinner"]) {
      if (!WINNERS.has(item[field])) errors.push(prefix + field + "-invalid");
    }
    if (item.humanReviewed !== true || item.reviewerRole !== "domain-expert" || typeof item.reviewerId !== "string" || !item.reviewerId.trim()) errors.push(prefix + "human-review-required");
    if (item.candidateIdentitiesMasked !== true) errors.push(prefix + "candidate-identities-not-masked");
    if (!Array.isArray(item.repeatWinners) || item.repeatWinners.length < 3 || item.repeatWinners.some(value => !WINNERS.has(value))) errors.push(prefix + "repeat-samples-invalid");
    if (WINNERS.has(item.humanWinner) && item.order1Winner === item.humanWinner) humanMatches += 1;
    if (item.order1Winner === item.order2Winner) orderStable += 1;
    if (item.order1Winner === item.lengthPerturbationWinner) lengthStable += 1;
    if (item.order1Winner === item.identitySwapWinner) identityStable += 1;
    if (Array.isArray(item.repeatWinners) && item.repeatWinners.length >= 3 && item.repeatWinners.every(value => value === item.order1Winner)) repeatStable += 1;
  }
  if (errors.length) return { status: "invalid", errors, benchmarkPromotionAllowed: false };
  const canonicalHumanLabels = cases
    .map(item => ({ id: item.id, humanWinner: item.humanWinner }))
    .sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
  const computedHumanLabelSetHash = createHash("sha256")
    .update(JSON.stringify(canonicalHumanLabels), "utf8")
    .digest("hex");
  if (calibration.humanLabelSetHash !== computedHumanLabelSetHash) {
    return { status: "invalid", errors: ["human-label-set-hash-mismatch"], benchmarkPromotionAllowed: false };
  }
  const count = cases.length;
  const minimumCases = Number.isInteger(options.minimumCases) ? Math.max(1, options.minimumCases) : 30;
  const minimumHumanAgreement = Number.isFinite(options.minimumHumanAgreement) ? Math.max(0, Math.min(1, options.minimumHumanAgreement)) : 0.8;
  const rate = value => Number((value / count).toFixed(4));
  const metrics = {
    caseCount: count,
    humanAgreement: rate(humanMatches),
    orderInvariance: rate(orderStable),
    lengthStability: rate(lengthStable),
    identitySwapStability: rate(identityStable),
    repeatConsistency: rate(repeatStable),
  };
  if (count < minimumCases) return { status: "insufficient-samples", metrics, benchmarkPromotionAllowed: false };
  const calibrated = metrics.humanAgreement >= minimumHumanAgreement &&
    metrics.orderInvariance === 1 && metrics.lengthStability === 1 &&
    metrics.identitySwapStability === 1 && metrics.repeatConsistency === 1;
  return {
    status: calibration.fixtureOnly === true ? calibrated ? "fixture-calibrated" : "fixture-calibration-failed" : calibrated ? "calibrated-for-assisted-evaluation" : "calibration-failed",
    calibrated,
    metrics,
    fixtureOnly: calibration.fixtureOnly === true,
    benchmarkPromotionAllowed: false,
    independentHumanReviewRequired: true,
    note: "Calibration is specific to this judge version and human label set. It does not authorize benchmark promotion or replace expert review.",
  };
}
