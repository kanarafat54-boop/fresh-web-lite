/**
 * "Turn into…" — Notes and a To-do list built only from what Fresh already holds about a Short: the caption, the
 * creator's chapters, the viewer's own saved moments, the creator's listed sources and the Origin line.
 *
 * Nothing here watches the video, calls an AI or invents content. Every output opens with a header naming the Short and
 * its creator and lists exactly which parts it was compiled from, so a reader can never mistake it for the creator's own
 * words or for a transcript.
 */
import { formatMomentTime, type Chapter } from "./shortsMoments";
import { sourceHost, sourceTimeLabel, type ShortSource } from "./shortsSources";

export type TurnIntoMoment = { timeSeconds: number; note: string | null };
export type TurnIntoInput = {
  shortId: string;
  authorUsername: string;
  caption: string;
  chapters: Chapter[];
  /** The viewer's own saved moments in this Short. */
  moments: TurnIntoMoment[];
  sources: ShortSource[];
  /** The Origin mark sentence, when the Short has a fingerprint. */
  originLine: string | null;
};

export type TurnIntoKind = "notes" | "todo";
export type TurnIntoResult = { kind: TurnIntoKind; title: string; madeFrom: string[]; text: string; empty: boolean };

const MAX_CAPTION = 500;
const MAX_NOTE = 280;
const oneLine = (value: unknown, max: number) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Exactly which inputs are present, in plain words. Empty parts are not listed, so the list is never padded. */
export function madeFromList(input: TurnIntoInput): string[] {
  const parts: string[] = [];
  if (oneLine(input.caption, MAX_CAPTION)) parts.push("the caption");
  if (input.chapters.length) parts.push(`${plural(input.chapters.length, "creator chapter")}`);
  if (input.moments.length) parts.push(`${plural(input.moments.length, "moment")} you saved`);
  if (input.sources.length) parts.push(`${plural(input.sources.length, "creator source")}`);
  if (oneLine(input.originLine, 200)) parts.push("the Origin line");
  return parts;
}

const joinWords = (items: string[]) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

function header(kind: TurnIntoKind, input: TurnIntoInput, madeFrom: string[]): string[] {
  const what = kind === "notes" ? "Notes" : "To-do list";
  return [
    `${what} from a Fresh Short by @${input.authorUsername}`,
    madeFrom.length ? `Compiled by Fresh from: ${joinWords(madeFrom)}.` : "Fresh had nothing to compile this from yet.",
    "These are not the creator's words, and they are not a transcript of the video.",
  ];
}

const momentLine = (m: TurnIntoMoment) => `${formatMomentTime(m.timeSeconds)}${m.note ? ` ${oneLine(m.note, MAX_NOTE)}` : ""}`;
const sourceLine = (s: ShortSource) => `${oneLine(s.title, 120)} (${sourceHost(s.url)}${sourceTimeLabel(s) ? `, ${sourceTimeLabel(s)}` : ""}) ${s.url}`;

export function buildNotes(input: TurnIntoInput): TurnIntoResult {
  const madeFrom = madeFromList(input);
  const lines = header("notes", input, madeFrom);
  const caption = oneLine(input.caption, MAX_CAPTION);
  if (caption) lines.push("", "Caption", `"${caption}"`);
  if (input.chapters.length) lines.push("", "Chapters (the creator's labels)", ...input.chapters.map((c) => `- ${formatMomentTime(c.time)} ${oneLine(c.label, 80)}`));
  if (input.moments.length) lines.push("", "Your saved moments", ...input.moments.map((m) => `- ${momentLine(m)}`));
  if (input.sources.length) lines.push("", "Sources the creator lists (Fresh has not checked them)", ...input.sources.map((s) => `- ${sourceLine(s)}`));
  const origin = oneLine(input.originLine, 200);
  if (origin) lines.push("", origin);
  return { kind: "notes", title: `Notes — @${input.authorUsername}`, madeFrom, text: lines.join("\n"), empty: madeFrom.length === 0 };
}

/**
 * Each item is something the viewer can act on and is traceable to one input. Chapters become "revisit" items, the
 * viewer's own moment notes become "follow up", and each creator source becomes "check". The caption alone yields no
 * items, because inventing tasks from free text would be guessing.
 */
export function buildTodo(input: TurnIntoInput): TurnIntoResult {
  const madeFrom = madeFromList(input);
  const items: string[] = [];
  for (const c of input.chapters) items.push(`Revisit "${oneLine(c.label, 80)}" at ${formatMomentTime(c.time)}`);
  for (const m of input.moments) items.push(`Follow up on your moment at ${momentLine(m)}`);
  for (const s of input.sources) items.push(`Check source: ${sourceLine(s)}`);
  const lines = header("todo", input, madeFrom);
  if (items.length) lines.push("", ...items.map((i) => `[ ] ${i}`));
  else lines.push("", "No tasks yet. Chapters, saved moments and creator sources each become a task; a caption alone does not.");
  return { kind: "todo", title: `To-do — @${input.authorUsername}`, madeFrom, text: lines.join("\n"), empty: items.length === 0 };
}

export function buildTurnInto(kind: TurnIntoKind, input: TurnIntoInput): TurnIntoResult {
  return kind === "notes" ? buildNotes(input) : buildTodo(input);
}

/** The text actually sent: what the viewer edited, plus the Short's link, so the reader can open the source. */
export function composeShareText(text: string, link: string): string {
  return `${text.trim()}\n\nFrom this Short: ${link}`.slice(0, 4000);
}

/* ───────────── Mail draft ───────────── */

export type MailDraft = { subject: string; text: string; madeFrom: string[]; empty: boolean };

/**
 * A draft only. It has no recipient and Fresh never sends it: it pre-fills the Fresh Mail compose form, and the person
 * adds the address, edits and presses send there.
 */
export function buildMailDraft(input: TurnIntoInput, link: string): MailDraft {
  const notes = buildNotes(input);
  const caption = oneLine(input.caption, 60);
  const subject = `A Fresh Short by @${input.authorUsername}${caption ? `: ${caption}` : ""}`.slice(0, 120);
  const text = ["Hi,", "", "I thought you might want to see this Short.", "", notes.text, "", `Watch it on Fresh: ${link}`].join("\n").slice(0, 8000);
  return { subject, text, madeFrom: notes.madeFrom, empty: notes.empty };
}

export const MAIL_DRAFT_KEY = "fresh-mail-draft:v1";

export function encodeMailDraft(draft: Pick<MailDraft, "subject" | "text">): string {
  return JSON.stringify({ subject: oneLine(draft.subject, 120), text: String(draft.text ?? "").slice(0, 8000) });
}

/** Strict parse of a handed-off draft; anything malformed is dropped. Never carries a recipient. */
export function decodeMailDraft(raw: string | null): { subject: string; text: string } | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { subject?: unknown; text?: unknown };
    if (typeof v?.subject !== "string" || typeof v?.text !== "string") return null;
    const subject = oneLine(v.subject, 120), text = v.text.slice(0, 8000);
    return subject || text.trim() ? { subject, text } : null;
  } catch { return null; }
}

/* ───────────── Quiz ───────────── */

export type QuizQuestion = { prompt: string; options: string[]; answer: number };
export type Quiz = { questions: QuizQuestion[]; note: string };
export const QUIZ_NOTE = "These questions check how well you followed what the creator listed (chapters and sources). They do not test whether the Short is accurate.";

/** Small deterministic PRNG so a Short always gives the same quiz order (testable, no flicker on re-render). */
function seeded(seed: string) {
  let h = 2166136261;
  for (const ch of seed) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1_000_000) / 1_000_000; };
}
function shuffled<T>(items: T[], rand: () => number): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function makeQuestion(prompt: string, correct: string, others: string[], rand: () => number): QuizQuestion | null {
  const distractors = shuffled([...new Set(others.filter((o) => o !== correct))], rand).slice(0, 3);
  if (distractors.length < 2) return null; // never a question with fewer than three real choices
  const options = shuffled([correct, ...distractors], rand);
  return { prompt, options, answer: options.indexOf(correct) };
}

/**
 * Questions come only from the creator's own chapters and sources, each with real alternatives taken from the same
 * Short. Nothing is invented, and a Short without enough structure gets no quiz instead of a padded one.
 */
export function buildQuiz(input: TurnIntoInput, max = 5): Quiz {
  const rand = seeded(input.shortId);
  const out: (QuizQuestion | null)[] = [];
  const chapters = input.chapters.filter((c) => oneLine(c.label, 80));
  const labels = chapters.map((c) => oneLine(c.label, 80));
  const times = chapters.map((c) => formatMomentTime(c.time));
  for (const [i, c] of chapters.entries()) {
    out.push(makeQuestion(`Which chapter starts at ${times[i]}?`, labels[i], labels, rand));
    out.push(makeQuestion(`When does the chapter "${labels[i]}" start?`, times[i], times, rand));
  }
  const timed = input.sources.filter((s) => s.atSeconds !== null);
  for (const s of timed) out.push(makeQuestion(`Which source does the creator list at ${formatMomentTime(s.atSeconds as number)}?`, oneLine(s.title, 120), input.sources.map((o) => oneLine(o.title, 120)), rand));
  for (const s of input.sources) out.push(makeQuestion(`Which site is "${oneLine(s.title, 120)}" from?`, sourceHost(s.url), input.sources.map((o) => sourceHost(o.url)), rand));
  const valid = out.filter((q): q is QuizQuestion => q !== null);
  return { questions: shuffled(valid, rand).slice(0, max), note: QUIZ_NOTE };
}
