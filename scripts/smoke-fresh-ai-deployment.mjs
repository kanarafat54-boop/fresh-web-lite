const rawBase = process.argv[2] || process.env.FRESH_AI_SMOKE_BASE_URL || "";
if (!rawBase) throw new Error("Pass a deployment URL as argv[2] or FRESH_AI_SMOKE_BASE_URL.");

let parsedBase;
try {
  parsedBase = new URL(rawBase);
} catch {
  throw new Error("Deployment target must be a valid HTTPS Vercel deployment URL.");
}
if (
  parsedBase.protocol !== "https:" ||
  !parsedBase.hostname.endsWith(".vercel.app") ||
  parsedBase.username ||
  parsedBase.password ||
  parsedBase.port
) {
  throw new Error("Deployment target must use HTTPS on a *.vercel.app hostname without credentials or a custom port.");
}
const base = parsedBase.origin;
const checks = [];
async function check(name, path, init, accept) {
  let response;
  let body;
  try {
    response = await fetch(new URL(path, base), {
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
      ...init,
    });
    body = await response.text();
  } catch (error) {
    const reason = error?.name === "TimeoutError" || error?.name === "AbortError" ? "request timed out" : "request failed";
    checks.push({ name, ok: false, reason });
    throw new Error(`${name} failed: ${reason}`);
  }
  let json;
  try { json = JSON.parse(body); } catch { json = null; }
  const ok = accept(response, body, json);
  checks.push({ name, status: response.status, ok });
  if (!ok) throw new Error(`${name} failed: HTTP ${response.status}`);
}
const post = (body) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
await check("Fresh AI workspace serves", "/ai", {}, (r, body) => r.status === 200 && /Fresh Web Lite/i.test(body));
await check("ask endpoint rejects GET deliberately", "/api/ai/ask", {}, (r) => r.status === 405);
await check("ask endpoint validates empty request", "/api/ai/ask", post({}), (r, _b, j) => r.status === 400 && /goal is required/i.test(j?.error || ""));
await check("Fresh AI square-root arithmetic", "/api/ai/ask", post({ goal: "what 10 √ 2", route: "/fresh-ai", model: "fresh-unified-1" }), (r, _b, j) => r.status === 200 && j?.status === "completed" && j?.truthStatus === "APPROXIMATE_COMPUTATION" && j?.proof?.approximate === true && (j?.answer || "").includes("14.14213562373"));
await check("Fresh AI percentage division", "/api/ai/ask", post({ goal: "what is 10% ÷ 3", route: "/fresh-ai", model: "fresh-unified-1" }), (r, _b, j) => r.status === 200 && j?.status === "completed" && j?.truthStatus === "VERIFIED_COMPUTATION" && j?.proof?.exactResult === "1/30" && (j?.answer || "").includes("1/30"));

await check("conversation sealing requires authentication", "/api/ai/conversations", post({ action: "seal-latest" }), (r, _b, j) => r.status === 401 && /authentication required/i.test(j?.error || ""));
await check("file processing requires authentication", "/api/ai/files", post({}), (r, _b, j) => r.status === 401 && /authentication required/i.test(j?.error || ""));
await check("media upload requires authentication", "/api/ai/upload", post({}), (r, _b, j) => r.status === 401 && /authentication required/i.test(j?.error || ""));
await check("research endpoint validates or truthfully reports missing provider configuration", "/api/research/search", post({}), (r, _b, j) => (r.status === 400 && /query is required/i.test(j?.error || "")) || (r.status === 503 && /not configured/i.test(j?.error || "")));
await check("unauthenticated conversation listing exposes no turns", "/api/ai/conversations", {}, (r, _b, j) => r.status === 200 && Array.isArray(j?.turns) && j.turns.length === 0);
console.log(JSON.stringify({ targetHost: parsedBase.hostname, passed: checks.filter((x) => x.ok).length, total: checks.length, checks }, null, 2));
