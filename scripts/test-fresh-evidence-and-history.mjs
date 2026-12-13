import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";

// Sources import "./x.js" while the files on disk are "./x.ts".
registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith(".") && specifier.endsWith(".js")) {
    const url = new URL(specifier.slice(0, -3) + ".ts", context.parentURL);
    if (existsSync(url)) return { url: url.href, shortCircuit: true };
  }
  return next(specifier, context);
} });

const { createFreshAIIntelligenceGateway } = await import("../src/core/fresh-ai/FreshAIIntelligenceGateway.ts");

// Old, dated sources make TRUEMODE withhold a conclusion. The links must survive that.
const sources = [1, 2, 3].map((n) => ({ id: `s${n}`, source: `https://example.org/paper-${n}`, claim: `Paper ${n} reports a benchmark study.`, confidence: 0.6, observedAt: "2023-01-01T00:00:00Z" }));
const gateway = createFreshAIIntelligenceGateway({
  skills: { find: () => [], list: () => [], register() {} },
  memory: { search: async () => [], remember: async () => {} },
  retrieve: async () => sources,
  nativeAnswer: async () => null,
});
const response = await gateway.handle({ requestId: "t", input: "Investigate the latest advances in AI reasoning and provide sources.", route: "/", execute: true });
assert.match(response.result.answer, /TRUEMODE blocked/, "fixture must exercise the withheld path");
const links = response.result.claims.flatMap((claim) => claim.evidence ?? []).map((item) => item.source);
assert.deepEqual([...new Set(links)].sort(), sources.map((item) => item.source), "retrieved links must reach the API response");
assert.ok(response.result.claims.every((claim) => claim.truth === "BLOCKED"), "withheld claims must not look verified");
for (const item of sources) assert.ok(response.result.answer.includes(item.source));

// History sealed on one device opens on another with the same passphrase, and only with it.
const { freshSecureVault: vault } = await import("../src/core/crypto/FreshSecureVault.ts");
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };

await vault.unlockWithPassphrase("correct horse battery");
const sealed = await vault.seal("hello", "fresh-ai-conversation");
vault.resetStoredKdf(); // a new device or preview URL starts with empty storage

await vault.unlockWithPassphrase("correct horse battery");
assert.equal((await vault.open(sealed, "fresh-ai-conversation")).text, "hello");
vault.resetStoredKdf();

await vault.unlockWithPassphrase("a different passphrase");
await assert.rejects(vault.open(sealed, "fresh-ai-conversation"));
vault.lock();
await assert.rejects(vault.open(sealed, "fresh-ai-conversation"));

console.log("Fresh evidence and history tests passed.");
