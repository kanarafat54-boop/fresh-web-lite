import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { evaluateFreshLowResourceLanguages, computeFreshChrF, validateFreshLanguageEvaluationRecords } from "../src/core/fresh-ai/FreshLowResourceLanguageEvaluation.mjs";

const registry = JSON.parse(await readFile(new URL("../data/fresh-ai/african-language-evaluation-sources.v1.json", import.meta.url), "utf8"));
assert.equal(registry.evaluationOnly, true);
assert.equal(registry.trainingAllowed, false);
assert.equal(registry.productionPromotionAllowed, false);
assert.ok(registry.languages.some(language => language.code === "lug"));
assert.ok(registry.languages.some(language => language.code === "swa"));
assert.ok(registry.languages.length >= 31);
assert.equal(registry.sources.find(source => source.id === "sunbird-salt").accessStatus, "gated");
assert.equal(registry.sources.find(source => source.id === "sunbird-salt-31").licenseStatus, "unverified");
const nileTools = registry.sources.find(source => source.id === "carthigan-nile-luganda-tools-v1-1");
assert.equal(nileTools.licenseStatus, "verified");
assert.equal(nileTools.accessStatus, "public");
assert.equal(nileTools.evaluationAllowed, false, "native-speaker and permission review must gate benchmark use");
assert.equal(nileTools.trainingAllowed, false);
assert.equal(nileTools.nativeSpeakerReviewRequired, true);
assert.equal(nileTools.nativeSpeakerReviewStatus, "pending");
const afriqa = registry.sources.find(source => source.id === "masakhane-afriqa");
assert.equal(afriqa.licenseStatus, "conflicting");
assert.equal(afriqa.evaluationAllowed, false);
assert.equal(afriqa.trainingAllowed, false);
for (const id of ["masakhane-masakhanews", "masakhane-masakhapos"]) {
  const source = registry.sources.find(item => item.id === id);
  assert.equal(source.licenseStatus, "conflicting");
  assert.equal(source.evaluationAllowed, false);
  assert.equal(source.trainingAllowed, false);
}



assert.equal(computeFreshChrF("Āfrican language", "Āfrican language"), 1, "NFKC must normalize canonically equivalent Unicode text");
assert.equal(computeFreshChrF("Luganda sample", "Luganda sample"), 1);
assert.ok(computeFreshChrF("Luganda sample", "Swahili sample") < 1);
assert.equal(computeFreshChrF("reference", ""), 0);

const approvedFixtureManifest = {
  schema: registry.schema,
  evaluationOnly: true,
  trainingAllowed: false,
  productionPromotionAllowed: false,
  languages: [{ code: "lug" }, { code: "swa" }],
  sources: [{ id: "synthetic-fixture", evaluationAllowed: true, licenseStatus: "verified", accessStatus: "approved" }],
};
const records = [
  { id: "fixture-lug-1", languageCode: "lug", task: "translation", split: "test", sourceId: "synthetic-fixture", sourceGroupId: "scenario-1", humanReviewed: true, reviewerId: "native-reviewer-fixture", reviewerRole: "native-speaker", reviewerLanguageCode: "lug", reviewedAt: "2026-12-10T10:00:00.000Z", prompt: "synthetic fixture only", reference: "fixture alpha", prediction: "fixture alpha", fixtureOnly: true },
  { id: "fixture-swa-1", languageCode: "swa", task: "code-switching", split: "test", sourceId: "synthetic-fixture", sourceGroupId: "scenario-2", humanReviewed: true, reviewerId: "native-reviewer-fixture", reviewerRole: "native-speaker", reviewerLanguageCode: "swa", reviewedAt: "2026-12-10T10:00:00.000Z", prompt: "synthetic fixture only", reference: "habari fixture", prediction: "habari fixture", fixtureOnly: true },
];
const gate = validateFreshLanguageEvaluationRecords(approvedFixtureManifest, records, { now: "2026-12-11T00:00:00.000Z" });
assert.equal(gate.eligible, true);
const report = evaluateFreshLowResourceLanguages(approvedFixtureManifest, records, { now: "2026-12-11T00:00:00.000Z" });
assert.equal(report.status, "diagnostic-only");
assert.equal(report.meanChrF, 1);
assert.equal(report.languageCount, 2);
assert.equal(report.trainingAllowed, false);
assert.equal(report.capabilityPromotionAllowed, false);
assert.equal(report.fixtureOnlyCount, 2);

const blocked = evaluateFreshLowResourceLanguages(registry, [
  { ...records[0], sourceId: "sunbird-salt" },
], { now: "2026-12-11T00:00:00.000Z" });
assert.equal(blocked.status, "blocked", "gated or unverified sources must not be evaluated as approved data");
assert.ok(blocked.reasons.includes("record-1:source-not-approved-for-evaluation"));
const nileBlocked = evaluateFreshLowResourceLanguages(registry, [
  { ...records[0], sourceId: "carthigan-nile-luganda-tools-v1-1" },
], { now: "2026-12-11T00:00:00.000Z" });
assert.equal(nileBlocked.status, "blocked", "public access and Apache licensing do not bypass native-speaker and permission review");
assert.ok(nileBlocked.reasons.includes("record-1:source-not-approved-for-evaluation"));

const afriqaBlocked = evaluateFreshLowResourceLanguages(registry, [
  { ...records[0], sourceId: "masakhane-afriqa" },
], { now: "2026-12-11T00:00:00.000Z" });
assert.equal(afriqaBlocked.status, "blocked", "AfriQA must remain blocked until its license conflict is resolved");
for (const id of ["masakhane-masakhanews", "masakhane-masakhapos"]) {
  const blockedSource = evaluateFreshLowResourceLanguages(registry, [
    { ...records[0], sourceId: id },
  ], { now: "2026-12-11T00:00:00.000Z" });
  assert.equal(blockedSource.status, "blocked", id + " must remain blocked until its license conflict is resolved");
}



const unreviewed = validateFreshLanguageEvaluationRecords(approvedFixtureManifest, [
  { ...records[0], humanReviewed: false, reviewerId: "" },
], { now: "2026-12-11T00:00:00.000Z" });
assert.equal(unreviewed.eligible, false);
assert.ok(unreviewed.errors.includes("record-1:native-speaker-review-required"));

const trainLeak = validateFreshLanguageEvaluationRecords(approvedFixtureManifest, [
  { ...records[0], split: "train" },
], { now: "2026-12-11T00:00:00.000Z" });
assert.equal(trainLeak.eligible, false);
assert.ok(trainLeak.errors.includes("record-1:evaluation-record-not-held-out"));

console.log("Fresh low-resource language evaluation gate: PASS (31-language registry, Unicode metrics, access/license gate, native-review gate, held-out-only)");
