import assert from "node:assert/strict";
import { evaluateFreshJudgeCalibration } from "../src/core/fresh-ai/FreshJudgeCalibration.mjs";

const makeCase = index => ({
  id: "case-" + index, humanWinner: index % 4 === 0 ? "tie" : "A",
  order1Winner: index % 4 === 0 ? "tie" : "A",
  order2Winner: index % 4 === 0 ? "tie" : "A",
  lengthPerturbationWinner: index % 4 === 0 ? "tie" : "A",
  identitySwapWinner: index % 4 === 0 ? "tie" : "A",
  repeatWinners: Array(3).fill(index % 4 === 0 ? "tie" : "A"),
  humanReviewed: true, reviewerId: "reviewer-fixture", reviewerRole: "domain-expert", candidateIdentitiesMasked: true,
});
const calibration = {
  schema: "fresh-judge-calibration-v1", judgeVersion: "fixture-judge-v1",
  humanLabelSetHash: "a".repeat(64), fixtureOnly: true,
  cases: Array.from({ length: 30 }, (_, index) => makeCase(index)),
};
const report = evaluateFreshJudgeCalibration(calibration);
assert.equal(report.status, "fixture-calibrated");
assert.equal(report.metrics.humanAgreement, 1);
assert.equal(report.metrics.orderInvariance, 1);
assert.equal(report.metrics.lengthStability, 1);
assert.equal(report.metrics.identitySwapStability, 1);
assert.equal(report.metrics.repeatConsistency, 1);
assert.equal(report.fixtureOnly, true);
assert.equal(report.benchmarkPromotionAllowed, false);
assert.equal(report.independentHumanReviewRequired, true);

const orderBiased = structuredClone(calibration);
orderBiased.cases[0].order2Winner = "B";
assert.equal(evaluateFreshJudgeCalibration(orderBiased).status, "fixture-calibration-failed");

const lengthBiased = structuredClone(calibration);
lengthBiased.cases[0].lengthPerturbationWinner = "B";
assert.equal(evaluateFreshJudgeCalibration(lengthBiased).status, "fixture-calibration-failed");

const identityBiased = structuredClone(calibration);
identityBiased.cases[0].identitySwapWinner = "B";
assert.equal(evaluateFreshJudgeCalibration(identityBiased).status, "fixture-calibration-failed");

const unstable = structuredClone(calibration);
unstable.cases[0].repeatWinners[2] = "B";
assert.equal(evaluateFreshJudgeCalibration(unstable).status, "fixture-calibration-failed");

const tooSmall = { ...calibration, cases: calibration.cases.slice(0, 10) };
assert.equal(evaluateFreshJudgeCalibration(tooSmall).status, "insufficient-samples");

const unreviewed = structuredClone(calibration);
unreviewed.cases[0].candidateIdentitiesMasked = false;
assert.equal(evaluateFreshJudgeCalibration(unreviewed).status, "invalid");

console.log("Fresh judge calibration contract: PASS (human agreement, order, length, identity, repeatability, no auto-promotion)");
