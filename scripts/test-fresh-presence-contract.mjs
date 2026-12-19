import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { normalizePresenceNotification } from "../src/app/services/freshPresenceContract.ts";

const schema = JSON.parse(readFileSync(new URL("../shared/fresh-presence/v1/notification.schema.json", import.meta.url), "utf8"));
const kotlin = readFileSync(new URL("../android/app/src/main/java/com/freshweblite/app/presence/PresenceNotificationV1.kt", import.meta.url), "utf8");
const appGradle = readFileSync(new URL("../android/app/build.gradle", import.meta.url), "utf8");
const rootGradle = readFileSync(new URL("../android/build.gradle", import.meta.url), "utf8");

assert.equal(schema.properties.schemaVersion.const, 1);
assert.deepEqual(schema.properties.type.enum, ["info", "success", "warning", "error"]);
assert.deepEqual(schema.properties.priority.enum, ["low", "normal", "high", "urgent"]);
assert.deepEqual(schema.properties.display.enum, ["overlay", "center", "both"]);
assert.equal(schema.properties.title.maxLength, 120);
assert.equal(schema.properties.message.maxLength, 500);
assert.equal(schema.properties.lifetimeMs.type, "number");
assert.equal(schema.properties.lifetimeMs.minimum, 2500);
assert.equal(schema.properties.lifetimeMs.maximum, 12000);
assert.equal(schema.properties.spatialAnchor.oneOf.length, 4);

const normalized = normalizePresenceNotification({
  title: "  Hello   Fresh  ",
  message: "Presence contract",
  type: "success",
  priority: "high",
  lifetimeMs: 1000,
  display: "center",
  route: "presence/inbox",
  spatialAnchor: { mode: "viewport", x: 0.4, y: 0.6, depth: 2 }
});
assert.ok(normalized);
assert.equal(normalized.title, "Hello Fresh");
assert.equal(normalized.lifetimeMs, 2500);
assert.equal(normalized.spatialAnchor.mode, "viewport");
assert.equal(normalizePresenceNotification({ title: "   " }), null);

assert.match(appGradle, /minSdk\s+28/);
assert.match(rootGradle, /org\.jetbrains\.kotlin\.android.*2\.2\.0/);
for (const token of [
  "PresenceNotificationV1",
  "PresenceSpatialAnchorV1",
  "PresenceVector3V1",
  "PresenceQuaternionV1",
  "schemaVersion: Int = 1"
]) assert.ok(kotlin.includes(token), `Kotlin contract missing ${token}`);

console.log("Fresh Presence v1 schema, TypeScript normalization, Kotlin model and Android API 28 checks passed.");
