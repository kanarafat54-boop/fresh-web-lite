import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evaluateEvidence, validateRegistry } from "./fresh-trusted-source-registry.mjs";

const empty = JSON.parse(readFileSync("data/fresh-ai/trusted-source-registry.v1.json", "utf8"));
assert.deepEqual(validateRegistry(empty), { valid: true, errors: [] });
const sample = [{ url: "https://example.org/a", excerpt: "Evidence A", retrievedAt: new Date().toISOString() },
  { url: "https://example.net/b", excerpt: "Evidence B", retrievedAt: new Date().toISOString() }];
const bootstrap = evaluateEvidence(sample, empty);
assert.equal(bootstrap.eligible, false, "empty registry must fail closed");
assert.equal(bootstrap.promotionAllowed, false);

const populated = {
  ...empty,
  sources: [
    { id: "official-a", host: "a.example.org", authorityTier: 1, independenceGroup: "publisher-a", verifiedPublisher: true, status: "active" },
    { id: "official-b", host: "b.example.org", authorityTier: 1, independenceGroup: "publisher-b", verifiedPublisher: true, status: "active" },
  ],
};
const now = Date.now();
const evidence = [
  { url: "https://a.example.org/a", excerpt: "supports", retrievedAt: new Date(now).toISOString(), stance: "supports" },
  { url: "https://b.example.org/b", excerpt: "contradicts", retrievedAt: new Date(now).toISOString(), stance: "contradicts" },
];
const corroborated = evaluateEvidence(evidence.map((item) => ({ ...item, stance: "supports" })), populated, { now, claimKey: "claim-1" });
assert.equal(corroborated.eligible, true, "trusted independent fresh evidence should pass the evidence gate");
assert.equal(corroborated.promotionAllowed, false, "evidence eligibility must never itself promote knowledge");

const conflict = evaluateEvidence(evidence, populated, { now, claimKey: "claim-1" });
assert.equal(conflict.eligible, false);
assert.equal(conflict.contradictionDetected, true);
assert.ok(conflict.reasons.includes("material-contradiction-detected"));
assert.equal(conflict.promotionAllowed, false);

const refuted = evaluateEvidence(evidence.map((item) => ({ ...item, stance: "contradicts" })), populated, { now, claimKey: "claim-refuted" });
assert.equal(refuted.eligible, false, "a claim contradicted by every source must fail closed");
assert.ok(refuted.reasons.includes("claim-lacks-supporting-evidence"));

const missingStance = evaluateEvidence(evidence.map(({ stance, ...item }) => item), populated, { now, claimKey: "claim-unknown" });
assert.equal(missingStance.eligible, false, "missing stance must never qualify as corroboration");
assert.ok(missingStance.reasons.includes("evidence-stance-missing-or-invalid"));

// Opposing evidence about different claims must not be conflated into one contradiction.
const separateClaims = evaluateEvidence([
  { ...evidence[0], stance: "supports", claimKey: "claim-a" },
  { ...evidence[1], stance: "contradicts", claimKey: "claim-b" },
], populated, { now });
assert.equal(separateClaims.eligible, false, "a claim with only contradictory evidence is not eligible");
assert.equal(separateClaims.contradictionDetected, false, "different claims must not be conflated as a contradiction");
assert.ok(separateClaims.reasons.includes("claim-lacks-supporting-evidence"));

// Independent sources cannot be pooled across unrelated claims.
const pooledClaims = evaluateEvidence([
  { ...evidence[0], stance: "supports", claimKey: "claim-one" },
  { ...evidence[1], stance: "supports", claimKey: "claim-two" },
], populated, { now });
assert.equal(pooledClaims.eligible, false, "each claim must meet its own independent-source threshold");
assert.ok(pooledClaims.reasons.includes("claim-independent-source-groups-insufficient"));

const sameOwner = { ...populated, sources: populated.sources.map((source) => ({ ...source, independenceGroup: "same-owner" })) };
const dependent = evaluateEvidence(evidence, sameOwner, { now });
const normalizedSameOwner = {
  ...populated,
  sources: [
    { ...populated.sources[0], independenceGroup: "Publisher-A" },
    { ...populated.sources[1], independenceGroup: " publisher-a " },
  ],
};
const normalizedDependent = evaluateEvidence(evidence, normalizedSameOwner, { now });
assert.equal(normalizedDependent.eligible, false, "case and whitespace variants must not manufacture independent publishers");
assert.ok(normalizedDependent.reasons.includes("independent-source-groups-insufficient"));

assert.equal(dependent.eligible, false, "two hosts under one publisher group are not independent");
assert.ok(dependent.reasons.includes("independent-source-groups-insufficient"));

const stale = evaluateEvidence(evidence.map((item) => ({ ...item, retrievedAt: "2020-01-01T00:00:00.000Z" })), populated, { now });
assert.equal(stale.eligible, false);
assert.ok(stale.reasons.includes("evidence-stale-or-undated"));

const unregistered = evaluateEvidence(sample, populated, { now });
assert.equal(unregistered.eligible, false);
console.log("Fresh trusted-source registry tests passed; promotion remains disabled.");
