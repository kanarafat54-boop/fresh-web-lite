import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isSafeSpatialPlacement, resolveSpatialRenderMode } from "../src/app/services/freshPresenceSpatialRuntime.ts";

assert.equal(resolveSpatialRenderMode({ mode: "viewport", x: 0.5, y: 0.5 }, false), "viewer");
assert.equal(resolveSpatialRenderMode({ mode: "head-locked" }, false), "viewer");
assert.equal(resolveSpatialRenderMode({ mode: "world-locked", anchorId: "room-1" }, true), "world");
assert.equal(resolveSpatialRenderMode({ mode: "world-locked", anchorId: "room-1" }, false), "fallback");
assert.equal(resolveSpatialRenderMode({ mode: "object-locked", objectId: "desk-1" }, true), "fallback");
assert.equal(isSafeSpatialPlacement({ mode: "world-locked", anchorId: "near", position: { x: 20, y: 0, z: -2 } }), true);
assert.equal(isSafeSpatialPlacement({ mode: "world-locked", anchorId: "far", position: { x: 200, y: 0, z: -2 } }), false);
assert.equal(isSafeSpatialPlacement({ mode: "head-locked", offset: { x: 0, y: 0, z: -100 } }), false);
assert.equal(isSafeSpatialPlacement({ mode: "viewport", x: 0.5, y: 0.5, depth: 20 }), false);
assert.equal(isSafeSpatialPlacement({ mode: "viewport", x: 0.5, y: 0.5, depth: -1 }), false);
assert.equal(isSafeSpatialPlacement({ mode: "viewport", x: 1.5, y: 0.5 }), false);
assert.equal(isSafeSpatialPlacement({ mode: "object-locked", objectId: "desk-1" }), false);

const runtime = readFileSync(new URL("../src/app/services/freshPresenceSpatialRuntime.ts", import.meta.url), "utf8");
assert.match(runtime, /requestSession\("immersive-ar"/);
assert.match(runtime, /requiredFeatures: \["local"\]/);
assert.match(runtime, /optionalFeatures: \["anchors"\]/);
assert.match(runtime, /makeXRCompatible/);
assert.match(runtime, /XRWebGLLayer/);
assert.match(runtime, /frame\.createAnchor/);
assert.match(runtime, /frame\.getPose/);
assert.match(runtime, /if \(!ended\) fallback\("The device could not establish a world anchor/);
assert.match(runtime, /AR frame loop stopped unexpectedly/);
assert.match(runtime, /session\.requestAnimationFrame/);
assert.match(runtime, /anchor\?\.delete\(\)/);
assert.match(runtime, /session\.end\(\)/);
assert.match(runtime, /2D notification remains available/);
assert.doesNotMatch(runtime, /getUserMedia|geolocation|deviceorientation|devicemotion|permissions\.query|console\.(log|debug|info)/);

const overlay = readFileSync(new URL("../src/app/components/FreshPresenceOverlay.tsx", import.meta.url), "utf8");
assert.match(overlay, /startFreshPresenceSpatialSession/);
assert.match(overlay, /View in AR/);
assert.match(overlay, /End AR/);

console.log("fresh presence spatial runtime contract: ok");
