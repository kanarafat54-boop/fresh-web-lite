import { useCallback, useEffect, useState, type FormEvent } from "react";
import { supabase } from "../../lib/supabase";
import "./FreshBusinessDashboard.css";

type Row = Record<string, any>;
type PendingAction = { mode: "commerce" | "ara6"; toolId?: string; action: string; input: Row; requestId: string; taskId: string; expiresAt: string; label: string };
type CommercePayload = { ok?: boolean; error?: string; [key: string]: any };

async function commerceRequest(body: Row): Promise<CommercePayload> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw new Error(error.message);
  const token = data.session?.access_token;
  if (!token) throw new Error("Sign in with Fresh ID to use business tools.");
  const response = await fetch("/api/commerce", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const payload = await response.json() as CommercePayload;
  if (!response.ok) throw new Error(payload.error ?? `Commerce request failed (${response.status}).`);
  return payload;
}

const newKey = () => globalThis.crypto?.randomUUID?.() ?? `fresh-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const minor = (value: string) => {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) throw new Error("Enter a whole-number minor-unit amount.");
  return parsed;
};
const dateInput = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const amountLabel = (value: unknown, currency: unknown) => `${String(currency ?? "")} ${Number(value ?? 0).toLocaleString()} minor units`;
const pretty = (value: unknown) => typeof value === "string" ? value.replaceAll("_", " ") : String(value ?? "—");

export default function FreshBusinessDashboard() {
  const [tab, setTab] = useState<"overview" | "plans" | "partners" | "billing">("overview");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [plans, setPlans] = useState<Row[]>([]);
  const [publicPlans, setPublicPlans] = useState<Row[]>([]);
  const [subscriptions, setSubscriptions] = useState<Row[]>([]);
  const [invoices, setInvoices] = useState<Row[]>([]);
  const [partners, setPartners] = useState<Row[]>([]);
  const [earnings, setEarnings] = useState<Row[]>([]);
  const [earningBreakdown, setEarningBreakdown] = useState<Row>({});
  const [report, setReport] = useState<Row>({});
  const [payoutPosition, setPayoutPosition] = useState<Row[]>([]);
  const [payoutHistory, setPayoutHistory] = useState<Row[]>([]);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState(false);

  const [planKind, setPlanKind] = useState("subscription");
  const [planName, setPlanName] = useState("");
  const [currency, setCurrency] = useState("UGX");
  const [priceMinor, setPriceMinor] = useState("0");
  const [intervalUnit, setIntervalUnit] = useState("month");
  const [includedRequests, setIncludedRequests] = useState("1000");
  const [pricePer1000, setPricePer1000] = useState("0");
  const [includedBytes, setIncludedBytes] = useState("1073741824");
  const [pricePerGiB, setPricePerGiB] = useState("0");
  const [validityDays, setValidityDays] = useState("30");
  const [product, setProduct] = useState("cloud_egress");
  const [region, setRegion] = useState("UG");
  const [partnerId, setPartnerId] = useState("");

  const [provider, setProvider] = useState("");
  const [partnerService, setPartnerService] = useState("connectivity");
  const [partnerRegion, setPartnerRegion] = useState("UG");
  const [bundleCode, setBundleCode] = useState("");
  const [subscriberReference, setSubscriberReference] = useState("");
  const [quoteCurrency, setQuoteCurrency] = useState("UGX");
  const [partnerResult, setPartnerResult] = useState<Row | null>(null);
  const [quoteReference, setQuoteReference] = useState("");
  const [providerReference, setProviderReference] = useState("");
  const [statementReference, setStatementReference] = useState("");
  const [partnerRefundAmount, setPartnerRefundAmount] = useState("");
  const [partnerRefundCurrency, setPartnerRefundCurrency] = useState("UGX");
  const [partnerRefundReason, setPartnerRefundReason] = useState("");

  const [usagePlanId, setUsagePlanId] = useState("");
  const [usageKind, setUsageKind] = useState("api");
  const [usageFrom, setUsageFrom] = useState(dateInput(new Date(Date.now() - 86400000)));
  const [usageTo, setUsageTo] = useState(dateInput(new Date()));
  const [payoutAmount, setPayoutAmount] = useState("");
  const [payoutCurrency, setPayoutCurrency] = useState("UGX");
  const [buyerId, setBuyerId] = useState("");
  const [invoiceAmount, setInvoiceAmount] = useState("");
  const [invoiceCurrency, setInvoiceCurrency] = useState("UGX");
  const [invoiceDescription, setInvoiceDescription] = useState("");
  const [refundInvoiceId, setRefundInvoiceId] = useState("");
  const [refundPaymentReference, setRefundPaymentReference] = useState("");
  const [refundAmount, setRefundAmount] = useState("");
  const [refundCurrency, setRefundCurrency] = useState("UGX");
  const [refundReason, setRefundReason] = useState("");

  const loadData = useCallback(async (initial = false) => {
    if (initial) setLoading(true); else setRefreshing(true);
    setError("");
    try {
      const [mine, catalogue, subs, bills, partnerRows, earningsPayload] = await Promise.all([
        commerceRequest({ operation: "my_plans" }),
        commerceRequest({ operation: "list_plans" }),
        commerceRequest({ operation: "my_subscriptions" }),
        commerceRequest({ operation: "my_invoices" }),
        commerceRequest({ operation: "my_partner_connections" }),
        commerceRequest({ operation: "earnings" }),
      ]);
      setPlans(mine.plans ?? []);
      setPublicPlans(catalogue.plans ?? []);
      setSubscriptions(subs.subscriptions ?? []);
      setInvoices(bills.invoices ?? []);
      setPartners(partnerRows.partners ?? []);
      setEarnings(earningsPayload.earnings ?? []);
      setEarningBreakdown(earningsPayload.earningBreakdown ?? {});
      setReport(earningsPayload.report ?? {});
      setPayoutPosition(earningsPayload.payoutPosition ?? []);
      setPayoutHistory(earningsPayload.payoutHistory ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load business data.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void loadData(true); }, [loadData]);

  async function prepareAction(action: string, input: Row, label: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await commerceRequest({ operation: "prepare_action", action, actionInput: input });
      setPending({ mode: "commerce", action, input, requestId: result.requestId, taskId: result.taskId, expiresAt: result.expiresAt, label });
      setNotice("Review the exact action below. Nothing has been executed yet.");
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Could not prepare this action.");
    } finally { setBusy(false); }
  }

  async function preparePartnerAction(toolId: string, action: string, input: Row, label: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw new Error(sessionError.message);
      const token = data.session?.access_token;
      if (!token) throw new Error("Sign in with Fresh ID to prepare this partner action.");
      const response = await fetch("/api/ara6/action-approval", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + token }, body: JSON.stringify({ operation: "prepare", toolId, action, input }) });
      const payload = await response.json() as Row;
      if (!response.ok) throw new Error(payload.error ?? ("Approval preview failed (" + response.status + ")."));
      setPending({ mode: "ara6", toolId, action, input, requestId: payload.requestId, taskId: payload.taskId, expiresAt: payload.expiresAt, label });
      setNotice("Review the exact partner action. Nothing has been provisioned, reconciled or refunded yet.");
    } catch (actionError) { setError(actionError instanceof Error ? actionError.message : "Could not prepare partner action."); }
    finally { setBusy(false); }
  }

  async function approveAndExecute() {
    if (!pending) return;
    setBusy(true); setError(""); setNotice("");
    try {
      let executed: CommercePayload;
      if (pending.mode === "ara6") {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw new Error(sessionError.message);
        const token = data.session?.access_token;
        if (!token) throw new Error("Sign in with Fresh ID to approve this partner action.");
        const call = async (body: Row) => {
          const response = await fetch("/api/ara6/action-approval", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + token }, body: JSON.stringify(body) });
          const payload = await response.json() as CommercePayload;
          if (!response.ok) throw new Error(payload.error ?? ("Partner approval failed (" + response.status + ")."));
          return payload;
        };
        const exact = { toolId: pending.toolId, action: pending.action, input: pending.input, requestId: pending.requestId, taskId: pending.taskId };
        const approved = await call({ operation: "approve", ...exact });
        executed = await call({ operation: "execute", ...exact, approval: approved.approval });
      } else {
        const exact = { action: pending.action, actionInput: pending.input, requestId: pending.requestId, taskId: pending.taskId };
        const approved = await commerceRequest({ operation: "approve_action", ...exact });
        executed = await commerceRequest({ operation: "execute_action", ...exact, approval: approved.approval });
      }
      setNotice(`${pending.label} completed. ${JSON.stringify(executed.result ?? executed)}`);
      setPending(null);
      await loadData(false);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "The approved action could not be completed.");
    } finally { setBusy(false); }
  }

  function createPlan(event: FormEvent) {
    event.preventDefault();
    try {
      const input: Row = { planKind, name: planName.trim(), currency, priceMinor: minor(priceMinor) };
      if (planKind === "subscription") input.intervalUnit = intervalUnit;
      if (planKind === "api_usage") Object.assign(input, {
        intervalUnit, includedRequests: minor(includedRequests), priceMinorPer1000Requests: minor(pricePer1000),
        includedBytes: minor(includedBytes), priceMinorPerGiB: minor(pricePerGiB),
      });
      if (planKind === "bandwidth") Object.assign(input, {
        includedBytes: minor(includedBytes), validityDays: minor(validityDays), product,
        region, priceMinorPerGiB: minor(pricePerGiB),
        ...(product === "partner_connectivity" ? { partnerId } : {}),
      });
      if (planKind === "bandwidth" && product === "partner_connectivity" && !partnerId) throw new Error("Select a verified active connectivity partner before creating this package.");
      void prepareAction("create_plan", input, "Create draft plan");
    } catch (validationError) { setError(validationError instanceof Error ? validationError.message : "Check the plan values."); }
  }

  async function runPartnerRead(operation: "quote_bundle" | "read_usage", input: Row) {
    setBusy(true); setError(""); setPartnerResult(null); setNotice("");
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw new Error(sessionError.message);
      const token = data.session?.access_token;
      if (!token) throw new Error("Sign in with Fresh ID to access partner services.");
      const response = await fetch("/api/commerce/partner", {
        method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + token },
        body: JSON.stringify({ operation, input }),
      });
      const payload = await response.json() as Row;
      if (!response.ok) throw new Error(payload.error ?? ("Partner request failed (" + response.status + ")."));
      setPartnerResult(payload.result ?? payload);
      setNotice(operation === "quote_bundle" ? "Partner quote received. This is a quote only, not a purchase or income." : "Partner usage response received. External provider data remains untrusted until reconciled.");
    } catch (partnerError) {
      setError(partnerError instanceof Error ? partnerError.message : "Partner service unavailable.");
    } finally { setBusy(false); }
  }

  function requestPartner(event: FormEvent) {
    event.preventDefault();
    void prepareAction("request_partner_connection", { provider: provider.trim(), serviceKind: partnerService, regionCode: partnerRegion.toUpperCase() }, "Request partner connection");
  }

  function invoiceUsage(event: FormEvent) {
    event.preventDefault();
    if (!usagePlanId) { setError("Choose one of your active plans."); return; }
    void prepareAction("invoice_usage", {
      planId: usagePlanId, serviceKind: usageKind, from: new Date(usageFrom).toISOString(),
      to: new Date(usageTo).toISOString(), idempotencyKey: newKey(),
    }, "Rate and invoice measured usage");
  }

  function requestPayout(event: FormEvent) {
    event.preventDefault();
    try { void prepareAction("request_payout", { amountMinor: minor(payoutAmount), currency: payoutCurrency, idempotencyKey: newKey() }, "Request payout eligibility"); }
    catch (validationError) { setError(validationError instanceof Error ? validationError.message : "Check payout amount."); }
  }

  function requestRefund(event: FormEvent) {
    event.preventDefault();
    try {
      void prepareAction("request_refund", {
        invoiceId: refundInvoiceId.trim(), paymentReference: refundPaymentReference.trim(),
        amountMinor: minor(refundAmount), currency: refundCurrency, reason: refundReason.trim(), idempotencyKey: newKey(),
      }, "Request refund review");
    } catch (validationError) { setError(validationError instanceof Error ? validationError.message : "Check refund values."); }
  }

  function createInvoice(event: FormEvent) {
    event.preventDefault();
    try {
      void prepareAction("create_invoice", {
        buyerId: buyerId.trim(), amountMinor: minor(invoiceAmount), currency: invoiceCurrency,
        description: invoiceDescription.trim(), idempotencyKey: newKey(),
      }, "Issue seller invoice");
    } catch (validationError) { setError(validationError instanceof Error ? validationError.message : "Check invoice values."); }
  }

  if (loading) return <main className="fresh-business"><div className="fb-loading">Loading Fresh Business…</div></main>;

  return (
    <main className="fresh-business">
      <header className="fb-header">
        <div><span className="fb-eyebrow">FRESH TECH · COMMERCE</span><h1>Business</h1><p>Subscriptions, seller tools, creator earnings and infrastructure services.</p></div>
        <button className="fb-secondary" type="button" onClick={() => void loadData(false)} disabled={refreshing}>{refreshing ? "Refreshing…" : "Refresh"}</button>
      </header>

      {(error || notice) && <div className={error ? "fb-alert fb-alert-error" : "fb-alert"} role={error ? "alert" : "status"}>{error || notice}</div>}

      <nav className="fb-tabs" aria-label="Business sections">
        {(["overview", "plans", "partners", "billing"] as const).map(item => <button key={item} type="button" className={tab === item ? "active" : ""} onClick={() => setTab(item)}>{item === "billing" ? "Billing & earnings" : item[0].toUpperCase() + item.slice(1)}</button>)}
      </nav>

      {pending && <section className="fb-review" aria-label="Action approval review">
        <div><span className="fb-eyebrow">EXPLICIT ACTION APPROVAL</span><h2>Review before execution</h2><p>{pending.label} · expires {new Date(pending.expiresAt).toLocaleString()}</p></div>
        <pre>{JSON.stringify({ action: pending.action, input: pending.input, requestId: pending.requestId, taskId: pending.taskId }, null, 2)}</pre>
        <div className="fb-actions"><button type="button" className="fb-primary" onClick={() => void approveAndExecute()} disabled={busy}>Approve exact action &amp; execute</button><button type="button" className="fb-secondary" onClick={() => setPending(null)} disabled={busy}>Cancel</button></div>
      </section>}

      {tab === "overview" && <>
        <section className="fb-grid fb-metrics">
          <article className="fb-card"><span>My plans</span><strong>{plans.length}</strong><small>Draft and published</small></article>
          <article className="fb-card"><span>Subscriptions</span><strong>{subscriptions.length}</strong><small>Including pending payment</small></article>
          <article className="fb-card"><span>Invoices</span><strong>{invoices.length}</strong><small>Issued and reconciled records</small></article>
          <article className="fb-card"><span>Partners</span><strong>{partners.length}</strong><small>Requests and connections</small></article>
        </section>
        <section className="fb-section"><div className="fb-section-head"><h2>Earnings by currency</h2><button type="button" className="fb-link" onClick={() => setTab("billing")}>Open report</button></div>
          {earnings.length ? <div className="fb-grid">{earnings.map((row, index) => <article className="fb-card fb-earning" key={row.currency ?? index}>
            <h3>{row.currency}</h3><dl><div><dt>Quoted</dt><dd>{amountLabel(row.quotedMinor, row.currency)}</dd></div><div><dt>Measured</dt><dd>{amountLabel(row.measuredMinor, row.currency)}</dd></div><div><dt>Earned</dt><dd>{amountLabel(row.earnedMinor, row.currency)}</dd></div><div><dt>Paid</dt><dd>{amountLabel(row.paidMinor, row.currency)}</dd></div><div><dt>Settled</dt><dd>{amountLabel(row.settledMinor, row.currency)}</dd></div></dl>
          </article>)}</div> : <div className="fb-empty">No earnings entries are recorded yet. This is not evidence of revenue.</div>}
        </section>
        <section className="fb-section"><h2>Revenue streams</h2><div className="fb-grid">{Object.entries(earningBreakdown).map(([source, rows]) => <article className="fb-card" key={source}><h3>{pretty(source)}</h3>{(rows as Row[]).length ? (rows as Row[]).map((row,index) => <p className="fb-footnote" key={row.currency ?? index}>{row.currency}: earned {amountLabel(row.earnedMinor,row.currency)} · paid {amountLabel(row.paidMinor,row.currency)} · settled {amountLabel(row.settledMinor,row.currency)}</p>) : <small>No entries yet.</small>}</article>)}</div></section>
        <section className="fb-section"><h2>Income evidence</h2><div className="fb-grid">
          <article className="fb-card"><span>Verified paid invoices</span><strong>{report.paidInvoiceCount ?? 0}</strong><small>Totals: {JSON.stringify(report.paidInvoiceTotalsByCurrency ?? {})}</small></article>
          <article className="fb-card"><span>Verified settled payments</span><strong>{report.settledPaymentCount ?? 0}</strong><small>Net settled cash: {JSON.stringify(report.netSettledCashTotalsByCurrency ?? {})}</small></article>
        </div><p className="fb-footnote">Quoted revenue and measured usage are not income. Paid invoices and settled cash are reported separately. Refunds reduce net settled cash. Currency totals are never combined.</p></section>
      </>}

      {tab === "plans" && <>
        <section className="fb-section"><h2>Create a business plan</h2><p>New plans start as drafts. Publishing is a separate approved action.</p>
          <form className="fb-form" onSubmit={createPlan}>
            <label>Plan type<select value={planKind} onChange={e => setPlanKind(e.target.value)}><option value="subscription">Subscription</option><option value="api_usage">API usage</option><option value="bandwidth">Bandwidth / cloud / storage</option></select></label>
            <label>Plan name<input required value={planName} onChange={e => setPlanName(e.target.value)} placeholder="e.g. Fresh API Starter" /></label>
            <label>Currency<input required minLength={3} maxLength={3} value={currency} onChange={e => setCurrency(e.target.value.toUpperCase())} /></label>
            <label>{planKind === "api_usage" ? "Price per 1,000 requests (minor units)" : "Fixed price (minor units)"}<input required type="number" min="0" step="1" value={planKind === "api_usage" ? pricePer1000 : priceMinor} onChange={e => planKind === "api_usage" ? setPricePer1000(e.target.value) : setPriceMinor(e.target.value)} /></label>
            {planKind !== "bandwidth" && <label>Billing interval<select value={intervalUnit} onChange={e => setIntervalUnit(e.target.value)}><option value="month">Monthly</option><option value="week">Weekly</option><option value="day">Daily</option><option value="year">Yearly</option></select></label>}
            {planKind !== "subscription" && <><label>Included requests<input type="number" min="0" value={includedRequests} onChange={e => setIncludedRequests(e.target.value)} /></label><label>Included bytes<input type="number" min="0" value={includedBytes} onChange={e => setIncludedBytes(e.target.value)} /></label><label>Extra bandwidth per GiB (minor units)<input type="number" min="0" value={pricePerGiB} onChange={e => setPricePerGiB(e.target.value)} /></label></>}
            {planKind === "bandwidth" && <><label>Product<select value={product} onChange={e => setProduct(e.target.value)}><option value="cloud_egress">Cloud egress</option><option value="storage_egress">Storage egress</option><option value="partner_connectivity">Partner connectivity</option></select></label>{product === "partner_connectivity" && <label>Verified partner<select required value={partnerId} onChange={e => setPartnerId(e.target.value)}><option value="">Choose an active partner</option>{partners.filter(p => p.status === "active" && ["connectivity","bandwidth"].includes(p.service_kind)).map(p => <option key={p.id} value={p.id}>{p.provider} · {p.region_code}</option>)}</select></label>}<label>Region code<input required maxLength={2} value={region} onChange={e => setRegion(e.target.value.toUpperCase())} /></label><label>Validity days<input type="number" min="1" value={validityDays} onChange={e => setValidityDays(e.target.value)} /></label></>}
            <button className="fb-primary" type="submit" disabled={busy}>Prepare draft plan</button>
          </form>
          <p className="fb-footnote">All prices are entered as minor units. Confirm the currency's scale before publishing a plan. No payment or service is activated by creating a draft.</p>
        </section>
        <section className="fb-section"><h2>Your plans</h2>{plans.length ? plans.map(row => <article className="fb-row-card" key={row.id}><div><strong>{row.name}</strong><small>{pretty(row.plan_kind)} · {amountLabel(row.price_minor, row.currency)} · {row.status ?? (row.active ? "active" : "draft")}</small></div>{!row.active && <button className="fb-secondary" type="button" disabled={busy} onClick={() => void prepareAction("publish_plan", { planId: row.id }, "Publish plan")}>Publish</button>}</article>) : <div className="fb-empty">You have not created a plan yet.</div>}</section>
        <section className="fb-section"><h2>Your subscriptions</h2>{subscriptions.length ? subscriptions.map(row => <article className="fb-row-card" key={row.id}><div><strong>Plan {row.plan_id}</strong><small>{pretty(row.status)} · {row.period_start ?? "No period start"} – {row.period_end ?? "No period end"}</small></div>{["active","pending_payment"].includes(row.status) && <button className="fb-secondary" type="button" disabled={busy} onClick={() => void prepareAction("cancel_subscription", { subscriptionId: row.id }, "Cancel subscription")}>Prepare cancellation</button>}</article>) : <div className="fb-empty">No subscriptions yet.</div>}</section>
        <section className="fb-section"><h2>Public plans</h2>{publicPlans.length ? publicPlans.map(row => <article className="fb-row-card" key={row.id}><div><strong>{row.name}</strong><small>{pretty(row.plan_kind)} · {amountLabel(row.price_minor, row.currency)}</small></div><button className="fb-secondary" type="button" disabled={busy} onClick={() => void prepareAction(row.plan_kind === "bandwidth" ? "purchase_bandwidth" : "subscribe", { planId: row.id, idempotencyKey: newKey() }, row.plan_kind === "bandwidth" ? "Purchase bandwidth package" : "Subscribe to plan")}>Prepare purchase</button></article>) : <div className="fb-empty">No published plans are available.</div>}</section>
      </>}

      {tab === "partners" && <>
        <section className="fb-section"><h2>Partner connectivity</h2><p>Record a partnership request. It remains pending until agreements, credentials, provider endpoints and compliance are verified.</p>
          <form className="fb-form" onSubmit={requestPartner}><label>Provider integration ID<input required value={provider} onChange={e => setProvider(e.target.value)} placeholder="Exact provider ID from onboarding" /></label><label>Service<select value={partnerService} onChange={e => setPartnerService(e.target.value)}><option value="connectivity">Data bundles / connectivity</option><option value="bandwidth">Bandwidth</option><option value="api">API</option><option value="storage">Storage</option></select></label><label>Region code<input required minLength={2} maxLength={2} value={partnerRegion} onChange={e => setPartnerRegion(e.target.value.toUpperCase())} /></label><button className="fb-primary" type="submit" disabled={busy}>Prepare partner request</button></form>
        </section>
        <section className="fb-section"><h2>Partner requests</h2>{partners.length ? partners.map(row => <article className="fb-row-card" key={row.id}><div><strong>{row.provider}</strong><small>{pretty(row.service_kind)} · {row.region_code} · {pretty(row.status)}</small></div><span className="fb-status">{pretty(row.status)}</span></article>) : <div className="fb-empty">No partner requests yet.</div>}</section>
        <section className="fb-section"><h2>Data bundle quote</h2><p>Read-only provider quote. No bundle is purchased or provisioned by this request.</p><form className="fb-form" onSubmit={e => { e.preventDefault(); void runPartnerRead("quote_bundle", { countryCode: partnerRegion.toUpperCase(), bundleCode: bundleCode.trim(), subscriberReference: subscriberReference.trim(), currency: quoteCurrency }); }}><label>Bundle code<input required value={bundleCode} onChange={e => setBundleCode(e.target.value)} /></label><label>Subscriber reference<input required value={subscriberReference} onChange={e => setSubscriberReference(e.target.value)} /></label><label>Currency<input required minLength={3} maxLength={3} value={quoteCurrency} onChange={e => setQuoteCurrency(e.target.value.toUpperCase())} /></label><button className="fb-secondary" type="submit" disabled={busy}>Get provider quote</button></form>{partnerResult && <pre className="fb-provider-result">{JSON.stringify(partnerResult,null,2)}</pre>}</section>
        <section className="fb-section"><h2>Read provider usage</h2><p>Read-only usage lookup. Returned provider data is treated as untrusted until reconciled.</p><form className="fb-form" onSubmit={e => { e.preventDefault(); void runPartnerRead("read_usage", { subscriberReference: subscriberReference.trim(), from: new Date(usageFrom).toISOString(), to: new Date(usageTo).toISOString(), ...(providerReference.trim() ? { providerReference: providerReference.trim() } : {}) }); }}><label>Subscriber reference<input required value={subscriberReference} onChange={e => setSubscriberReference(e.target.value)} /></label><label>Provider reference (optional)<input value={providerReference} onChange={e => setProviderReference(e.target.value)} /></label><label>From<input type="datetime-local" required value={usageFrom} onChange={e => setUsageFrom(e.target.value)} /></label><label>To<input type="datetime-local" required value={usageTo} onChange={e => setUsageTo(e.target.value)} /></label><button className="fb-secondary" type="submit" disabled={busy}>Read provider usage</button></form></section>
        <section className="fb-section"><h2>Provision a data bundle</h2><p>Provisioning changes a provider account. It requires an exact, expiring, one-time approval and a verified active partner.</p><form className="fb-form" onSubmit={e => { e.preventDefault(); void preparePartnerAction("fresh-partner-provision", "provision_data_bundle", { quoteReference: quoteReference.trim(), subscriberReference: subscriberReference.trim(), bundleCode: bundleCode.trim(), idempotencyKey: newKey() }, "Provision partner data bundle"); }}><label>Quote reference<input required value={quoteReference} onChange={e => setQuoteReference(e.target.value)} /></label><label>Subscriber reference<input required value={subscriberReference} onChange={e => setSubscriberReference(e.target.value)} /></label><label>Bundle code<input required value={bundleCode} onChange={e => setBundleCode(e.target.value)} /></label><button className="fb-primary" type="submit" disabled={busy}>Prepare provisioning</button></form></section>
        <section className="fb-section"><h2>Reconcile partner settlements</h2><p>Reconciliation is a provider-side write and requires explicit approval. It does not itself establish settled cash in Fresh Treasury.</p><form className="fb-form" onSubmit={e => { e.preventDefault(); void preparePartnerAction("fresh-partner-reconcile", "reconcile_settlements", { from: new Date(usageFrom).toISOString(), to: new Date(usageTo).toISOString(), statementReference: statementReference.trim() }, "Reconcile partner settlements"); }}><label>Statement reference<input required value={statementReference} onChange={e => setStatementReference(e.target.value)} /></label><label>From<input type="datetime-local" required value={usageFrom} onChange={e => setUsageFrom(e.target.value)} /></label><label>To<input type="datetime-local" required value={usageTo} onChange={e => setUsageTo(e.target.value)} /></label><button className="fb-primary" type="submit" disabled={busy}>Prepare reconciliation</button></form></section>
        <section className="fb-section"><h2>Partner refund</h2><p>Requests a provider refund after exact approval. Provider settlement must still be verified.</p><form className="fb-form" onSubmit={e => { e.preventDefault(); try { void preparePartnerAction("fresh-partner-refund", "request_refund", { providerReference: providerReference.trim(), amountMinor: minor(partnerRefundAmount), currency: partnerRefundCurrency, reason: partnerRefundReason.trim(), idempotencyKey: newKey() }, "Request partner refund"); } catch (validationError) { setError(validationError instanceof Error ? validationError.message : "Check refund values."); } }}><label>Provider reference<input required value={providerReference} onChange={e => setProviderReference(e.target.value)} /></label><label>Amount (minor units)<input required type="number" min="1" step="1" value={partnerRefundAmount} onChange={e => setPartnerRefundAmount(e.target.value)} /></label><label>Currency<input required minLength={3} maxLength={3} value={partnerRefundCurrency} onChange={e => setPartnerRefundCurrency(e.target.value.toUpperCase())} /></label><label>Reason<input required value={partnerRefundReason} onChange={e => setPartnerRefundReason(e.target.value)} /></label><button className="fb-primary" type="submit" disabled={busy}>Prepare partner refund</button></form></section>
      </>}

      {tab === "billing" && <>
        <section className="fb-section"><h2>Rate and invoice usage</h2><p>Only measured usage within an active, paid plan can be invoiced.</p>
          <form className="fb-form" onSubmit={invoiceUsage}><label>Active plan<select required value={usagePlanId} onChange={e => setUsagePlanId(e.target.value)}><option value="">Choose a plan</option>{plans.filter(p => p.active).map(p => <option key={p.id} value={p.id}>{p.name} · {p.currency}</option>)}</select></label><label>Service type<select value={usageKind} onChange={e => setUsageKind(e.target.value)}><option value="api">API</option><option value="bandwidth">Bandwidth</option><option value="storage">Storage</option><option value="connectivity">Connectivity</option></select></label><label>From<input type="datetime-local" required value={usageFrom} onChange={e => setUsageFrom(e.target.value)} /></label><label>To<input type="datetime-local" required value={usageTo} onChange={e => setUsageTo(e.target.value)} /></label><button className="fb-primary" type="submit" disabled={busy || !usagePlanId}>Prepare usage invoice</button></form>
        </section>
        <section className="fb-section"><h2>Refund request</h2><p>Requests are reviewed first. A refund is not complete until the provider confirms a matching refund settlement.</p><form className="fb-form" onSubmit={requestRefund}><label>Buyer invoice ID<input required value={refundInvoiceId} onChange={e => setRefundInvoiceId(e.target.value)} /></label><label>Provider payment reference<input required value={refundPaymentReference} onChange={e => setRefundPaymentReference(e.target.value)} /></label><label>Amount (minor units)<input required type="number" min="1" step="1" value={refundAmount} onChange={e => setRefundAmount(e.target.value)} /></label><label>Currency<input required minLength={3} maxLength={3} value={refundCurrency} onChange={e => setRefundCurrency(e.target.value.toUpperCase())} /></label><label>Reason<input required value={refundReason} onChange={e => setRefundReason(e.target.value)} /></label><button className="fb-primary" type="submit" disabled={busy}>Prepare refund request</button></form></section>
        <section className="fb-section"><h2>Seller invoice</h2><form className="fb-form" onSubmit={createInvoice}><label>Buyer Fresh ID<input required value={buyerId} onChange={e => setBuyerId(e.target.value)} placeholder="Buyer user ID" /></label><label>Amount (minor units)<input required type="number" min="1" step="1" value={invoiceAmount} onChange={e => setInvoiceAmount(e.target.value)} /></label><label>Currency<input required minLength={3} maxLength={3} value={invoiceCurrency} onChange={e => setInvoiceCurrency(e.target.value.toUpperCase())} /></label><label>Description<input required maxLength={500} value={invoiceDescription} onChange={e => setInvoiceDescription(e.target.value)} /></label><button className="fb-primary" type="submit" disabled={busy}>Prepare invoice</button></form></section>
        <section className="fb-section"><h2>Payout eligibility</h2><form className="fb-form" onSubmit={requestPayout}><label>Amount (minor units)<input required type="number" min="1" step="1" value={payoutAmount} onChange={e => setPayoutAmount(e.target.value)} /></label><label>Currency<input required minLength={3} maxLength={3} value={payoutCurrency} onChange={e => setPayoutCurrency(e.target.value.toUpperCase())} /></label><button className="fb-primary" type="submit" disabled={busy}>Check eligibility / request payout</button></form>
          {payoutPosition.map(row => <p className="fb-footnote" key={row.currency}>{row.currency}: earned {amountLabel(row.earnedForPayoutMinor, row.currency)} · reserved/paid out {amountLabel(row.reservedOrPaidOutMinor, row.currency)} · available {amountLabel(row.availableForPayoutMinor, row.currency)}.</p>)}
        </section>
        <section className="fb-section"><h2>Invoices</h2>{invoices.length ? invoices.map(row => <article className="fb-row-card" key={row.id}><div><strong>{row.description || row.id}</strong><small>{amountLabel(row.amount_minor, row.currency)} · {pretty(row.status)} · {row.verified ? "verified" : "not verified"}</small></div></article>) : <div className="fb-empty">No invoices yet.</div>}</section>
        <section className="fb-section"><h2>Payout history</h2>{payoutHistory.length ? payoutHistory.map(row => <article className="fb-row-card" key={row.id}><div><strong>{amountLabel(row.amountMinor, row.currency)}</strong><small>{pretty(row.status)} · {row.providerPayoutId ?? "No provider reference"} · {row.settledAt ?? "Not settled"}</small></div></article>) : <div className="fb-empty">No payout requests yet.</div>}</section>
      </>}
    </main>
  );
}
