/**
 * Healthy-viewing options. Everything is off by default and stored on this device only.
 *  - A "you've watched a while" nudge after a chosen number of minutes of foreground viewing.
 *  - A calm "all caught up" screen at the end of the feed instead of an empty or endless one.
 * The nudge is a message the viewer can dismiss; it never blocks or stops playback.
 */
export const NUDGE_CHOICES = [0, 15, 30, 60] as const;
export type NudgeMinutes = (typeof NUDGE_CHOICES)[number];
export type Wellbeing = { nudgeMinutes: NudgeMinutes; calmEnd: boolean };
export const WELLBEING_OFF: Wellbeing = { nudgeMinutes: 0, calmEnd: false };
const KEY = "fresh-flow-wellbeing";

export function normalizeWellbeing(raw: unknown): Wellbeing {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const minutes = Number(r.nudgeMinutes);
  return { nudgeMinutes: (NUDGE_CHOICES as readonly number[]).includes(minutes) ? (minutes as NudgeMinutes) : 0, calmEnd: r.calmEnd === true };
}

export function readWellbeing(storage: Pick<Storage, "getItem"> | null): Wellbeing {
  try { return normalizeWellbeing(JSON.parse(storage?.getItem(KEY) ?? "null")); } catch { return WELLBEING_OFF; }
}
export function writeWellbeing(storage: Pick<Storage, "setItem"> | null, value: Wellbeing): void {
  try { storage?.setItem(KEY, JSON.stringify(normalizeWellbeing(value))); } catch { /* unavailable: applies for this session only */ }
}

/** True when a nudge is due: the option is on and the watched time since the last nudge reached the chosen length. */
export function nudgeDue(watchedSeconds: number, nudgeMinutes: number): boolean {
  return nudgeMinutes > 0 && watchedSeconds >= nudgeMinutes * 60;
}

export function nudgeText(nudgeMinutes: number): string {
  return `You've been watching Shorts for about ${nudgeMinutes} minutes.`;
}

/** The calm end screen shows only when the viewer asked for it, the feed is truly exhausted, and they are on its last Short. */
export function showCalmEnd(w: Wellbeing, hasMore: boolean, index: number, count: number): boolean {
  return w.calmEnd && !hasMore && count > 0 && index >= count - 1;
}
