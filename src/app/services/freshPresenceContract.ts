export type PresencePriority = "low" | "normal" | "high" | "urgent";
export type PresenceDisplay = "overlay" | "center" | "both";

export type FreshSpatialAnchor =
  | { mode: "viewport"; x: number; y: number; depth?: number }
  | { mode: "head-locked"; offset?: { x: number; y: number; z: number } }
  | { mode: "world-locked"; anchorId: string; position?: { x: number; y: number; z: number }; orientation?: { x: number; y: number; z: number; w: number } }
  | { mode: "object-locked"; objectId: string; offset?: { x: number; y: number; z: number } };

export type PresenceNotificationInput = {
  title: string;
  message?: string;
  type?: "info" | "success" | "warning" | "error";
  route?: string;
  priority?: PresencePriority;
  lifetimeMs?: number;
  display?: PresenceDisplay;
  spatialAnchor?: FreshSpatialAnchor;
};

export type NormalizedPresenceNotification = {
  title: string;
  message?: string;
  type: "info" | "success" | "warning" | "error";
  route?: string;
  priority: PresencePriority;
  lifetimeMs: number;
  display: PresenceDisplay;
  spatialAnchor?: FreshSpatialAnchor;
};

const MAX_TITLE = 120;
const MAX_MESSAGE = 500;
const MIN_LIFETIME_MS = 2500;
const MAX_LIFETIME_MS = 12000;

function cleanText(value: unknown, limit: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = Array.from(value, (character) => {
    const code = character.charCodeAt(0);
    return code <= 0x1f || code === 0x7f ? " " : character;
  }).join("").replace(/\s+/g, " ").trim();
  if (!cleaned) return undefined;
  return Array.from(cleaned).slice(0, limit).join("");
}

function boundedNumber(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return Math.max(min, Math.min(max, value));
}

function vector3(value: unknown): { x: number; y: number; z: number } | undefined {
  if (!value || typeof value !== "object") return undefined;
  const candidate = value as Record<string, unknown>;
  const x = boundedNumber(candidate.x, -1000, 1000);
  const y = boundedNumber(candidate.y, -1000, 1000);
  const z = boundedNumber(candidate.z, -1000, 1000);
  return x === undefined || y === undefined || z === undefined ? undefined : { x, y, z };
}

function normalizeSpatialAnchor(value: unknown): FreshSpatialAnchor | undefined {
  if (!value || typeof value !== "object") return undefined;
  const candidate = value as Record<string, unknown>;

  if (candidate.mode === "viewport") {
    const x = boundedNumber(candidate.x, 0, 1);
    const y = boundedNumber(candidate.y, 0, 1);
    if (x === undefined || y === undefined) return undefined;
    const depth = boundedNumber(candidate.depth, 0.1, 20);
    return { mode: "viewport", x, y, ...(depth === undefined ? {} : { depth }) };
  }

  if (candidate.mode === "head-locked") {
    const offset = vector3(candidate.offset);
    return { mode: "head-locked", ...(offset ? { offset } : {}) };
  }

  if (candidate.mode === "world-locked") {
    const anchorId = cleanText(candidate.anchorId, 160);
    if (!anchorId) return undefined;
    const position = vector3(candidate.position);
    const rawOrientation = candidate.orientation && typeof candidate.orientation === "object"
      ? candidate.orientation as Record<string, unknown>
      : undefined;
    const orientation = rawOrientation
      ? {
          x: boundedNumber(rawOrientation.x, -1, 1),
          y: boundedNumber(rawOrientation.y, -1, 1),
          z: boundedNumber(rawOrientation.z, -1, 1),
          w: boundedNumber(rawOrientation.w, -1, 1),
        }
      : undefined;
    const validOrientation = orientation && Object.values(orientation).every((part) => part !== undefined)
      ? orientation as { x: number; y: number; z: number; w: number }
      : undefined;
    return { mode: "world-locked", anchorId, ...(position ? { position } : {}), ...(validOrientation ? { orientation: validOrientation } : {}) };
  }

  if (candidate.mode === "object-locked") {
    const objectId = cleanText(candidate.objectId, 160);
    if (!objectId) return undefined;
    const offset = vector3(candidate.offset);
    return { mode: "object-locked", objectId, ...(offset ? { offset } : {}) };
  }

  return undefined;
}

/**
 * Normalizes untrusted notification input before it enters the UI event bus.
 * React renders the resulting strings as text; callers must not use HTML injection.
 */
export function normalizePresenceNotification(input: PresenceNotificationInput): NormalizedPresenceNotification | null {
  if (!input || typeof input !== "object") return null;
  const title = cleanText(input.title, MAX_TITLE);
  if (!title) return null;

  const message = cleanText(input.message, MAX_MESSAGE);
  const type = input.type === "success" || input.type === "warning" || input.type === "error" ? input.type : "info";
  const priority: PresencePriority = input.priority === "low" || input.priority === "high" || input.priority === "urgent"
    ? input.priority
    : "normal";
  const display: PresenceDisplay = input.display === "overlay" || input.display === "center" ? input.display : "both";
  const lifetime = boundedNumber(input.lifetimeMs, MIN_LIFETIME_MS, MAX_LIFETIME_MS);
  const routeCandidate = cleanText(input.route, 200);
  const route = routeCandidate && /^[a-zA-Z0-9/_-]+$/.test(routeCandidate) && !routeCandidate.includes("..") && !routeCandidate.startsWith("//")
    ? routeCandidate
    : undefined;
  const spatialAnchor = normalizeSpatialAnchor(input.spatialAnchor);

  return {
    title,
    ...(message ? { message } : {}),
    type,
    ...(route ? { route } : {}),
    priority,
    lifetimeMs: lifetime ?? 6500,
    display,
    ...(spatialAnchor ? { spatialAnchor } : {}),
  };
}

export type FreshPresenceSpatialCapabilities = {
  webXRAvailable: boolean;
  immersiveAR: boolean;
  immersiveVR: boolean;
  worldAnchors: "not-probed";
};

type XRSystemLike = {
  isSessionSupported?: (mode: "immersive-ar" | "immersive-vr") => Promise<boolean>;
};

export async function detectFreshPresenceSpatialCapabilities(
  runtime?: { xr?: XRSystemLike } | null,
): Promise<FreshPresenceSpatialCapabilities> {
  const xr = runtime?.xr;
  if (typeof xr?.isSessionSupported !== "function") {
    return { webXRAvailable: false, immersiveAR: false, immersiveVR: false, worldAnchors: "not-probed" };
  }

  const [immersiveAR, immersiveVR] = await Promise.all([
    xr.isSessionSupported("immersive-ar").catch(() => false),
    xr.isSessionSupported("immersive-vr").catch(() => false),
  ]);
  return { webXRAvailable: true, immersiveAR, immersiveVR, worldAnchors: "not-probed" };
}

/** Describes the honest 2D fallback; this release does not create or persist XR anchors. */
export function describeSpatialFallback(
  anchor: FreshSpatialAnchor,
  capabilities: FreshPresenceSpatialCapabilities,
): string {
  if (anchor.mode === "viewport") return "Viewport position · 2D overlay";
  if (anchor.mode === "head-locked") {
    return capabilities.immersiveAR ? "Head-relative intent · AR renderer not active" : "Head-relative intent · 2D fallback";
  }
  if (anchor.mode === "world-locked") {
    return capabilities.immersiveAR ? "World anchor requested · AR renderer not active" : "World anchor requested · 2D fallback";
  }
  return capabilities.immersiveAR ? "Object anchor requested · AR renderer not active" : "Object anchor requested · 2D fallback";
}
