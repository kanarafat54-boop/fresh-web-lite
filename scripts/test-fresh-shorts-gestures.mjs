import assert from "node:assert/strict";
import fs from "node:fs";
import { haptic, isHoldSpeedZone, readAutoAdvance, seekRatio, AUTO_ADVANCE_KEY } from "../src/features/fresh-flow/core/shortsGestures.ts";

assert.equal(isHoldSpeedZone(300, 0, 360), true, "right third is the 2x zone");
assert.equal(isHoldSpeedZone(100, 0, 360), false, "left side opens More instead");
assert.equal(isHoldSpeedZone(10, 0, 0), false, "zero width is safe");
assert.equal(seekRatio(-20, 0, 300), 0);
assert.equal(seekRatio(450, 0, 300), 1);
assert.equal(seekRatio(150, 0, 300), 0.5);
assert.equal(readAutoAdvance({ getItem: (k) => (k === AUTO_ADVANCE_KEY ? "on" : null) }), true);
assert.equal(readAutoAdvance({ getItem: () => null }), false);
assert.equal(readAutoAdvance(null), false);
assert.doesNotThrow(() => haptic(10), "haptic is a no-op without vibration support");

const src = fs.readFileSync("src/features/fresh-flow/components/FreshFlowShortsStream.tsx", "utf8");
assert.match(src, /loop=\{!autoAdvance( &&[^}]*)?\}/, "looping is off while auto-advance is on");
assert.match(src, /onEnded=\{\(\) => \{[\s\S]{0,160}else advanceFrom\(index\); \}\}/, "a finished Short still advances to the next one (a playlist next part goes first)");
assert.match(src, /setPointerCapture/, "scrubbing captures the pointer");
assert.match(src, /fresh-flow-corner-mute/, "corner mute button exists");
assert.match(src, /!online && shorts\.length > 0/, "offline banner shows only after Shorts have loaded");
console.log("Shorts gestures tests passed.");
