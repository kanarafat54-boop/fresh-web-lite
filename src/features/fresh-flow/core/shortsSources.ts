/**
 * Creator sources: references a creator lists behind a Short, optionally tied to a moment. A listed source is the
 * creator's own reference. Fresh has not checked that it supports the claim, or even that the link still opens.
 */
import { formatMomentTime } from "./shortsMoments";

export type ShortSource = { id: string; shortId: string; authorId: string; url: string; title: string; atSeconds: number | null; createdAt: string };
export const MAX_SOURCES = 20;
export const SOURCES_NOTICE = "These are the creator's own references. Fresh has not checked that they support the Short, or that the links still work.";

export function parseSourceTime(text: string): { ok: true; seconds: number | null } | { ok: false } {
  const trimmed = String(text ?? "").trim();
  if (!trimmed) return { ok: true, seconds: null };
  const match = /^(\d{1,2}(?::\d{1,2}){0,2})$/.exec(trimmed);
  if (!match) return { ok: false };
  const parts = match[1].split(":").map(Number);
  if (parts.length > 1 && parts.slice(1).some((p) => p > 59)) return { ok: false };
  return { ok: true, seconds: parts.reduce((total, p) => total * 60 + p, 0) };
}

export type SourceInput = { title: string; url: string; atSeconds: number | null };

/** Checks what a creator typed. Only https links are accepted, and the link must not carry a login. */
export function validateSourceInput(title: string, url: string, time: string): { ok: true; value: SourceInput } | { ok: false; error: string } {
  const cleanTitle = String(title ?? "").replace(/\s+/g, " ").trim();
  if (!cleanTitle) return { ok: false, error: "Give the source a title." };
  if (cleanTitle.length > 120) return { ok: false, error: "Keep the title under 120 characters." };
  let parsed: URL;
  try { parsed = new URL(String(url ?? "").trim()); } catch { return { ok: false, error: "That link is not a web address." }; }
  if (parsed.protocol !== "https:") return { ok: false, error: "Sources must be https links." };
  if (parsed.username || parsed.password) return { ok: false, error: "Remove the username or password from that link." };
  if (parsed.href.length > 2000) return { ok: false, error: "That link is too long." };
  const when = parseSourceTime(time);
  if (!when.ok) return { ok: false, error: "Write the time like 1:05, or leave it empty." };
  return { ok: true, value: { title: cleanTitle, url: parsed.href, atSeconds: when.seconds } };
}

export function sourceHost(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

export function sourceTimeLabel(source: Pick<ShortSource, "atSeconds">): string | null {
  return source.atSeconds === null ? null : `at ${formatMomentTime(source.atSeconds)}`;
}

/** Whole-Short sources first, then timed ones in order. */
export function orderSources(sources: ShortSource[]): ShortSource[] {
  return [...sources].sort((a, b) => (a.atSeconds ?? -1) - (b.atSeconds ?? -1) || a.createdAt.localeCompare(b.createdAt));
}

export function fromRow(row: Record<string, unknown>): ShortSource | null {
  if (typeof row.id !== "string" || typeof row.short_id !== "string" || typeof row.url !== "string" || typeof row.title !== "string") return null;
  if (!/^https:\/\//i.test(row.url)) return null;
  const at = row.at_seconds === null || row.at_seconds === undefined ? null : Number(row.at_seconds);
  return { id: row.id, shortId: row.short_id, authorId: String(row.author_id ?? ""), url: row.url, title: row.title, atSeconds: at !== null && Number.isFinite(at) ? at : null, createdAt: String(row.created_at ?? "") };
}
