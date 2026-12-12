import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  classifyFreshTemporalIntent,
  createFreshSystemAwareness,
  formatFreshSystemAwareness,
  resolveFreshSystemTimeAnswer,
} from "../src/core/fresh-ai/FreshSystemAwareness.ts";
import { detectFreshNativeDimension } from "../src/core/fresh-ai/FreshNativeDimensionalEngines.ts";
import { formatFreshRuntimeDiagnostic, isFreshRuntimeDiagnosticRequest } from "../src/core/fresh-ai/FreshRuntimeDiagnostic.ts";
import { understandFreshGoal } from "../src/core/fresh-ai/FreshGoalUnderstanding.ts";

assert.equal(classifyFreshTemporalIntent("What is happening today?"), "current");
assert.equal(classifyFreshTemporalIntent("What happened yesterday?"), "historical");
assert.equal(classifyFreshTemporalIntent("What happens tomorrow?"), "relative");
assert.equal(classifyFreshTemporalIntent("What time did the previous match start?"), "historical");
assert.equal(classifyFreshTemporalIntent("What time will the next match start?"), "relative");
assert.equal(classifyFreshTemporalIntent("What time is it right now?"), "current");
assert.equal(classifyFreshTemporalIntent("Explain photosynthesis"), "unspecified");
assert.equal(classifyFreshTemporalIntent("What time zone applies to future scheduling?"), "unspecified");
assert.equal(classifyFreshTemporalIntent("What time did the historical Apollo mission launch?"), "historical");

// Diagnostic language about connected models must remain a text task, not
// accidentally trigger the procedural 3D geometry generator.
const diagnosticPrompt = "List every model currently connected, including model name, provider and role, and produce a complete runtime diagnostic report.";
assert.equal(detectFreshNativeDimension(diagnosticPrompt), undefined);
assert.equal(detectFreshNativeDimension("Create a 3D model of a sphere"), 3);
// These lexical smoke strings only check that unsupported inputs are not misclassified; they are not language-quality tests.
assert.equal(classifyFreshTemporalIntent("Leo"), "unspecified", "unsupported Swahili input must not be falsely classified as an English current-time request");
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

const exactDiagnosticRequest = "Fresh AI, perform a complete, evidence-based self-diagnostic. Inspect your actual runtime, connected models, tools, memory, retrieval, training and inference status.";
assert.equal(isFreshRuntimeDiagnosticRequest(exactDiagnosticRequest), true);
assert.equal(isFreshRuntimeDiagnosticRequest("Create a runtime diagnostic report"), true);
assert.equal(isFreshRuntimeDiagnosticRequest("Create a self-diagnostic report about the connected model"), true, "generic model wording must not suppress a requested diagnostic");
assert.equal(isFreshRuntimeDiagnosticRequest("Create a 3D self-diagnostic dashboard"), false, "creative artifact requests must not be stolen by diagnostic routing");
assert.equal(isFreshRuntimeDiagnosticRequest("Produce a technical diagnostic of your actual running Fresh AI environment."), true, "plain-language technical diagnostic requests must route to the runtime report");
assert.equal(understandFreshGoal("Develop an evidence-driven research roadmap for Fresh AI to investigate capabilities beyond current state-of-the-art AI systems.").intent, "plan", "a requested roadmap is a planning artifact even when it mentions evidence and research");
assert.equal(understandFreshGoal("Design an autonomous engineering agent for Fresh Tech. Include evidence-based completion reporting and regression tests.").intent, "design", "engineering-agent design must not be misrouted into external research");
assert.equal(understandFreshGoal("Critically evaluate your own current capabilities using actual available evidence.").intent, "analyze", "self-evaluation must remain an analysis task");

assert.equal(isFreshRuntimeDiagnosticRequest("Generate an image that says self-diagnostic"), false);
assert.equal(detectFreshNativeDimension(exactDiagnosticRequest), undefined, "self-diagnostic wording must not select a native dimensional artifact");
assert.equal(detectFreshNativeDimension("Create a 3D model of a sphere"), 3, "explicit 3D creation must remain supported");

const diagnostic = formatFreshRuntimeDiagnostic({
  generatedAt: "2026-12-12T11:00:00.000Z",
  outsideProviderKeysPresent: 0,
  externalAnswerProviderEnabled: false,
  model: {
    id: "fresh-unified-1",
    provider: "Fresh-owned, provider-independent inference boundary",
    role: "canonical Fresh Unified multimodal model identity",
    weights: "training-required",
    latestTrainingRunId: "fresh-unified-1-run3",
    latestTrainingStatus: "completed-not-promoted",
    latestTrainingParameters: 49947136,
    latestTrainingPerplexity: 41.96,
    latestCheckpointSha256: "abc123",
  },
  inference: { checkpointRegistered: false, endpointConfigured: false, tokenConfigured: false },
  research: { externalEndpointConfigured: false, internalFallbackRoute: "/api/research/search", internalFallbackDeclared: true },
  memory: { supabaseClientConfigured: true, tableReadiness: "not-probed-by-status" },
  knowledge: { platformRows: 12, trainingExamples: 0 },
  tools: [{ id: "wallet", name: "Wallet", category: "finance", enabled: true, executionMode: "simulation", requiresApproval: true, sideEffect: true, handlerRegistered: true }],
  powers: [{ name: "reasoning", enabled: true, wiring: "implemented" }],
  engineInventory: [{ id: "fresh-unified", name: "Fresh Unified Neural Engine", state: "evaluation-required", executable: false, reason: "No verified serving endpoint." }],
});
for (const heading of [
  "1. Models currently declared",
  "2. Reasoning and problem-solving",
  "3. Registered tools and permissions",
  "4. Memory and encrypted vault",
  "5. Retrieval, research and source verification",
  "6. Code execution, builds and experiments",
  "7. Training, checkpoint and inference",
  "8. Capability status",
  "Five highest-priority engineering weaknesses",
  "Prioritized acceptance tests",
]) assert.ok(diagnostic.includes(heading), "diagnostic report must include " + heading);
assert.match(diagnostic, /fresh-unified-1/);
assert.match(diagnostic, /training-required/);
assert.match(diagnostic, /External research endpoint configured: no; internal fallback route: \/api\/research\/search/);
assert.match(diagnostic, /Fresh Unified Neural Engine.*evaluation-required/);
assert.match(diagnostic, /Wallet.*mode=simulation.*approval-required=yes.*side-effect=yes/);
assert.match(diagnostic, /E2EE verification are not exposed/);
assert.match(diagnostic, /process-local Map/);
assert.match(diagnostic, /upsert method without an explicit consent check/);
assert.match(diagnostic, /pending-seal placeholders/);
assert.doesNotMatch(diagnostic, /at-rest E2EE verified/i, "the diagnostic must not claim unverified encryption");

const secretSentinel = "FRESH_DIAGNOSTIC_TEST_SECRET_9f21";
const scrubbed = formatFreshRuntimeDiagnostic({
  model: { id: "fresh-unified-1", provider: "Fresh", weights: "training-required", apiKey: secretSentinel },
  tools: [{ id: "safe-tool", name: "Safe Tool", enabled: true, handlerRegistered: true, token: secretSentinel }],
  engineInventory: [{ id: "safe-engine", name: "Safe Engine", state: "configuration-required", executable: false, reason: "not configured", apiToken: secretSentinel }],
});
assert.doesNotMatch(scrubbed, new RegExp(secretSentinel), "unlisted credentials and token fields must never be serialized");

const degraded = formatFreshRuntimeDiagnostic({ statusUnavailable: true });
assert.match(degraded, /Collector status: degraded/);
assert.ok(degraded.includes("8. Capability status"), "degraded snapshots must still return the full diagnostic structure");

const askSource = readFileSync("api/ai/ask.ts", "utf8");
const diagnosticRouteIndex = askSource.indexOf("if (!shortsContextCheck && isFreshRuntimeDiagnosticRequest(goal))");
const artifactRouteIndex = askSource.indexOf("const nativeArtifact =");
assert.ok(diagnosticRouteIndex >= 0 && artifactRouteIndex > diagnosticRouteIndex, "diagnostic routing must run before native artifact generation");
assert.ok(askSource.includes("let diagnosticUid: string | null = null"), "diagnostic conversation persistence must use the authenticated user identity");
assert.ok(askSource.includes("Do not discard the diagnostic if the conversation ledger is temporarily unavailable"), "optional persistence failures must not discard the runtime report");
assert.ok(askSource.includes('r.interpretation.intent === "research"'), "only explicit research intent or external factual questions should require external source URLs");
assert.ok(!askSource.includes("r.interpretation.needsEvidence) && sourceEvidence.length === 0"), "incidental evidence wording must not suppress design, planning or analysis answers");

assert.ok(askSource.includes("conversationId = (await conversationLedger(diagnosticUid") && askSource.includes(")) ?? null;"), "optional conversation IDs must be normalized for strict TypeScript");
const clockBranchIndex = askSource.indexOf("if (nativeTimeAnswer) {");
const clockLedgerIndex = askSource.indexOf("await conversationLedger(uid, b.conversationId, route, workspaceContext, model, goal, requestId, [], nativeTimeAnswer)", clockBranchIndex);
assert.ok(clockBranchIndex >= 0 && clockLedgerIndex > clockBranchIndex, "clock answers must be persisted before their early return");
const kernelSource = readFileSync("src/core/fresh-ai/FreshAIKernel.ts", "utf8");
assert.ok(kernelSource.includes("this.memory.search("), "the current kernel should retrieve memory");
assert.equal(kernelSource.includes("this.memory.remember("), false, "the report must not claim the current kernel invokes memory writes");

console.log("Fresh AI system-awareness and runtime-diagnostic tests passed.");
