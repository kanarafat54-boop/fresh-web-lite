/**
 * Deterministic freshness assessment for retrieved platform knowledge.
 * Missing source-time metadata stays UNKNOWN; ingestion timestamps are never
 * treated as proof that a source is current.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
const parseTime = (value) => {
  if (typeof value !== "string" || !value.trim()) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
};
const firstTime = (...values) => values.map(parseTime).find((value) => value !== null) ?? null;

export function assessFreshKnowledge(rows, now = new Date()) {
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  if (!Number.isFinite(nowMs)) throw new Error("A valid assessment time is required");
  const normalized = rows.map((row) => {
    const metadata = row?.metadata && typeof row.metadata === "object" ? row.metadata : {};
    const provenance = row?.provenance && typeof row.provenance === "object" ? row.provenance : {};
    const sourceTime = firstTime(
      metadata.sourceUpdatedAt, metadata.sourcePublishedAt, metadata.publishedAt,
      metadata.effectiveAt, provenance.sourceUpdatedAt, provenance.sourcePublishedAt,
      provenance.publishedAt, provenance.effectiveAt
    );
    const validFrom = firstTime(metadata.validFrom, provenance.validFrom);
    const validUntil = firstTime(metadata.validUntil, provenance.validUntil);
    const supersededBy = metadata.supersededBy ?? provenance.supersededBy ?? null;
    const conflictGroup = metadata.conflictGroup ?? provenance.conflictGroup ?? null;
    const contentHash = metadata.contentSha256 ?? provenance.contentSha256 ?? null;
    const sourceVersion = metadata.sourceVersion ?? metadata.versionId ?? provenance.sourceVersion ?? provenance.versionId ?? null;
    const maxAgeDays = Number(metadata.maxAgeDays ?? provenance.maxAgeDays ?? 365);
    const maxAgeMs = Number.isFinite(maxAgeDays) && maxAgeDays > 0 ? maxAgeDays * DAY_MS : 365 * DAY_MS;
    let status = "unknown";
    const reasons = [];
    if (supersededBy) {
      status = "superseded";
      reasons.push("source-explicitly-superseded");
    } else if (validUntil !== null && validUntil < nowMs) {
      status = "stale";
      reasons.push("validity-window-expired");
    } else if (validFrom !== null && validFrom > nowMs) {
      status = "not-yet-effective";
      reasons.push("validity-window-not-started");
    } else if (sourceTime !== null) {
      if (sourceTime > nowMs + 5 * 60 * 1000) {
        status = "unknown";
        reasons.push("source-timestamp-is-in-the-future");
      } else if (nowMs - sourceTime > maxAgeMs) {
        status = "stale";
        reasons.push("source-time-exceeds-freshness-window");
      } else {
        status = "current";
        reasons.push("source-time-within-freshness-window");
      }
    } else {
      reasons.push("source-time-metadata-missing");
    }
    return { id: row?.id ?? null, status, reasons, sourceTime: sourceTime === null ? null : new Date(sourceTime).toISOString(), validFrom: validFrom === null ? null : new Date(validFrom).toISOString(), validUntil: validUntil === null ? null : new Date(validUntil).toISOString(), supersededBy, conflictGroup, contentHash, sourceVersion };
  });
  const groups = new Map();
  for (const item of normalized) {
    if (!item.conflictGroup) continue;
    const hashes = groups.get(item.conflictGroup) ?? new Set();
    hashes.add(item.contentHash ?? `missing-hash:${item.id}`);
    groups.set(item.conflictGroup, hashes);
  }
  return normalized.map((item) => {
    if (item.conflictGroup && (groups.get(item.conflictGroup)?.size ?? 0) > 1) {
      return { ...item, status: "conflict", reasons: [...item.reasons, "conflicting-content-in-same-conflict-group"] };
    }
    return item;
  });
}

export function isFreshKnowledgeUsable(item) {
  return item?.status === "current" || item?.status === "unknown";
}
