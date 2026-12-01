/**
 * Creator-side chapters and spatial marking. Pure helpers: parsing what a creator types, and mapping the
 * "kind of video" choice onto the database columns.
 */
import { formatMomentTime, normalizeChapters, type Chapter } from "./shortsMoments";

export const MAX_CHAPTERS = 50;

/** "0:49 Intro", "1:05:30 Finale" or "49 Intro", one per line. Returns the chapters and any lines that could not be read. */
export function parseChapterLines(text: string, duration: number): { chapters: Chapter[]; rejected: string[] } {
  const parsed: Array<{ line: string; chapter: Chapter }> = [];
  const rejected: string[] = [];
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = /^(\d{1,2}(?::\d{1,2}){0,2})\s+(.+)$/.exec(trimmed);
    if (!match) { rejected.push(trimmed); continue; }
    const parts = match[1].split(":").map(Number);
    if (parts.length > 1 && parts.slice(1).some((p) => p > 59)) { rejected.push(trimmed); continue; }
    parsed.push({ line: trimmed, chapter: { time: parts.reduce((total, p) => total * 60 + p, 0), label: match[2] } });
  }
  const chapters = normalizeChapters(parsed.map((p) => p.chapter), duration).slice(0, MAX_CHAPTERS);
  // A line that parsed but was dropped (after the video ends, or past the limit) is reported, not silently lost.
  for (const { line, chapter } of parsed) if (!chapters.some((c) => c.time === chapter.time && c.label === chapter.label.trim().slice(0, 80))) rejected.push(line);
  return { chapters, rejected };
}

export function formatChapterLines(chapters: Chapter[]): string {
  return chapters.map((c) => `${formatMomentTime(c.time)} ${c.label}`).join("\n");
}

export type VideoKind = "standard" | "360" | "180" | "spatial";
export const VIDEO_KINDS: readonly { id: VideoKind; label: string; hint: string }[] = [
  { id: "standard", label: "Standard", hint: "An ordinary video." },
  { id: "360", label: "360°", hint: "Shot all the way around. Viewers can tilt to look around." },
  { id: "180", label: "180°", hint: "Wide, front-facing. Viewers can tilt to look around." },
  { id: "spatial", label: "Spatial", hint: "Made for AR or VR. Viewers can tilt to look around." },
];

/** Database values for a chosen kind. Existing immersive metadata keys are kept; only `projection` changes. */
export function spatialColumns(kind: VideoKind, existing: Record<string, unknown> = {}): { interaction_mode: string; immersive_metadata: Record<string, unknown> } {
  const { projection: _old, ...rest } = existing;
  return kind === "standard"
    ? { interaction_mode: "standard", immersive_metadata: rest }
    : { interaction_mode: "spatial", immersive_metadata: { ...rest, projection: kind } };
}

export function kindFromColumns(mode: unknown, meta: unknown): VideoKind {
  const projection = meta && typeof meta === "object" ? (meta as Record<string, unknown>).projection : null;
  if (projection === "360" || projection === "180" || projection === "spatial") return projection;
  return mode === "standard" || mode === undefined || mode === null ? "standard" : "spatial";
}
