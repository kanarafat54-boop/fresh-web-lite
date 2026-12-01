/**
 * Look around: tilt the phone to pan across a wide or 360 Short. This pans a zoomed-in frame; it is not a full
 * sphere projection, so a 360 video keeps its flat look. It is offered only for Shorts the creator marked as
 * 360, 180, AR, VR or spatial (columns `interaction_mode` and `immersive_metadata`).
 */
export type Immersive = { interactionMode: "standard" | "ar" | "vr" | "spatial"; projection: "flat" | "360" | "180" | "spatial" | null };

export function normalizeImmersive(row: { interaction_mode?: unknown; immersive_metadata?: unknown }): Immersive {
  const mode = row.interaction_mode;
  const meta = (row.immersive_metadata && typeof row.immersive_metadata === "object" ? row.immersive_metadata : {}) as Record<string, unknown>;
  const projection = meta.projection;
  return {
    interactionMode: mode === "ar" || mode === "vr" || mode === "spatial" ? mode : "standard",
    projection: projection === "flat" || projection === "360" || projection === "180" || projection === "spatial" ? projection : null,
  };
}

export function canLookAround(short: { interactionMode?: string; immersiveMetadata?: { projection?: string } }): boolean {
  const p = short.immersiveMetadata?.projection;
  return p === "360" || p === "180" || p === "spatial" || (short.interactionMode !== undefined && short.interactionMode !== "standard");
}

export const LOOK_ZOOM = 1.7;
/** Pan in -1..1 from the phone's left-right tilt (gamma, degrees). About 30 degrees of tilt reaches the edge. */
export function panFromTilt(gamma: number | null | undefined, range = 30): number {
  if (typeof gamma !== "number" || !Number.isFinite(gamma)) return 0;
  return Math.max(-1, Math.min(1, gamma / range));
}
/** CSS transform for a zoomed frame panned by `pan` (-1..1). The pan never reveals past the video edge. */
export function lookTransform(pan: number): string {
  const maxShiftPercent = ((LOOK_ZOOM - 1) / 2 / LOOK_ZOOM) * 100;
  return `scale(${LOOK_ZOOM}) translateX(${(-pan * maxShiftPercent).toFixed(2)}%)`;
}
