import { createClient } from "@supabase/supabase-js";

const json = (value: unknown, status = 200) => Response.json(value, {
  status,
  headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" },
});
const service = () => {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY_FRESHWEBLITE || process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
};
async function authenticate(req: Request) {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY;
  const authorization = req.headers.get("authorization") ?? "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!url || !key || !token) return null;
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const result = await client.auth.getUser(token);
  return result.data.user ?? null;
}

export async function GET(req: Request): Promise<Response> {
  const user = await authenticate(req);
  if (!user) return json({ error: "Authentication required." }, 401);
  const client = service();
  if (!client) return json({ error: "Fresh AI memory storage is not configured." }, 503);
  const result = await client.from("fresh_ai_memory")
    .select("id,content,scope,created_at,source")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(100);
  if (result.error) return json({ error: "Could not load saved memories." }, 500);
  return json({ memories: (result.data ?? []).map((row) => ({
    ...row,
    trust: "untrusted",
    trustStage: "memory-retrieval",
  })) });
}

export async function POST(req: Request): Promise<Response> {
  const user = await authenticate(req);
  if (!user) return json({ error: "Authentication required." }, 401);
  let body: Record<string, unknown>;
  try { body = await req.json() as Record<string, unknown>; }
  catch { return json({ error: "A valid JSON consent request is required." }, 400); }
  if (body.consent !== true || body.consentVersion !== "fresh-memory-consent-v1") {
    return json({ error: "Explicit, versioned consent is required before saving a memory." }, 403);
  }
  if (body.purpose !== "save-user-memory") return json({ error: "The memory purpose must be save-user-memory." }, 400);
  if (typeof body.content !== "string" || !body.content.trim() || body.content.length > 2000) {
    return json({ error: "Memory content must contain 1–2,000 characters." }, 400);
  }
  const client = service();
  if (!client) return json({ error: "Fresh AI memory storage is not configured." }, 503);
  const id = crypto.randomUUID();
  const content = body.content.trim();
  const result = await client.from("fresh_ai_memory").insert({
    id,
    user_id: user.id,
    scope: "user",
    content,
    source: "user-consented-memory:v1",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }).select("id,content,scope,created_at,source").single();
  if (result.error || !result.data) return json({ error: "The memory could not be saved." }, 500);
  return json({ saved: true, memory: { ...result.data, trust: "untrusted", trustStage: "memory-retrieval" } }, 201);
}

export async function DELETE(req: Request): Promise<Response> {
  const user = await authenticate(req);
  if (!user) return json({ error: "Authentication required." }, 401);
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "A valid memory id is required." }, 400);
  const client = service();
  if (!client) return json({ error: "Fresh AI memory storage is not configured." }, 503);
  const result = await client.from("fresh_ai_memory").delete().eq("id", id).eq("user_id", user.id).select("id");
  if (result.error) return json({ error: "The memory could not be removed." }, 500);
  if (!result.data?.length) return json({ error: "Memory not found." }, 404);
  return json({ removed: true, id });
}
