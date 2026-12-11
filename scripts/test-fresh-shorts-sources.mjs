import assert from "node:assert/strict";
import fs from "node:fs";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) { try { return await next(s, c); } catch (e) { if (/^\\.\\.?\\//.test(s)) return next(s + ".ts", c); throw e; } }`));
const { fromRow, orderSources, parseSourceTime, sourceHost, sourceTimeLabel, validateSourceInput } = await import("../src/features/fresh-flow/core/shortsSources.ts");

assert.deepEqual(parseSourceTime(""), { ok: true, seconds: null });
assert.deepEqual(parseSourceTime("1:05"), { ok: true, seconds: 65 });
assert.deepEqual(parseSourceTime("49"), { ok: true, seconds: 49 });
assert.equal(parseSourceTime("1:75").ok, false);
assert.equal(parseSourceTime("soon").ok, false);

const good = validateSourceInput("  WHO   report ", "https://www.who.int/report?a=1", "2:10");
assert.ok(good.ok); assert.equal(good.value.title, "WHO report"); assert.equal(good.value.atSeconds, 130);
for (const [t, u, why] of [["", "https://a.com", "needs title"], ["x".repeat(121), "https://a.com", "title too long"], ["T", "http://a.com", "http refused"], ["T", "javascript:alert(1)", "javascript refused"], ["T", "https://user:pw@a.com", "credentials refused"], ["T", "not a url", "garbage refused"], ["T", "https://a.com/" + "x".repeat(2000), "too long"]]) {
  assert.equal(validateSourceInput(t, u, "").ok, false, why);
}
assert.equal(validateSourceInput("T", "https://a.com", "9:99").ok, false);
assert.equal(sourceHost("https://www.who.int/x"), "who.int");
assert.equal(sourceTimeLabel({ atSeconds: 65 }), "at 1:05");
assert.equal(sourceTimeLabel({ atSeconds: null }), null);

const row = (id, at, created) => fromRow({ id, short_id: "s", author_id: "a", url: "https://a.com/" + id, title: id, at_seconds: at, created_at: created });
assert.deepEqual(orderSources([row("late", 90, "3"), row("whole", null, "2"), row("early", 10, "1")]).map((s) => s.id), ["whole", "early", "late"]);
assert.equal(fromRow({ id: "x", short_id: "s", url: "http://a.com", title: "t" }), null, "a non-https row from the database is never rendered");
assert.equal(fromRow({ id: "x", short_id: "s", url: "javascript:1", title: "t" }), null);

const sheet = fs.readFileSync("src/features/fresh-flow/components/ShortsSourcesSheet.tsx", "utf8");
assert.match(sheet, /rel="noopener noreferrer nofollow ugc"/, "links are opened safely");
assert.doesNotMatch(sheet, /dangerouslySetInnerHTML/);
assert.match(sheet, /isOwner \? <button/, "only the creator sees Remove");
const svc = fs.readFileSync("src/features/fresh-flow/core/shortsSourcesService.ts", "utf8");
assert.match(svc, /\.eq\("author_id", userId\)/, "delete is limited to the author");
const stream = fs.readFileSync("src/features/fresh-flow/components/FreshFlowShortsStream.tsx", "utf8");
assert.match(stream, /ShortsSourcesSheet/);
assert.ok(stream.indexOf("loadSources(id)") > stream.indexOf("const currentShort = shorts[currentIndex]"), "effect after currentShort declaration");
console.log("Shorts sources tests passed.");
