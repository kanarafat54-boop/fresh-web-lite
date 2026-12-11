/**
 * A Short shared inside Fresh Messages. The message body stays readable plain text (so any client shows it), and
 * ends with a marker line carrying a small JSON card. The receiving thread parses the card strictly and builds its
 * own "Open Short" link from the Short id, never from text in the message.
 */
import { buildProvenance, type ContextShort, type ProvenanceRow } from "./shortsContext";

export const CARD_MARKER = "[[fresh-short-card:v1 ";
const MAX_NOTE = 280;
const MAX_CAPTION = 160;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ShortCard = { id: string; by: string; caption: string; context: ProvenanceRow[] };

const clip = (value: unknown, max: number) => String(value ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, max);

/** `originLine` is the Origin mark's sentence (what the file fingerprint shows), added to the card when there is one. */
export function buildShortCard(short: ContextShort, now?: Date, originLine?: string | null): ShortCard {
  const context = buildProvenance(short, now).map((row) => ({ label: clip(row.label, 30), value: clip(row.value, 120) }));
  const origin = clip(String(originLine ?? "").replace(/^Origin:\s*/i, ""), 160);
  if (origin) context.push({ label: "Origin", value: origin });
  return { id: short.id, by: `@${short.authorUsername}`, caption: clip(short.caption, MAX_CAPTION), context };
}

export function encodeShortCardMessage(card: ShortCard, link: string, note?: string): string {
  const lead = clip(note, MAX_NOTE);
  const human = `${lead ? `${lead}\n` : ""}Short by ${card.by}${card.caption ? `: ${card.caption}` : ""}\n${link}`;
  return `${human}\n${CARD_MARKER}${JSON.stringify(card).replace(/\]\]/g, "] ]").replace(/\[\[/g, "[ [")}]]`;
}

/** Splits a message body into its visible text and a validated card, or no card when the marker is absent or malformed. */
export function parseShortCardMessage(body: string): { text: string; card: ShortCard | null } {
  const at = body.lastIndexOf(CARD_MARKER);
  if (at < 0 || !body.trimEnd().endsWith("]]")) return { text: body, card: null };
  const text = body.slice(0, at).trimEnd();
  try {
    const json = body.slice(at + CARD_MARKER.length, body.trimEnd().length - 2);
    const raw = JSON.parse(json) as Partial<ShortCard>;
    if (!raw || typeof raw.id !== "string" || !UUID.test(raw.id)) return { text, card: null };
    const context = Array.isArray(raw.context) ? raw.context.slice(0, 7).filter((r) => r && typeof r.label === "string" && typeof r.value === "string").map((r) => ({ label: clip(r.label, 30), value: clip(r.value, 160) })) : [];
    return { text, card: { id: raw.id.toLowerCase(), by: clip(raw.by, 60), caption: clip(raw.caption, MAX_CAPTION), context } };
  } catch { return { text, card: null }; }
}
