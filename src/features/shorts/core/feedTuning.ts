/**
 * Viewer-tuned feed. Three sliders the viewer sets themselves; each is an integer step from -2 (much less) to +2
 * (much more). The result is a small, bounded score adjustment layered on top of personal ranking, so tuning
 * steers the feed without ever hiding content outright. Stored on this device only.
 */
import type { Short } from "../types/short";

export type FeedTuning = { learn: number; viral: number; following: number };
export const NEUTRAL_TUNING: FeedTuning = { learn: 0, viral: 0, following: 0 };
export const TUNING_STEP = 0.35;
export const TUNING_KEYS = ["learn", "viral", "following"] as const;

const LEARN_WORDS = /\b(learn|learning|tutorial|howto|how to|explained|explainer|lesson|guide|tips?|study|science|history|facts?|education|teach|beginner|course|diy)\b|#(learn|tutorial|howto|education|science|explained|diy)/i;

export function clampStep(value: unknown): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.max(-2, Math.min(2, n)) : 0;
}

export function normalizeTuning(raw: unknown): FeedTuning {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { learn: clampStep(r.learn), viral: clampStep(r.viral), following: clampStep(r.following) };
}

export function isTuned(t: FeedTuning): boolean {
  return t.learn !== 0 || t.viral !== 0 || t.following !== 0;
}

export function isLearnShort(short: Pick<Short, "caption" | "soundName">): boolean {
  return LEARN_WORDS.test(`${short.caption ?? ""} ${short.soundName ?? ""}`);
}

/** Viral means already widely pushed: flagged hot, or a large audience that engages unusually often. */
export function isViralShort(short: Pick<Short, "isHot" | "viewCount" | "likeCount" | "repostCount">): boolean {
  if (short.isHot) return true;
  return short.viewCount >= 1000 && (short.likeCount + short.repostCount * 3) / Math.max(1, short.viewCount) >= 0.15;
}

/** Score delta for one Short. Zero when the viewer has not tuned anything. */
export function tuningDelta(short: Short, t: FeedTuning): number {
  let d = 0;
  if (t.learn !== 0) d += t.learn * TUNING_STEP * (isLearnShort(short) ? 1 : 0);
  if (t.viral !== 0) d += t.viral * TUNING_STEP * (isViralShort(short) ? 1 : 0);
  if (t.following !== 0) d += t.following * TUNING_STEP * (short.isFollowingAuthor ? 1 : 0);
  return d;
}

const KEY = (userId: string) => `fresh-shorts-tuning:${userId}`;
export function loadTuning(userId: string, storage: Pick<Storage, "getItem"> | null = typeof localStorage === "undefined" ? null : localStorage): FeedTuning {
  try { return normalizeTuning(JSON.parse(storage?.getItem(KEY(userId)) ?? "null")); } catch { return NEUTRAL_TUNING; }
}
export function saveTuning(userId: string, t: FeedTuning, storage: Pick<Storage, "setItem"> | null = typeof localStorage === "undefined" ? null : localStorage): void {
  try { storage?.setItem(KEY(userId), JSON.stringify(normalizeTuning(t))); } catch { /* storage unavailable: tuning stays for this session only */ }
}
