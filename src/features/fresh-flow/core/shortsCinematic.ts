/**
 * Cinematic options for Fresh Shorts: ambient glow and depth transitions. Stored on this device.
 * Both switch themselves off for people who prefer reduced motion, and the glow also yields to Data Saver,
 * because sampling video frames costs battery.
 */
export type Cinematic = { glow: boolean; depth: boolean; notes: boolean };
export const CINEMATIC_DEFAULT: Cinematic = { glow: true, depth: true, notes: true };
const KEY = "fresh-flow-cinematic";

export function normalizeCinematic(raw: unknown): Cinematic {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { glow: r.glow !== false, depth: r.depth !== false, notes: r.notes !== false };
}
export function readCinematic(storage: Pick<Storage, "getItem"> | null): Cinematic {
  try { return normalizeCinematic(JSON.parse(storage?.getItem(KEY) ?? "null")); } catch { return CINEMATIC_DEFAULT; }
}
export function writeCinematic(storage: Pick<Storage, "setItem"> | null, value: Cinematic): void {
  try { storage?.setItem(KEY, JSON.stringify(normalizeCinematic(value))); } catch { /* applies for this session only */ }
}

export function glowAllowed(c: Cinematic, reducedMotion: boolean, dataSaver: boolean): boolean {
  return c.glow && !reducedMotion && !dataSaver;
}
export function depthAllowed(c: Cinematic, reducedMotion: boolean): boolean {
  return c.depth && !reducedMotion;
}

/** Average colour of RGBA pixels, ignoring near-black and near-white so the glow keeps a colour. Null when nothing usable. */
export function averageColour(rgba: ArrayLike<number>): { r: number; g: number; b: number } | null {
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const max = Math.max(rgba[i], rgba[i + 1], rgba[i + 2]);
    const min = Math.min(rgba[i], rgba[i + 1], rgba[i + 2]);
    if (max < 24 || min > 235) continue;
    r += rgba[i]; g += rgba[i + 1]; b += rgba[i + 2]; n += 1;
  }
  return n === 0 ? null : { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n) };
}

/** Stable fallback colour from a Short id when frames cannot be read (cross-origin video without CORS). */
export function fallbackColour(id: string): { r: number; g: number; b: number } {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  const hue = (h >>> 0) % 360;
  const f = (n: number) => { const k = (n + hue / 30) % 12; return Math.round(255 * (0.6 - 0.4 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return { r: f(0), g: f(8), b: f(4) };
}

/**
 * Scene notes: a short note when playback enters a chapter. Built only from text the creator supplied (the
 * chapter label), never from the pictures, because Fresh AI cannot watch the video. Returns null when the
 * chapter did not change, so a note shows once per scene.
 */
export function sceneNoteFor(previousLabel: string | null, current: { label: string } | null): string | null {
  if (!current) return null;
  const label = current.label.trim();
  return label && label !== previousLabel ? label : null;
}
