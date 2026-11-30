import assert from "node:assert/strict";
import fs from "node:fs";
import { LOOK_ZOOM, canLookAround, lookTransform, normalizeImmersive, panFromTilt } from "../src/features/fresh-flow/core/shortsSpatial.ts";

assert.deepEqual(normalizeImmersive({}), { interactionMode: "standard", projection: null });
assert.deepEqual(normalizeImmersive({ interaction_mode: "vr", immersive_metadata: { projection: "360" } }), { interactionMode: "vr", projection: "360" });
assert.deepEqual(normalizeImmersive({ interaction_mode: "evil", immersive_metadata: { projection: "<script>" } }), { interactionMode: "standard", projection: null }, "unknown values are dropped");
assert.equal(canLookAround({ interactionMode: "standard" }), false, "ordinary Shorts never get the option");
assert.equal(canLookAround({}), false);
assert.equal(canLookAround({ interactionMode: "standard", immersiveMetadata: { projection: "360" } }), true);
assert.equal(canLookAround({ interactionMode: "spatial" }), true);
assert.equal(panFromTilt(0), 0); assert.equal(panFromTilt(15), 0.5); assert.equal(panFromTilt(90), 1); assert.equal(panFromTilt(-90), -1);
assert.equal(panFromTilt(null), 0); assert.equal(panFromTilt(NaN), 0);
const edge = Math.abs(parseFloat(/translateX\((-?[\d.]+)%\)/.exec(lookTransform(1))[1]));
assert.ok(Math.abs(edge - ((LOOK_ZOOM - 1) / 2 / LOOK_ZOOM) * 100) < 0.01, "full tilt stops exactly at the video edge");
assert.match(lookTransform(0), /^scale\(1\.7\) translateX\(-?0\.00%\)$/);
const loader = fs.readFileSync("src/features/fresh-flow/core/loadFreshFlowShorts.ts", "utf8");
assert.match(loader, /interaction_mode, immersive_metadata/, "loader reads the immersive columns");
console.log("Shorts spatial look-around tests passed.");
