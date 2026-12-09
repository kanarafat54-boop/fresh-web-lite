import { createHash, randomUUID } from "node:crypto";

const MAX_OUTPUT_BYTES = 64 * 1024;
const SAFE_SUMMARY_FIELDS = [
  "provider", "providerReference", "provider_reference", "invoiceId", "paymentId",
  "subscriptionId", "transactionId", "amountMinor", "currency", "status", "settledAt",
];

export function createFreshActionExecutionReceiptEvent(result) {
  const output = result && Object.prototype.hasOwnProperty.call(result, "output") ? result.output : null;
  let encoded;
  try { encoded = JSON.stringify(output); } catch { encoded = JSON.stringify({ serialization: "unavailable" }); }
  if (typeof encoded !== "string") encoded = "null";
  if (Buffer.byteLength(encoded, "utf8") > MAX_OUTPUT_BYTES) {
    encoded = JSON.stringify({ oversizedOutput: true, originalByteLength: Buffer.byteLength(encoded, "utf8") });
  }
  const outputDigest = createHash("sha256").update(encoded, "utf8").digest("hex");
  const source = output && typeof output === "object" && !Array.isArray(output) ? output : {};
  const summary = { status: String(result?.status ?? "unknown") };
  if (Number.isFinite(result?.durationMs)) summary.durationMs = Math.max(0, Math.min(600000, Math.trunc(result.durationMs)));
  const keys = Object.keys(source).slice(0, 24);
  summary.outputKeys = keys;
  for (const key of SAFE_SUMMARY_FIELDS) {
    const value = source[key];
    if (typeof value === "string" && value.length > 0 && value.length <= 160) summary[key] = value;
    else if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) summary[key] = value;
  }
  const providerReference = [
    source.providerReference, source.provider_reference, source.providerPaymentId,
    source.paymentId, source.transactionId, source.invoiceId,
  ].find(value => typeof value === "string" && value.length > 0 && value.length <= 256) ?? null;
  return {
    eventId: randomUUID(),
    outcome: String(result?.status ?? "unknown"),
    outputDigest,
    providerReference,
    summary,
  };
}
