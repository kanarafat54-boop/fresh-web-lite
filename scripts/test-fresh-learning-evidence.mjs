#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fresh-learning-evidence-"));
const input = path.join(dir, "input.jsonl");
const quarantine = path.join(dir, "quarantine.jsonl");
const manifestPath = path.join(dir, "manifest.json");
const run = (rows) => {
  fs.writeFileSync(input, rows.map((row) => JSON.stringify(row)).join("\n") + "\n");
  const result = spawnSync(process.execPath, ["scripts/validate-fresh-learning-evidence.mjs", "--input", input, "--quarantine", quarantine, "--manifest", manifestPath], { cwd: root, encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || "validator failed");
  return {
    rows: fs.readFileSync(quarantine, "utf8").trim().split("\n").filter(Boolean).map(JSON.parse),
    manifest: JSON.parse(fs.readFileSync(manifestPath, "utf8")),
  };
};
const check = (condition, message) => { if (!condition) throw new Error(message); };
const base = {
  id: "candidate-001",
  consent: "explicit-training-opt-in",
  reviewStatus: "approved",
  claimType: "factual",
  claim: "Fresh Tech published a new public engineering update.",
  evidence: [
    { url: "https://engineering.example.org/update", excerpt: "Engineering update published.", retrievedAt: new Date().toISOString(), publishedAt: "2026-11-30" },
    { url: "https://news.example.net/report", excerpt: "The update is publicly documented.", retrievedAt: new Date().toISOString(), publishedAt: "2026-11-30" },
  ],
};

try {
  const goodShape = run([base]);
  check(goodShape.rows.length === 1, "validly structured candidate should enter quarantine");
  check(goodShape.rows[0].status === "quarantined", "candidate must remain quarantined");
  check(goodShape.rows[0].promotionAllowed === false, "quarantine must disallow promotion");
  check(goodShape.rows[0].trainingAllowed === false, "quarantine must disallow training");
  check(goodShape.rows[0].evidenceEligibility.eligible === false, "unregistered sources must not pass the evidence gate");
  check(goodShape.rows[0].evidenceEligibility.registryId === "fresh-trusted-sources-v1", "the evaluated registry version must be recorded");
  check(goodShape.rows[0].reasons.some((x) => x.code === "source-unregistered-or-unverified"), "empty registry must reject unregistered publishers explicitly");
  check(goodShape.rows[0].trainingAllowed === false, "even eligible evidence must never authorize training from this validator");
  check(goodShape.manifest.modelWeightsModified === false, "validator must not change model weights");

  const missingEvidence = run([{ ...base, id: "candidate-002", evidence: [] }]);
  check(missingEvidence.rows[0].reasons.some((x) => x.code === "insufficient-evidence"), "factual claim without evidence must be flagged");

  const sameHost = run([{ ...base, id: "candidate-003", evidence: base.evidence.map((x) => ({ ...x, url: x.url.replace("news.example.net", "engineering.example.org") })) }]);
  check(sameHost.rows[0].reasons.some((x) => x.code === "not-independent-hosts"), "same-host sources must not count as corroboration");

  const pending = run([{ ...base, id: "candidate-004", reviewStatus: "pending" }]);
  check(pending.rows[0].reasons.some((x) => x.code === "review-pending"), "unreviewed correction must remain flagged");

  const privateKey = "-----BEGIN PRIVATE KEY-----";
  const secret = run([{ ...base, id: "candidate-005", claim: "Credential " + privateKey }]);
  check(secret.rows.length === 0, "sensitive claim text must not be copied to quarantine");
  check(secret.manifest.rejectedSensitiveCount === 1, "sensitive claim must be counted as rejected");

  const deterministic = run([{
    id: "candidate-006",
    consent: "explicit-training-opt-in",
    reviewStatus: "approved",
    claimType: "deterministic",
    claim: "Two plus two equals four.",
    verification: { method: "fresh-deterministic-kernel", result: "pass", testId: "math-add-001" },
  }]);
  check(deterministic.rows[0].status === "quarantined", "deterministic claim still requires quarantine");
  check(!deterministic.rows[0].reasons.some((x) => x.code === "deterministic-proof-missing"), "valid deterministic proof should pass its local check");

  console.log("Fresh learning evidence validator tests passed.");
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
