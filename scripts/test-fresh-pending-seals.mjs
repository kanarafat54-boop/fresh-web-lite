import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";

// Resolve "./x.js" to "./x.ts", and swap the database client for an in-memory fake.
registerHooks({ resolve(specifier, context, next) {
  if (specifier === "@supabase/supabase-js") return { url: "data:text/javascript,export const createClient=()=>globalThis.__db;", shortCircuit: true };
  if (specifier.startsWith(".") && specifier.endsWith(".js")) {
    const url = new URL(specifier.slice(0, -3) + ".ts", context.parentURL);
    if (existsSync(url)) return { url: url.href, shortCircuit: true };
  }
  return next(specifier, context);
} });

const PENDING = (id) => `fresh-e2ee-v1:pending:${id}`;
const tables = { fresh_ai_conversations: [{ id: "conv", user_id: "alice" }], fresh_ai_conversation_turns: [] };
const turns = tables.fresh_ai_conversation_turns;
function addExchange(requestId) {
  for (const role of ["user", "assistant"]) turns.push({ id: `${requestId}-${role}`, conversation_id: "conv", user_id: "alice", request_id: requestId, role, content: PENDING(requestId), created_at: String(turns.length).padStart(4, "0") });
}
function query(table) {
  const filters = []; let patch = null; let order = null; let ascending = true; let max = Infinity;
  const run = () => {
    let rows = tables[table].filter((row) => filters.every((f) => f(row)));
    if (patch) { rows.forEach((row) => Object.assign(row, patch)); return { data: rows, error: null }; }
    if (order) rows = [...rows].sort((a, b) => (ascending ? 1 : -1) * a[order].localeCompare(b[order]));
    return { data: rows.slice(0, max), error: null };
  };
  const api = {
    select: () => api, update: (value) => { patch = value; return api; },
    eq: (k, v) => { filters.push((r) => r[k] === v); return api; },
    in: (k, v) => { filters.push((r) => v.includes(r[k])); return api; },
    like: (k, v) => { filters.push((r) => r[k].startsWith(v.replace(/%$/, ""))); return api; },
    order: (k, o) => { order = k; ascending = o?.ascending !== false; return api; }, limit: (n) => { max = n; return api; },
    maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
    then: (resolve, reject) => Promise.resolve(run()).then(resolve, reject),
  };
  return api;
}
globalThis.__db = { from: query, auth: { getUser: async (token) => ({ data: { user: { id: token } } }) } };
Object.assign(process.env, { VITE_SUPABASE_URL: "http://db.local", VITE_SUPABASE_ANON_KEY: "anon", SUPABASE_URL: "http://db.local", SUPABASE_SERVICE_ROLE_KEY: "service" });

const { GET, POST } = await import("../api/ai/conversations.ts");
const { PendingSealQueue } = await import("../src/features/ai/services/pendingSeals.ts");

const seal = (label) => `fresh-e2ee-v1:{"label":"${label}"}`;
const request = (userId, body) => POST(new Request("http://local/api/ai/conversations", { method: "POST", headers: { authorization: `Bearer ${userId}`, "content-type": "application/json" }, body: JSON.stringify({ action: "seal-latest", conversationId: "conv", ...body }) }));
const content = (id) => turns.find((row) => row.id === id).content;

// Two exchanges made while locked are each sealed with their own text, oldest included.
addExchange("r1");
addExchange("r2");
const queue = new PendingSealQueue();
for (const id of ["r1", "r2"]) queue.add({ userId: "alice", conversationId: "conv", requestId: id, userText: `q-${id}`, assistantText: `a-${id}` });
const send = async (e) => (await request(e.userId, { requestId: e.requestId, sealedUserContent: seal(e.userText), sealedAssistantContent: seal(e.assistantText) })).ok ? "saved" : "retry";

// A failed save keeps the exchange for another attempt.
assert.deepEqual(await queue.flush("alice", async () => { throw new Error("offline"); }), { saved: 0, held: 2, gone: 0 });
assert.equal(queue.textFor("alice", "r1", "assistant"), "a-r1");
assert.equal(queue.textFor("mallory", "r1", "assistant"), null);
assert.deepEqual(await queue.flush("alice", send), { saved: 2, held: 0, gone: 0 });
assert.equal(content("r1-user"), seal("q-r1"));
assert.equal(content("r1-assistant"), seal("a-r1"));
assert.equal(content("r2-user"), seal("q-r2"));

// Sealed history is never overwritten, by a retry or by an older client without a requestId.
await request("alice", { requestId: "r1", sealedUserContent: seal("evil"), sealedAssistantContent: seal("evil") });
assert.equal(content("r1-user"), seal("q-r1"));
const latest = await request("alice", { sealedUserContent: seal("evil"), sealedAssistantContent: seal("evil") });
assert.equal(latest.status, 404);
assert.equal(content("r2-user"), seal("q-r2"));

// Older clients still seal the newest pending pair.
addExchange("r3");
assert.equal((await request("alice", { sealedUserContent: seal("q-r3"), sealedAssistantContent: seal("a-r3") })).status, 200);
assert.equal(content("r3-assistant"), seal("a-r3"));

// Another account cannot write here, and never receives the first account's held plaintext.
addExchange("r4");
assert.equal((await request("mallory", { requestId: "r4", sealedUserContent: seal("x"), sealedAssistantContent: seal("y") })).status, 404);
assert.equal(content("r4-user"), PENDING("r4"));
queue.add({ userId: "alice", conversationId: "conv", requestId: "r4", userText: "private", assistantText: "private" });
let sent = 0;
assert.deepEqual(await queue.flush("mallory", async () => { sent += 1; return "saved"; }), { saved: 0, held: 0, gone: 0 });
assert.equal(sent, 0);

// An exchange the server can never accept is dropped, not retried forever.
queue.add({ userId: "alice", conversationId: "conv", requestId: "lost", userText: "u", assistantText: "a" });
assert.deepEqual(await queue.flush("alice", async () => "gone"), { saved: 0, held: 0, gone: 1 });

// History returns the NEWEST 100 turns, oldest first.
for (let n = 0; n < 60; n += 1) addExchange(`long${n}`);
tables.fresh_ai_conversations[0].updated_at = "1";
const loaded = await (await GET(new Request("http://local/api/ai/conversations?id=conv", { headers: { authorization: "Bearer alice" } }))).json();
assert.equal(loaded.turns.length, 100);
assert.equal(loaded.turns.at(-1).request_id, "long59");

// Held plaintext is bounded.
for (let n = 0; n < 30; n += 1) queue.add({ userId: "alice", conversationId: "conv", requestId: `b${n}`, userText: "u", assistantText: "a" });
assert.equal(queue.size, 20);

// Off-topic search results are dropped; when nothing matches lexically, nothing is discarded.
const { filterFreshRelevantSources } = await import("../src/core/fresh-ai/FreshEvidenceReranker.mjs");
const election = [{ title: "Uganda votes: Museveni declared winner", snippet: "" }, { title: "What happened in the NBA draft", snippet: "" }];
assert.deepEqual(filterFreshRelevantSources("What happened in the Ugandan election?", election), [election[0]]);
assert.equal(filterFreshRelevantSources("latest news in Uganda today", election).length, 2);
const results = [{ title: "Agent memory survey", snippet: "" }, { title: "Apple pie recipe", snippet: "flaky crust" }];
assert.deepEqual(filterFreshRelevantSources("latest advances in AI agent memory, with sources", results), [results[0]]);
assert.deepEqual(filterFreshRelevantSources("amawulire g'olwaleero", results), results);

console.log("Fresh pending-seal, seal endpoint and source relevance tests passed.");
