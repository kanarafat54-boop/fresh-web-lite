export function evaluateFreshUntrustedInputUse({ untrustedInput = false, sideEffect = false, approved = false, untrustedInputReviewed = false } = {}) {
  if (!untrustedInput) return { allowed: true, reason: "trusted-or-unmarked-input" };
  if (!sideEffect) return { allowed: true, reason: "read-only-tool-receives-untrusted-data" };
  if (approved !== true || untrustedInputReviewed !== true) return { allowed: false, reason: "untrusted-input-to-side-effect-requires-explicit-approval-and-review" };
  return { allowed: true, reason: "untrusted-input-explicitly-reviewed-and-approved" };
}
export function createFreshUntrustedOutputEnvelope({ value, toolId, findings = [], upstream = null }) {
  return {
    trust: "untrusted",
    sourceToolId: typeof toolId === "string" ? toolId : "unknown",
    stage: "tool-output",
    upstream: upstream && typeof upstream === "object" ? upstream : null,
    value,
    findings: Array.isArray(findings) ? findings.slice(0, 80) : [],
  };
}
export function createFreshUntrustedContextEnvelope({ value, stage, sources = [] }) {
  const safeSources = (Array.isArray(sources) ? sources : []).slice(0, 80).map(source => ({
    source: typeof source?.source === "string" ? source.source.slice(0, 160) : "untrusted-input",
    trust: "untrusted",
    excerpt: typeof source?.text === "string" ? source.text.slice(0, 240) : typeof source?.excerpt === "string" ? source.excerpt.slice(0, 240) : "",
  }));
  return { trust: "untrusted", stage: typeof stage === "string" ? stage : "unknown", sources: safeSources, value };
}
export function markFreshEvidenceUntrusted(evidence, stage = "retrieval") {
  return { ...evidence, trust: "untrusted", trustStage: stage, trustSource: typeof evidence?.source === "string" ? evidence.source : "unknown" };
}
export function markFreshMemoryUntrusted(record, stage = "memory-retrieval") {
  return { ...record, trust: "untrusted", trustStage: stage, trustSource: typeof record?.source === "string" ? record.source : "unknown" };
}