import assert from "node:assert/strict";
import { assessFreshKnowledge, isFreshKnowledgeUsable } from "../src/core/fresh-ai/FreshKnowledgeFreshness.mjs";

const now = new Date("2026-12-09T12:00:00.000Z");
const result = assessFreshKnowledge([
  { id: "current", metadata: { sourceUpdatedAt: "2026-12-01T00:00:00.000Z", maxAgeDays: 90 } },
  { id: "stale", metadata: { sourcePublishedAt: "2024-01-01T00:00:00.000Z", maxAgeDays: 30 } },
  { id: "superseded", metadata: { sourceUpdatedAt: "2026-12-01T00:00:00.000Z", supersededBy: "new-version" } },
  { id: "unknown", created_at: "2026-12-09T11:59:00.000Z", updated_at: "2026-12-09T11:59:00.000Z" },
  { id: "conflict-a", metadata: { sourceUpdatedAt: "2026-12-01T00:00:00.000Z", conflictGroup: "policy-7", contentSha256: "aaa" } },
  { id: "conflict-b", metadata: { sourceUpdatedAt: "2026-12-01T00:00:00.000Z", conflictGroup: "policy-7", contentSha256: "bbb" } },
], now);
const byId = Object.fromEntries(result.map((item) => [item.id, item]));
assert.equal(byId.current.status, "current");
assert.equal(assessFreshKnowledge([{ id: "versioned", metadata: { sourceVersion: "v2", sourceUpdatedAt: "2026-12-01T00:00:00.000Z" } }], now)[0].sourceVersion, "v2");
assert.equal(byId.stale.status, "stale");
assert.equal(byId.superseded.status, "superseded");
assert.equal(byId.unknown.status, "unknown", "ingestion timestamps must not imply source freshness");
assert.equal(byId["conflict-a"].status, "conflict");
assert.equal(byId["conflict-b"].status, "conflict");
assert.equal(isFreshKnowledgeUsable(byId.current), true);
assert.equal(isFreshKnowledgeUsable(byId.unknown), true);
assert.equal(isFreshKnowledgeUsable(byId.stale), false);
assert.equal(isFreshKnowledgeUsable(byId.superseded), false);
assert.equal(isFreshKnowledgeUsable(byId["conflict-a"]), false);
assert.throws(() => assessFreshKnowledge([], "not-a-date"), /valid assessment time/);
console.log("Fresh knowledge freshness policy tests: PASS");
