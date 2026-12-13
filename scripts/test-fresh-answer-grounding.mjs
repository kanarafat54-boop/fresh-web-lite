import assert from "node:assert/strict";
import { detectFreshEvidenceConflicts, groundFreshAnswer, summarizeFreshGrounding } from "../src/core/fresh-ai/FreshAnswerGrounding.mjs";

const evidence = [
  { id: "src-uganda", source: "https://example.org/uganda", claim: "Kampala is the capital city of Uganda.", confidence: 0.99 },
  { id: "src-weather", source: "https://example.org/weather", claim: "Kampala has a tropical wet and dry climate.", confidence: 0.9 },
];
const claims = groundFreshAnswer(
  "Kampala is the capital city of Uganda. Kampala has a tropical wet and dry climate. The city was founded by aliens in 2040.",
  evidence,
);
assert.equal(claims.length, 3);
assert.deepEqual(claims[0].support.evidenceIds, ["src-uganda"]);
assert.deepEqual(claims[1].support.evidenceIds, ["src-weather"]);
assert.equal(claims[2].support.status, "unsupported");
assert.deepEqual(claims[2].support.evidenceIds, []);
assert.ok(claims.every((claim) => claim.correctness === "not-assessed"));
assert.ok(claims.every((claim) => claim.truth === "UNCERTAIN"), "source alignment must not be represented as verified truth");
assert.equal(summarizeFreshGrounding(claims).sourceAlignedCount, 2);
assert.equal(summarizeFreshGrounding(claims).unsupportedCount, 1);
assert.equal(groundFreshAnswer("No citations available.", []).every((claim) => claim.support.status === "unsupported"), true);
assert.equal(groundFreshAnswer("A fabricated statement with no support.", [{ id: "empty", source: "https://example.org", claim: "", confidence: 1 }])[0].support.status, "unsupported", "empty source claims must never match by empty-string substring");

const conflictReport = detectFreshEvidenceConflicts([
  { id: "capital-a", source: "https://atlas-a.example/nambara", conflictGroupId: "nambara-capital", claim: "Nambara's capital is Luma." },
  { id: "capital-b", source: "https://atlas-b.example/nambara", conflictGroupId: "nambara-capital", claim: "Nambara's capital is Sero." },
  { id: "same-a", source: "https://one.example/fact", conflictGroupId: "same-fact", claim: "The pilot began in Luma." },
  { id: "same-b", source: "https://two.example/fact", conflictGroupId: "same-fact", claim: "The pilot began in Luma." },
]);
assert.equal(conflictReport.length, 1);
assert.equal(conflictReport[0].conflictGroupId, "nambara-capital");
assert.equal(conflictReport[0].status, "conflicting-evidence");
assert.deepEqual(conflictReport[0].evidenceIds, ["capital-a", "capital-b"]);
assert.equal(detectFreshEvidenceConflicts(null).length, 0);
assert.equal(detectFreshEvidenceConflicts([
  { id: "missing-group", source: "https://example.org", claim: "A claim without conflict metadata." },
]).length, 0);

console.log("Fresh answer claim grounding tests: PASS");
