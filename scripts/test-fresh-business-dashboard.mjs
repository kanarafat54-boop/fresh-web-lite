import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const dashboard = await readFile(new URL("../src/features/business/FreshBusinessDashboard.tsx", import.meta.url), "utf8");
const registry = await readFile(new URL("../src/app/registry/FeatureRegistry.ts", import.meta.url), "utf8");
const navigation = await readFile(new URL("../src/app/navigation/navModel.ts", import.meta.url), "utf8");
const api = await readFile(new URL("../api/commerce.ts", import.meta.url), "utf8");
const partnerTools = await readFile(new URL("../src/server/freshPartnerTools.ts", import.meta.url), "utf8");

assert.match(registry, /id: "business", name: "Business", route: "\/business"/);
assert.match(navigation, /id: "business", label: "Business"/);
for (const operation of ["my_plans", "list_plans", "my_subscriptions", "my_invoices", "my_partner_connections", "earnings"]) {
  assert.ok(dashboard.includes(`operation: "${operation}"`), `dashboard must load ${operation}`);
}
for (const operation of ["prepare_action", "approve_action", "execute_action"]) {
  assert.ok(dashboard.includes(`operation: "${operation}"`), `dashboard must use ${operation}`);
}
for (const action of ["create_plan", "publish_plan", "request_partner_connection", "cancel_subscription", "invoice_usage", "request_payout", "create_invoice", "request_refund", "provision_data_bundle", "reconcile_settlements"]) {
  assert.ok(dashboard.includes(`"${action}"`), `dashboard must expose ${action}`);
}
for (const action of ["create_plan", "publish_plan", "request_partner_connection", "invoice_usage", "request_payout", "create_invoice", "request_refund"]) {
  assert.ok(api.includes(`case "${action}"`), `commerce API must handle ${action}`);
}
for (const action of ["provision_data_bundle", "reconcile_settlements", "request_refund"]) {
  assert.ok(partnerTools.includes(`action:"${action}"`), `partner tools must register ${action}`);
}

assert.match(dashboard, /earningBreakdown/);
assert.match(dashboard, /quote_bundle/);
assert.match(dashboard, /preparePartnerAction\("fresh-partner-provision"/);
assert.match(dashboard, /preparePartnerAction\("fresh-partner-reconcile"/);
assert.match(dashboard, /preparePartnerAction\("fresh-partner-refund"/);
assert.match(dashboard, /\/api\/ara6\/action-approval/);
assert.match(dashboard, /Review before execution/);
assert.match(dashboard, /Approve exact action &amp; execute/);
assert.match(dashboard, /Quoted revenue and measured usage are not income/);
assert.match(dashboard, /No payment or service is activated by creating a draft/);
console.log("Fresh Business dashboard route, reporting and explicit approval workflow verified.");
