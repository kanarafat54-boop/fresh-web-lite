/**
 * Uganda / Kampala payment rails for Fresh business tools.
 * Research baseline (2025–2026 public sources). Live keys are never hardcoded.
 *
 * Primary consumer rails: MTN MoMo + Airtel Money (~95% mobile-money coverage when both).
 * Aggregators: Flutterwave (PSO licence Uganda), Pesapal, others.
 */

export type PaymentRailKind = "mobile_money" | "gateway" | "manual";

export type UgandaPaymentRail = {
  id: string;
  name: string;
  kind: PaymentRailKind;
  networks?: Array<"MTN" | "Airtel">;
  currency: "UGX";
  /** Public indicative fee notes — confirm with provider before go-live */
  feeNote: string;
  customerFlow: string;
  integrationPath: string;
  status: "primary" | "recommended" | "optional";
  docsUrl?: string;
};

export const ugandaPaymentRails: UgandaPaymentRail[] = [
  {
    id: "mtn_momo",
    name: "MTN Mobile Money (MoMo)",
    kind: "mobile_money",
    networks: ["MTN"],
    currency: "UGX",
    feeNote: "Merchant collection fees typically ~1–3% by agreement; direct Open API needs merchant approval.",
    customerFlow:
      "Customer receives a Request-to-Pay prompt on their MTN phone and approves with PIN (*165# ecosystem).",
    integrationPath:
      "Direct: MTN MoMo Open API collections + webhooks. Or via Flutterwave type=mobile_money_uganda / Pesapal.",
    status: "primary",
    docsUrl: "https://momodeveloper.mtn.com/",
  },
  {
    id: "airtel_money",
    name: "Airtel Money",
    kind: "mobile_money",
    networks: ["Airtel"],
    currency: "UGX",
    feeNote: "Merchant collection fees typically ~1–2.5% by agreement; pair with MTN for market coverage.",
    customerFlow:
      "Customer gets a collection prompt on Airtel Money and confirms with PIN (*185# ecosystem).",
    integrationPath:
      "Direct: Airtel Money merchant API + callbacks. Or via Flutterwave / Pesapal mobile money Uganda.",
    status: "primary",
  },
  {
    id: "flutterwave",
    name: "Flutterwave (Uganda)",
    kind: "gateway",
    networks: ["MTN", "Airtel"],
    currency: "UGX",
    feeNote:
      "Public Uganda pricing examples: mobile money collections ~3%; local/international cards ~4.8%; MoMo payouts UGX 1,000 below 125k then 1.2%; bank payout UGX 5,000 (confirm on dashboard).",
    customerFlow:
      "Checkout offers Mobile Money Uganda (MTN/Airtel) and cards; customer completes on phone or card form.",
    integrationPath:
      "Flutterwave v3 charges?type=mobile_money_uganda; payment_options include mobilemoneyuganda + card. Bank of Uganda PSO licence (announced 2024).",
    status: "recommended",
    docsUrl: "https://developer.flutterwave.com/",
  },
  {
    id: "pesapal",
    name: "Pesapal (Uganda)",
    kind: "gateway",
    networks: ["MTN", "Airtel"],
    currency: "UGX",
    feeNote: "Fees by merchant agreement; supports mobile money and cards; BoU payment systems operator record exists.",
    customerFlow: "Hosted or API checkout with mobile money and card options.",
    integrationPath: "Pesapal merchant API / iframe; enable Uganda mobile money methods.",
    status: "recommended",
    docsUrl: "https://developer.pesapal.com/",
  },
  {
    id: "manual_momo",
    name: "Manual mobile-money request",
    kind: "manual",
    networks: ["MTN", "Airtel"],
    currency: "UGX",
    feeNote: "No gateway fee; relies on customer sending to your registered MoMo/Airtel business number.",
    customerFlow:
      "Share amount + merchant number; customer sends money via *165# or *185#; you confirm receipt manually or via SMS.",
    integrationPath:
      "Default offline path for Kampala SMEs before API approval. Record reference + phone for reconciliation.",
    status: "optional",
  },
];

export type PaymentRequestInput = {
  amountUgx: number;
  payerPhone: string;
  network: "MTN" | "Airtel" | "AUTO";
  reason: string;
  merchantLabel: string;
};

export type PaymentRequestResult = {
  mode: "sandbox";
  reference: string;
  railId: string;
  amountUgx: number;
  payerPhone: string;
  network: string;
  status: "pending_customer_approval" | "recorded_manual";
  message: string;
  nextSteps: string[];
};

/** Normalise Uganda MSISDN to 2567XXXXXXXX style for display. */
export function normaliseUgandaPhone(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  if (digits.startsWith("256") && digits.length === 12) return digits;
  if (digits.startsWith("0") && digits.length === 10) return `256${digits.slice(1)}`;
  if (digits.length === 9 && digits.startsWith("7")) return `256${digits}`;
  return null;
}

/**
 * Sandbox payment request — no live charge.
 * Chooses primary mobile-money rail by network; Flutterwave path documented for when keys exist.
 */
export function createSandboxPaymentRequest(input: PaymentRequestInput): PaymentRequestResult {
  const phone = normaliseUgandaPhone(input.payerPhone);
  if (!phone) {
    throw new Error("Enter a valid Uganda phone (e.g. 0772 123 456 or 256772123456).");
  }
  if (!Number.isFinite(input.amountUgx) || input.amountUgx < 500) {
    throw new Error("Amount must be at least UGX 500.");
  }

  const network =
    input.network === "AUTO"
      ? phone.startsWith("25670") || phone.startsWith("25674") || phone.startsWith("25675") || phone.startsWith("25676") || phone.startsWith("25678") || phone.startsWith("25677")
        ? "MTN"
        : phone.startsWith("25670") || phone.startsWith("25675") // overlap is real; AUTO is best-effort only
          ? "MTN"
          : "Airtel"
      : input.network;

  // Prefer explicit network; AUTO is heuristic only (prefixes overlap in practice).
  const resolvedNetwork =
    input.network === "AUTO"
      ? (phone.match(/^256(77|78|76|39)/) ? "MTN" : phone.match(/^256(70|74|75)/) ? "Airtel" : "MTN")
      : input.network;

  const railId = resolvedNetwork === "Airtel" ? "airtel_money" : "mtn_momo";
  const reference = `FWL-KLA-${Date.now().toString(36).toUpperCase()}`;

  return {
    mode: "sandbox",
    reference,
    railId,
    amountUgx: Math.round(input.amountUgx),
    payerPhone: phone,
    network: resolvedNetwork,
    status: "pending_customer_approval",
    message: `Sandbox request prepared for ${resolvedNetwork} mobile money. No live charge was sent.`,
    nextSteps: [
      `Tell the customer to expect a ${resolvedNetwork} prompt for UGX ${Math.round(input.amountUgx).toLocaleString("en-UG")} (${input.reason || "payment"}).`,
      "For live charges: obtain MTN/Airtel merchant approval or Flutterwave/Pesapal Uganda keys, then wire server-side collection + webhook.",
      "Until then use Manual mobile-money request with your registered business number and record this reference when funds arrive.",
      `Reference: ${reference}`,
    ],
  };
}

export const kampalaGatewaySummary = {
  city: "Kampala",
  country: "Uganda",
  currency: "UGX",
  primaryRails: ["MTN Mobile Money", "Airtel Money"],
  recommendedAggregators: ["Flutterwave", "Pesapal"],
  note: "Accept both MTN and Airtel. Single-rail checkout loses a large share of customers.",
};
