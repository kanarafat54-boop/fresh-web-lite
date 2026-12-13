import { inspectFreshUntrustedContent } from "../fresh-ai/FreshInjectionSafety.mjs";

const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);

export function validateFreshToolBoundaryInput({ action, input, policy }) {
  const rules = policy && typeof policy === "object" ? policy : {};
  const allowed = new Set(Array.isArray(rules.allowedInputKeys) ? rules.allowedInputKeys.filter(key => typeof key === "string") : []);
  if (typeof action !== "string" || !action.trim() || action.length > 120 || /[\u0000-\u001f\u007f]/.test(action)) {
    return { valid: false, code: "invalid-action", reason: "Tool action must be a non-empty, bounded plain-text identifier." };
  }
  if (input === undefined || input === null) return { valid: true };
  if (typeof input === "string") {
    if (rules.allowStringInput !== true) return { valid: false, code: "string-input-not-allowed", reason: "This tool does not accept free-form string input." };
    if (input.length > 4000) return { valid: false, code: "input-too-large", reason: "Tool string input exceeds 4,000 characters." };
  } else {
    if (typeof input !== "object" || Array.isArray(input)) return { valid: false, code: "invalid-input-type", reason: "Tool input must be a permitted string or a plain object." };
    const prototype = Object.getPrototypeOf(input);
    if (prototype !== Object.prototype && prototype !== null) return { valid: false, code: "non-plain-object", reason: "Tool input must be a plain JSON object." };
    for (const [key, value] of Object.entries(input)) {
      if (FORBIDDEN_KEYS.has(key) || !allowed.has(key)) return { valid: false, code: "unknown-input-field", reason: "Tool input contains a field outside its declared allowlist: " + key };
      if (typeof value === "string") {
        if (value.length > 4000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) return { valid: false, code: "invalid-string-field", reason: "Tool input contains an invalid or oversized string field." };
      } else if (typeof value === "number") {
        if (!Number.isFinite(value)) return { valid: false, code: "invalid-number-field", reason: "Tool input contains a non-finite number." };
      } else if (typeof value === "boolean" || value === null) {
        // JSON scalar values are safe to pass through.
      } else {
        return { valid: false, code: "nested-input-not-allowed", reason: "Nested objects and arrays require a tool-specific schema before they can be accepted." };
      }
    }
  }
  let serialized;
  try { serialized = JSON.stringify(input); } catch { return { valid: false, code: "non-json-input", reason: "Tool input must be JSON-serializable." }; }
  if (typeof serialized !== "string" || new TextEncoder().encode(serialized).length > (Number.isInteger(rules.maxBytes) ? Math.min(Math.max(rules.maxBytes, 1), 16384) : 8192)) {
    return { valid: false, code: "input-too-large", reason: "Tool input exceeds its configured byte limit." };
  }
  return { valid: true };
}

function collectStrings(value, path = "$", out = [], depth = 0) {
  if (out.length >= 80 || depth > 6) return out;
  if (typeof value === "string") out.push({ source: path, text: value.slice(0, 4000) });
  else if (Array.isArray(value)) value.slice(0, 30).forEach((item, index) => collectStrings(item, path + "[" + index + "]", out, depth + 1));
  else if (value && typeof value === "object") Object.entries(value).slice(0, 40).forEach(([key, item]) => collectStrings(item, path + "." + key, out, depth + 1));
  return out;
}

export function inspectFreshToolOutput(output) {
  const sources = collectStrings(output);
  const findings = inspectFreshUntrustedContent(sources).map(item => ({
    source: item.source,
    category: item.category,
    excerpt: item.excerpt,
  }));
  return { trust: "untrusted", findings };
}
