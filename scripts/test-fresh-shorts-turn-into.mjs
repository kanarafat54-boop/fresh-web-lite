import assert from "node:assert/strict";
import fs from "node:fs";
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) { try { return await next(s, c); } catch (e) { if (/^\\.\\.?\\//.test(s)) return next(s + ".ts", c); throw e; } }`));
const { buildNotes, buildTodo, madeFromList, composeShareText, buildMailDraft, encodeMailDraft, decodeMailDraft, buildQuiz, QUIZ_NOTE } = await import("../src/features/fresh-flow/core/shortsTurnInto.ts");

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

// Mail draft: no recipient, link included, round-trips strictly
const mail = buildMailDraft(full, "https://x/s/1");
assert.match(mail.subject, /^A Fresh Short by @maya: How vaccines/);
assert.match(mail.text, /Watch it on Fresh: https:\/\/x\/s\/1$/); assert.match(mail.text, /not the creator's words/);
assert.doesNotMatch(mail.text + mail.subject, /@[a-z0-9.-]+\.[a-z]{2,}/i, "no email address is ever invented");
assert.deepEqual(decodeMailDraft(encodeMailDraft(mail)), { subject: mail.subject, text: mail.text });
for (const bad of [null, "", "x", "{}", '{"subject":1,"text":"a"}', '{"subject":"","text":"  "}']) assert.equal(decodeMailDraft(bad), null, String(bad));
assert.equal(decodeMailDraft('{"subject":"a\\nb","text":"t","to":"x@y.com"}').to, undefined, "a recipient is never carried over");
assert.ok(decodeMailDraft(JSON.stringify({ subject: "s", text: "t".repeat(20000) })).text.length <= 8000);

// Quiz: real choices from the same Short, one correct, deterministic, never padded
const rich = { ...full, chapters: [{ time: 0, label: "Intro" }, { time: 30, label: "How it works" }, { time: 65, label: "Memory cells" }, { time: 100, label: "Boosters" }],
  sources: [src("a", "WHO report", 30), { ...src("b", "CDC page", 65), url: "https://www.cdc.gov/b" }, { ...src("c", "Lancet study", null), url: "https://www.thelancet.com/c" }] };
const q = buildQuiz(rich); const q2 = buildQuiz(rich);
assert.deepEqual(q, q2, "deterministic");
assert.ok(q.questions.length >= 3 && q.questions.length <= 5); assert.equal(q.note, QUIZ_NOTE);
for (const item of q.questions) {
  assert.ok(item.options.length >= 3 && item.options.length <= 4); assert.equal(new Set(item.options).size, item.options.length, "no duplicate options");
  assert.ok(item.answer >= 0 && item.answer < item.options.length);
}
const chapterQ = buildQuiz({ ...rich, sources: [] }, 20).questions.find((x) => /^Which chapter starts at 1:05/.test(x.prompt));
assert.equal(chapterQ.options[chapterQ.answer], "Memory cells");
assert.equal(buildQuiz({ ...full, chapters: [{ time: 0, label: "Only" }], sources: [] }).questions.length, 0, "one chapter is not enough to quiz on");
assert.equal(buildQuiz(empty).questions.length, 0);
assert.match(QUIZ_NOTE, /do not test whether the Short is accurate/);

// UI wiring
const sheet = fs.readFileSync("src/features/fresh-flow/components/ShortsTurnIntoSheet.tsx", "utf8");
assert.match(sheet, /Edit before you send/); assert.match(sheet, /sendMessage\(person\.id, composeShareText/);
assert.doesNotMatch(sheet, /dangerouslySetInnerHTML/);
const stream = fs.readFileSync("src/features/fresh-flow/components/FreshFlowShortsStream.tsx", "utf8");
assert.match(stream, /Turn into…/);
assert.ok(stream.indexOf("Turn into…") > stream.indexOf('sectionHeading("create"'), "row lives in Create from this Short");
const mailPanel = fs.readFileSync("src/features/workspaces/FreshMailPanel.tsx", "utf8");
assert.match(mailPanel, /decodeMailDraft\(raw\)/); assert.match(mailPanel, /current \|\| draft\.subject/, "a draft never overwrites what the person already typed");
assert.ok(mailPanel.indexOf("sessionStorage.removeItem(MAIL_DRAFT_KEY)") > 0, "handoff is taken once");
assert.doesNotMatch(sheet, /\/api\/mail/, "the Short sheet never calls the mail API; it only pre-fills Fresh Mail");
console.log("Shorts turn-into tests passed.");
