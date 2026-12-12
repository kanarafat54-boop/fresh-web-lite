# Fresh Earning & Money — Master Map

Status: consolidated product and engineering inventory. This document distinguishes repository evidence, previously agreed product scope, and future concepts. It is not a claim that every earning method, payment rail, payout, card, or financial service is live.

## 1. Platform architecture

Fresh Web Lite is one unified platform with interconnected directorates. The platform Home recommends directorates, content, services, and activities; it is not a second wallet or a replacement for directorate interfaces.

- Earning surfaces: Fresh Flow, Fresh Create / Fresh Studio, Creator Studio, Fresh Communication, Fresh AI, Fresh Explore, and future commerce/services.
- Financial directorate: Fresh Wallet.
- Global financial experience: Fresh Global, inside the financial domain, with its own dedicated full-window experience.
- Shared identity and infrastructure: Fresh ID, permissions, notifications, search, APIs, security, and common platform services.
- Authoritative financial record: existing Fresh Treasury. Do not create a parallel wallet ledger.

Money flows from an earning surface to a verified receivable/settlement event, through the existing Treasury accounting boundary, and then to the user's available balance or an approved external payout rail. An analytics number, creator view count, draft invoice, payment request, sandbox settlement, or proposed conversion is not by itself spendable money.

## 2. Earning map

### A. Creator and audience economy — Fresh Flow / Creator Studio

Existing repository evidence:
- Creator Studio has Publish, Analytics, Distribute, Design, Audio, and Monetize tabs.
- Publishing workflows exist for posts, Shorts, and Long Videos; creator drafts and published media are loaded through repository functions.
- Creator analytics include post count, short count, views, likes, reposts, and followers.
- The creator interface labels monetization as a section, but a tab label alone does not establish a live revenue or payout programme.

Previously agreed product scope (planned until implemented and validated):
- Creator monetization and earnings dashboard.
- Transparent earnings breakdowns, eligibility, payout status, fees, and settlement history.
- Monetization across creator tools, analytics, live media, moderation, and reliability where the product offers paid services.
- Fresh Live monetization only after core authenticated host/viewer playback, chat, and termination flows are reliable.
- Future creator revenue types may include advertising share, paid subscriptions/memberships, paid content or access, tips/gifts, live-event support, sponsorship/brand campaigns, and commerce referrals. These are product candidates, not confirmed live programmes.

### B. Commerce and seller economy — Fresh Live Market

Previously discussed scope (planned):
- Seller storefronts and product catalogues.
- Product tags and affiliate links.
- Offers and live shopping.
- Orders, receipts, seller verification, and buyer protection.
- Seller revenue, platform commissions, refunds, cancellations, chargebacks, and settlement reporting.
- Payment and compliance integrations must be ready before real transactions are enabled.

### C. Services and independent business income

Arafat Digital Services is a separate real-world income initiative, not an already integrated Fresh payout programme. Recorded target: start with 100,000 UGX capital and build toward 25,000,000 UGX monthly revenue. Its positioning is “Turn ideas into systems.” Treat this as a business target, not current earnings.

Potential service revenue categories to track when actually offered:
- Digital setup and workflow/system building.
- Website and platform work.
- Content/media production and editing.
- Automation and AI-assisted services.
- Ongoing support, maintenance, and retainers.

Each service needs a clear offer, scope, price, delivery evidence, customer acceptance, invoice/receipt, and recorded payment before it is counted as revenue.

### D. Fresh AI and platform services

Future monetization candidates:
- Paid tiers or usage-based access to compute-intensive AI capabilities.
- Media generation and production services.
- Business/API access and automation services.
- Enterprise or developer services.

These require actual trained/available capabilities, usage metering, transparent pricing, cost controls, and billing. Do not sell unavailable or training-required capabilities.

### E. Platform-level revenue

Potential platform income streams:
- Advertising and sponsored placements with clear disclosure.
- Paid subscriptions and premium features.
- Seller/service commissions.
- Creator and event commerce fees.
- Business/API plans.
- Optional transaction or payout fees where disclosed and legally permitted.

Keep platform revenue distinct from creator/seller/customer funds and from owner funds.

## 3. Financial system map

### Existing Fresh Treasury

The repository defines the Treasury boundary and currently uses:
- `treasury_accounts`
- `ledger_transactions`
- `ledger_entries`
- `treasury_account_balances`
- `treasury_my_balances`
- `treasury_my_transactions`
- Existing RPCs such as `treasury_ensure_user_account`, `treasury_transfer_internal`, and `treasury_resolve_recipient`
- Server route: `/api/finance/treasury`

Architecture rules:
- Double-entry, balanced transactions and immutable journal entries.
- Integer minor units; no floating-point money arithmetic.
- Idempotency, server-side authorization, auditability, reconciliation, and controlled reversals.
- External providers are adapters, not the accounting source of truth.
- A balance is real only when trusted ledger and settlement controls record it.

### Fresh Wallet

Existing code surface:
- Treasury balance and transaction reads.
- Fresh Coin account initialization.
- Internal Fresh Coin recipient resolution and transfer initiation.
- Deposit/withdrawal payment request UI and request history.
- Currency-specific precision support.

Operational limitations:
- The UI and API surface do not prove external settlement is live.
- Current payment method catalogue explicitly describes its “connected” status as sandbox settlement; real processor APIs still need merchant credentials and production onboarding.
- A prior read-only audit found zero ledger transactions and zero ledger entries at that audit time, and no personal rows in the user-scoped balance/transaction views. Recheck before relying on current live state.

### Fresh Coin

- Separate accounting asset code: `FRESH`.
- The proposed display concept is `1 FRESH = $100 USD`.
- This is not a verified market price, guaranteed peg, reserve, backing, redeemable value, or spendable balance.
- Before any monetary issuance/redemption: approve asset/legal classification, supply controls, valuation method, reserve/custody arrangements if applicable, independent reconciliation/audit, risk disclosures, and jurisdiction-specific approvals.

### Fresh Global Money Pass and cards

- Digital Fresh Global Money Pass component and international architecture blueprint exist.
- Intended identity: FRESH emblem; cardholder Memphis Arafat; global-first design.
- Digital pass presentation is not an issued or usable payment card.
- Physical cards are a later capability requiring licensed issuer/programme manager, processor, card-scheme arrangements, certifications, fulfilment, and market approvals.
- Do not store CVV or PIN; use tokenized card credentials and approved capture/issuer flows.

## 4. Payment and payout connection catalogue

The code catalogues these rail families:
- Mobile money: M-Pesa, Airtel Money, MTN MoMo, Tigo/Mixx, Orange Money, Wave.
- Banks: local EFT/ACH, SEPA, SWIFT.
- Cards: Visa/Mastercard via processor.
- Digital wallets: PayPal, Apple Pay, Google Pay.
- Crypto on-chain: BTC, ETH, USDT, USDC.
- Instant account-to-account rails: e.g. UPI, Pix, FPS.
- Agent/cash and USSD banking.

These are catalogued integration targets. Region, currency, direction, provider contract, credentials, licensing, production status, and operational availability must be checked independently per method. A code catalogue entry is not proof of a live provider connection.

## 5. Current engineering work and status

- PR #264: Fresh Global Money Pass presentation and international architecture work; earlier conversation recorded it as merged. Verify current main history before relying on this as deployment proof.
- PR #267: Fresh Global / Wallet full-window styling; merge commit previously verified as `468f4ccf228083eb831276ec85768b580323b49d`.
- PR #268: currency-specific Treasury precision. Merged in this work session as `2ac066d3019a012a440932c8658893ec3704237c`. Its CI checks were all completed successfully before merge; Supabase Preview was skipped. This changes precision handling, not live balances or external payment connectivity.

## 6. Controls required before real money

- Fresh ID authentication, account ownership, MFA/step-up verification, device trust.
- Server-side authorization; no client-side minting or privileged ledger writes.
- Double-entry ledger, idempotency, immutable audit history, reconciliation and safe reversals.
- KYC/KYB, AML/sanctions screening, fraud monitoring, transaction limits and suspicious activity workflows as applicable.
- Provider webhook signature verification, replay protection, settlement matching and exception queues.
- Clear fees, FX rates, refunds, chargebacks, disputes, receipts and customer support.
- Country-by-country legal and licensing review, privacy and consumer disclosures.
- Separate sandbox and production environments, operational alerts, incident response and tested recovery.

## 7. Delivery sequence

1. Finish the read-only inventory of Treasury schema, RPC privileges, RLS, payment request lifecycle, and API routes.
2. Validate the Wallet experience against actual authenticated Treasury views; do not display fabricated or assumed balances.
3. Complete the Fresh Global digital pass presentation without implying card issuance.
4. Define revenue events and settlement contracts for each earning surface (creator, commerce, services, AI, subscriptions, ads).
5. Add auditable revenue allocation and creator/seller payable accounting using the existing Treasury model.
6. Implement payout eligibility, holds, fees, refunds, disputes, tax/reporting and reconciliation.
7. Integrate one approved Uganda payment provider in production after credentials, contracts, compliance and security review.
8. Expand payment rails and markets one country/corridor at a time.
9. Only then add issuer-backed virtual cards and later physical cards.

## 8. Business-facing commerce foundations

PR #335 now contains domain rules for subscription plans, pending-payment subscriptions, seller commissions, creator earnings, API usage plans, bandwidth/connectivity/storage packages, refunds, payout eligibility, reconciliation and earnings reporting. It also contains an HTTPS-only partner adapter contract for connectivity/data bundles and infrastructure usage. No partner credentials or provider-specific API contract has been configured.

A feature-branch-only migration prepares persistence for approvals, plans, subscriptions, commissions, creator earnings, usage, reconciliation, refunds and payouts. It has not been applied to any database. No live billing, refund, payout or settlement is enabled.

## 9. Revenue engine foundations added in PR #335

The offline revenue engine now provides:
- Integer-minor-unit bandwidth quotes with included-byte allowances and per-GiB rates.
- API request overage quotes with included request allowances.
- Basis-point revenue allocation that proves platform/provider/recipient shares sum to the gross amount.
- Stable event IDs for idempotent revenue measurement across subscription, commission, premium-tool, advertising, creator, marketplace, business-service, AI-usage and bandwidth streams.

These are quote/measurement primitives only. They do not create customer charges, payment settlements, spendable earnings, or Treasury ledger entries. No default commercial price is assumed. Connectivity/data-bundle partnerships and cloud/API/storage bandwidth allowances remain separate commercial products; each needs real supplier agreements, verified usage metering, published pricing and country-level availability before sale.

## Generic ARA6 action execution boundary

The generic ARA6 server endpoint and commerce API both use a three-step authenticated flow: prepare returns the exact action preview only; approve issues a short-lived signed token after the client explicitly confirms that exact preview; execute verifies the token against authenticated user, tool, action, canonical payload, request ID and task ID, then atomically consumes its durable nonce before a live side-effect handler or commerce mutation. The ToolRegistry final gate independently refuses ordinary execution. The ARA6 agent orchestration path remains fail-closed for untrusted side-effect tasks; no blanket agent autonomy is enabled. This remains feature-branch code: the migration and signing secret are not configured in production, and no provider-backed live side-effect handler has been enabled.

## 9. Revenue state vocabulary

- **Quoted**: calculated price only; no usage or payment evidence.
- **Measured**: verified quantity of usage; amount may remain unrated.
- **Earned**: payable amount accrued after a customer transaction, but not yet paid to the seller/creator.
- **Paid**: provider confirms payment to the recipient, with provider payout reference and paid timestamp.
- **Settled**: settlement/reconciliation confirms final funds movement.

Only provider-confirmed paid or settled entries count toward verified business income. Allocation calculations never imply payment. Bandwidth relay usage requires an active verified connectivity/bandwidth partner connection.

## 10. Status vocabulary

Use these labels in future project tracking:
- **Implemented**: code exists and its tests pass.
- **Integrated**: connected to the real authoritative backend and verified end-to-end.
- **Sandbox**: test-only settlement; never count as real customer funds.
- **Planned**: approved product scope without completed implementation.
- **Concept**: idea or design direction not yet approved for production.
- **Blocked**: dependent on credentials, provider, legal approval, model readiness, or another prerequisite.

Never convert a planned or sandbox feature into a live earning claim.


## 9. FA-R10 feature-branch implementation status (review only)

The following implementation is being developed on the feat/fresh-ai-native-system-awareness-v1 feature branch. Code in this section is not proof of a live payment service or a production database migration.

### Security and trust boundaries
- Sensitive ARA6 actions use server-created previews, a canonical payload digest, short-lived signed approval tokens, and a durable one-time nonce.
- Nonce consumption is bound in the database to the authenticated user, tool ID, action name, payload digest, request ID, task ID, and exact expiry. The database consumes the matching nonce atomically.
- Eligible side-effect tools are checked against their current registry policy before execution. A caller-supplied approved=true flag is not an approval record.
- Retrieved evidence, conversation context, memory records, prompt context, and agent hand-offs are marked or enveloped as untrusted. Memory writes are marked untrusted and are not promoted to trusted instructions by storage.
- These controls reduce risk at the covered boundaries; they do not prove that every external provider, legacy route, or future tool is protected. New side-effect tools must be registered behind the same approval boundary and tested for bypasses.

### Commercial capabilities in the feature branch
- Subscription plan creation, publication, subscription creation, cancellation, and payment-gated activation.
- Marketplace commission allocation with platform fee and seller net recorded separately.
- Creator earning recognition, payout state transitions, and payout reporting.
- API usage plans and bandwidth packages, including cloud/API/storage/connectivity usage measurement.
- Metered usage rating and invoice creation against an active paid plan. Included allowances persist across incremental invoices in the same usage period.
- Partner adapters for data-bundle quotes, provisioning, usage reads, reconciliation, and refund requests. Adapters require documented provider endpoint mappings and credentials; no carrier is assumed to be connected.
- Payment adapters for checkout, subscription cancellation, refunds, payouts, payment lookup, and reconciliation.
- Provider-signed payment events advance invoices and linked usage from paid to settled. Usage cannot be marked paid through an unlinked usage-only event.
- Refund and payout settlement use provider references and exact amount/currency matching.
- Payout eligibility is calculated atomically against earned balances, existing reservations, reviewed identity/compliance status, and the configured minimum. A request is not a payout.
- Payout requests distinguish submitted, paid, and settled states. Provider settlement is replay-safe; held requests await review but do not reserve available balances. Payout history exposes provider references and settlement timestamps.
- Earnings reporting separates quoted, measured, invoiced, paid, settled, and refunded amounts, keeps currencies separate, paginates ledger reads, and reports when a configured read cap makes a report incomplete.
- A mobile-responsive Fresh Business dashboard is registered at `/business`, with separate revenue-stream summaries for seller commissions, creator earnings, and bandwidth contributors; plans and subscriptions; partner connection requests; data-bundle quote and usage reads; approved provisioning, reconciliation and partner refunds; seller invoices; usage invoicing; refund requests; payout eligibility and payout history. All side-effect forms use the commerce preview/approve/execute route or the generic ARA6 action-approval route. Read-only partner outputs are labelled untrusted and quote-only.

### Live-operation gates
- The feature-branch migration has not been applied to production. No production database was changed as part of this work.
- Payment and connectivity providers still require real merchant/partner agreements, provider-specific credentials, webhook secrets, account onboarding, and verified endpoint mappings.
- The payout-verification table is service-role-only. Identity and compliance flags must be populated by a trusted review or verification process with source and review timestamp; users cannot self-approve.
- No real checkout, carrier bundle, refund, or payout should be executed until provider onboarding, compliance, reconciliation, and explicit action approval are in place.
- A provider quote is not a charge; measured usage is not an invoice; an issued invoice is not payment; a paid invoice is not settlement. Only verified paid invoices and verified settled cash are actual business-income evidence. Refunds and reversals reduce the corresponding net amount.
- Treasury remains the authoritative wallet/ledger boundary. The commerce records must be reconciled into Treasury before any amount is described as spendable wallet balance.
