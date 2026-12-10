import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const migration = await readFile(new URL("../supabase/migrations/20261209210000_fresh_action_operation_intents.sql", import.meta.url), "utf8");
const approvalMigration = await readFile(new URL("../supabase/migrations/20261209180000_fresh_action_approval_and_commerce.sql", import.meta.url), "utf8");
const receiptMigration = await readFile(new URL("../supabase/migrations/20261209200000_fresh_action_execution_receipts.sql", import.meta.url), "utf8");

// A single conditional UPDATE is the atomic compare-and-consume operation.
// Matching every bound field prevents a valid nonce from authorizing a different action.
assert.match(approvalMigration, /update public\.fresh_action_approval_nonces set used_at=now\(\)[\s\S]*where nonce_hash=p_nonce_hash and user_id=p_user_id and tool_id=p_tool_id and action_name=p_action_name[\s\S]*and payload_digest=p_payload_digest and request_id=p_request_id and task_id=p_task_id[\s\S]*and expires_at=p_expires_at and expires_at>now\(\) and used_at is null[\s\S]*get diagnostics n=row_count;[\s\S]*return n=1;/i);
assert.match(approvalMigration, /security definer set search_path=pg_catalog,public/i);
assert.match(approvalMigration, /revoke all on function public\.consume_fresh_action_approval_nonce[\s\S]*from public,anon,authenticated[\s\S]*grant execute on function public\.consume_fresh_action_approval_nonce[\s\S]*to service_role/i);
assert.match(approvalMigration, /update public\.fresh_action_previews set consumed_at=now\(\)[\s\S]*where request_id=p_request_id and task_id=p_task_id and user_id=p_user_id[\s\S]*and tool_id=p_tool_id and action_name=p_action_name and payload_digest=p_payload_digest[\s\S]*and expires_at>now\(\) and consumed_at is null[\s\S]*get diagnostics n=row_count;[\s\S]*return n=1;/i);
assert.match(approvalMigration, /revoke all on function public\.consume_fresh_action_preview[\s\S]*from public,anon,authenticated[\s\S]*grant execute on function public\.consume_fresh_action_preview[\s\S]*to service_role/i);

// Receipt writers must remain service-role-only and bind authorization receipts to a consumed nonce.
assert.match(receiptMigration, /append_fresh_action_execution_receipt[\s\S]*security definer set search_path = pg_catalog, public/i);
assert.match(receiptMigration, /if auth\.role\(\) <> 'service_role' then/i);
assert.match(receiptMigration, /authorization receipt requires a matching consumed approval nonce/i);
assert.match(receiptMigration, /revoke all on function public\.append_fresh_action_execution_receipt[\s\S]*from public,anon,authenticated[\s\S]*grant execute on function public\.append_fresh_action_execution_receipt[\s\S]*to service_role/i);

// Durable idempotency prevents duplicate operation reservations; ambiguous outcomes stay reserved for reconciliation.
assert.match(migration, /unique \(user_id, tool_id, action_name, idempotency_key_hash\)/i);
assert.match(migration, /on conflict \(user_id,tool_id,action_name,idempotency_key_hash\) do nothing/i);
assert.match(migration, /return inserted_id is not null/i);
assert.match(migration, /state in \('started','reconciliation-required'\)/i);
assert.match(migration, /p_state = 'failed-confirmed-no-effect' and p_authoritative_confirmation is not true/i);
assert.match(migration, /state <> 'completed' or output_digest is not null/i);
assert.match(migration, /enable row level security/i);
assert.match(migration, /grant execute on function public\.reserve_fresh_action_operation_intent[\s\S]*to service_role/i);
assert.match(migration, /grant execute on function public\.resolve_fresh_action_operation_intent[\s\S]*to service_role/i);
console.log("Fresh action approval, receipt, and durable operation-intent SQL contracts: PASS");
