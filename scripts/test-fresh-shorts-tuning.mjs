import assert from "node:assert/strict";
import fs from "node:fs";
import { register } from "node:module";

// The app imports extensionless TS paths; teach Node to resolve them.
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) { try { return await next(s, c); } catch (e) { if (/^\\.\\.?\\//.test(s)) return next(s + ".ts", c); throw e; } }`));
const { clampStep, isLearnShort, isTuned, isViralShort, loadTuning, normalizeTuning, saveTuning, tuningDelta, NEUTRAL_TUNING } = await import("../src/features/shorts/core/feedTuning.ts");
const { rankPersonal } = await import("../src/features/shorts/core/PersonalRanking.ts");

const base = { authorName: "a", authorUsername: "a", soundName: null, videoUrl: "", likeCount: 0, commentCount: 0, viewCount: 0, repostCount: 0, myReaction: null, repostedByMe: false, reactionBreakdown: {}, chapters: [], createdAt: new Date().toISOString() };
const mk = (id, over) => ({ ...base, id, authorId: id, caption: "", isFollowingAuthor: false, isHot: false, ...over });
const learn = mk("learn", { caption: "Tutorial: how to learn Rust" });
const viral = mk("viral", { caption: "dance", isHot: true });
const friend = mk("friend", { caption: "lunch", isFollowingAuthor: true });
const empty = { author: new Map(), topic: new Map(), media: new Map(), skipped: new Set(), completed: new Set(), events: 0 };

assert.equal(clampStep(9), 2); assert.equal(clampStep(-9), -2); assert.equal(clampStep("x"), 0);
assert.deepEqual(normalizeTuning(null), NEUTRAL_TUNING);
assert.ok(isLearnShort(learn) && !isLearnShort(viral));
assert.ok(isViralShort(viral) && !isViralShort(learn));
assert.equal(tuningDelta(learn, NEUTRAL_TUNING), 0);
assert.ok(tuningDelta(learn, { learn: 2, viral: 0, following: 0 }) > 0);
assert.ok(tuningDelta(viral, { learn: 0, viral: -2, following: 0 }) < 0);
assert.ok(tuningDelta(friend, { learn: 0, viral: 0, following: 2 }) > 0);
assert.equal(isTuned(NEUTRAL_TUNING), false);

const top = (t) => rankPersonal([learn, viral, friend], empty, new Set(), t)[0].id;
assert.equal(top({ learn: 2, viral: -2, following: -2 }), "learn", "more Learn wins");
assert.equal(top({ learn: -2, viral: 2, following: -2 }), "viral", "more viral wins");
assert.equal(top({ learn: -2, viral: -2, following: 2 }), "friend", "more from followed wins");
assert.equal(rankPersonal([learn, viral, friend], empty, new Set(), { learn: -2, viral: -2, following: -2 }).length, 3, "tuning never hides a Short");

const store = new Map();
const mem = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
saveTuning("u1", { learn: 1, viral: -2, following: 0 }, mem);
assert.deepEqual(loadTuning("u1", mem), { learn: 1, viral: -2, following: 0 });
assert.deepEqual(loadTuning("u2", mem), NEUTRAL_TUNING, "per viewer");
const ui = fs.readFileSync("src/features/fresh-flow/components/ShortsWhySheet.tsx", "utf8");
assert.match(ui, /type="range"/);
console.log("Shorts feed tuning tests passed.");
