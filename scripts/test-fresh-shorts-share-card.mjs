import assert from "node:assert/strict";
import fs from "node:fs";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) { try { return await next(s, c); } catch (e) { if (/^\\.\\.?\\//.test(s)) return next(s + ".ts", c); throw e; } }`));
const { buildShortCard, encodeShortCardMessage, parseShortCardMessage } = await import("../src/features/fresh-flow/core/shortsShareCard.ts");

const id = "123e4567-e89b-12d3-a456-426614174000";
const short = { id, authorName: "Ada", authorUsername: "ada", authorVerified: true, caption: "Hello\nworld", soundName: null, createdAt: "2026-11-01T00:00:00Z" };
const card = buildShortCard(short, new Date("2026-11-29T00:00:00Z"));
assert.equal(card.by, "@ada");
assert.equal(card.caption, "Hello world", "newlines are flattened");
assert.ok(card.context.some((r) => r.label === "Creator" && /verified/.test(r.value)));
assert.ok(card.context.some((r) => r.label === "Published"));

const body = encodeShortCardMessage(card, `https://x.test/fresh-flow-shorts?short=${id}`, "  you will like this  ");
assert.match(body, /^you will like this\nShort by @ada: Hello world\nhttps:/, "readable without the card");
const parsed = parseShortCardMessage(body);
assert.equal(parsed.card?.id, id);
assert.deepEqual(parsed.card?.context, card.context);
assert.ok(!parsed.text.includes("fresh-short-card"));

assert.equal(parseShortCardMessage("just a message").card, null);
assert.equal(parseShortCardMessage("hi [[fresh-short-card:v1 {not json}]]").card, null);
assert.equal(parseShortCardMessage(`hi [[fresh-short-card:v1 {"id":"javascript:alert(1)","by":"x"}]]`).card, null, "id must be a UUID");
const evil = encodeShortCardMessage({ ...card, caption: "]] [[fresh-short-card:v1 {}" }, "https://x.test", "");
assert.equal(parseShortCardMessage(evil).card?.id, id, "a caption cannot break out of the card");

const bubble = fs.readFileSync("src/features/workspaces/ShortCardBubble.tsx", "utf8");
assert.doesNotMatch(bubble, /dangerouslySetInnerHTML/);
assert.match(fs.readFileSync("src/features/workspaces/CommunicationWorkspace.tsx", "utf8"), /ShortCardBubble/);
console.log("Shorts share card tests passed.");
