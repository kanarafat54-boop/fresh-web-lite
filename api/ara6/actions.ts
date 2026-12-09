import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { createVercelNodeHandler } from "../../src/server/vercelNodeAdapter.js";
import { toolRegistry } from "../../src/core/ara6/toolRegistry.js";
import { authorizeAgentAction } from "../../src/core/ara6/agents/agentRoles.js";
import { validateFreshToolBoundaryInput } from "../../src/core/ara6/freshToolBoundary.mjs";
import { hashFreshApprovalNonce, issueFreshActionApproval } from "../../src/core/ara6/freshActionApproval.mjs";
import "../../src/core/ara6/defaultTools.js";

type Body = { operation?: "prepare" | "approve" | "execute"; agentId?: string; toolId?: string; action?: string; input?: unknown; requestId?: string; taskId?: string; approval?: Record<string, unknown>; idempotencyKey?: string };
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "cache-control": "no-store" } });
function env(name: string): string { const value = process.env[name]; if (!value) throw new Error("Missing server environment variable: " + name); return value; }
function isObject(value: unknown): value is Record<string, unknown> { return !!value && typeof value === "object" && !Array.isArray(value); }
function validId(value: unknown): value is string { return typeof value === "string" && value.length >= 8 && value.length <= 128 && /^[A-Za-z0-9._:-]+$/.test(value); }
async function authenticatedUser(req: Request) {
  const auth = req.headers.get("authorization") ?? "", token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  const client = createClient(env("VITE_SUPABASE_URL"), env("VITE_SUPABASE_ANON_KEY"), { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const result = await client.auth.getUser(token);
  return result.error ? null : result.data.user ?? null;
}
function adminClient() {
  return createClient(env("VITE_SUPABASE_URL"), process.env.SUPABASE_SECRET_KEY_FRESHWEBLITE || env("SUPABASE_SECRET_KEY"), { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}
function eligibleTool(body: Body) {
  if (!body.toolId || !body.action || !validId(body.requestId) || !validId(body.taskId) || !body.agentId) return { error: "agentId, toolId, action, requestId and taskId are required." };
  const tool = toolRegistry.get(body.toolId);
  if (!tool || !tool.enabled || !tool.handler || tool.policy?.sideEffect !== true || tool.policy.requiresApproval !== true || tool.executionMode !== "live") return { error: "This tool is not an eligible, enabled, approval-gated side-effect tool." };
  if (body.action.length > 120) return { error: "Action label is too long." };
  const authz = authorizeAgentAction({ agentId: body.agentId, tool: { id: tool.id, category: tool.category, sideEffect: true, requiresApproval: true }, approved: true, requestId: body.requestId, taskId: body.taskId });
  if (!authz.allowed) return { error: authz.reason };
  return { tool };
}
export async function POST(req: Request): Promise<Response> {
  let body: Body;
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw, "utf8") > 24 * 1024) return json({ error: "Request body exceeds 24 KB." }, 413);
    const parsed = JSON.parse(raw);
    if (!isObject(parsed)) return json({ error: "A JSON object is required." }, 400);
    body = parsed as Body;
  } catch { return json({ error: "Invalid JSON body." }, 400); }
  if (body.operation !== "prepare" && body.operation !== "approve" && body.operation !== "execute") return json({ error: "operation must be prepare, approve or execute." }, 400);
  const user = await authenticatedUser(req);
  if (!user) return json({ error: "A valid authenticated session is required." }, 401);
  const eligible = eligibleTool(body);
  if ("error" in eligible) return json({ error: eligible.error }, 403);
  const input = body.input ?? null;
  if (Buffer.byteLength(JSON.stringify(input), "utf8") > 16 * 1024) return json({ error: "Action payload exceeds 16 KB." }, 413);
  const boundary = validateFreshToolBoundaryInput({ action: body.action!, input, policy: eligible.tool.inputPolicy });
  if (!boundary.valid) return json({ error: "Tool input policy refused action: " + boundary.reason }, 400);
  let admin;
  try { admin = adminClient(); } catch { return json({ error: "Server approval storage is not configured." }, 503); }
  const secret = process.env.FRESH_ACTION_APPROVAL_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) return json({ error: "Server action-approval signing secret is not configured." }, 503);

  if (body.operation === "prepare") {
    return json({
      ok: true,
      requiresExplicitConfirmation: true,
      exactAction: { toolId: eligible.tool.id, action: body.action, input, requestId: body.requestId, taskId: body.taskId },
      approvalWindowSeconds: 300,
      note: "Display this exact action and its consequences to the signed-in user. Do not call approve until the user explicitly confirms it.",
    });
  }

  if (body.operation === "approve") {
    const nonce = randomBytes(32).toString("hex");
    let approval: ReturnType<typeof issueFreshActionApproval>;
    try {
      approval = issueFreshActionApproval({ secret, userId: user.id, toolId: eligible.tool.id, action: body.action!, input, requestId: body.requestId!, taskId: body.taskId!, nonce });
    } catch (error) { return json({ error: error instanceof Error ? error.message : "Could not issue action approval." }, 400); }
    const inserted = await admin.from("fresh_action_approval_nonces").insert({ nonce_hash: hashFreshApprovalNonce(nonce), user_id: user.id, expires_at: new Date(approval.expiresAt).toISOString() });
    if (inserted.error) return json({ error: "Durable approval store unavailable. Apply the reviewed feature-branch migration before enabling action approvals." }, 503);
    return json({ ok: true, approval, expiresAt: new Date(approval.expiresAt).toISOString(), exactAction: { toolId: eligible.tool.id, action: body.action, input, requestId: body.requestId, taskId: body.taskId } });
  }

  if (!isObject(body.approval)) return json({ error: "The signed approval record is required." }, 400);
  const result = await toolRegistry.executeWithApproval(
    eligible.tool.id,
    { action: body.action!, input },
    { agentId: body.agentId!, userId: user.id, requestId: body.requestId!, taskId: body.taskId!, approved: true, idempotencyKey: body.idempotencyKey },
    body.approval,
    {
      secret,
      consumeNonce: async ({ nonceHash, userId, expiresAt }) => {
        const consumed = await admin.rpc("consume_fresh_action_approval_nonce", { p_nonce_hash: nonceHash, p_user_id: userId, p_expires_at: expiresAt });
        return !consumed.error && consumed.data === true;
      },
    },
  );
  return json({ ok: result.status === "completed", result }, result.status === "completed" ? 200 : result.status === "rejected" ? 403 : 502);
}
export default createVercelNodeHandler({ POST });