export const FRESH_REVENUE_STREAMS = Object.freeze([
  "subscription", "commission", "premium_tool", "advertising", "creator", "marketplace",
  "business_service", "ai_usage", "bandwidth_connectivity", "bandwidth_cloud_api_storage",
]);
const GIB = 1024n ** 3n;
function safeInteger(value, label) { if (!Number.isSafeInteger(value) || value < 0) throw new Error(label + " must be a safe integer >= 0."); return value; }
function currencyCode(value) { if (typeof value !== "string" || !/^[A-Z]{3}$/.test(value)) throw new Error("Currency must be a three-letter uppercase code."); return value; }
function asSafeNumber(value, label) { if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error(label + " exceeds the safe integer range."); return Number(value); }
export function quoteFreshBandwidthUsage({ bytes, includedBytes = 0, priceMinorPerGiB, currency }) {
  safeInteger(bytes, "bytes"); safeInteger(includedBytes, "includedBytes"); safeInteger(priceMinorPerGiB, "priceMinorPerGiB");
  const billableBytes = Math.max(0, bytes - includedBytes);
  const amountMinor = asSafeNumber((BigInt(billableBytes) * BigInt(priceMinorPerGiB) + GIB - 1n) / GIB, "Bandwidth charge");
  return { unit: "byte", measuredBytes: bytes, includedBytes, billableBytes, priceMinorPerGiB, amountMinor, currency: currencyCode(currency), status: "quote_only" };
}
export function quoteFreshApiUsage({ requests, includedRequests = 0, priceMinorPer1000Requests, currency }) {
  safeInteger(requests, "requests"); safeInteger(includedRequests, "includedRequests"); safeInteger(priceMinorPer1000Requests, "priceMinorPer1000Requests");
  const billableRequests = Math.max(0, requests - includedRequests);
  const amountMinor = asSafeNumber((BigInt(billableRequests) * BigInt(priceMinorPer1000Requests) + 999n) / 1000n, "API usage charge");
  return { unit: "request", measuredRequests: requests, includedRequests, billableRequests, priceMinorPer1000Requests, amountMinor, currency: currencyCode(currency), status: "quote_only" };
}
export function allocateFreshRevenue({ grossMinor, platformFeeBps, providerShareBps = 0 }) {
  safeInteger(grossMinor, "grossMinor"); safeInteger(platformFeeBps, "platformFeeBps"); safeInteger(providerShareBps, "providerShareBps");
  if (platformFeeBps + providerShareBps > 10_000) throw new Error("Platform and provider shares cannot exceed 10000 basis points.");
  const gross = BigInt(grossMinor), platformFeeMinor = asSafeNumber(gross * BigInt(platformFeeBps) / 10_000n, "Platform fee");
  const providerShareMinor = asSafeNumber(gross * BigInt(providerShareBps) / 10_000n, "Provider share");
  const recipientShareMinor = grossMinor - platformFeeMinor - providerShareMinor;
  return { grossMinor, platformFeeBps, platformFeeMinor, providerShareBps, providerShareMinor, recipientShareMinor, currencyUnit: "minor", balanced: platformFeeMinor + providerShareMinor + recipientShareMinor === grossMinor };
}
export function createFreshRevenueMeasurement({ eventId, stream, sourceId, amountMinor, currency, occurredAt }) {
  if (typeof eventId !== "string" || !eventId.trim()) throw new Error("A stable idempotency eventId is required.");
  if (!FRESH_REVENUE_STREAMS.includes(stream)) throw new Error("Unsupported Fresh revenue stream.");
  if (typeof sourceId !== "string" || !sourceId.trim()) throw new Error("A sourceId is required.");
  safeInteger(amountMinor, "amountMinor"); const date = new Date(occurredAt);
  if (!Number.isFinite(date.getTime())) throw new Error("occurredAt must be a valid timestamp.");
  return { eventId, stream, sourceId, amountMinor, currency: currencyCode(currency), occurredAt: date.toISOString(),
    recognition: "measured_not_settled", ledgerPosting: "not_performed", spendable: false };
}