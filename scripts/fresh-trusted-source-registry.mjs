/**
 * Fail-closed evaluator for the versioned Fresh AI trusted-source registry.
 * Registry entries are explicit owner-reviewed publisher records; host diversity alone
 * never establishes independence. This module evaluates evidence but never promotes it.
 */
import fs from "node:fs";

export function validateRegistry(registry) {
  const errors = [];
  if (!registry || registry.schemaVersion !== 1) errors.push("registry-schema-version-invalid");
  if (registry?.registryId !== "fresh-trusted-sources-v1") errors.push("registry-id-invalid");
  const policy = registry?.policy;
  if (!policy || !Number.isInteger(policy.minimumAuthorityTier) ||
      policy.minimumAuthorityTier < 1 || policy.minimumAuthorityTier > 3) {
    errors.push("minimum-authority-tier-invalid");
  }
  if (!Number.isInteger(policy?.minimumIndependentSourceGroups) ||
      policy.minimumIndependentSourceGroups < 2) errors.push("independence-threshold-invalid");
  if (!Number.isInteger(policy?.defaultMaxEvidenceAgeDays) ||
      policy.defaultMaxEvidenceAgeDays < 1) errors.push("freshness-window-invalid");
  if (policy?.allowPromotion !== false) errors.push("promotion-must-remain-disabled");
  if (!Array.isArray(registry?.sources)) errors.push("sources-must-be-array");
  const ids = new Set();
  const hosts = new Set();
  for (const source of registry?.sources ?? []) {
    if (!source || typeof source !== "object") { errors.push("source-record-invalid"); continue; }
    if (typeof source.id !== "string" || !/^[a-z0-9][a-z0-9-]{1,63}$/.test(source.id) || ids.has(source.id)) errors.push("source-id-invalid-or-duplicate");
    else ids.add(source.id);
    if (typeof source.host !== "string" || source.host !== source.host.toLowerCase() ||
        source.host.includes("/") || source.host.includes(":") || source.host.includes("*")) errors.push("source-host-invalid");
    else if (hosts.has(source.host)) errors.push("source-host-duplicate");
    else hosts.add(source.host);
    if (!Number.isInteger(source.authorityTier) || source.authorityTier < 1 || source.authorityTier > 3) errors.push("source-authority-tier-invalid");
    if (typeof source.independenceGroup !== "string" || !source.independenceGroup.trim()) errors.push("source-independence-group-missing");
    if (source.verifiedPublisher !== true) errors.push("source-publisher-not-verified");
    if (!["active", "suspended", "retired"].includes(source.status)) errors.push("source-status-invalid");
    if (source.maxEvidenceAgeDays !== undefined &&
        (!Number.isInteger(source.maxEvidenceAgeDays) || source.maxEvidenceAgeDays < 1)) errors.push("source-freshness-invalid");
  }
  return { valid: errors.length === 0, errors };
}

export function evaluateEvidence(evidence, registry, { now = Date.now(), claimKey } = {}) {
  const registryCheck = validateRegistry(registry);
  if (!registryCheck.valid) return { eligible: false, reasons: registryCheck.errors };
  if (!Array.isArray(evidence) || evidence.length < registry.policy.minimumIndependentSourceGroups) {
    return { eligible: false, reasons: ["insufficient-evidence-records"] };
  }
  const reasons = [];
  const matched = [];
  for (const item of evidence) {
    let host;
    try {
      const url = new URL(item?.url);
      if (url.protocol !== "https:" || url.username || url.password) throw new Error("invalid");
      host = url.hostname.toLowerCase();
    } catch { reasons.push("evidence-url-invalid"); continue; }
    const source = registry.sources.find((entry) => entry.host === host && entry.status === "active");
    if (!source || (registry.policy.requireVerifiedPublisher && source.verifiedPublisher !== true)) {
      reasons.push("source-unregistered-or-unverified");
      continue;
    }
    if (source.authorityTier > registry.policy.minimumAuthorityTier) {
      reasons.push("source-authority-below-threshold");
    }
    const retrievedAt = Date.parse(item.retrievedAt ?? "");
    const maxAge = (source.maxEvidenceAgeDays ?? registry.policy.defaultMaxEvidenceAgeDays) * 86400000;
    if (!Number.isFinite(retrievedAt) || retrievedAt > now + 300000 || now - retrievedAt > maxAge) {
      reasons.push("evidence-stale-or-undated");
    }
    if (typeof item.excerpt !== "string" || !item.excerpt.trim()) reasons.push("evidence-excerpt-missing");
    matched.push({ sourceId: source.id, independenceGroup: source.independenceGroup.trim().toLowerCase(), authorityTier: source.authorityTier, stance: item.stance, claimKey: typeof item.claimKey === "string" && item.claimKey.trim() ? item.claimKey.trim() : (typeof claimKey === "string" && claimKey.trim() ? claimKey.trim() : "__unkeyed_batch__") });
  }
  const groups = new Set(matched.map((item) => item.independenceGroup));
  if (groups.size < registry.policy.minimumIndependentSourceGroups) reasons.push("independent-source-groups-insufficient");
  // Each claim must independently meet the corroboration threshold. Two
  // unrelated one-source claims must not pool publishers to pass one batch.
  const evidenceByClaim = new Map();
  for (const item of matched) {
    if (!evidenceByClaim.has(item.claimKey)) evidenceByClaim.set(item.claimKey, []);
    evidenceByClaim.get(item.claimKey).push(item);
  }
  for (const claimEvidence of evidenceByClaim.values()) {
    const claimGroups = new Set(claimEvidence.map((item) => item.independenceGroup));
    if (claimGroups.size < registry.policy.minimumIndependentSourceGroups) {
      reasons.push("claim-independent-source-groups-insufficient");
    }
    const stances = new Set();
    for (const item of claimEvidence) {
      if (!["supports", "contradicts"].includes(item.stance)) {
        reasons.push("evidence-stance-missing-or-invalid");
        continue;
      }
      stances.add(item.stance);
    }
    if (!stances.has("supports")) reasons.push("claim-lacks-supporting-evidence");
    if (stances.has("supports") && stances.has("contradicts")) reasons.push("material-contradiction-detected");
  }
  return {
    eligible: reasons.length === 0 && registry.sources.length > 0,
    reasons: [...new Set(reasons)],
    authority: matched.length ? Math.min(...matched.map((item) => item.authorityTier)) : null,
    independentSourceGroups: [...groups],
    contradictionDetected: reasons.includes("material-contradiction-detected"),
    promotionAllowed: false,
    registryId: registry.registryId,
  };
}

export function loadRegistry(filePath = "data/fresh-ai/trusted-source-registry.v1.json") {
  const registry = JSON.parse(fs.readFileSync(filePath, "utf8"));
  const check = validateRegistry(registry);
  if (!check.valid) throw new Error(`Invalid trusted-source registry: ${check.errors.join(", ")}`);
  return registry;
}
