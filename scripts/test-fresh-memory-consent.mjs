import assert from "node:assert/strict";
import fs from "node:fs";

const route = fs.readFileSync(new URL("../src/server/routes/ai/memory.ts", import.meta.url), "utf8");
const ask = fs.readFileSync(new URL("../api/ai/ask.ts", import.meta.url), "utf8");
const stream = fs.readFileSync(new URL("../src/server/routes/ai/stream.ts", import.meta.url), "utf8");

assert.match(route, /body\.consent !== true/);
assert.match(route, /fresh-memory-consent-v1/);
assert.match(route, /body\.purpose !== "save-user-memory"/);
assert.match(route, /authenticate\(req\)/);
assert.match(route, /user_id", user\.id/);
assert.match(route, /scope: "user"/);
assert.match(route, /source: "user-consented-memory:v1"/);
assert.match(route, /trust: "untrusted"/);
assert.match(route, /trustStage: "memory-write"/);
assert.match(route, /trustStage: "memory-retrieval"/);
assert.match(route, /\.eq\("user_id", user\.id\)/);
assert.match(route, /export async function DELETE/);
assert.doesNotMatch(route, /\.upsert\(/, "consented memories must not overwrite an existing row");
assert.match(ask, /remember: async/);
assert.match(ask, /freshMemoryPost/);
assert.match(ask, /__fresh_ai_memory/);
assert.match(ask, /export default createVercelNodeHandler\(\{ GET, POST, DELETE \}\);
assert.match(stream, /remember: async/);
assert.match(ask, /source: "untrusted-memory:"/);
assert.match(stream, /source: "untrusted-memory:"/);
console.log("Fresh AI consent-bound memory route contract: PASS");
