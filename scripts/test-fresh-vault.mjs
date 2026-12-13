import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";

registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith(".") && specifier.endsWith(".js")) {
    const url = new URL(specifier.slice(0, -3) + ".ts", context.parentURL);
    if (existsSync(url)) return { url: url.href, shortCircuit: true };
  }
  return next(specifier, context);
} });

// Each "device" is an independent localStorage. Swapping the backing map simulates another browser profile.
let storage = new Map();
const newDevice = () => { storage = new Map(); };
globalThis.localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => { storage.set(key, String(value)); },
  removeItem: (key) => { storage.delete(key); },
};

const { freshSecureVault: vault } = await import("../src/core/crypto/FreshSecureVault.ts");
const e2ee = await import("../src/core/crypto/FreshE2EE.ts");
const { conversationService } = await import("../src/features/ai/services/conversationService.ts");

const KDF_KEY = "fresh_vault_kdf_v1";
const PASS = "correct horse battery";
const CONVO = "fresh-ai-conversation";
const stored = () => JSON.parse(storage.get(KDF_KEY));
const envelopeOf = (payload) => JSON.parse(payload.slice(e2ee.FRESH_E2EE_MARKER.length));
const withEnvelope = (payload, change) => e2ee.FRESH_E2EE_MARKER + JSON.stringify({ ...envelopeOf(payload), ...change });
const flipByte = (b64) => { const bytes = e2ee.base64ToBytes(b64); bytes[0] ^= 0xff; return e2ee.bytesToBase64(bytes); };

// ---- Locked by default; nothing is sealed or opened while locked; plaintext is never mislabelled as sealed.
assert.equal(vault.status().unlocked, false);
await assert.rejects(vault.seal("x", CONVO), /locked/i);
assert.deepEqual(await conversationService.sealForStorage("hello", CONVO), { payload: "hello", encrypted: false },
  "a locked vault must report that nothing was encrypted");
assert.deepEqual(await vault.open("plain legacy text", CONVO), { text: "plain legacy text", encrypted: false });
await assert.rejects(vault.unlockWithPassphrase("short"), /at least 8/);
assert.equal(vault.status().unlocked, false, "a rejected passphrase must not unlock");

// ---- Key derivation, salts, IVs, authentication.
await vault.unlockWithPassphrase(PASS);
assert.equal(vault.status().mode, "passphrase");
const first = await vault.seal("secret one", CONVO);
const second = await vault.seal("secret one", CONVO);
assert.notEqual(first, second, "identical plaintext must not produce identical ciphertext (fresh IV per message)");
assert.notEqual(envelopeOf(first).iv, envelopeOf(second).iv);
assert.equal(envelopeOf(first).salt, envelopeOf(second).salt, "one device uses one KDF salt");
assert.equal(e2ee.base64ToBytes(envelopeOf(first).salt).length, 16, "salt is 16 random bytes");
assert.equal(e2ee.base64ToBytes(envelopeOf(first).iv).length, 12, "AES-GCM IV is 12 bytes");
assert.equal(envelopeOf(first).iterations, e2ee.FRESH_PBKDF2_ITERATIONS);
assert.ok(!first.includes("secret one"), "plaintext must not appear in the stored payload");
assert.equal((await vault.open(first, CONVO)).text, "secret one");

await assert.rejects(vault.open(first, "fresh-ai-memory"), /AAD mismatch/, "purpose is bound to the ciphertext");
await assert.rejects(vault.open(withEnvelope(first, { ct: flipByte(envelopeOf(first).ct) }), CONVO), "tampered ciphertext must fail authentication");
await assert.rejects(vault.open(withEnvelope(first, { iv: flipByte(envelopeOf(first).iv) }), CONVO), "tampered IV must fail authentication");
// In passphrase mode the key comes from passphrase + salt + iterations; kid is only a label, so relabelling it cannot
// help or hurt an attacker. (For random ephemeral keys the kid check does apply; see the ephemeral section.)
assert.equal((await vault.open(withEnvelope(first, { kid: "fresh-mk-relabelled" }), CONVO)).text, "secret one");
const flippedSalt = e2ee.bytesToBase64(crypto.getRandomValues(new Uint8Array(16)));
{
  // A hostile server could ask the client to run an enormous PBKDF2. 20M iterations takes many seconds if it is
  // actually derived; above the cap it must be refused immediately.
  const started = performance.now();
  // Over the cap the vault falls back to its own key (safe: salt and iterations are not secrets), so this ciphertext,
  // which this vault really sealed, still opens, and quickly.
  assert.equal((await vault.open(withEnvelope(first, { salt: flippedSalt, iterations: 20_000_000 }), CONVO)).text, "secret one");
  assert.ok(performance.now() - started < 2000, "iteration counts above the cap must not be derived");
}
await assert.rejects(vault.open(withEnvelope(first, { salt: flippedSalt }), CONVO), "a swapped salt derives a different key and must fail");

// ---- A new device (empty storage) with the same passphrase reads history sealed elsewhere, and vice versa.
vault.lock();
assert.equal(vault.status().unlocked, false);
await assert.rejects(vault.open(first, CONVO), /locked/i, "locking must forget the key");
const sealedOnA = first;
newDevice();
await vault.unlockWithPassphrase(PASS);
assert.notEqual(stored().saltB64, envelopeOf(sealedOnA).salt, "a new device generates its own salt");
assert.equal((await vault.open(sealedOnA, CONVO)).text, "secret one", "cross-device history opens with the same passphrase");
const sealedOnB = await vault.seal("written on device B", CONVO);
const deviceBStorage = new Map(storage);
vault.lock();
newDevice();
await vault.unlockWithPassphrase(PASS);
assert.equal((await vault.open(sealedOnB, CONVO)).text, "written on device B", "and the other direction");
vault.lock();
void deviceBStorage;

// ---- Wrong passphrase. A fresh device cannot know the passphrase is wrong, but it can never open the data.
newDevice();
await vault.unlockWithPassphrase("a different passphrase");
await assert.rejects(vault.open(sealedOnA, CONVO), "the wrong passphrase must not decrypt");
vault.lock();

// ---- A typo (or another account) on a device must not lock the owner out: resetting is safe for saved history.
newDevice();
await vault.unlockWithPassphrase("a mistyped passphrase");
vault.lock();
await assert.rejects(vault.unlockWithPassphrase(PASS), /Incorrect vault passphrase/);
vault.resetStoredKdf();
await vault.unlockWithPassphrase(PASS);
assert.equal((await vault.open(sealedOnA, CONVO)).text, "secret one");
assert.equal(vault.status().unlocked, true);
vault.lock();

// ---- Same-device wrong passphrase is rejected up front and changes nothing (data-loss guard).
newDevice();
await vault.unlockWithPassphrase(PASS);
const sealedHere = await vault.seal("kept safe", CONVO);
const kdfBefore = storage.get(KDF_KEY);
assert.ok(stored().check, "a new vault records a key check");
vault.lock();
await assert.rejects(vault.unlockWithPassphrase("a typo of the passphrase"), /Incorrect vault passphrase/);
assert.equal(vault.status().unlocked, false, "a wrong passphrase must leave the vault locked");
assert.equal(storage.get(KDF_KEY), kdfBefore, "a wrong passphrase must not rewrite stored KDF parameters");
await vault.unlockWithPassphrase(PASS);
assert.equal((await vault.open(sealedHere, CONVO)).text, "kept safe", "the right passphrase still works afterwards");
// A wrong passphrase while already unlocked must not replace the live key.
await assert.rejects(vault.unlockWithPassphrase("another wrong one"), /Incorrect vault passphrase/);
assert.equal(vault.status().unlocked, true);
assert.equal((await vault.open(sealedHere, CONVO)).text, "kept safe");
vault.lock();

// ---- Migration: storage written before key checks existed.
{
  const legacy = JSON.parse(kdfBefore); delete legacy.check;
  storage.set(KDF_KEY, JSON.stringify(legacy));
  // A wrong passphrase cannot be detected yet, and must NOT get baked in as the check value.
  await vault.unlockWithPassphrase("a wrong legacy passphrase");
  await assert.rejects(vault.open(sealedHere, CONVO));
  assert.equal(stored().check, undefined, "no check may be written until a real envelope has decrypted");
  vault.lock();
  // The right passphrase opens real history, which proves it and upgrades the storage.
  await vault.unlockWithPassphrase(PASS);
  assert.equal(stored().check, undefined, "unlocking alone does not prove the passphrase");
  assert.equal((await vault.open(sealedHere, CONVO)).text, "kept safe");
  assert.ok(stored().check, "a successful decrypt upgrades legacy storage with a key check");
  vault.lock();
  await assert.rejects(vault.unlockWithPassphrase("a wrong legacy passphrase"), /Incorrect vault passphrase/);
  await vault.unlockWithPassphrase(PASS);
  vault.lock();
}

// ---- Ephemeral keys are never persisted and never overwrite the passphrase KDF.
{
  const before = storage.get(KDF_KEY);
  await vault.unlockEphemeral();
  assert.equal(vault.status().mode, "ephemeral");
  const temporary = await vault.seal("temporary", CONVO);
  assert.equal((await vault.open(temporary, CONVO)).text, "temporary");
  assert.equal(storage.get(KDF_KEY), before, "ephemeral unlock must not touch stored KDF parameters");
  await assert.rejects(vault.open(withEnvelope(temporary, { kid: "fresh-mk-other" }), CONVO), /Key id mismatch/, "a random key only opens its own envelopes");
  vault.lock();
  await vault.unlockWithPassphrase(PASS);
  await assert.rejects(vault.open(temporary, CONVO), "ephemeral history is unrecoverable after a lock, and must say so by failing");
  vault.lock();
}

// ---- What the user sees for each state, and that none of it is misleading.
{
  const turns = [
    { role: "user", content: sealedHere, createdAt: "t1" },
    { role: "assistant", content: "fresh-e2ee-v1:pending:req-1", createdAt: "t2" },
    { role: "user", content: "plain legacy row", createdAt: "t3" },
  ];
  const locked = await conversationService.openTurns(turns);
  assert.equal(locked[0].content, "[Encrypted — unlock vault to read]");
  assert.match(locked[1].content, /not sealed; original text is unavailable/, "pending rows were never stored, and must say so");
  assert.equal(locked[2].content, "plain legacy row");

  await vault.unlockWithPassphrase(PASS);
  const unlocked = await conversationService.openTurns(turns);
  assert.equal(unlocked[0].content, "kept safe");
  assert.equal(unlocked[0].encrypted, true);
  vault.lock();

  // Unlocked with a different key: must NOT claim that unlocking would help.
  const foreign = await (async () => { newDevice(); await vault.unlockWithPassphrase("some other passphrase"); return vault.seal("theirs", CONVO); })();
  vault.lock();
  newDevice();
  await vault.unlockWithPassphrase(PASS);
  const mismatch = await conversationService.openTurns([{ role: "user", content: foreign, createdAt: "t4" }]);
  assert.match(mismatch[0].content, /different passphrase or device key/);
  assert.doesNotMatch(mismatch[0].content, /unlock vault to read/i, "an unlocked vault must not be told to unlock");
  assert.ok(mismatch[0].content.startsWith("[Encrypted"), "placeholders share a prefix so context filters can drop them");
  vault.lock();
}

// ---- Two accounts on one device keep separate key parameters.
{
  newDevice();
  await vault.unlockWithPassphrase(PASS); // written before entries were per account
  const sealedByA = await vault.seal("from account A", CONVO);
  vault.lock();
  vault.setOwner("user-a");
  await vault.unlockWithPassphrase(PASS);
  assert.equal(storage.has(KDF_KEY), false, "a proven device-wide entry moves to its account");
  assert.equal((await vault.open(sealedByA, CONVO)).text, "from account A");
  vault.setOwner("user-b");
  assert.equal(vault.status().unlocked, false, "switching accounts locks the vault");
  await vault.unlockWithPassphrase("account b passphrase");
  assert.ok(storage.has(`${KDF_KEY}:user-b`));
  await assert.rejects(vault.open(sealedByA, CONVO), "account B cannot read account A's history");
  vault.setOwner("user-a");
  await assert.rejects(vault.unlockWithPassphrase("account b passphrase"), /Incorrect vault passphrase/);
  await vault.unlockWithPassphrase(PASS);
  vault.setOwner(null);

  // A reset by one account leaves an unclaimed device-wide entry for its owner.
  newDevice();
  await vault.unlockWithPassphrase(PASS);
  const shared = storage.get(KDF_KEY);
  vault.lock();
  vault.setOwner("user-b");
  await assert.rejects(vault.unlockWithPassphrase("account b passphrase"), /Incorrect vault passphrase/);
  vault.resetStoredKdf();
  await vault.unlockWithPassphrase("account b passphrase");
  assert.equal(storage.get(KDF_KEY), shared);
  vault.setOwner(null);
}

console.log("Fresh vault tests passed.");
