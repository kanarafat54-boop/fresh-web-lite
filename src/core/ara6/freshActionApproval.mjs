import { createHmac, timingSafeEqual } from "node:crypto";
const MAX_TTL_MS = 5 * 60 * 1000;
const MAX_PAYLOAD_BYTES = 16 * 1024;
function canonical(value, depth = 0) {
  if (depth > 8) throw new Error("Approval payload nesting exceeds the limit.");
  if (value === null || typeof value === "boolean" || typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") { if (!Number.isFinite(value)) throw new Error("Non-finite approval payload number."); return JSON.stringify(value); }
  if (Array.isArray(value)) return "[" + value.map(item => canonical(item, depth + 1)).join(",") + "]";
  if (typeof value === "object") {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) throw new Error("Approval payload must contain plain JSON objects.");
    return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + canonical(value[key], depth + 1)).join(",") + "}";
  }
  throw new Error("Approval payload contains a non-JSON value.");
}
function digestAction({ userId, toolId, action, input, requestId, taskId }) {
  const encoded = canonical({ userId, toolId, action, input: input ?? null, requestId: requestId ?? null, taskId: taskId ?? null });
  if (Buffer.byteLength(encoded, "utf8") > MAX_PAYLOAD_BYTES) throw new Error("Approval payload exceeds the size limit.");
  return createHmac("sha256", "fresh-action-payload-v1").update(encoded).digest("hex");
}
function requireSecret(secret) {
  if (typeof secret !== "string" || Buffer.byteLength(secret, "utf8") < 32) throw new Error("Approval signing secret must contain at least 32 bytes.");
}
function signatureFor(secret, body) { return createHmac("sha256", secret).update(canonical(body)).digest("hex"); }
export function issueFreshActionApproval({ secret, userId, toolId, action, input, requestId, taskId, nonce, now = Date.now(), ttlMs = MAX_TTL_MS }) {
  requireSecret(secret);
  if (![userId, toolId, action, nonce].every(value => typeof value === "string" && value.trim())) throw new Error("User, tool, action and nonce are required.");
  if (!Number.isSafeInteger(now) || !Number.isSafeInteger(ttlMs) || ttlMs < 1 || ttlMs > MAX_TTL_MS) throw new Error("Invalid approval time window.");
  const body = { version: 1, userId, toolId, action, input: input ?? null, requestId: requestId ?? null, taskId: taskId ?? null,
    payloadDigest: digestAction({ userId, toolId, action, input, requestId, taskId }), nonce, issuedAt: now, expiresAt: now + ttlMs };
  return { ...body, signature: signatureFor(secret, body) };
}
/** consumeNonce MUST be an atomic durable server-side one-time store. Missing store means deny. */
export async function verifyAndConsumeFreshActionApproval({ secret, approval, expected, now = Date.now(), consumeNonce }) {
  try {
    requireSecret(secret);
    if (!approval || typeof approval !== "object" || typeof consumeNonce !== "function") return { allowed: false, reason: "A durable one-time approval store is required." };
    const { signature, ...body } = approval;
    if (body.version !== 1 || !Number.isSafeInteger(body.issuedAt) || !Number.isSafeInteger(body.expiresAt)) return { allowed: false, reason: "Malformed approval record." };
    if (body.expiresAt <= now || body.expiresAt - body.issuedAt > MAX_TTL_MS || body.issuedAt > now + 30_000) return { allowed: false, reason: "Approval has expired or has an invalid time window." };
    const expectedSignature = signatureFor(secret, body);
    const left = Buffer.from(String(signature ?? ""), "hex"), right = Buffer.from(expectedSignature, "hex");
    if (left.length !== right.length || !timingSafeEqual(left, right)) return { allowed: false, reason: "Approval signature is invalid." };
    if (body.userId !== expected.userId || body.toolId !== expected.toolId || body.action !== expected.action ||
      body.requestId !== (expected.requestId ?? null) || body.taskId !== (expected.taskId ?? null) ||
      body.payloadDigest !== digestAction(expected)) return { allowed: false, reason: "Approval does not match the exact user, tool, action or payload." };
    const consumed = await consumeNonce({ nonce: body.nonce, userId: body.userId, expiresAt: body.expiresAt });
    if (consumed !== true) return { allowed: false, reason: "Approval was already used or could not be consumed." };
    return { allowed: true, userId: body.userId, toolId: body.toolId, action: body.action, payloadDigest: body.payloadDigest };
  } catch (error) { return { allowed: false, reason: error instanceof Error ? error.message : "Approval verification failed." }; }
}