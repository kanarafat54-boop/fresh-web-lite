import { createClient } from "@supabase/supabase-js";
import { PLUGIN_ACTIONS, planAction, findAction } from "../features/ai/plugins/freshPlugins.js";
import { signApproval, verifyApproval } from "./freshPluginApproval.js";

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
const COMPOSIO = "https://backend.composio.dev/api/v3.1";
const MAX_BODY = 20_000;
const MAX_RESULT = 20_000;
const hits = new Map<string, number[]>();

/**
 * The only place this module learns who the caller is. Isolated so the Fresh Database / Fresh ID work can replace it
 * without touching the plugin logic (the FDB audit lists server-side bearer validation as a trust boundary to preserve).
 */
async function authenticate(req: Request): Promise<{ id: string } | null> {
  const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  const url = process.env.VITE_SUPABASE_URL, anon = process.env.VITE_SUPABASE_ANON_KEY;
  if (!bearer || !url || !anon) return null;
  const client = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data } = await client.auth.getUser(bearer);
  return data.user ? { id: data.user.id } : null;
}

function limited(userId: string): boolean {
  const now = Date.now();
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < 60_000);
  recent.push(now); hits.set(userId, recent);
  return recent.length > 30;
}

async function composio(path: string, body: unknown): Promise<{ ok: boolean; status: number; data: any }> {
  const key = process.env.COMPOSIO_API_KEY;
  if (!key) return { ok: false, status: 503, data: { error: "Plugins are not configured on this server." } };
  const response = await fetch(`${COMPOSIO}${path}`, { method: "POST", headers: { "content-type": "application/json", "x-api-key": key }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
  return { ok: response.ok, status: response.status, data: await response.json().catch(() => ({})) };
}

/** Plugin endpoint, served through /api/ai/ask (see vercel.json) so it adds no serverless function (Hobby plan cap: 12). */
export async function handlePlugins(req: Request): Promise<Response> {
  try {
    const user = await authenticate(req);
    if (!user) return json({ error: "Sign in to use Fresh AI plugins." }, 401);
    if (!(req.headers.get("content-type") ?? "").toLowerCase().includes("application/json")) return json({ error: "A JSON request is required." }, 415);
    const raw = await req.text();
    if (raw.length > MAX_BODY) return json({ error: "That request is too large." }, 413);
    let body: { op?: unknown; action?: unknown; input?: unknown; approval?: unknown };
    try { body = JSON.parse(raw); } catch { return json({ error: "Invalid JSON." }, 400); }
    if (limited(user.id)) return json({ error: "Too many plugin requests. Wait a minute." }, 429);

    if (body.op === "catalog") {
      return json({ configured: Boolean(process.env.COMPOSIO_API_KEY), actions: PLUGIN_ACTIONS.map(({ slug: _slug, ...a }) => a) });
    }

    const plan = planAction(body.action, (body.input && typeof body.input === "object" ? body.input : {}) as Record<string, unknown>);
    if (body.op === "connect") {
      const action = findAction(body.action);
      if (!action) return json({ error: "Unknown plugin action." }, 400);
      let configs: Record<string, string> = {};
      try { configs = JSON.parse(process.env.COMPOSIO_AUTH_CONFIGS ?? "{}"); } catch { /* treated as not configured */ }
      const authConfigId = configs[action.toolkit];
      if (!authConfigId) return json({ error: `Connecting ${action.toolkit} is not set up on this server yet.` }, 503);
      const link = await composio("/connected_accounts/link", { auth_config_id: authConfigId, user_id: user.id });
      if (!link.ok || typeof link.data?.redirect_url !== "string") return json({ error: "Could not start the connection." }, 502);
      return json({ redirectUrl: link.data.redirect_url });
    }

    if (!plan.ok) return json({ error: plan.error }, 400);
    const secret = process.env.FRESH_PLUGIN_APPROVAL_SECRET;

    if (body.op === "preview") {
      const approval = plan.action.risk === "write" ? signApproval(secret, user.id, plan.action.id, plan.args) : null;
      if (plan.action.risk === "write" && !approval) return json({ error: "Plugin approvals are not configured on this server." }, 503);
      return json({ risk: plan.action.risk, summary: plan.summary, approval });
    }

    if (body.op === "run") {
      if (plan.action.risk === "write" && !verifyApproval(secret, body.approval, user.id, plan.action.id, plan.args)) {
        return json({ error: "This action needs your approval of the exact details. Preview it again." }, 403);
      }
      // user_id scopes the call to the caller's own connected account. instant_account is never used for user actions.
      const result = await composio(`/tools/execute/${plan.action.slug}`, { user_id: user.id, arguments: plan.args });
      if (!result.ok || result.data?.successful === false) {
        const text = String(result.data?.error?.message ?? result.data?.error ?? "");
        const notConnected = /connect|account|auth/i.test(text);
        return json({ error: notConnected ? `Connect your ${plan.action.toolkit} account first.` : "The app did not complete that action.", needsConnection: notConnected }, notConnected ? 409 : 502);
      }
      return json({ ok: true, result: JSON.stringify(result.data?.data ?? null).slice(0, MAX_RESULT) });
    }
    return json({ error: "Unknown request." }, 400);
  } catch {
    return json({ error: "Fresh AI plugins could not complete that request." }, 500);
  }
}
