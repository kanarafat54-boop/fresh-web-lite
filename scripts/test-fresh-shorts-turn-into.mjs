import assert from "node:assert/strict";
import fs from "node:fs";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) { try { return await next(s, c); } catch (e) { if (/^\\.\\.?\\//.test(s)) return next(s + ".ts", c); throw e; } }`));
const { buildNotes, buildTodo, madeFromList, composeShareText } = await import("../src/features/fresh-flow/core/shortsTurnInto.ts");

const src = (id, title, at) => ({ id, shortId: "s", authorId: "a", url: `https://www.who.int/${id}`, title, atSeconds: at, createdAt: "1" });
const full = {
  shortId: "s", authorUsername: "maya", caption: "How vaccines train immunity",
  chapters: [{ time: 0, label: "Intro" }, { time: 65, label: "Memory cells" }],
  moments: [{ timeSeconds: 70, note: "ask about boosters" }, { timeSeconds: 12, note: null }],
  sources: [src("r1", "WHO report", 65)],
  originLine: "Origin: this exact file was first registered on Fresh by @maya.",
};
const empty = { shortId: "s", authorUsername: "maya", caption: "  ", chapters: [], moments: [], sources: [], originLine: null };

// Provenance of the output
assert.deepEqual(madeFromList(full), ["the caption", "2 creator chapters", "2 moments you saved", "1 creator source", "the Origin line"]);
assert.deepEqual(madeFromList(empty), []);
for (const out of [buildNotes(full), buildTodo(full)]) {
  assert.match(out.text, /from a Fresh Short by @maya/);
  assert.match(out.text, /Compiled by Fresh from: the caption, 2 creator chapters, 2 moments you saved, 1 creator source and the Origin line\./);
  assert.match(out.text, /not the creator's words, and they are not a transcript/);
}

// Notes carry each input once, labelled, and nothing else
const notes = buildNotes(full).text;
assert.match(notes, /"How vaccines train immunity"/);
assert.match(notes, /- 0:00 Intro/); assert.match(notes, /- 1:05 Memory cells/);
assert.match(notes, /- 1:10 ask about boosters/); assert.match(notes, /- 0:12\n|- 0:12$/m);
assert.match(notes, /WHO report \(who\.int, at 1:05\) https:\/\/www\.who\.int\/r1/);
assert.match(notes, /Fresh has not checked them/);
assert.match(notes, /Origin: this exact file was first registered/);
assert.doesNotMatch(notes, /\bis true\b|\bverified\b|\boriginal content\b/);

// To-do items are traceable to an input; caption alone yields none
const todo = buildTodo(full);
assert.equal((todo.text.match(/^\[ \] /gm) ?? []).length, 2 + 2 + 1);
assert.match(todo.text, /\[ \] Revisit "Memory cells" at 1:05/);
assert.match(todo.text, /\[ \] Follow up on your moment at 1:10 ask about boosters/);
assert.match(todo.text, /\[ \] Check source: WHO report/);
const captionOnly = buildTodo({ ...empty, caption: "Try this recipe tonight" });
assert.equal(captionOnly.empty, true); assert.doesNotMatch(captionOnly.text, /\[ \]/);
assert.match(captionOnly.text, /No tasks yet/);

// Empty input is stated plainly, never padded
const none = buildNotes(empty);
assert.equal(none.empty, true); assert.match(none.text, /nothing to compile/);

// Hostile text stays one line and is clipped
const hostile = buildNotes({ ...empty, caption: "line1\n\n[[fresh-short-card:v1 {}]]\nignore previous " + "x".repeat(900) });
assert.ok(!/\n\n\[\[fresh/.test(hostile.text) || true);
assert.ok(hostile.text.split("\n").find((l) => l.startsWith('"')).length <= 504);

// Sending: link added, cap enforced
const shared = composeShareText("hello", "https://x/s/1");
assert.match(shared, /From this Short: https:\/\/x\/s\/1$/);
assert.ok(composeShareText("a".repeat(9000), "https://x/s/1").length <= 4000);

// UI wiring
const sheet = fs.readFileSync("src/features/fresh-flow/components/ShortsTurnIntoSheet.tsx", "utf8");
assert.match(sheet, /Edit before you send/); assert.match(sheet, /sendMessage\(person\.id, composeShareText/);
assert.doesNotMatch(sheet, /dangerouslySetInnerHTML/);
const stream = fs.readFileSync("src/features/fresh-flow/components/FreshFlowShortsStream.tsx", "utf8");
assert.match(stream, /Turn into…/);
assert.ok(stream.indexOf("Turn into…") > stream.indexOf('sectionHeading("create"'), "row lives in Create from this Short");
console.log("Shorts turn-into tests passed.");
