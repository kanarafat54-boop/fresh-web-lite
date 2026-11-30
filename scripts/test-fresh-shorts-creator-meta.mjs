import assert from "node:assert/strict";
import fs from "node:fs";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) { try { return await next(s, c); } catch (e) { if (/^\\.\\.?\\//.test(s)) return next(s + ".ts", c); throw e; } }`));
const { formatChapterLines, kindFromColumns, parseChapterLines, spatialColumns } = await import("../src/features/fresh-flow/core/shortsCreatorMeta.ts");

let r = parseChapterLines("0:00 Intro\n1:05 The reveal\n\n  2:30:15 Long one  ", 0);
assert.deepEqual(r.chapters.map((c) => [c.time, c.label]), [[0, "Intro"], [65, "The reveal"], [9015, "Long one"]]);
assert.deepEqual(r.rejected, []);
r = parseChapterLines("49 Seconds only\nno time here\n0:75 bad seconds\n3:00 Past the end", 120);
assert.deepEqual(r.chapters.map((c) => c.time), [49]);
assert.equal(r.rejected.length, 3, "unusable lines are reported, not silently lost");
assert.ok(r.rejected.includes("3:00 Past the end"), "a chapter after the video ends is rejected");
r = parseChapterLines("1:00 B\n0:10 A", 0);
assert.deepEqual(r.chapters.map((c) => c.label), ["A", "B"], "sorted by time");
r = parseChapterLines(Array.from({ length: 60 }, (_, i) => `0:${String(i).padStart(2, "0")} c${i}`).join("\n"), 0);
assert.equal(r.chapters.length, 50, "capped at 50, matching the database limit");
assert.equal(r.rejected.length, 10);
assert.equal(formatChapterLines([{ time: 65, label: "X" }]), "1:05 X");
assert.equal(parseChapterLines(formatChapterLines(parseChapterLines("0:49 Fresh Web Lite", 0).chapters), 0).chapters[0].time, 49, "round-trips");

assert.deepEqual(spatialColumns("360", { sceneId: "s", projection: "flat" }), { interaction_mode: "spatial", immersive_metadata: { sceneId: "s", projection: "360" } }, "other metadata keys are kept");
assert.deepEqual(spatialColumns("standard", { sceneId: "s", projection: "360" }), { interaction_mode: "standard", immersive_metadata: { sceneId: "s" } });
assert.equal(kindFromColumns("standard", {}), "standard");
assert.equal(kindFromColumns("spatial", { projection: "180" }), "180");
assert.equal(kindFromColumns("vr", {}), "spatial");

const svc = fs.readFileSync("src/features/fresh-flow/core/shortsCreatorMetaService.ts", "utf8");
assert.equal((svc.match(/\.eq\("author_id", userId\)/g) ?? []).length, 2, "both writes are limited to the author");
assert.match(fs.readFileSync("src/features/fresh-flow/components/ShortsYourShortSheet.tsx", "utf8"), /ShortsCreatorMetaSection/);
assert.match(fs.readFileSync("supabase/migrations/20261130120000_fresh_short_creator_chapters_spatial.sql", "utf8"), /grant update \(chapters, interaction_mode, immersive_metadata\)/);
console.log("Shorts creator chapters and spatial tests passed.");
