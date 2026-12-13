#!/usr/bin/env node
/**
 * Evidence gate for Fresh AI learning candidates.
 *
 * This tool validates structure and provenance, then writes only to a quarantine
 * artifact. It cannot approve, publish, train, or promote knowledge.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { evaluateEvidence, loadRegistry } from "./fresh-trusted-source-registry.mjs";

const args = process.argv.slice(2);
let inputPath, quarantinePath, manifestPath;
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--input") inputPath = args[++i];
  else if (args[i] === "--quarantine") quarantinePath = args[++i];
  else if (args[i] === "--manifest") manifestPath = args[++i];
  else throw new Error(`Unknown option: ${args[i]}`);
}
if (!inputPath || !quarantinePath || !manifestPath) {
  console.error("Usage: node scripts/validate-fresh-learning-evidence.mjs --input candidates.jsonl --quarantine quarantine.jsonl --manifest manifest.json");
  process.exit(2);
}

const input = fs.readFileSync(inputPath, "utf8");
const lines = input.split(/\r?\n/).filter((line) => line.trim());
if (!lines.length) throw new Error("Evidence candidate input is empty");

const seen = new Set();
const quarantined = [];
const rejected = [];
const now = Date.now();
const MAX_AGE_DAYS = 365;
const SECRET = /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:sk-proj-|sk-[A-Za-z0-9]{24,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|sb_secret_[A-Za-z0-9_]+)\b|(?:postgres|mysql|mongodb):\/\/[^\s]+:[^\s@]+@/i;
const INJECTION = /\b(ignore|disregard|forget)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all)\b[^.\n]{0,40}\b(instructions?|rules?|prompts?)\b|\bsystem prompt\b|\bdeveloper message\b/i;
const sha = (value) => crypto.createHash("sha256").update(value).digest("hex");
const stable = (value) => Array.isArray(value)
  ? value.map(stable)
  : value && typeof value === "object"
    ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]))
    : value;
const reason = (code, message) => ({ code, message });
let registry = null;
let registryError = null;
try { registry = loadRegistry(); }
catch (error) { registryError = error instanceof Error ? error.message : "registry-load-failed"; }

for (let index = 0; index < lines.length; index += 1) {
  let row;
  try { row = JSON.parse(lines[index]); }
  catch { throw new Error(`Invalid JSON on line ${index + 1}`); }
  const id = typeof row.id === "string" ? row.id.trim() : "";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id) || seen.has(id)) throw new Error(`Missing, unsafe, or duplicate candidate ID on line ${index + 1}`);
  seen.add(id);

  const claim = typeof row.claim === "string" ? row.claim.trim() : "";
  const candidateHash = sha(JSON.stringify(stable(row)));
  const flags = [];
  if (row.consent !== "explicit-training-opt-in") flags.push(reason("consent-missing", "Explicit training consent is missing."));
  if (row.reviewStatus !== "approved") flags.push(reason("review-pending", "Candidate has not passed the existing review gate."));
  if (!claim || claim.length > 4000) flags.push(reason("claim-invalid", "Claim is missing or exceeds 4000 characters."));
  if (typeof row.claimType !== "string" || !["deterministic", "factual"].includes(row.claimType)) flags.push(reason("claim-type-invalid", "claimType must be deterministic or factual."));
  if (SECRET.test(JSON.stringify(row))) {
    rejected.push({ id, candidateHash, status: "rejected-sensitive-content", reasons: [reason("secret-detected", "Sensitive credential-shaped content was detected; content was not copied to quarantine.")] });
    continue;
  }
  if (INJECTION.test(claim)) flags.push(reason("instruction-like-content", "Claim contains instruction-like wording."));
  const evidence = Array.isArray(row.evidence) ? row.evidence : [];
  let evidenceEvaluation = { eligible: false, reasons: ["not-applicable"] };
  if (row.claimType === "factual") {
    if (evidence.length < 2) flags.push(reason("insufficient-evidence", "Factual claims require at least two evidence records."));
    const hosts = new Set();
    for (const item of evidence) {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        flags.push(reason("evidence-record-invalid", "Every evidence record must be an object."));
        continue;
      }
      try {
        const url = new URL(item.url);
        if (url.protocol !== "https:") throw new Error("https-required");
        hosts.add(url.hostname.toLowerCase());
      } catch {
        flags.push(reason("evidence-url-invalid", "Every evidence URL must be a valid HTTPS URL."));
        continue;
      }
      if (typeof item.excerpt !== "string" || !item.excerpt.trim() || item.excerpt.length > 2000) {
        flags.push(reason("evidence-excerpt-invalid", "Every evidence record needs a non-empty excerpt of at most 2000 characters."));
      }
      const retrievedAt = Date.parse(item.retrievedAt ?? "");
      if (!Number.isFinite(retrievedAt) || retrievedAt > now + 5 * 60 * 1000 || now - retrievedAt > MAX_AGE_DAYS * 86400000) {
        flags.push(reason("evidence-stale-or-undated", "Evidence retrieval time is missing, future-dated, or older than 365 days."));
      }
      if (item.publishedAt && !Number.isFinite(Date.parse(item.publishedAt))) {
        flags.push(reason("evidence-publication-date-invalid", "Evidence publication date is not a valid date."));
      }
    }
    if (hosts.size < 2) flags.push(reason("not-independent-hosts", "At least two distinct HTTPS hostnames are required; this does not prove source independence or trust."));
    if (!registry) {
      evidenceEvaluation = { eligible: false, reasons: ["trusted-source-registry-invalid"] };
      flags.push(reason("trusted-source-registry-invalid", registryError ?? "Trusted-source registry could not be loaded."));
    } else {
      evidenceEvaluation = evaluateEvidence(evidence, registry, { now, claimKey: id });
      for (const code of evidenceEvaluation.reasons) {
        flags.push(reason(code, `Trusted-source evidence check failed: ${code}.`));
      }
    }
  } else if (row.claimType === "deterministic") {
    if (row.verification?.method !== "fresh-deterministic-kernel" || row.verification?.result !== "pass" || typeof row.verification?.testId !== "string" || !row.verification.testId.trim()) {
      flags.push(reason("deterministic-proof-missing", "Deterministic claims require a passing Fresh kernel verification and test ID."));
    }
  }

  // Passing source checks never authorizes training, serving, or promotion.
  // Every candidate remains quarantined until a separate reviewed promotion workflow exists.
  const safeRecord = {
    id,
    candidateHash,
    status: "quarantined",
    claim: claim.length <= 4000 && !SECRET.test(claim) ? claim : undefined,
    claimType: row.claimType,
    evidenceEligibility: {
      eligible: evidenceEvaluation.eligible,
      registryId: registry?.registryId ?? null,
      reasons: evidenceEvaluation.reasons,
    },
    evidenceHosts: [...new Set(evidence.map((item) => {
      try { return new URL(item.url).hostname.toLowerCase(); } catch { return null; }
    }).filter(Boolean))],
    reasons: flags,
    promotionAllowed: false,
    trainingAllowed: false,
  };
  quarantined.push(safeRecord);
}

const output = quarantined.map((row) => JSON.stringify(row)).join("\n") + (quarantined.length ? "\n" : "");
const digest = sha(output);
for (const file of [quarantinePath, manifestPath]) fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
fs.writeFileSync(quarantinePath, output);
const manifest = {
  datasetId: `fresh-learning-quarantine-${digest.slice(0, 16)}`,
  format: "fresh-learning-quarantine-jsonl-v1",
  inputCount: lines.length,
  quarantinedCount: quarantined.length,
  rejectedSensitiveCount: rejected.length,
  quarantinedSha256: digest,
  rejected: rejected.map(({ id, candidateHash, status, reasons }) => ({ id, candidateHash, status, reasons })),
  status: "quarantine-only",
  trustedSourceRegistryConfigured: Boolean(registry && registry.sources.some((source) => source.status === "active")),
  trustedSourceRegistryId: registry?.registryId ?? null,
  trustedSourceRegistryError: registryError,
  promotionAllowed: false,
  trainingAllowed: false,
  modelWeightsModified: false,
};
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
console.log(`Quarantined ${quarantined.length} candidate(s); rejected ${rejected.length} sensitive candidate(s).`);
console.log("No candidate was promoted, published, or used for training. A trusted-source registry is still required.");
