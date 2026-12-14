import fs from "node:fs";

const read = (path) => fs.readFileSync(path, "utf8");
const ask = read("api/ai/ask.ts");
const stream = read("src/server/routes/ai/stream.ts");
const conversations = read("api/ai/conversations.ts");
const client = read("src/app/components/FreshAIUnified.tsx");
const conversationService = read("src/features/ai/services/conversationService.ts");
const vault = read("src/core/crypto/FreshSecureVault.ts");

const required = [
  [ask, "fresh-e2ee-v1:pending", "Ask persistence must use an E2EE pending envelope."],
  [ask, 'x.content !== "[Encrypted — unlock vault to read]"', "Locked encrypted placeholders must not be forwarded as model context."],
  [ask, '!x.content.startsWith("[Secure history")', "The 'was not sealed' placeholder must not be forwarded as model context."],
  [ask, '!x.content.startsWith("[Encrypted")', "Every encrypted-history placeholder must be kept out of model context."],
  [vault, "Incorrect vault passphrase", "Unlocking with a wrong passphrase must be rejected before it can seal unreadable history."],
  [ask, '!x.content.startsWith("fresh-e2ee-v1:")', "Pending E2EE envelopes must not be forwarded as model context."],
  [stream, "fresh-e2ee-v1:pending", "Stream persistence must use an E2EE pending envelope."],
  [conversations, "looksSealed", "Conversation sealing endpoint must validate Fresh E2EE envelopes."],
  [conversations, "Server never decrypts", "Server must not decrypt client envelopes."],
  [client, "sealRecentTurns", "Client must perform conversation sealing."],
  [client, "conversationService.sealForStorage", "Client must seal both user and assistant turns."],
  [client, "if (!response.ok)", "Client must detect a failed seal response."],
  [conversationService, 'turn.content.startsWith("fresh-e2ee-v1:pending:")', "Pending markers must be handled as incomplete, not displayed as raw IDs."],
  [conversationService, "[Secure history was not sealed; original text is unavailable]", "Pending markers must be rendered honestly without leaking internal request IDs."],
  [client, "[open, isAI, vaultUnlocked]", "History hydration must retry when the vault unlocks."],
  [client, "vaultUnlocked && !hasUnreadableEncrypted", "Unreadable sealed history must not be marked fully loaded."],
  [conversations, '.like("content", PENDING)', "Sealing must only ever overwrite pending placeholders."],
  [client, "pendingSealsRef", "Exchanges made while locked must be held and sealed on unlock."],
  [client, "hasFreshAnswerDefects(rawAnswer)", "Client must withhold internal or incomplete answer text even if an API route bypasses the gateway."],
  [client, "Secure history saved for this exchange.", "Client must report confirmed secure-history persistence."],
  [client, "Fresh answered, but secure history could not be confirmed", "Client must surface persistence failure without misreporting the model request as failed."],
  [vault, "generateMasterKey", "Vault must generate client-side master key material."],
  [vault, "encryptText", "Vault must encrypt text before storage."],
];

for (const [source, needle, message] of required) {
  if (!source.includes(needle)) throw new Error(message);
}

const wordProblemStart = ask.indexOf('if (englishAnalysis?.kind === "word-problem")');
const grammarStart = ask.indexOf('if (englishAnalysis?.kind === "grammar")', wordProblemStart);
const deterministicStart = ask.indexOf("const deterministicMath = resolveFreshDeterministicMath(goal)");
const deterministicErrorStart = ask.indexOf('if (deterministicMath?.kind === "error")', deterministicStart);
const artifactStart = ask.indexOf("if (nativeArtifact)");
const conversationLoadStart = ask.indexOf("const stored = await loadConversation", artifactStart);
if (wordProblemStart < 0 || grammarStart < 0 || !ask.slice(wordProblemStart, grammarStart).includes("conversationLedger")) {
  throw new Error("Native English calculation must persist its user/assistant turns.");
}
if (grammarStart < 0 || deterministicStart < 0 || !ask.slice(grammarStart, deterministicStart).includes("conversationLedger")) {
  throw new Error("Native grammar answers must persist their user/assistant turns.");
}
if (deterministicStart < 0 || deterministicErrorStart < 0 || !ask.slice(deterministicStart, deterministicErrorStart).includes("conversationLedger")) {
  throw new Error("Deterministic math answers must persist their user/assistant turns.");
}
if (artifactStart < 0 || conversationLoadStart < 0 || !ask.slice(artifactStart, conversationLoadStart).includes("conversationLedger")) {
  throw new Error("Native artifact answers must persist their user/assistant turns.");
}

if (/content:\s*goal\b/.test(ask) || /content:\s*answer\b/.test(ask)) {
  throw new Error("Ask server ledger contains a plaintext content write.");
}
if (/content:\s*goal\b/.test(stream) || /content:\s*answer\b/.test(stream)) {
  throw new Error("Stream server ledger contains a plaintext content write.");
}
if (!/pending-seal/.test(ask) || !/pending-seal/.test(stream)) {
  throw new Error("Conversation rows must remain explicitly pending until client sealing completes.");
}

console.log("Fresh AI sealed-at-rest conversation contract: PASS");
console.log("Server ledger writes only pending E2EE envelopes; client vault seals user/assistant turns.");
console.log("Note: cloud AI inference still necessarily processes plaintext request context; this is not server-blind E2EE inference.");
