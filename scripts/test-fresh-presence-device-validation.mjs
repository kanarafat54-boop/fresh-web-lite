import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const component = readFileSync(new URL("../src/app/components/FreshPresenceDeviceValidation.tsx", import.meta.url), "utf8");
const runtime = readFileSync(new URL("../src/app/services/freshPresenceSpatialRuntime.ts", import.meta.url), "utf8");

assert.match(app, /__diagnostics\/fresh-presence/);
assert.match(component, /isSessionSupported\("immersive-ar"\)/);
assert.match(component, /window\.isSecureContext/);
assert.match(component, /XRWebGLLayer/);
assert.match(component, /XRRigidTransform/);
assert.match(component, /makeXRCompatible/);
assert.match(component, /startFreshPresenceSpatialSession/);
assert.match(component, /onClick=\{\(\) => void startTest\("viewer"\)\}/);
assert.match(component, /onClick=\{\(\) => void startTest\("world"\)\}/);
assert.match(component, /onClick=\{\(\) => void stopTest\(\)\}/);
assert.match(component, /noindex,nofollow/);
assert.match(component, /No automatic AR session/);
assert.match(component, /No analytics, telemetry, upload/);
assert.match(component, /navigator\.clipboard\.writeText/);
assert.match(component, /Local session diagnostics/);
assert.match(component, /onDiagnostic:/);
assert.match(component, /diagnostics \}/);
assert.doesNotMatch(component, /getUserMedia|geolocation|deviceorientation|devicemotion|sendBeacon|XMLHttpRequest|WebSocket|localStorage|sessionStorage|console\.(log|debug|info)/);
assert.doesNotMatch(runtime, /getUserMedia|geolocation|deviceorientation|devicemotion/);

console.log("fresh presence device validation harness contract: ok");
