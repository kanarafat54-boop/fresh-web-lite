# Uganda payments & Kampala logistics

Research applied on branch `business/local-first-kampala` (public sources 2025–2026).

## Payments (Kampala / Uganda)

### Must support both wallets
- **MTN Mobile Money (MoMo)** — largest rail; USSD *165# ecosystem; Open API collections after merchant approval.
- **Airtel Money** — second major rail; *185# ecosystem; pair with MTN to avoid losing customers (~95% coverage narrative when both are offered).

### Aggregators (faster multi-rail)
- **Flutterwave Uganda** — mobile money Uganda (`mobilemoneyuganda` / `mobile_money_uganda` charge type), cards; public fee examples ~3% MoMo collections, ~4.8% cards; BoU PSO licence (2024 announcements).
- **Pesapal** — mobile money + cards; Uganda merchant programmes; BoU operator record in public commentary.
- Others seen in market: Yo! Payments, DPO, Xente, pawaPay, local gateways (e.g. Samsoftpay / DGateway-style MoMo specialists) — evaluate licence + fees before production.

### Product behaviour in this repo
- `src/features/business/ugandaPayments.ts` — rail catalog + **sandbox** payment request (no live secrets).
- UI: `/business/payments` — builds a reference, chooses MTN/Airtel path, lists next steps for live onboarding.
- Live charging requires merchant/API keys in server env only — never commit secrets.

## Logistics (Kampala)

| Partner | Role |
|---------|------|
| **SafeBoda** | Primary local last-mile / parcels in Kampala traffic |
| **Jumia Logistics** | National fulfilment, warehouses, COD |
| **Glovo** | Urban same-day food/retail |
| **CourieMate / Boxleo** | City / mixed SME courier |
| **Self-arrange** | Always-on informal boda fallback |

Most local delivery is **onboarding-based**, not open public APIs. The product stores partner choice + notes; API automation is a later partnership step.

## Go-live checklist
1. Business registration + MTN and/or Airtel merchant (or Flutterwave/Pesapal Uganda account).
2. Sandbox keys → webhook endpoint → reconciliation by `tx_ref` / external id.
3. Accept **both** MTN and Airtel at checkout.
4. Pick logistics partner per order size/distance; keep self-arrange fallback.
