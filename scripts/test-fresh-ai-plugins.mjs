import assert from "node:assert/strict";
import fs from "node:fs";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) { try { return await next(s, c); } catch (e) { if (/^\\.\\.?\\//.test(s)) { try { return await next(s.replace(/\\.js$/, ".ts"), c); } catch {} return next(s + ".ts", c); } throw e; } }`));
const { PLUGIN_ACTIONS, planAction, canonicalArgs, findAction } = await import("../src/features/ai/plugins/freshPlugins.ts");
const { signApproval, verifyApproval, APPROVAL_TTL_MS } = await import("../src/server/freshPluginApproval.ts");

const now = new Date("2026-12-03T08:00:00Z");
// allow-list only
assert.equal(findAction("shell.run"), null); assert.equal(planAction("GMAIL_DELETE_EMAIL", {}).ok, false);
assert.deepEqual(PLUGIN_ACTIONS.map((a) => a.risk).sort(), ["read", "read", "write", "write", "write"]);

// extra fields never reach the provider
const send = planAction("gmail.send", { to: "a@b.co", subject: "Hi", body: "Hello", cc: "evil@x.com", is_html: true, bcc: ["x@y.zz"] }, now);
assert.ok(send.ok); assert.deepEqual(Object.keys(send.args).sort(), ["body", "is_html", "recipient_email", "subject"]); assert.equal(send.args.is_html, false);
assert.match(send.summary.join("\n"), /To: a@b\.co/); assert.match(send.summary.join("\n"), /Message: Hello/);
for (const bad of [{ to: "a@b.co, c@d.co", subject: "s", body: "b" }, { to: "nope", subject: "s", body: "b" }, { to: "a@b.co", subject: "s\nBcc: x@y.zz", body: "b" }, { to: "a@b.co", subject: "", body: "b" }]) assert.equal(planAction("gmail.send", bad, now).ok, false, JSON.stringify(bad));

const cal = planAction("calendar.create", { summary: "Review", start: "2026-12-05T14:30", minutes: "45", timezone: "Africa/Kampala" }, now);
assert.ok(cal.ok); assert.equal(cal.args.send_updates, "none"); assert.equal(cal.args.calendar_id, "primary"); assert.equal(cal.args.event_duration_minutes, 45);
for (const bad of [{ summary: "x", start: "tomorrow" }, { summary: "x", start: "2026-12-05T14:30", timezone: "Mars/Base" }, { summary: "x", start: "2026-12-05T14:30", minutes: "9999" }]) assert.equal(planAction("calendar.create", bad, now).ok, false);

const slack = planAction("slack.post", { channel: "#general", text: "hi" }, now);
assert.ok(slack.ok); assert.equal(slack.args.channel, "general"); assert.equal(planAction("slack.post", { channel: "a b", text: "x" }, now).ok, false);
const up = planAction("calendar.upcoming", { days: "3" }, now);
assert.ok(up.ok); assert.equal(up.args.time_min, "2026-12-03T08:00:00.000Z"); assert.equal(up.args.time_max, "2026-12-06T08:00:00.000Z");
assert.equal(planAction("calendar.upcoming", { days: "99" }, now).ok, false);
assert.equal(planAction("gmail.recent", {}, now).args.max_results, 5);

// approvals bind user, action and exact arguments, expire, and fail closed
const secret = "x".repeat(32), t0 = 1_800_000_000_000;
const token = signApproval(secret, "u1", "gmail.send", send.args, t0);
assert.ok(verifyApproval(secret, token, "u1", "gmail.send", send.args, t0 + 1000));
assert.equal(verifyApproval(secret, token, "u2", "gmail.send", send.args, t0 + 1000), false, "another user");
assert.equal(verifyApproval(secret, token, "u1", "slack.post", send.args, t0 + 1000), false, "another action");
assert.equal(verifyApproval(secret, token, "u1", "gmail.send", { ...send.args, body: "changed" }, t0 + 1000), false, "changed args");
assert.equal(verifyApproval(secret, token, "u1", "gmail.send", send.args, t0 + APPROVAL_TTL_MS + 1), false, "expired");
assert.equal(verifyApproval(secret, token.replace(/.$/, (c) => (c === "0" ? "1" : "0")), "u1", "gmail.send", send.args, t0 + 1000), false, "tampered");
assert.equal(signApproval(undefined, "u1", "gmail.send", send.args), null); assert.equal(signApproval("short", "u1", "gmail.send", send.args), null);
assert.equal(verifyApproval(undefined, token, "u1", "gmail.send", send.args, t0 + 1000), false);
assert.equal(canonicalArgs({ b: 1, a: [2, { d: 1, c: 2 }] }), canonicalArgs({ a: [2, { c: 2, d: 1 }], b: 1 }));

// independence + safety by construction
const files = ["src/features/ai/plugins/freshPlugins.ts", "src/server/freshPlugins.ts", "src/server/freshPluginApproval.ts"].map((f) => fs.readFileSync(f, "utf8")).join("\n");
assert.doesNotMatch(files, /openai|anthropic|gemini|elevenlabs|api\.openai|generativelanguage/i, "plugins never call an outside AI model");
assert.doesNotMatch(files, /connected_account_id/, "user actions are scoped by user_id only, never the shared instant account");
const server = fs.readFileSync("src/server/freshPlugins.ts", "utf8");
assert.match(server, /verifyApproval\(secret, body\.approval/); assert.match(server, /user_id: user\.id/);
assert.ok(server.indexOf("verifyApproval") < server.indexOf("/tools/execute/"), "approval checked before execution");
assert.doesNotMatch(server, /COMPOSIO_API_KEY[^)]*console|console\.[a-z]+\([^)]*key/i);
assert.match(fs.readFileSync("api/ai/ask.ts", "utf8"), /__fresh_plugins/); assert.match(fs.readFileSync("vercel.json", "utf8"), /__fresh_plugins/);
console.log("Fresh AI plugin tests passed.");
