import assert from "node:assert/strict";
import fs from "node:fs";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) { try { return await next(s, c); } catch (e) { if (/^\\.\\.?\\//.test(s)) return next(s + ".ts", c); throw e; } }`));
const { originMark } = await import("../src/features/fresh-flow/core/originMark.ts");
const { verdictFor } = await import("../src/features/fresh-flow/core/originVerification.ts");
const { buildShortCard, encodeShortCardMessage, parseShortCardMessage } = await import("../src/features/fresh-flow/core/shortsShareCard.ts");

const own = { sha256: "a", sizeBytes: 1, registeredAt: "2026-11-12T10:00:00Z", proofHash: null };
const m = (shortId, authorId, username, at) => ({ shortId, authorId, username, registeredAt: at, isFirst: false });

const first = verdictFor("s1", "u1", null, own, [m("s1", "u1", "ada", own.registeredAt)]);
const markFirst = originMark(first, own, "ada");
assert.equal(markFirst.label, "First on Fresh");
assert.match(markFirst.line, /first registered on Fresh on .*2026.* by @ada/);
assert.doesNotMatch(markFirst.line, /\b(true|authentic|original video|verified)\b/i, "never claims truth or authenticity");

const earlier = verdictFor("s2", "u2", null, own, [m("s1", "u1", "ada", "2026-11-01T00:00:00Z"), m("s2", "u2", "bob", own.registeredAt)]);
const markEarlier = originMark(earlier, own, "bob");
assert.equal(markEarlier.tone, "note");
assert.equal(markEarlier.label, "Earlier copy exists");
assert.match(markEarlier.line, /earlier on Fresh by @ada/);
assert.doesNotMatch(markEarlier.line, /stole|copied|fake|plagiar/i, "never accuses");

const same = verdictFor("s3", "u1", null, own, [m("s1", "u1", "ada", "2026-11-01T00:00:00Z"), m("s3", "u1", "ada", own.registeredAt)]);
assert.equal(originMark(same, own, "ada").tone, "ok");
assert.equal(originMark(verdictFor("s4", "u1", null, null, []), null, "ada"), null, "no fingerprint, no mark");

const id = "123e4567-e89b-12d3-a456-426614174000";
const short = { id, authorName: "Ada", authorUsername: "ada", authorVerified: false, caption: "Hi", soundName: null, createdAt: "2026-11-01T00:00:00Z" };
const card = buildShortCard(short, new Date("2026-11-29T00:00:00Z"), markFirst.line);
const row = card.context.find((r) => r.label === "Origin");
assert.ok(row && !row.value.startsWith("Origin:"), "card carries the origin sentence without the prefix");
assert.equal(buildShortCard(short, new Date("2026-11-29T00:00:00Z"), null).context.some((r) => r.label === "Origin"), false, "no row when there is no mark");
const parsed = parseShortCardMessage(encodeShortCardMessage(card, "https://x.test", ""));
assert.ok(parsed.card.context.some((r) => r.label === "Origin"), "origin row survives the message round-trip");

const stream = fs.readFileSync("src/features/fresh-flow/components/FreshFlowShortsStream.tsx", "utf8");
assert.match(stream, /fresh-flow-origin-chip/);
assert.match(stream, /originLine=\{originMarks\[shareTarget\.id\]/);
const at = (needle) => stream.indexOf(needle);
assert.ok(at("ensureOriginMark(currentShort.id") > at("const currentShort = shorts[currentIndex]"), "effects using currentShort come after its declaration");
assert.ok(at("ensureOriginMark(shareTarget.id") > at("const [shareTarget, setShareTarget]"), "effects using shareTarget come after its declaration");
console.log("Shorts origin mark tests passed.");
