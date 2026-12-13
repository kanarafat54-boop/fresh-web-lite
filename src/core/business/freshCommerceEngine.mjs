import { allocateFreshRevenue, quoteFreshApiUsage, quoteFreshBandwidthUsage } from "../revenue/freshRevenueEngine.mjs";

const INTERVALS = new Set(["day", "week", "month", "year"]);
const CURRENCIES = /^[A-Z]{3}$/;
const safeInt = (value, label, min = 0) => {
  if (!Number.isSafeInteger(value) || value < min) throw new Error(label + " must be an integer >= " + min + ".");
  return value;
};
const asSafeNumber = (value, label) => {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error(label + " exceeds the safe integer range.");
  return Number(value);
};
const required = (value, label) => {
  if (typeof value !== "string" || !value.trim()) throw new Error(label + " is required.");
  return value.trim();
};
const currency = value => {
  if (typeof value !== "string" || !CURRENCIES.test(value)) throw new Error("Currency must be a three-letter uppercase code.");
  return value;
};
const timestamp = value => {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error("A valid timestamp is required.");
  return date.toISOString();
};
const addInterval = (date, interval) => {
  const d = new Date(date);
  if (interval === "day") d.setUTCDate(d.getUTCDate() + 1);
  if (interval === "week") d.setUTCDate(d.getUTCDate() + 7);
  if (interval === "month") d.setUTCMonth(d.getUTCMonth() + 1);
  if (interval === "year") d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d.toISOString();
};

export function createFreshSubscriptionPlan(input) {
  const id = required(input.id, "Plan ID");
  const name = required(input.name, "Plan name");
  const amountMinor = safeInt(input.amountMinor, "Plan amount");
  if (amountMinor < 1) throw new Error("Paid subscription plans require a positive amount.");
  if (!INTERVALS.has(input.interval)) throw new Error("Unsupported billing interval.");
  if (!Array.isArray(input.entitlements) || input.entitlements.length > 80) throw new Error("Plan entitlements must be a bounded list.");
  return Object.freeze({ id, name, amountMinor, currency: currency(input.currency), interval: input.interval,
    entitlements: [...new Set(input.entitlements.map(x => required(x, "Entitlement")))], active: input.active !== false });
}
export function startFreshSubscription({ id, userId, plan, now = new Date().toISOString() }) {
  required(id, "Subscription ID"); required(userId, "User ID");
  if (!plan || plan.active !== true) throw new Error("Subscription plan is unavailable.");
  const createdAt = timestamp(now);
  return { id, userId, planId: plan.id, amountMinor: plan.amountMinor, currency: plan.currency,
    interval: plan.interval, status: "pending_payment", paymentStatus: "unpaid", createdAt,
    currentPeriodStart: null, currentPeriodEnd: null, lastPaidInvoiceId: null };
}
export function activateFreshSubscription(subscription, invoice, payment) {
  if (!subscription || subscription.status !== "pending_payment" && subscription.status !== "past_due") throw new Error("Subscription is not awaiting payment.");
  if (!invoice || invoice.status !== "paid" || invoice.verified !== true || invoice.userId !== subscription.userId ||
      invoice.amountMinor !== subscription.amountMinor || invoice.currency !== subscription.currency) throw new Error("A matching paid invoice is required.");
  if (!payment || payment.status !== "settled" || payment.verified !== true ||
      payment.invoiceId !== invoice.id || payment.amountMinor !== invoice.amountMinor || payment.currency !== invoice.currency) {
    throw new Error("A verified, settled payment is required before activating paid entitlements.");
  }
  const start = timestamp(payment.settledAt);
  return { ...subscription, status: "active", paymentStatus: "settled", currentPeriodStart: start,
    currentPeriodEnd: addInterval(start, subscription.interval), lastPaidInvoiceId: invoice.id };
}
export function quoteFreshSellerCommission({ grossMinor, platformFeeBps, sellerId, orderId, currency: code }) {
  required(sellerId, "Seller ID"); required(orderId, "Order ID");
  return { orderId, sellerId, currency: currency(code), ...allocateFreshRevenue({ grossMinor, platformFeeBps }),
    status: "quoted", payable: false };
}
export function createFreshCreatorEarning({ id, creatorId, invoice, commission, createdAt = new Date().toISOString() }) {
  required(id, "Earning ID"); required(creatorId, "Creator ID");
  if (!invoice || invoice.status !== "paid" || invoice.verified !== true) throw new Error("Creator earnings require a verified paid invoice.");
  if (!commission || commission.currency !== invoice.currency || commission.grossMinor !== invoice.amountMinor) throw new Error("Commission allocation must match the paid invoice.");
  return { id, creatorId, invoiceId: invoice.id, amountMinor: commission.recipientShareMinor,
    currency: invoice.currency, status: "recognized_unsettled", verifiedPaidInvoice: true,
    settledAt: null, createdAt: timestamp(createdAt) };
}
export function evaluateFreshPayoutEligibility({ creatorId, earnings, accountVerified, complianceClear, minimumPayoutMinor = 0, currency: code }) {
  required(creatorId, "Creator ID"); safeInt(minimumPayoutMinor, "Minimum payout");
  const matching = (Array.isArray(earnings) ? earnings : []).filter(x => x.creatorId === creatorId && x.currency === currency(code) && x.status === "earned" && x.earningVerified === true);
  const amountMinor = matching.reduce((sum, x) => sum + safeInt(x.amountMinor, "Earning amount"), 0);
  const reasons = [];
  if (accountVerified !== true) reasons.push("creator_account_not_verified");
  if (complianceClear !== true) reasons.push("compliance_review_required");
  if (amountMinor <= 0) reasons.push("no_verified_earned_balance");
  if (amountMinor < minimumPayoutMinor) reasons.push("below_minimum_payout");
  return { creatorId, currency: code, eligible: reasons.length === 0, amountMinor, earningIds: matching.map(x => x.id), reasons };
}
export function createFreshApiUsagePlan({ id, name, includedRequests, priceMinorPer1000Requests, includedBytes, priceMinorPerGiB, currency: code, active = true }) {
  required(id, "Usage plan ID"); required(name, "Usage plan name");
  safeInt(includedRequests, "Included requests"); safeInt(priceMinorPer1000Requests, "API rate");
  safeInt(includedBytes, "Included bytes"); safeInt(priceMinorPerGiB, "Bandwidth rate");
  return Object.freeze({ id, name, includedRequests, priceMinorPer1000Requests, includedBytes, priceMinorPerGiB, currency: currency(code), active: active === true });
}
export function createFreshBandwidthPackage({ id, name, product, partnerId = null, region, includedBytes, priceMinor, priceMinorPerGiB = 0, currency: code, validityDays, active = true }) {
  required(id, "Bandwidth package ID"); required(name, "Package name");
  if (!["partner_connectivity", "cloud_egress", "storage_egress"].includes(product)) throw new Error("Unsupported bandwidth product.");
  if (product === "partner_connectivity") required(partnerId, "Connectivity partner ID");
  required(region, "Package region"); safeInt(includedBytes, "Included bytes", 1);
  safeInt(priceMinor, "Package price"); safeInt(priceMinorPerGiB, "Bandwidth usage rate"); safeInt(validityDays, "Validity days", 1);
  return Object.freeze({ id, name, product, partnerId, region, includedBytes, priceMinor, priceMinorPerGiB, currency: currency(code), validityDays, active: active === true });
}
export function quoteFreshBusinessUsage({ plan, requests, bytes }) {
  if (!plan || plan.active !== true) throw new Error("Usage plan is unavailable.");
  return { api: quoteFreshApiUsage({ requests, includedRequests: plan.includedRequests, priceMinorPer1000Requests: plan.priceMinorPer1000Requests, currency: plan.currency }),
    bandwidth: quoteFreshBandwidthUsage({ bytes, includedBytes: plan.includedBytes, priceMinorPerGiB: plan.priceMinorPerGiB, currency: plan.currency }) };
}
export function createFreshUsageEvent({ eventId, ownerId, meterId, product, quantity, unit, occurredAt }) {
  required(eventId, "Idempotency event ID"); required(ownerId, "Owner ID"); required(meterId, "Meter ID");
  if (!["api_request", "bandwidth_byte", "storage_byte"].includes(unit)) throw new Error("Unsupported usage unit.");
  safeInt(quantity, "Usage quantity");
  if (!["api", "partner_connectivity", "cloud_egress", "storage_egress"].includes(product)) throw new Error("Unsupported metered product.");
  return { eventId, ownerId, meterId, product, quantity, unit, occurredAt: timestamp(occurredAt), status: "measured_unbilled", billedInvoiceId: null };
}
export function reconcileFreshPayment({ invoice, payment }) {
  if (!invoice || !payment) throw new Error("Invoice and provider payment are required.");
  const matches = invoice.status === "paid" && invoice.verified === true && payment.invoiceId === invoice.id && payment.amountMinor === invoice.amountMinor && payment.currency === invoice.currency;
  const settled = payment.status === "settled" && payment.verified === true && typeof payment.settledAt === "string";
  return { invoiceId: invoice.id, paymentId: payment.id, status: matches && settled ? "reconciled" : "exception",
    verified: matches && settled, amountMatches: payment.amountMinor === invoice.amountMinor,
    currencyMatches: payment.currency === invoice.currency, referenceMatches: payment.invoiceId === invoice.id,
    settlementVerified: settled, reconciledAt: new Date().toISOString() };
}
export function requestFreshRefund({ id, invoice, reason, requestedBy }) {
  required(id, "Refund ID"); required(reason, "Refund reason"); required(requestedBy, "Requester ID");
  if (!invoice || !["paid","partially_refunded"].includes(invoice.status) || invoice.verified !== true) throw new Error("Refund requires a verified paid invoice.");
  return { id, invoiceId: invoice.id, amountMinor: invoice.amountMinor, currency: invoice.currency,
    reason, requestedBy, status: "pending_provider_confirmation", providerRefundId: null, settledAt: null };
}
export function confirmFreshRefund(refund, providerResult) {
  if (!refund || refund.status !== "pending_provider_confirmation") throw new Error("Refund is not pending.");
  if (!providerResult || providerResult.status !== "refunded" || providerResult.verified !== true ||
      providerResult.amountMinor !== refund.amountMinor || providerResult.currency !== refund.currency ||
      typeof providerResult.providerRefundId !== "string" || !providerResult.providerRefundId.trim()) {
    throw new Error("A matching verified provider refund is required.");
  }
  return { ...refund, status: "refunded", providerRefundId: providerResult.providerRefundId, settledAt: timestamp(providerResult.settledAt), verified: true };
}
export function buildFreshEarningsReport({ invoices = [], payments = [], usage = [], earnings = [], refunds = [] }) {
  const paidInvoices = invoices.filter(x => ["paid","partially_refunded","refunded"].includes(x.status) && x.verified === true);
  const settledPayments = payments.filter(x => x.status === "settled" && x.verified === true);
  const settledRefunds = refunds.filter(x => x.status === "refunded" && x.verified === true);
  const sum = rows => {
    const total = rows.reduce((n, x) => n + BigInt(safeInt(x.amountMinor, "Report amount")), 0n);
    return asSafeNumber(total, "Report total");
  };
  const totalsByCurrency = rows => { const measurable = rows.filter(x => typeof x.currency === "string" && /^[A-Z]{3}$/.test(x.currency) && Number.isSafeInteger(x.amountMinor)); return Object.fromEntries([...new Set(measurable.map(x => x.currency))].map(code => [code, sum(measurable.filter(x => x.currency === code))])); };
  const paidInvoiceTotals = totalsByCurrency(paidInvoices);
  const settledCashTotals = totalsByCurrency(settledPayments);
  const refundTotals = totalsByCurrency(settledRefunds);
  const netSettledCash = Object.fromEntries([...new Set([...Object.keys(settledCashTotals), ...Object.keys(refundTotals)])].map(code => [code, (settledCashTotals[code] ?? 0) - (refundTotals[code] ?? 0)]));
  const usageStage = status => usage.filter(x => x.status === status);
  return {
    paidInvoiceCount: paidInvoices.length,
    paidInvoiceTotalsByCurrency: paidInvoiceTotals,
    settledPaymentCount: settledPayments.length,
    settledCashTotalsByCurrency: settledCashTotals,
    settledRefundTotalsByCurrency: refundTotals,
    netSettledCashTotalsByCurrency: netSettledCash,
    quotedUsageCount: usageStage("quoted").length,
    quotedUsageTotalsByCurrency: totalsByCurrency(usageStage("quoted")),
    measuredUnbilledUsageCount: usageStage("measured_unbilled").length,
    includedUsageCount: usageStage("included").length,
    measuredUnbilledUsageTotalsByCurrency: totalsByCurrency(usageStage("measured_unbilled")),
    invoicedUsageTotalsByCurrency: totalsByCurrency(usageStage("invoiced")),
    paidUsageTotalsByCurrency: totalsByCurrency(usageStage("paid")),
    settledUsageTotalsByCurrency: totalsByCurrency(usageStage("settled")),
    unsettledCreatorEarningsMinorByCurrency: totalsByCurrency(earnings.filter(x => x.status !== "settled")),
    actualIncomeBasis: "verified_paid_invoices",
    spendableCashBasis: "verified_settled_payments_minus_verified_settled_refunds",
    caveat: "Currency totals are kept separate. Paid invoices and settled payments are reported separately; the same sale must not be added twice."
  };
}
