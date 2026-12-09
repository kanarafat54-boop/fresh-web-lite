export function evaluateFreshUntrustedInputUse({ untrustedInput = false, sideEffect = false, approved = false, untrustedInputReviewed = false } = {}) {
  if (!untrustedInput) return { allowed: true, reason: "trusted-or-unmarked-input" };
  if (!sideEffect) return { allowed: true, reason: "read-only-tool-receives-untrusted-data" };
  if (approved !== true || untrustedInputReviewed !== true) {
    return { allowed: false, reason: "untrusted-input-to-side-effect-requires-explicit-approval-and-review" };
  }
  return { allowed: true, reason: "untrusted-input-explicitly-reviewed-and-approved" };
}

export function createFreshUntrustedOutputEnvelope({ value, toolId, findings = [] }) {
  return {
    trust: "untrusted",
    sourceToolId: typeof toolId === "string" ? toolId : "unknown",
    value,
    findings: Array.isArray(findings) ? findings.slice(0, 80) : [],
  };
}
