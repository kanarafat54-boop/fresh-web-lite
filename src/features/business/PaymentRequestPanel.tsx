import { useMemo, useState } from "react";
import {
  createSandboxPaymentRequest,
  kampalaGatewaySummary,
  ugandaPaymentRails,
  type PaymentRequestResult,
} from "./ugandaPayments";
import { kampalaLogisticsPartners } from "./kampalaLogistics";

export default function PaymentRequestPanel() {
  const [amount, setAmount] = useState("15000");
  const [phone, setPhone] = useState("");
  const [network, setNetwork] = useState<"MTN" | "Airtel" | "AUTO">("AUTO");
  const [reason, setReason] = useState("Order payment");
  const [merchant, setMerchant] = useState("My Kampala business");
  const [logisticsId, setLogisticsId] = useState("safeboda");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PaymentRequestResult | null>(null);

  const primaryRails = useMemo(
    () => ugandaPaymentRails.filter((r) => r.status === "primary" || r.status === "recommended"),
    [],
  );

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    try {
      const out = createSandboxPaymentRequest({
        amountUgx: Number(amount.replace(/,/g, "")),
        payerPhone: phone,
        network,
        reason,
        merchantLabel: merchant,
      });
      setResult(out);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create request");
    }
  }

  const selectedLogistics = kampalaLogisticsPartners.find((p) => p.id === logisticsId);

  return (
    <section style={{ maxWidth: 720, margin: "0 auto", padding: "1.5rem" }}>
      <header>
        <p style={{ opacity: 0.75 }}>Kampala · UGX · Mobile money first</p>
        <h1 style={{ fontSize: "1.5rem" }}>Payment request</h1>
        <p style={{ lineHeight: 1.5 }}>
          {kampalaGatewaySummary.note} Primary rails:{" "}
          {kampalaGatewaySummary.primaryRails.join(" + ")}. Aggregators:{" "}
          {kampalaGatewaySummary.recommendedAggregators.join(", ")}.
        </p>
      </header>

      <form onSubmit={onSubmit} style={{ marginTop: "1.5rem", display: "grid", gap: "0.75rem" }}>
        <label>
          Merchant label
          <input
            value={merchant}
            onChange={(e) => setMerchant(e.target.value)}
            style={{ display: "block", width: "100%", marginTop: 4, padding: 8 }}
          />
        </label>
        <label>
          Amount (UGX)
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="numeric"
            style={{ display: "block", width: "100%", marginTop: 4, padding: 8 }}
          />
        </label>
        <label>
          Customer phone
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="0772 123 456"
            style={{ display: "block", width: "100%", marginTop: 4, padding: 8 }}
          />
        </label>
        <label>
          Network
          <select
            value={network}
            onChange={(e) => setNetwork(e.target.value as "MTN" | "Airtel" | "AUTO")}
            style={{ display: "block", width: "100%", marginTop: 4, padding: 8 }}
          >
            <option value="AUTO">Auto (best-effort)</option>
            <option value="MTN">MTN MoMo</option>
            <option value="Airtel">Airtel Money</option>
          </select>
        </label>
        <label>
          Reason
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            style={{ display: "block", width: "100%", marginTop: 4, padding: 8 }}
          />
        </label>
        <label>
          Delivery partner (optional context)
          <select
            value={logisticsId}
            onChange={(e) => setLogisticsId(e.target.value)}
            style={{ display: "block", width: "100%", marginTop: 4, padding: 8 }}
          >
            {kampalaLogisticsPartners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" style={{ padding: "0.75rem 1rem", fontWeight: 600 }}>
          Create sandbox payment request
        </button>
      </form>

      {error && (
        <p role="alert" style={{ color: "#b00020", marginTop: "1rem" }}>
          {error}
        </p>
      )}

      {result && (
        <div
          style={{
            marginTop: "1.25rem",
            border: "1px solid rgba(0,0,0,0.12)",
            borderRadius: 12,
            padding: "1rem",
          }}
        >
          <strong>{result.message}</strong>
          <p style={{ margin: "0.5rem 0 0" }}>
            Ref <code>{result.reference}</code> · {result.network} · UGX{" "}
            {result.amountUgx.toLocaleString("en-UG")} · {result.payerPhone}
          </p>
          <ul style={{ marginTop: "0.75rem", paddingLeft: "1.2rem" }}>
            {result.nextSteps.map((step) => (
              <li key={step} style={{ marginBottom: 6 }}>
                {step}
              </li>
            ))}
          </ul>
          {selectedLogistics && (
            <p style={{ marginTop: "0.75rem", fontSize: "0.95rem", opacity: 0.85 }}>
              Logistics context: <strong>{selectedLogistics.name}</strong> — {selectedLogistics.bestFor}.{" "}
              {selectedLogistics.integrationNote}
            </p>
          )}
        </div>
      )}

      <section style={{ marginTop: "2rem" }}>
        <h2 style={{ fontSize: "1.1rem" }}>Payment options (Uganda)</h2>
        <ul style={{ listStyle: "none", padding: 0 }}>
          {primaryRails.map((rail) => (
            <li
              key={rail.id}
              style={{
                border: "1px solid rgba(0,0,0,0.1)",
                borderRadius: 10,
                padding: "0.85rem",
                marginTop: 8,
              }}
            >
              <strong>{rail.name}</strong>
              <span style={{ marginLeft: 8, fontSize: "0.85rem", opacity: 0.7 }}>{rail.status}</span>
              <p style={{ margin: "0.4rem 0 0", fontSize: "0.95rem" }}>{rail.customerFlow}</p>
              <p style={{ margin: "0.35rem 0 0", fontSize: "0.85rem", opacity: 0.8 }}>{rail.feeNote}</p>
            </li>
          ))}
        </ul>
      </section>

      <section style={{ marginTop: "1.75rem" }}>
        <h2 style={{ fontSize: "1.1rem" }}>Logistics partners (Kampala)</h2>
        <ul style={{ listStyle: "none", padding: 0 }}>
          {kampalaLogisticsPartners.map((p) => (
            <li
              key={p.id}
              style={{
                border: "1px solid rgba(0,0,0,0.1)",
                borderRadius: 10,
                padding: "0.85rem",
                marginTop: 8,
              }}
            >
              <strong>{p.name}</strong>
              <p style={{ margin: "0.4rem 0 0", fontSize: "0.95rem" }}>{p.bestFor}</p>
              <p style={{ margin: "0.35rem 0 0", fontSize: "0.85rem", opacity: 0.8 }}>
                {p.strengths.join(" · ")}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </section>
  );
}
