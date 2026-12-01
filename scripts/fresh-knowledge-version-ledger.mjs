#!/usr/bin/env node
/**
 * Append-only local knowledge provenance ledger.
 * Records quarantined candidate versions and explicit rollback events; never publishes
 * knowledge, mutates Supabase, or authorizes training/serving.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const sha = (value) => crypto.createHash("sha256").update(value).digest("hex");
const canonical = (value) => JSON.stringify(value);
const args = process.argv.slice(2);
const get = (name) => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
const ledgerPath = get("--ledger");
const recordPath = get("--record");
const rollbackId = get("--rollback");
const reason = get("--reason");
if (!ledgerPath || (!!recordPath === !!rollbackId) || (rollbackId && (!reason || !reason.trim()))) {
  console.error("Usage: node scripts/fresh-knowledge-version-ledger.mjs --ledger ledger.jsonl --record candidate.json | --rollback versionId --reason reason");
  process.exit(2);
}
const readLedger = () => {
  if (!fs.existsSync(ledgerPath)) return [];
  return fs.readFileSync(ledgerPath, "utf8").split(/\r?\n/).filter(Boolean).map((line, i) => {
    try { return JSON.parse(line); } catch { throw new Error(`Invalid ledger JSON at line ${i + 1}`); }
  });
};
const records = readLedger();
let previousHash = "GENESIS";
for (let i = 0; i < records.length; i += 1) {
  const { recordHash, ...payload } = records[i];
  if (records[i].previousHash !== previousHash || sha(canonical(payload)) !== recordHash) {
    throw new Error(`Ledger integrity failure at record ${i + 1}`);
  }
  previousHash = recordHash;
}
const versions = records.filter((r) => r.eventType === "candidate-version-recorded");
const knownIds = new Set(records.map((r) => r.eventId));
const head = records.length ? records[records.length - 1].recordHash : "GENESIS";
let event;
if (recordPath) {
  const candidate = JSON.parse(fs.readFileSync(recordPath, "utf8"));
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) throw new Error("Candidate record must be an object");
  const candidateId = typeof candidate.candidateId === "string" ? candidate.candidateId.trim() : "";
  const content = typeof candidate.content === "string" ? candidate.content : "";
  const registryId = typeof candidate.registryId === "string" ? candidate.registryId : "";
  const evidence = Array.isArray(candidate.evidence) ? candidate.evidence : [];
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(candidateId) || !content.trim() || content.length > 12000) throw new Error("Candidate ID or content is invalid");
  if (!registryId || !/^[a-z0-9-]{3,80}$/.test(registryId)) throw new Error("A versioned trusted-source registry ID is required");
  const secretPattern = /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\\b(?:sk-proj-|sk-[A-Za-z0-9]{24,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|sb_secret_[A-Za-z0-9_]+)\\b|(?:postgres|mysql|mongodb):\\/\\/[^\\s]+:[^\\s@]+@/i;
  if (secretPattern.test(content)) throw new Error("Candidate content contains credential-shaped material and cannot enter the ledger");
  if (!evidence.length || evidence.some((e) => typeof e.url !== "string" || typeof e.retrievedAt !== "string")) throw new Error("Evidence URLs and retrieval timestamps are required");
  const versionId = `kv-${sha(candidateId + "\n" + content + "\n" + registryId).slice(0, 20)}`;
  if (versions.some((v) => v.versionId === versionId)) throw new Error("This immutable content version is already recorded");
  event = {
    eventId: `evt-${sha(versionId + "\n" + head).slice(0, 20)}`,
    eventType: "candidate-version-recorded",
    versionId,
    candidateId,
    contentSha256: sha(content),
    content,
    registryId,
    evidence: evidence.map((e) => ({ url: e.url, retrievedAt: e.retrievedAt, publisherId: e.publisherId ?? null, stance: e.stance ?? "unspecified" })),
    recordedAt: new Date().toISOString(),
    lifecycle: "quarantined",
    servingEligible: false,
    trainingEligible: false,
    promotionAuthorized: false,
    previousHash: head,
  };
} else {
  const target = versions.find((v) => v.versionId === rollbackId);
  if (!target) throw new Error("Rollback target version was not found in this ledger");
  if (records.some((r) => r.eventType === "rollback-recorded" && r.rollbackToVersionId === rollbackId)) {
    throw new Error("A rollback event to this version is already recorded");
  }
  event = {
    eventId: `evt-${sha(rollbackId + "\n" + head + "\n" + reason).slice(0, 20)}`,
    eventType: "rollback-recorded",
    rollbackToVersionId: rollbackId,
    reason: reason.trim().slice(0, 500),
    recordedAt: new Date().toISOString(),
    effect: "audit-record-only-no-serving-state-changed",
    promotionAuthorized: false,
    previousHash: head,
  };
}
if (knownIds.has(event.eventId)) throw new Error("Duplicate event ID");
event.recordHash = sha(canonical(event));
fs.mkdirSync(path.dirname(path.resolve(ledgerPath)), { recursive: true });
fs.appendFileSync(ledgerPath, canonical(event) + "\n", { flag: "a" });
console.log(JSON.stringify({ ok: true, eventId: event.eventId, eventType: event.eventType, versionId: event.versionId ?? null, recordHash: event.recordHash, servingChanged: false, promotionAuthorized: false }));
