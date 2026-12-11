import { createClient } from "@supabase/supabase-js";
import { toolRegistry } from "../core/ara6/toolRegistry.js";
import { createFreshPaymentProviderAdapter } from "../core/revenue/freshPaymentAdapters.mjs";
import { verifyFreshCommerceEventSignature } from "../core/revenue/freshCommerceEventSecurity.mjs";
import { classifyFreshReconciliation } from "../core/revenue/freshCommerceEngine.mjs";

let initialized = false;
let configured = false;

function adminClient() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY_FRESHWEBLITE || process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Payment provider database credentials are not configured.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
function required(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(label + " is required.");
  return value.trim();
}
function positiveMinor(value: unknown, label: string): number {
  if (!Number.isSafeInteger(value) || Number(value) <= 0) throw new Error(label + " must be a positive safe integer.");
  return Number(value);
}
function checkoutUrlAllowed(value: unknown, baseUrl: string): string {
  if (typeof value !== "string") throw new Error("Payment provider did not return a checkout URL.");
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("Provider checkout URL must be HTTPS without credentials.");
  const allowed = (process.env.FRESH_PAYMENT_CHECKOUT_HOSTS || new URL(baseUrl).hostname).split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
  if (!allowed.includes(url.hostname.toLowerCase())) throw new Error("Provider checkout URL host is not allowlisted.");
  return url.toString();
}
export function registerFreshPaymentTools() {
  if (initialized) return { configured, reason: configured ? undefined : "Payment provider contract, credentials and endpoint mappings are not configured." };
  initialized = true;
  const id = process.env.FRESH_PAYMENT_PROVIDER_ID;
  const baseUrl = process.env.FRESH_PAYMENT_PROVIDER_BASE_URL;
  const token = process.env.FRESH_PAYMENT_PROVIDER_TOKEN;
  const raw = process.env.FRESH_PAYMENT_PROVIDER_ENDPOINTS;
  const webhookSecret = process.env.FRESH_PAYMENT_PROVIDER_WEBHOOK_SECRET;
  const contractReference = process.env.FRESH_PAYMENT_PROVIDER_CONTRACT_REFERENCE;
  if (process.env.FRESH_PAYMENT_PROVIDER_VERIFIED !== "true" || !contractReference || !id || !baseUrl || !token || !raw || !webhookSecret) {
    return { configured: false, reason: "A reviewed provider contract, verified-provider flag, HTTPS base URL, server-side token, endpoint map and provider-specific webhook secret are required." };
  }
  try {
    const endpoints = JSON.parse(raw);
    const adapter = createFreshPaymentProviderAdapter({
      id, baseUrl, token, endpoints,
      verifyWebhookSignature: (args: unknown) => {
        if (!args || typeof args !== "object") return false;
        const candidate = args as { rawBody?: unknown; signature?: unknown };
        if (typeof candidate.rawBody !== "string" || typeof candidate.signature !== "string") return false;
        return verifyFreshCommerceEventSignature({ rawBody: candidate.rawBody, signature: candidate.signature, secret: webhookSecret });
      },
    });
    const db = adminClient();
    const definitions = [
      {
        id: "fresh-payment-create-checkout", name: "Create invoice checkout", action: "create_checkout", write: true,
        keys: ["invoiceId", "idempotencyKey"],
        handler: async (payload: Record<string, unknown>, userId: string, signal?: AbortSignal) => {
          const invoiceId = required(payload.invoiceId, "Invoice ID"), idempotencyKey = required(payload.idempotencyKey, "Idempotency key");
          const prior = await db.from("fresh_commerce_payments").select("id,provider_payment_id,status,invoice_id,amount_minor,currency,metadata").eq("owner_id", userId).eq("idempotency_key", idempotencyKey).maybeSingle();
          if (prior.error) throw prior.error;
          if (prior.data) {\n            if (prior.data.invoice_id !== invoiceId) throw new Error("Idempotency key was already used for a different invoice.");\n            return { payment: prior.data, reused: true, note: "Existing idempotent checkout returned; payment state is unchanged." };\n          }
          const invoice = await db.from("fresh_commerce_invoices").select("id,seller_id,buyer_id,amount_minor,currency,status,verified,description").eq("id", invoiceId).eq("buyer_id", userId).maybeSingle();
          if (invoice.error) throw invoice.error;
          if (!invoice.data || invoice.data.status !== "issued" || invoice.data.verified === true) throw new Error("A matching issued, unpaid invoice for this buyer is required.");
          const appOrigin = required(process.env.FRESH_PUBLIC_APP_ORIGIN, "Fresh public app origin");
          const origin = new URL(appOrigin);
          if (origin.protocol !== "https:") throw new Error("Fresh public app origin must use HTTPS.");
          const provider = await adapter.createCheckout({
            invoiceId, amountMinor: positiveMinor(Number(invoice.data.amount_minor), "Invoice amount"), currency: invoice.data.currency,
            buyerId: userId, sellerId: invoice.data.seller_id,
            successUrl: new URL("/billing/success", origin).toString(),
            cancelUrl: new URL("/billing/cancel", origin).toString(),
            idempotencyKey,
          }, { signal });
          const providerPaymentId = required((provider as any)?.providerPaymentId ?? (provider as any)?.checkoutId, "Provider payment/checkout reference");
          const checkoutUrl = checkoutUrlAllowed((provider as any)?.checkoutUrl ?? (provider as any)?.url, baseUrl);
          const saved = await db.from("fresh_commerce_payments").insert({
            owner_id: userId, provider: id, provider_payment_id: providerPaymentId,
            invoice_id: invoiceId, amount_minor: Number(invoice.data.amount_minor), currency: invoice.data.currency,
            status: "pending", verified: false, idempotency_key: idempotencyKey,
            metadata: { checkoutUrl, providerContractReference: contractReference },
          }).select("id,provider,provider_payment_id,invoice_id,amount_minor,currency,status,verified").single();
          if (saved.error) throw saved.error;
          return { payment: saved.data, checkoutUrl, status: "pending_not_paid", note: "A checkout session is not a payment. Only the signed provider webhook can mark this invoice paid or settled." };
        },
      },
      {
        id: "fresh-payment-cancel-subscription", name: "Cancel provider subscription", action: "cancel_subscription", write: true,
        keys: ["subscriptionId", "idempotencyKey"],
        handler: async (payload: Record<string, unknown>, userId: string, signal?: AbortSignal) => {
          const subscriptionId = required(payload.subscriptionId, "Subscription ID"), idempotencyKey = required(payload.idempotencyKey, "Idempotency key");
          const row = await db.from("fresh_commerce_subscriptions").select("id,status,provider_subscription_id,provider_reference").eq("id", subscriptionId).eq("owner_id", userId).maybeSingle();
          if (row.error) throw row.error;
          if (!row.data || row.data.status !== "active") throw new Error("An active subscription owned by this account is required.");
          const providerSubscriptionId = required(row.data.provider_subscription_id ?? row.data.provider_reference, "Provider subscription reference");
          const result = await adapter.cancelSubscription({ providerSubscriptionId, idempotencyKey }, { signal });
          const updated = await db.from("fresh_commerce_subscriptions").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", subscriptionId).eq("owner_id", userId).eq("status", "active").select("id,status").maybeSingle();
          if (updated.error) throw updated.error;
          if (!updated.data) throw new Error("Provider cancellation returned but local subscription state changed; reconcile before retrying.");
          return { subscription: updated.data, providerResult: result, note: "Provider accepted cancellation; payment refunds are separate." };
        },
      },
      {
        id: "fresh-payment-create-refund", name: "Submit approved provider refund", action: "create_refund", write: true,
        keys: ["refundRequestId", "idempotencyKey"],
        handler: async (payload: Record<string, unknown>, userId: string, signal?: AbortSignal) => {
          const refundRequestId = required(payload.refundRequestId, "Refund request ID"), idempotencyKey = required(payload.idempotencyKey, "Idempotency key");
          const refund = await db.from("fresh_refund_requests").select("id,payment_reference,amount_minor,currency,reason,status").eq("id", refundRequestId).eq("requester_id", userId).maybeSingle();
          if (refund.error) throw refund.error;
          if (!refund.data || refund.data.status !== "eligible") throw new Error("An eligible refund request owned by this account is required.");
          const payment = await db.from("fresh_commerce_payments").select("provider,provider_payment_id,status,verified,amount_minor,currency,refunded_minor").eq("provider_payment_id", refund.data.payment_reference).eq("owner_id", userId).maybeSingle();
          if (payment.error) throw payment.error;
          if (!payment.data || payment.data.verified !== true || !["paid", "settled", "partially_refunded"].includes(payment.data.status) ||
              payment.data.currency !== refund.data.currency || Number(refund.data.amount_minor) > Number(payment.data.amount_minor) - Number(payment.data.refunded_minor)) {
            throw new Error("Refund request does not match a verified refundable payment.");
          }
          const result = await adapter.createRefund({ providerPaymentId: payment.data.provider_payment_id, amountMinor: Number(refund.data.amount_minor), currency: refund.data.currency, reason: refund.data.reason, idempotencyKey }, { signal });
          const providerRefundId = required((result as any)?.providerRefundId ?? (result as any)?.refundId, "Provider refund reference");
          const updated = await db.from("fresh_refund_requests").update({ status: "submitted_to_provider", provider_refund_id: providerRefundId, metadata: { provider: id, idempotencyKey } }).eq("id", refundRequestId).eq("requester_id", userId).eq("status", "eligible").select("id,status,provider_refund_id").maybeSingle();
          if (updated.error) throw updated.error;
          if (!updated.data) throw new Error("Provider refund accepted but local request changed; reconcile before retrying.");
          return { refund: updated.data, providerResult: result, note: "Refund is submitted, not refunded. A signed provider refund webhook must confirm settlement." };
        },
      },
      {
        id: "fresh-payment-create-payout", name: "Submit approved provider payout", action: "create_payout", write: true,
        keys: ["payoutRequestId", "idempotencyKey"],
        handler: async (payload: Record<string, unknown>, userId: string, signal?: AbortSignal) => {
          const payoutRequestId = required(payload.payoutRequestId, "Payout request ID"), idempotencyKey = required(payload.idempotencyKey, "Idempotency key");
          const payout = await db.from("fresh_payout_requests").select("id,payee_id,amount_minor,currency,status").eq("id", payoutRequestId).eq("payee_id", userId).maybeSingle();
          if (payout.error) throw payout.error;
          if (!payout.data || payout.data.status !== "eligible") throw new Error("Only an eligible payout request can be submitted.");
          const verification = await db.from("fresh_commerce_payout_verifications").select("identity_verified,sanctions_cleared,disputes_open,verification_source,reviewed_at").eq("owner_id", userId).maybeSingle();
          if (verification.error) throw verification.error;
          if (!verification.data || verification.data.identity_verified !== true || verification.data.sanctions_cleared !== true || verification.data.disputes_open !== false || !verification.data.verification_source || !verification.data.reviewed_at) {
            throw new Error("Verified identity, clear sanctions screening and no open disputes are required.");
          }
          const result = await adapter.createPayout({ payeeId: userId, amountMinor: Number(payout.data.amount_minor), currency: payout.data.currency, idempotencyKey }, { signal });
          const providerPayoutId = required((result as any)?.providerPayoutId ?? (result as any)?.payoutId, "Provider payout reference");
          const updated = await db.from("fresh_payout_requests").update({ status: "submitted", provider_payout_id: providerPayoutId }).eq("id", payoutRequestId).eq("payee_id", userId).eq("status", "eligible").select("id,status,provider_payout_id").maybeSingle();
          if (updated.error) throw updated.error;
          if (!updated.data) throw new Error("Provider payout accepted but local request changed; reconcile before retrying.");
          return { payout: updated.data, providerResult: result, note: "Payout is submitted, not paid. A signed provider settlement webhook must confirm completion." };
        },
      },
      {
        id: "fresh-payment-fetch", name: "Fetch provider payment", action: "fetch_payment", write: false,
        keys: ["paymentReference"],
        handler: async (payload: Record<string, unknown>, userId: string, signal?: AbortSignal) => {
          const paymentReference = required(payload.paymentReference, "Payment reference");
          const local = await db.from("fresh_commerce_payments").select("provider,provider_payment_id,amount_minor,currency,status,verified").eq("owner_id", userId).eq("provider_payment_id", paymentReference).maybeSingle();
          if (local.error) throw local.error;
          if (!local.data) throw new Error("Payment reference was not found for this account.");
          return adapter.fetchPayment({ providerPaymentId: paymentReference }, { signal });
        },
      },
      {
        id: "fresh-payment-reconcile", name: "Reconcile provider payment", action: "reconcile_payment", write: false,
        keys: ["paymentReference"],
        handler: async (payload: Record<string, unknown>, userId: string, signal?: AbortSignal) => {
          const paymentReference = required(payload.paymentReference, "Payment reference");
          const local = await db.from("fresh_commerce_payments").select("provider_payment_id,amount_minor,currency,status").eq("owner_id", userId).eq("provider_payment_id", paymentReference).maybeSingle();
          if (local.error) throw local.error;
          if (!local.data) throw new Error("Payment reference was not found for this account.");
          const provider = await adapter.reconcile({ providerPaymentId: paymentReference }, { signal }) as any;
          const result = classifyFreshReconciliation({
            localReference: local.data.provider_payment_id, providerReference: provider?.providerPaymentId ?? provider?.reference,
            localAmountMinor: Number(local.data.amount_minor), providerAmountMinor: Number(provider?.amountMinor),
            localCurrency: local.data.currency, providerCurrency: provider?.currency,
            localStatus: local.data.status, providerStatus: provider?.status,
          });
          return { result, local: local.data, provider, status: result === "matched" ? "matched_read_only" : "review_required", note: "This lookup does not mutate ledger or payment state." };
        },
      },
    ] as const;
    for (const def of definitions) {
      toolRegistry.register({
        id: def.id, name: def.name, category: "commerce", description: "Provider-backed payment operation. Provider responses remain untrusted until verified by signed webhook and local reconciliation.",
        version: "1", enabled: true, executionMode: def.write ? "live" : "read-only",
        policy: def.write ? { sideEffect: true, requiresApproval: true, timeoutMs: 25000, maxRetries: 0 } : { timeoutMs: 15000, maxRetries: 1 },
        inputPolicy: { allowedInputKeys: def.keys, allowStringInput: false, maxBytes: 8192 },
        handler: async (input, context) => {
          if (input.action !== def.action) throw new Error("Payment action does not match registered operation.");
          if (!context.userId) throw new Error("Authenticated payment account is required.");
          return def.handler(input.input && typeof input.input === "object" ? input.input as Record<string, unknown> : {}, context.userId, context.signal);
        },
      });
    }
    configured = true;
    return { configured: true, providerId: id };
  } catch (error) {
    return { configured: false, reason: error instanceof Error ? error.message : "Payment provider configuration failed." };
  }
}