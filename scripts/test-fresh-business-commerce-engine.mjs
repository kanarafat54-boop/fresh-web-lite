import assert from "node:assert/strict";
import {
  createFreshSubscriptionPlan, startFreshSubscription, activateFreshSubscription,
  quoteFreshSellerCommission, createFreshCreatorEarning, evaluateFreshPayoutEligibility,
  createFreshApiUsagePlan, createFreshBandwidthPackage, quoteFreshBusinessUsage,
  createFreshUsageEvent, reconcileFreshPayment, requestFreshRefund, confirmFreshRefund,
  buildFreshEarningsReport,
} from "../src/core/business/freshCommerceEngine.mjs";

const subscriptionPlan = createFreshSubscriptionPlan({
  id: "plan-pro-001", name: "Fresh Pro", amountMinor: 12000, currency: "UGX",
  interval: "month", entitlements: ["premium-ai", "creator-tools"], active: true,
});
const subscription = startFreshSubscription({ id: "sub-000001", userId: "user-0001", plan: subscriptionPlan });
assert.equal(subscription.status, "pending_payment");
assert.equal(subscription.paymentStatus, "unpaid");
assert.throws(() => activateFreshSubscription(subscription, { status: "paid", verified:false, userId: "user-0001", amountMinor: 12000, currency: "UGX" }, { status: "settled", verified: true }), /matching paid invoice/i);
assert.throws(() => activateFreshSubscription(subscription, { status: "paid", verified:true, userId: "user-0001", amountMinor: 12000, currency: "UGX" }, { status: "paid", verified: true }), /verified, settled payment/i);
const activated = activateFreshSubscription(
  subscription,
  { id: "invoice-001", status: "paid", verified: true, userId: "user-0001", amountMinor: 12000, currency: "UGX" },
  { id: "payment-001", status: "settled", verified: true, invoiceId: "invoice-001", amountMinor: 12000, currency: "UGX", settledAt: "2026-12-09T10:00:00Z" },
);
assert.equal(activated.status, "active");
assert.equal(activated.paymentStatus, "settled");

const commission = quoteFreshSellerCommission({ grossMinor: 10000, platformFeeBps: 1000, sellerId: "seller-001", orderId: "order-001", currency: "UGX" });
assert.equal(commission.status, "quoted");
assert.equal(commission.payable, false);
assert.equal(commission.platformFeeMinor, 1000);
assert.equal(commission.recipientShareMinor, 9000);
assert.equal(commission.balanced, true);
const invoice = { id: "invoice-creator-1", status: "paid", verified: true, amountMinor: 10000, currency: "UGX" };
const earning = createFreshCreatorEarning({ id: "earning-001", creatorId: "creator-001", invoice, commission });
assert.equal(earning.status, "recognized_unsettled");
assert.equal(earning.verifiedPaidInvoice, true);
assert.equal(evaluateFreshPayoutEligibility({ creatorId: "creator-001", earnings: [earning], accountVerified: true, complianceClear: true, minimumPayoutMinor: 1, currency: "UGX" }).eligible, false);
const payoutEligible = evaluateFreshPayoutEligibility({
  creatorId: "creator-001",
  earnings: [{ ...earning, status: "earned", earningVerified: true }],
  accountVerified: true, complianceClear: true, minimumPayoutMinor: 1, currency: "UGX",
});
assert.equal(payoutEligible.eligible, true);
assert.equal(payoutEligible.amountMinor, earning.amountMinor);
assert.equal(evaluateFreshPayoutEligibility({
  creatorId: "creator-001",
  earnings: [{ ...earning, status: "settled", settlementVerified: true }],
  accountVerified: true, complianceClear: true, minimumPayoutMinor: 1, currency: "UGX",
}).eligible, false, "already-settled earnings must not be paid out twice");

const apiPlan = createFreshApiUsagePlan({ id: "api-001", name: "API Starter", includedRequests: 1000, priceMinorPer1000Requests: 200, includedBytes: 1024 ** 3, priceMinorPerGiB: 50, currency: "USD" });
const bandwidthPackage = createFreshBandwidthPackage({ id: "bw-001", name: "Partner 1 GB", product: "partner_connectivity", partnerId: "carrier-001", region: "UG", includedBytes: 1024 ** 3, priceMinor: 500, priceMinorPerGiB: 75, currency: "UGX", validityDays: 30 });
assert.equal(bandwidthPackage.product, "partner_connectivity");
assert.equal(bandwidthPackage.priceMinorPerGiB, 75);
const quote = quoteFreshBusinessUsage({ plan: apiPlan, requests: 2000, bytes: 2 * 1024 ** 3 });
assert.equal(quote.api.amountMinor, 200);
assert.equal(quote.bandwidth.amountMinor, 50);
const usage = createFreshUsageEvent({ eventId: "usage-000001", ownerId: "user-0001", meterId: "meter-001", product: "api", quantity: 1200, unit: "api_request", occurredAt: "2026-12-09T10:00:00Z" });
assert.equal(usage.status, "measured_unbilled");

const paidInvoice = { id: "invoice-pay-1", status: "paid", verified: true, amountMinor: 5000, currency: "UGX", userId: "user-0001" };
const settledPayment = { id: "payment-pay-1", invoiceId: "invoice-pay-1", status: "settled", verified: true, amountMinor: 5000, currency: "UGX", settledAt: "2026-12-09T11:00:00Z" };
assert.equal(reconcileFreshPayment({ invoice: paidInvoice, payment: settledPayment }).status, "reconciled");
assert.equal(reconcileFreshPayment({ invoice: { ...paidInvoice, verified: false }, payment: settledPayment }).status, "exception");
const refund = requestFreshRefund({ id: "refund-001", invoice: paidInvoice, reason: "Duplicate payment", requestedBy: "user-0001" });
assert.equal(refund.status, "pending_provider_confirmation");
assert.throws(() => confirmFreshRefund(refund, { status: "refunded", verified: false }), /verified provider refund/i);
const confirmedRefund = confirmFreshRefund(refund, { status: "refunded", verified: true, amountMinor: 5000, currency: "UGX", providerRefundId: "rfnd-001", settledAt: "2026-12-09T12:00:00Z" });
assert.equal(confirmedRefund.status, "refunded");

const report = buildFreshEarningsReport({
  invoices: [paidInvoice],
  payments: [settledPayment],
  usage: [usage],
  earnings: [earning],
  refunds: [confirmedRefund],
});
assert.equal(report.paidInvoiceTotalsByCurrency.UGX, 5000);
const partialReport=buildFreshEarningsReport({invoices:[{...paidInvoice,status:"partially_refunded"}],payments:[],usage:[],earnings:[],refunds:[]});
assert.equal(partialReport.paidInvoiceTotalsByCurrency.UGX,5000);
assert.equal(report.settledCashTotalsByCurrency.UGX, 5000);
assert.equal(report.netSettledCashTotalsByCurrency.UGX, 0);
assert.equal(report.measuredUnbilledUsageCount, 1);
assert.equal(report.unsettledCreatorEarningsMinorByCurrency.UGX, earning.amountMinor);
assert.equal(report.actualIncomeBasis, "verified_paid_invoices");
assert.equal(report.spendableCashBasis, "verified_settled_payments_minus_verified_settled_refunds");
console.log("Fresh business commerce engine tests: PASS");