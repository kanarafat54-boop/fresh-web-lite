import assert from "node:assert/strict";
import { compareFreshInferenceProfiles, summarizeFreshInferenceProfile } from "../src/core/fresh-ai/FreshInferenceEfficiency.mjs";

const samples = (decodeMs, prefillMs, memory, cacheHits) => Array.from({ length: 30 }, (_, index) => ({
  prefillMs, decodeMs, promptTokens: 100, generatedTokens: 100,
  cacheHits, cacheLookups: 100, peakMemoryBytes: memory,
}));
const baseline = {
  schema: "fresh-inference-profile-v1", workloadHash: "workload-sha-1",
  environmentFingerprint: "cpu-runtime-v1", sampleCount: 30,
  evidenceType: "synthetic-fixture", fixtureOnly: true, independentRunId: "fixture-baseline",
  samples: samples(100, 100, 1_000_000, 10),
};
const candidate = {
  ...baseline, independentRunId: "fixture-candidate",
  samples: samples(5, 80, 800_000, 70),
};
const summary = summarizeFreshInferenceProfile(baseline);
assert.equal(summary.status, "fixture");
assert.equal(summary.sampleCount, 30);
assert.equal(summary.cacheHitRate, 0.1);
assert.equal(summary.decodeTokensPerSecond, 1000);
const comparison = compareFreshInferenceProfiles(baseline, candidate);
assert.equal(comparison.status, "fixture-comparison");
assert.equal(comparison.throughputImprovementX, 20);
assert.equal(comparison.meets20xTarget, true);
assert.equal(comparison.capabilityClaimAllowed, false, "no profile can automatically authorize a capability claim");
assert.equal(comparison.evidenceEligibleForIndependentReview, false);
assert.equal(comparison.independentReviewRequired, false, "fixture-only comparisons cannot trigger a real capability review");
assert.equal(comparison.candidate.cacheHitRate, 0.7);

const tooSmall = { ...baseline, sampleCount: 2, samples: baseline.samples.slice(0, 2) };
assert.equal(summarizeFreshInferenceProfile(tooSmall).status, "insufficient-samples");
assert.equal(compareFreshInferenceProfiles(tooSmall, candidate).status, "insufficient-samples");

const differentWorkload = { ...candidate, workloadHash: "different-workload" };
assert.equal(compareFreshInferenceProfiles(baseline, differentWorkload).status, "incomparable");

const invalid = { ...baseline, samples: [{ ...baseline.samples[0], cacheHits: 101 }] };
assert.equal(summarizeFreshInferenceProfile(invalid).status, "invalid");

console.log("Fresh inference efficiency profile contract: PASS (latency, throughput, memory, KV-cache hit rate, 20x evidence gate)");
