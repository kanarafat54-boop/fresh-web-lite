import assert from "node:assert/strict";
import { retrieveFreshPlatformKnowledge } from "../src/core/fresh-ai/FreshAIPlatformKnowledge.ts";

const now = new Date().toISOString();
const rows = [{
  id: "swahili-1",
  title: "Luganda leero and Swahili habari za leo",
  content: "Luganda leero and Swahili habari za leo describe today's language examples.",
  source: "docs/african-language-baseline.md",
  confidence: 0.92,
  provenance: { sourcePublishedAt: now },
  metadata: { sourceVersion: "fixture-v1", sourcePublishedAt: now },
}];

function fakeClient(rpcResult) {
  const calls = { rpc: [], fallback: 0, limit: 0 };
  const client = {
    async rpc(name, args) {
      calls.rpc.push({ name, args });
      return rpcResult;
    },
    from(table) {
      assert.equal(table, "fresh_ai_knowledge");
      return {
        select() { return this; },
        is() { return this; },
        eq() { return this; },
        async limit(value) {
          calls.fallback += 1;
          calls.limit = value;
          return { data: rows, error: null };
        },
      };
    },
  };
  return { client, calls };
}

const emptyRpc = fakeClient({ data: [], error: null });
const retrieved = await retrieveFreshPlatformKnowledge(emptyRpc.client, "Leero habari za leo");
assert.equal(emptyRpc.calls.rpc.length, 1);
assert.equal(emptyRpc.calls.rpc[0].name, "search_fresh_platform_knowledge_hybrid");
assert.equal(emptyRpc.calls.fallback, 1);
assert.equal(emptyRpc.calls.limit, 200);
assert.ok(retrieved.some((item) => item.id === "kb-swahili-1"), "BM25 fallback should recover Swahili/Luganda terms when hybrid FTS has no hit");

const failedRpc = fakeClient({ data: null, error: { message: "RPC unavailable in this test" } });
const recovered = await retrieveFreshPlatformKnowledge(failedRpc.client, "Ｌｅｅｒｏ habari za leo");
assert.ok(recovered.some((item) => item.id === "kb-swahili-1"), "NFKC normalization should recover compatibility-form query text");
assert.equal(failedRpc.calls.fallback, 1);

const before = emptyRpc.calls.rpc.length;
const unrelated = await retrieveFreshPlatformKnowledge(emptyRpc.client, "Who is Barack Obama?");
assert.deepEqual(unrelated, []);
assert.equal(emptyRpc.calls.rpc.length, before, "external factual questions must not query internal platform knowledge");

console.log("Fresh platform hybrid retrieval and Unicode BM25 fallback: PASS");
