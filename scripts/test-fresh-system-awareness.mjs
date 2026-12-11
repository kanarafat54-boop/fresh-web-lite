import assert from "node:assert/strict";
import {
  classifyFreshTemporalIntent,
  createFreshSystemAwareness,
  formatFreshSystemAwareness,
  resolveFreshSystemTimeAnswer,
} from "../src/core/fresh-ai/FreshSystemAwareness.ts";

assert.equal(classifyFreshTemporalIntent("What is happening today?"), "current");
assert.equal(classifyFreshTemporalIntent("What happened yesterday?"), "historical");
assert.equal(classifyFreshTemporalIntent("What happens tomorrow?"), "relative");
assert.equal(classifyFreshTemporalIntent("What time did the previous match start?"), "historical");
assert.equal(classifyFreshTemporalIntent("What time will the next match start?"), "relative");
assert.equal(classifyFreshTemporalIntent("What time is it right now?"), "current");
assert.equal(classifyFreshTemporalIntent("Explain photosynthesis"), "unspecified");
// These lexical smoke strings only check that unsupported inputs are not misclassified; they are not language-quality tests.\nassert.equal(classifyFreshTemporalIntent("Leo"), "unspecified", "unsupported Swahili input must not be falsely classified as an English current-time request");
assert.equal(classifyFreshTemporalIntent("Leero"), "unspecified", "unsupported Luganda input must not be falsely classified as an English current-time request");


const now = new Date("2026-12-01T07:30:00.000Z");
const turns = [
  { role: "user", content: "Hello", createdAt: "2026-12-01T07:00:00.000Z" },
  { role: "assistant", content: "Hi", createdAt: "2026-12-01T07:01:00.000Z" },
];
const kampala = createFreshSystemAwareness("What time is it today?", turns, { now, timeZone: "Africa/Kampala" });
assert.equal(kampala.generatedAtUtc, "2026-12-01T07:30:00.000Z");
assert.equal(kampala.timeZone, "Africa/Kampala");
assert.equal(kampala.timeZoneSource, "request");
assert.equal(kampala.localDate, "2026-12-01");
assert.equal(kampala.temporalIntent, "current");
assert.equal(kampala.session.conversationTurnCount, 2);
assert.equal(kampala.session.latestTurnRole, "assistant");
assert.match(formatFreshSystemAwareness(kampala), /Africa\/Kampala/);

const fallback = createFreshSystemAwareness("Tell me a story", [], { now, timeZone: "not/a-real-zone" });
assert.equal(fallback.timeZone, "UTC");
assert.equal(fallback.timeZoneSource, "utc-default");
assert.equal(fallback.localDateTime, null);
assert.match(formatFreshSystemAwareness(fallback), /Local date\/time unavailable/);

assert.equal(resolveFreshSystemTimeAnswer("What is the time", kampala), "The current local time is 10:30:00 on 2026-12-01 (Africa/Kampala).");
assert.equal(resolveFreshSystemTimeAnswer("What is today's date?", kampala), "Today's date is 2026-12-01 (Africa/Kampala).");
assert.equal(resolveFreshSystemTimeAnswer("What is the time?", fallback), null);

console.log("Fresh AI system-awareness tests passed.");
