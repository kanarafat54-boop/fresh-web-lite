import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  describeSpatialFallback,
  detectFreshPresenceSpatialCapabilities,
  normalizePresenceNotification,
} from "../src/app/services/freshPresenceContract.ts";

const normalized = normalizePresenceNotification({
  title: "  Fresh update  ",
  message: "A useful message",
  priority: "high",
  lifetimeMs: 90000,
  route: "fresh-flow-shorts",
  spatialAnchor: { mode: "world-locked", anchorId: "room-anchor-1", position: { x: 1, y: 2, z: 3 } },
});
assert.ok(normalized);
assert.equal(normalized.title, "Fresh update");
assert.equal(normalized.priority, "high");
assert.equal(normalized.lifetimeMs, 12000, "lifetime is bounded");
assert.equal(normalized.route, "fresh-flow-shorts");
assert.equal(normalized.spatialAnchor?.mode, "world-locked");

assert.equal(normalizePresenceNotification({ title: "  \u0000 " }), null, "empty titles are rejected");
assert.equal(normalizePresenceNotification({ title: "Open", route: "javascript:alert(1)" })?.route, undefined, "unsafe routes are dropped");
assert.equal(normalizePresenceNotification({ title: "Open", route: "//example.com" })?.route, undefined, "external protocol-relative routes are dropped");
assert.equal(normalizePresenceNotification({ title: "Notice", display: "center" })?.display, "center");
assert.equal(normalizePresenceNotification({ title: "Notice", message: "x".repeat(900) })?.message?.length, 500, "messages are bounded");
assert.equal(normalizePresenceNotification({ title: "Notice", lifetimeMs: 1 })?.lifetimeMs, 2500, "short lifetimes are bounded");
assert.equal(normalizePresenceNotification({ title: "Notice", spatialAnchor: { mode: "world-locked", anchorId: "" } })?.spatialAnchor, undefined, "invalid spatial anchors are dropped");
assert.equal(normalizePresenceNotification({ title: "<img src=x onerror=alert(1)>" })?.title, "<img src=x onerror=alert(1)>", "text remains text; the React view must not inject HTML");

const unsupported = await detectFreshPresenceSpatialCapabilities(null);
assert.deepEqual(unsupported, {
  webXRAvailable: false,
  immersiveAR: false,
  immersiveVR: false,
  worldAnchors: "not-probed",
});
assert.match(describeSpatialFallback({ mode: "world-locked", anchorId: "anchor-1" }, unsupported), /2D fallback/);

const supported = await detectFreshPresenceSpatialCapabilities({
  xr: {
    isSessionSupported: async (mode) => mode === "immersive-ar",
  },
});
assert.equal(supported.webXRAvailable, true);
assert.equal(supported.immersiveAR, true);
assert.equal(supported.immersiveVR, false);
assert.equal(supported.worldAnchors, "not-probed", "support detection does not claim that anchors are available");
assert.match(describeSpatialFallback({ mode: "world-locked", anchorId: "anchor-1" }, supported), /renderer not active/);

const component = readFileSync(new URL("../src/app/components/FreshPresenceOverlay.tsx", import.meta.url), "utf8");
const shell = readFileSync(new URL("../src/app/AppShell.tsx", import.meta.url), "utf8");
const layoutProvider = readFileSync(new URL("../src/app/contexts/LayoutProvider.tsx", import.meta.url), "utf8");
assert.match(component, /aria-live="polite"/);
assert.match(component, /NotificationService\.subscribe/);
assert.doesNotMatch(component, /dangerouslySetInnerHTML/);
assert.match(shell, /<FreshPresenceOverlay\s*\/>/);
assert.match(layoutProvider, /if \(notification\.display === "overlay"\) return;/, "overlay-only events must not enter notification center history");

console.log("fresh presence contract and integration: ok");
