/** Small helpers for Shorts gestures. Kept free of React so they can be tested on their own. */

/** A short buzz on phones that support it. Does nothing on desktop, and nothing when the viewer prefers reduced motion. */
export function haptic(ms = 10): void {
  try {
    if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    navigator.vibrate(ms);
  } catch { /* vibration is optional */ }
}

/** Holding the right third of the video plays it at double speed while held. */
export const HOLD_SPEED_ZONE = 2 / 3;
export const HOLD_SPEED_RATE = 2;
export function isHoldSpeedZone(pointerX: number, left: number, width: number): boolean {
  if (!(width > 0)) return false;
  return (pointerX - left) / width >= HOLD_SPEED_ZONE;
}

export const AUTO_ADVANCE_KEY = "fresh-flow-auto-advance";
export function readAutoAdvance(storage: Pick<Storage, "getItem"> | null): boolean {
  try { return storage?.getItem(AUTO_ADVANCE_KEY) === "on"; } catch { return false; }
}

/** Share of the bar (0 to 1) that a pointer position corresponds to. */
export function seekRatio(pointerX: number, left: number, width: number): number {
  if (!(width > 0)) return 0;
  return Math.min(1, Math.max(0, (pointerX - left) / width));
}
