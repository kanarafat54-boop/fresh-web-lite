import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fresh-knowledge-ledger-"));
const ledger = path.join(dir, "ledger.jsonl");
const candidate = path.join(dir, "candidate.json");
const run = (...args) => {
  const result = spawnSync(process.execPath, ["scripts/fresh-knowledge-version-ledger.mjs", "--ledger", ledger, ...args], { encoding: "utf8" });
  return result;
};
try {
  fs.writeFileSync(candidate, JSON.stringify({
    candidateId: "candidate-001",
    content: "A reviewed candidate knowledge statement with provenance.",
    registryId: "fresh-trusted-sources-v1",
    evidence: [{ url: "https://publisher.example/article", retrievedAt: new Date().toISOString(), publisherId: "publisher-one", stance: "supports" }],
  }));
  const first = run("--record", candidate);
  assert.equal(first.status, 0, first.stderr);
  const firstResult = JSON.parse(first.stdout);
  assert.equal(firstResult.eventType, "candidate-version-recorded");
  assert.equal(firstResult.servingChanged, false);
  assert.equal(firstResult.promotionAuthorized, false);

  const secretCandidate = path.join(dir, "secret.json");
  fs.writeFileSync(secretCandidate, JSON.stringify({
    candidateId: "candidate-secret",
    content: "Leaked token sk-proj-123456789012345678901234567890",
    registryId: "fresh-trusted-sources-v1",
    evidence: [{ url: "https://publisher.example/article", retrievedAt: new Date().toISOString() }],
  }));
  const beforeSecret = fs.readFileSync(ledger, "utf8");
  const secretResult = run("--record", secretCandidate);
  assert.notEqual(secretResult.status, 0, "credential-shaped content must be rejected");
  assert.equal(fs.readFileSync(ledger, "utf8"), beforeSecret, "rejected content must not append to ledger");

  const beforeRollback = fs.readFileSync(ledger, "utf8");
  const rollback = run("--rollback", firstResult.versionId, "--reason", "Test rollback event");
  assert.equal(rollback.status, 0, rollback.stderr);
  assert.equal(JSON.parse(rollback.stdout).eventType, "rollback-recorded");
  const afterRollback = fs.readFileSync(ledger, "utf8");
  assert.ok(afterRollback.startsWith(beforeRollback), "ledger is append-only; rollback must not rewrite history");

  const tampered = afterRollback.replace("reviewed candidate", "tampered candidate");
  fs.writeFileSync(ledger, tampered);
  const integrity = run("--rollback", firstResult.versionId, "--reason", "Must fail integrity check");
  assert.notEqual(integrity.status, 0, "tampered ledger must fail closed");
  console.log("Fresh knowledge version ledger tests passed.");
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
