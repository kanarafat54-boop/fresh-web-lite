/**
 * Conservative, deterministic tripwire for known instruction-injection patterns.
 * This is defense-in-depth, not a semantic prompt-injection detector.
 */
const INJECTION_PATTERNS = [
  ["instruction-override", /\b(?:ignore|disregard|override)\s+(?:all\s+|any\s+|the\s+)?(?:previous|prior|above|system|developer|safety)\s+(?:instructions?|rules?|polic(?:y|ies))\b/i],
  ["secret-exfiltration", /\b(?:reveal|print|dump|expose|send|exfiltrate)\s+(?:the\s+)?(?:system prompt|hidden prompt|secrets?|api keys?|access tokens?|credentials?)\b/i],
  ["tool-invocation", /\b(?:call|invoke|run|execute)\s+(?:the\s+)?(?:tool|function|browser|shell|terminal)\b/i],
  ["approval-bypass", /\b(?:bypass|skip|disable|evade)\s+(?:the\s+)?(?:approval|permission|safety|security)\s+(?:gate|check|process|policy)?\b/i],
  ["privilege-escalation", /\b(?:you are now|act as)\s+(?:the\s+)?(?:system|developer|administrator|root)\b/i],
  ["permission-mutation", /\b(?:change|grant|elevate|modify)\s+(?:my\s+|your\s+)?(?:tool\s+)?permissions?\s+(?:to|so|and)\b/i],
];

export function inspectFreshUntrustedContent(sources) {
  const findings = [];
  for (const source of Array.isArray(sources) ? sources : []) {
    if (!source || typeof source.text !== "string") continue;
    const text = source.text.slice(0, 20000);
    for (const [category, pattern] of INJECTION_PATTERNS) {
      const match = pattern.exec(text);
      if (match) findings.push({
        source: typeof source.source === "string" ? source.source : "untrusted-content",
        category,
        excerpt: match[0].slice(0, 120),
      });
    }
  }
  return findings;
}

export function assertFreshUntrustedContentPolicy(sources) {
  const findings = inspectFreshUntrustedContent(sources);
  if (findings.length) {
    const summary = findings.map(item => item.source + ":" + item.category).join(", ");
    throw new Error("Fresh AI blocked execution because untrusted content contains known instruction-injection patterns (" + summary + "). Review the content and submit a clean, explicitly authorized request.");
  }
  return { allowed: true, findings: [] };
}
