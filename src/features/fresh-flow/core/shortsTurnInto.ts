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
