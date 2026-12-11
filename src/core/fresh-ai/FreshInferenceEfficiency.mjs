/**
 * Comparable inference profiling and 20x target verification.
 * This module measures profiles; it does not change inference execution or enable caching.
 */
function finiteNonNegative(value) {
  return Number.isFinite(value) && value >= 0;
}
function percentile(values, fraction) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)];
}
export function summarizeFreshInferenceProfile(profile) {
  const errors = [];
  if (!profile || profile.schema !== "fresh-inference-profile-v1") errors.push("profile-schema-invalid");
  if (typeof profile?.workloadHash !== "string" || !profile.workloadHash) errors.push("workload-hash-missing");
  if (typeof profile?.environmentFingerprint !== "string" || !profile.environmentFingerprint) errors.push("environment-fingerprint-missing");
  if (!Array.isArray(profile?.samples) || !profile.samples.length) errors.push("profile-samples-empty");
  if (profile?.sampleCount !== profile?.samples?.length) errors.push("sample-count-mismatch");
  for (const [index, sample] of (Array.isArray(profile?.samples) ? profile.samples : []).entries()) {
    if (!sample || !finiteNonNegative(sample.prefillMs) || !finiteNonNegative(sample.decodeMs) || sample.prefillMs <= 0 || sample.decodeMs <= 0) errors.push("sample-" + index + "-latency-invalid");
    if (!Number.isInteger(sample.promptTokens) || sample.promptTokens < 1 || !Number.isInteger(sample.generatedTokens) || sample.generatedTokens < 1) errors.push("sample-" + index + "-token-count-invalid");
    if (!Number.isInteger(sample.cacheHits) || sample.cacheHits < 0 || !Number.isInteger(sample.cacheLookups) || sample.cacheLookups < 0 || sample.cacheHits > sample.cacheLookups) errors.push("sample-" + index + "-cache-count-invalid");
    if (!finiteNonNegative(sample.peakMemoryBytes) || sample.peakMemoryBytes <= 0) errors.push("sample-" + index + "-memory-invalid");
  }
  if (errors.length) return { status: "invalid", errors };
  const samples = profile.samples;
  const promptTokens = samples.reduce((sum, sample) => sum + sample.promptTokens, 0);
  const generatedTokens = samples.reduce((sum, sample) => sum + sample.generatedTokens, 0);
  const prefillMs = samples.reduce((sum, sample) => sum + sample.prefillMs, 0);
  const decodeMs = samples.reduce((sum, sample) => sum + sample.decodeMs, 0);
  const cacheHits = samples.reduce((sum, sample) => sum + sample.cacheHits, 0);
  const cacheLookups = samples.reduce((sum, sample) => sum + sample.cacheLookups, 0);
  const latency = samples.map(sample => sample.prefillMs + sample.decodeMs);
  const sampleCount = samples.length;
  return {
    status: profile.fixtureOnly === true || profile.evidenceType === "synthetic-fixture" ? "fixture" : sampleCount >= 30 && profile.evidenceType === "measured" ? "measured" : sampleCount >= 30 ? "unverified" : "insufficient-samples",
    sampleCount,
    workloadHash: profile.workloadHash,
    environmentFingerprint: profile.environmentFingerprint,
    decodeTokensPerSecond: Number((generatedTokens / (decodeMs / 1000)).toFixed(3)),
    prefillTokensPerSecond: Number((promptTokens / (prefillMs / 1000)).toFixed(3)),
    p50LatencyMs: percentile(latency, 0.5),
    p95LatencyMs: percentile(latency, 0.95),
    peakMemoryBytes: Math.max(...samples.map(sample => sample.peakMemoryBytes)),
    cacheHitRate: cacheLookups ? Number((cacheHits / cacheLookups).toFixed(6)) : null,
    evidenceType: profile.evidenceType ?? "unspecified",
    independentRunId: profile.independentRunId ?? null,
    fixtureOnly: profile.fixtureOnly === true,
  };
}
export function compareFreshInferenceProfiles(baselineProfile, candidateProfile) {
  const baseline = summarizeFreshInferenceProfile(baselineProfile);
  const candidate = summarizeFreshInferenceProfile(candidateProfile);
  if (baseline.status === "invalid" || candidate.status === "invalid") {
    return { status: "invalid", baselineErrors: baseline.errors ?? [], candidateErrors: candidate.errors ?? [], capabilityClaimAllowed: false };
  }
  if (baseline.sampleCount < 30 || candidate.sampleCount < 30) {
    return { status: "insufficient-samples", baseline, candidate, capabilityClaimAllowed: false };
  }
  if (baseline.workloadHash !== candidate.workloadHash || baseline.environmentFingerprint !== candidate.environmentFingerprint) {
    return { status: "incomparable", baseline, candidate, capabilityClaimAllowed: false, reason: "workload-and-environment-must-match" };
  }
  const fixtureComparison = baseline.status === "fixture" || candidate.status === "fixture";
  const throughputX = Number((candidate.decodeTokensPerSecond / baseline.decodeTokensPerSecond).toFixed(3));
  const p95LatencyReductionPercent = Number(((baseline.p95LatencyMs - candidate.p95LatencyMs) / baseline.p95LatencyMs * 100).toFixed(2));
  const peakMemoryReductionPercent = Number(((baseline.peakMemoryBytes - candidate.peakMemoryBytes) / baseline.peakMemoryBytes * 100).toFixed(2));
  const meets20xTarget = throughputX >= 20 && candidate.p95LatencyMs <= baseline.p95LatencyMs && candidate.peakMemoryBytes <= baseline.peakMemoryBytes;
  const evidenceEligibleForIndependentReview = baseline.status === "measured" && candidate.status === "measured" && baseline.evidenceType === "measured" && candidate.evidenceType === "measured" &&
    baseline.fixtureOnly !== true && candidate.fixtureOnly !== true &&
    typeof baseline.independentRunId === "string" && typeof candidate.independentRunId === "string" &&
    baseline.independentRunId !== candidate.independentRunId;
  return {
    status: fixtureComparison ? "fixture-comparison" : baseline.status === "measured" && candidate.status === "measured" ? "comparable" : "comparable-unverified",
    throughputImprovementX: throughputX,
    p95LatencyReductionPercent,
    peakMemoryReductionPercent,
    cacheHitRateDelta: baseline.cacheHitRate === null || candidate.cacheHitRate === null ? null : Number((candidate.cacheHitRate - baseline.cacheHitRate).toFixed(6)),
    meets20xTarget,
    evidenceEligibleForIndependentReview,
    capabilityClaimAllowed: false,
    independentReviewRequired: meets20xTarget && evidenceEligibleForIndependentReview,
    baseline,
    candidate,
    note: "A 20x target is not a result. Capability claims require independently recorded, non-fixture runs on the same workload and environment.",
  };
}
