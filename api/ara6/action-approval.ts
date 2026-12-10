import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { createVercelNodeHandler } from "../../src/server/vercelNodeAdapter.js";
import "../../src/core/ara6/defaultTools.js";
import { registerFreshPartnerTools } from "../../src/server/freshPartnerTools.js";
import { registerFreshCommerceTools } from "../../src/server/freshCommerceTools.js";
import { registerFreshPaymentTools } from "../../src/server/freshPaymentTools.js";
import { toolRegistry } from "../../src/core/ara6/toolRegistry.js";
import { validateFreshToolBoundaryInput } from "../../src/core/ara6/freshToolBoundary.mjs";
import { createFreshUntrustedContextEnvelope } from "../../src/core/ara6/freshTrustPropagation.mjs";
import { digestFreshActionPayload, hashFreshApprovalNonce, issueFreshActionApproval } from "../../src/core/ara6/freshActionApproval.mjs";
import { createFreshActionExecutionReceiptEvent } from "../../src/core/ara6/freshActionExecutionReceipt.mjs";

type Body = { operation?: "prepare" | "approve" | "execute"; toolId?: string; action?: string; input?: unknown; requestId?: string; taskId?: string; approval?: Record<string, unknown> };
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "cache-control": "no-store" } });
const env = (name: string) => { const value = process.env[name]; if (!value) throw new Error("Missing server environment variable: " + name); return value; };
function clients() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const anon = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
  const service = process.env.SUPABASE_SECRET_KEY_FRESHWEBLITE || process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anon || !service) throw new Error("Fresh approval authentication and service credentials are not configured.");
  return {
    auth: createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } }),
    admin: createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } }),
  };
}
async function authenticatedUser(req: Request) {
  const token = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";
  if (!token) return null;
  const { auth } = clients();
  const result = await auth.auth.getUser(token);
  return result.error ? null : result.data.user ?? null;
}
function eligibleTool(id: string) {
  const tool = toolRegistry.get(id);
  return tool && tool.enabled && tool.policy?.sideEffect === true && tool.policy.requiresApproval === true &&
    tool.executionMode === "live" && tool.handler ? tool : null;
}
function validateAction(tool: NonNullable<ReturnType<typeof eligibleTool>>, action: unknown, input: unknown) {
  if (typeof action !== "string" || !action.trim() || action.length > 160) return { valid: false, reason: "A bounded action name is required." };
  return validateFreshToolBoundaryInput({ action, input: input ?? null, policy: tool.inputPolicy });
}
export async function POST(req: Request): Promise<Response> {
  let body: Body;
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw, "utf8") > 24 * 1024) return json({ error: "Request body exceeds 24 KB." }, 413);
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return json({ error: "A JSON object is required." }, 400);
    body = parsed as Body;
  } catch { return json({ error: "Invalid JSON body." }, 400); }

  try {
    const user = await authenticatedUser(req);
    if (!user) return json({ error: "A valid authenticated user session is required." }, 401);
    registerFreshCommerceTools();
    registerFreshPartnerTools();
    registerFreshPaymentTools();
    if (!["prepare", "approve", "execute"].includes(String(body.operation))) return json({ error: "operation must be prepare, approve or execute." }, 400);
    if (typeof body.toolId !== "string") return json({ error: "toolId is required." }, 400);
    const tool = eligibleTool(body.toolId);
    if (!tool) return json({ error: "This tool is not an enabled live side-effect tool with an approval policy." }, 409);
    const validation = validateAction(tool, body.action, body.input);
    if (!validation.valid) return json({ error: "Action input was rejected: " + validation.reason }, 400);
    if (typeof body.action !== "string") return json({ error: "A valid action name is required." }, 400);
    const action = body.action;

    if (body.operation === "prepare") {
      const requestId = randomUUID(), taskId = randomUUID();
      const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
      const payloadDigest = await digestFreshActionPayload({ userId: user.id, toolId: tool.id, action: action, input: body.input ?? null, requestId, taskId });
      const { admin } = clients();
      const preview = await admin.from("fresh_action_previews").insert({
        request_id: requestId, task_id: taskId, user_id: user.id, tool_id: tool.id,
        action_name: action, payload_digest: payloadDigest, expires_at: expiresAt,
      });
      if (preview.error) return json({ error: "Could not persist the exact action preview. Apply the feature-branch migration before enabling approvals." }, 503);
      return json({
        confirmationRequired: true, requestId, taskId, expiresAt,
        exactAction: { toolId: tool.id, action: action, input: body.input ?? null, requestId, taskId },
        note: "Review this server-persisted exact action. No approval token is issued and no tool executes during preview.",
      });
    }

    if (typeof body.requestId !== "string" || typeof body.taskId !== "string" ||
        body.requestId.length < 8 || body.requestId.length > 128 ||
        body.taskId.length < 8 || body.taskId.length > 128) {
      return json({ error: "The exact preview requestId and taskId are required." }, 400);
    }

    const { admin } = clients();
    const secret = env("FRESH_ACTION_APPROVAL_SECRET");
    if (Buffer.byteLength(secret, "utf8") < 32) return json({ error: "Approval signing secret must contain at least 32 bytes." }, 503);

    if (body.operation === "approve") {
      const payloadDigest = await digestFreshActionPayload({ userId: user.id, toolId: tool.id, action: action, input: body.input ?? null, requestId: body.requestId, taskId: body.taskId });
      const preview = await admin.rpc("consume_fresh_action_preview", {
        p_request_id: body.requestId, p_task_id: body.taskId, p_user_id: user.id,
        p_tool_id: tool.id, p_action_name: action, p_payload_digest: payloadDigest,
      });
      if (preview.error || preview.data !== true) return json({ error: "The exact preview is missing, expired, already approved or does not match this action." }, 403);
      const nonce = randomBytes(32).toString("hex");
      const approval = await issueFreshActionApproval({
        secret, userId: user.id, toolId: tool.id, action: action!, input: body.input ?? null,
        requestId: body.requestId, taskId: body.taskId, nonce,
      });
      const stored = await admin.from("fresh_action_approval_nonces").insert({
        nonce_hash: await hashFreshApprovalNonce(nonce), user_id: user.id,
        tool_id: tool.id, action_name: action, payload_digest: approval.payloadDigest,
        request_id: body.requestId, task_id: body.taskId,
        expires_at: new Date(approval.expiresAt).toISOString(),
      });
      if (stored.error) return json({ error: "Durable one-time approval storage is unavailable. Start a new preview." }, 503);
      return json({
        approval, requestId: body.requestId, taskId: body.taskId,
        exactAction: { toolId: tool.id, action: action, input: body.input ?? null, requestId: body.requestId, taskId: body.taskId },
        expiresAt: new Date(approval.expiresAt).toISOString(),
      }, 201);
    }

    if (!body.approval || typeof body.approval !== "object") return json({ error: "A signed approval token is required." }, 400);
    const untrustedContext = createFreshUntrustedContextEnvelope({
      stage: "approved-action-input",
      value: { action: action, input: body.input ?? null },
      sources: [
        { source: "user-approved-action-name", text: action! },
        { source: "user-approved-action-payload", text: JSON.stringify(body.input ?? null) },
      ],
    });
    const result = await toolRegistry.executeWithApproval(
      tool.id,
      { action: action!, input: body.input ?? null },
      {
        agentId: "owner-approved-api",
        userId: user.id,
        requestId: body.requestId,
        taskId: body.taskId,
        approved: true,
        idempotencyKey: body.requestId + ":" + body.taskId + ":" + tool.id,
        metadata: { approvalSource: "explicit-user-confirmation", inputTrust: "untrusted" },
        untrustedContext,
      },
      body.approval,
      {
        secret,
        consumeNonce: async record => {
          const consumed = await admin.rpc("consume_fresh_action_approval_nonce", {
            p_nonce_hash: record.nonceHash, p_user_id: record.userId,
            p_tool_id: record.toolId, p_action_name: record.action, p_payload_digest: record.payloadDigest,
            p_request_id: record.requestId, p_task_id: record.taskId, p_expires_at: record.expiresAt,
          });
          return !consumed.error && consumed.data === true;
        },
        recordAuthorized: async record => {
          const receipt = await admin.rpc("append_fresh_action_execution_receipt", {
            p_id: randomUUID(), p_event_type: "authorized", p_user_id: record.userId,
            p_request_id: record.requestId, p_task_id: record.taskId, p_tool_id: record.toolId,
            p_action_name: record.action, p_payload_digest: record.payloadDigest, p_nonce_hash: record.nonceHash,
            p_approval_expires_at: record.expiresAt, p_outcome: "authorized",
            p_summary: { approvalSource: "explicit-user-confirmation", approvalVersion: 1 },
          });
          return !receipt.error && typeof receipt.data === "string";
        },
        reserveOperationIntent: async record => {
          const reserved = await admin.rpc("reserve_fresh_action_operation_intent", {
            p_id: record.operationIntentId, p_user_id: record.userId,
            p_request_id: record.requestId, p_task_id: record.taskId,
            p_tool_id: record.toolId, p_action_name: record.action,
            p_payload_digest: record.payloadDigest, p_idempotency_key_hash: record.idempotencyKeyHash,
          });
          return !reserved.error && reserved.data === true;
        },
        resolveOperationIntent: async record => {
          const event = createFreshActionExecutionReceiptEvent(record.result);
          const resolved = await admin.rpc("resolve_fresh_action_operation_intent", {
            p_id: record.operationIntentId,
            p_state: record.result.status === "completed" ? "completed" : "reconciliation-required",
            p_output_digest: record.result.status === "completed" ? event.outputDigest : null,
            p_provider_reference: event.providerReference,
            p_authoritative_confirmation: false,
          });
          return !resolved.error && resolved.data === true;
        },
        recordResult: async record => {
          const event = createFreshActionExecutionReceiptEvent(record.result);
          const receipt = await admin.rpc("append_fresh_action_execution_receipt", {
            p_id: event.eventId, p_event_type: "completed", p_user_id: record.userId,
            p_request_id: record.requestId, p_task_id: record.taskId, p_tool_id: record.toolId,
            p_action_name: record.action, p_payload_digest: record.payloadDigest, p_nonce_hash: record.nonceHash,
            p_approval_expires_at: record.expiresAt, p_outcome: event.outcome,
            p_output_digest: event.outputDigest, p_provider_reference: event.providerReference,
            p_summary: event.summary,
          });
          return !receipt.error && typeof receipt.data === "string";
        },
      },
    );
    const authorizationRecorded = result.evidence?.some(item => item.id === "execution-receipt-authorization-recorded") ?? false;
    const completionRecorded = result.evidence?.some(item => item.id === "execution-receipt-completion-recorded") ?? false;
    return json({
      ok: result.status === "completed",
      receipt: { authorizationRecorded, completionRecorded },
      result,
    }, result.status === "completed" ? 200 : 403);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Fresh approval operation failed." }, 500);
  }
}
export default createVercelNodeHandler({ POST });