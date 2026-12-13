/**
 * Deterministic, evidence-bounded runtime diagnostic formatter.
 * It reports only fields supplied by the live status handler and labels
 * unexposed or unverified capabilities instead of guessing.
 */
type RecordValue = Record<string, unknown>;
const record = (value: unknown): RecordValue => value && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : {};
const text = (value: unknown, fallback = "not exposed") => typeof value === "string" && value.trim() ? value.trim() : fallback;
const yesNo = (value: unknown) => value === true ? "yes" : value === false ? "no" : "not exposed";
const list = (value: unknown) => Array.isArray(value) ? value.map(record) : [];

export function isFreshRuntimeDiagnosticRequest(input: string): boolean {
  const creativeArtifactRequest = /\b(?:create|draw|render|generate|make|design)\b[\s\S]{0,80}\b(?:[1-9]\s*d|image|picture|photo|illustration|logo|poster|artwork|portrait|wallpaper|icon|visual|drawing|graphic|mesh|sculpt|dashboard)\b/i;
  if (creativeArtifactRequest.test(input)) return false;
  const diagnosticIntent = /\b(?:self[-\s]?diagnostic|(?:runtime|system|capability|technical|environment)\s+(?:self[-\s]?)?diagnostic|diagnostic(?:s)?)\b/i.test(input);
  const asksForDiagnostic = /\b(?:perform|run|inspect|audit|report|list|show|check|explain|describe|tell me|create|generate|make|produce)\b/i.test(input);
  return diagnosticIntent && asksForDiagnostic;
}

export function formatFreshRuntimeDiagnostic(snapshot: unknown): string {
  const root = record(snapshot);
  const model = record(root.model);
  const inference = record(root.inference);
  const research = record(root.research);
  const memory = record(root.memory);
  const knowledge = record(root.knowledge);
  const engines = list(root.engineInventory);
  const tools = list(root.tools);
  const powers = list(root.powers);
  const generatedAt = text(root.generatedAt);

  const modelLine = `- ${text(model.id)} — provider: ${text(model.provider)}; role: ${text(model.role)}; weights: ${text(model.weights)}.`;
  const externalKeys = typeof root.outsideProviderKeysPresent === "number" ? root.outsideProviderKeysPresent : null;
  const engineLines = engines.length
    ? engines.map((engine) => `- ${text(engine.name, text(engine.id))}: ${text(engine.state)}; executable: ${yesNo(engine.executable)}. ${text(engine.reason, "")}`).join("\n")
    : "- Engine inventory was not exposed by the status snapshot.";
  const toolLines = tools.length
    ? tools.map((tool) => `- ${text(tool.name, text(tool.id))} (${text(tool.id)}): enabled=${yesNo(tool.enabled)}, handler=${yesNo(tool.handlerRegistered)}, mode=${text(tool.executionMode)}, approval-required=${yesNo(tool.requiresApproval)}, side-effect=${yesNo(tool.sideEffect)}.`).join("\n")
    : "- Registered tool inventory was not exposed by the status snapshot.";
  const powerLines = powers.length
    ? powers.map((power) => `- ${text(power.name)}: enabled=${yesNo(power.enabled)}, wiring=${text(power.wiring)}.`).join("\n")
    : "- No platform capability records were returned, or their state could not be read.";

  const operational = engines.filter((engine) => engine.state === "available").map((engine) => text(engine.name, text(engine.id)));
  const partial = engines.filter((engine) => engine.state === "configured-not-verified" || engine.state === "simulation-only").map((engine) => `${text(engine.name, text(engine.id))} (${text(engine.state)})`);
  const unavailable = engines.filter((engine) => ["configuration-required", "training-required", "evaluation-required", "blocked"].includes(String(engine.state))).map((engine) => `${text(engine.name, text(engine.id))} (${text(engine.state)})`);

  return [
    "## Fresh AI — Evidence-Based Runtime Self-Diagnostic",
    `Snapshot generated: ${generatedAt}. Collector status: ${root.statusUnavailable === true ? "degraded; live status fields are unverified" : "available"}. This is a status/configuration report, not a benchmark or proof of intelligence.`,
    "",
    "### 1. Models currently declared",
    modelLine,
    "- Implementation evidence: FreshUnifiedModelCore.ts, FreshUnifiedModelInference.ts and freshAIStatus.ts.",
    `- Latest recorded training run: ${text(model.latestTrainingRunId)}; status: ${text(model.latestTrainingStatus)}; parameters: ${typeof model.latestTrainingParameters === "number" ? model.latestTrainingParameters.toLocaleString("en-US") : "not exposed"}.`,
    `- External answer provider enabled: ${yesNo(root.externalAnswerProviderEnabled)}; outside-provider key variables present: ${externalKeys === null ? "not exposed" : externalKeys}.`,
    "- Other external model names and providers are not enumerated by this status endpoint; their complete connection state is unverified. No model name is inferred from a key being present.",
    "",
    "### 2. Reasoning and problem-solving",
    "- The gateway implementation contains goal understanding, retrieval, a reasoning kernel, planning, verification, truth-decision orchestration and permission-gated execution.",
    "- Implementation evidence: FreshAIIntelligenceGateway.ts, FreshAIKernel.ts and FreshTruthDecisionOrchestrator.ts.",
    "- This proves those software stages are present in the code path; it does not prove benchmark-level reasoning quality. Private chain-of-thought is not exposed.",
    "",
    "### 3. Registered tools and permissions",
    toolLines,
    "- Platform capability records:",
    powerLines,
    "- Implementation evidence: freshAIStatus.ts, defaultTools.ts, toolRegistry.ts and agentRuntime.ts.",
    "- These are registered declarations, not proof that every tool is usable by this user or request. Per-user grants and all connected third-party app permissions are not enumerated here.",
    "- Side-effect tools require a live handler and explicit action-bound approval; simulation-mode tools are not live payment or social actions.",
    "",
    "### 4. Memory and encrypted vault",
    "- Session context: recent conversation turns are supplied to the gateway; conversation persistence uses the application conversation ledger.",
    "- In-process memory option: FreshMemoryFabric.ts stores records in a process-local Map; it is volatile and not durable across process restarts.",
    `- Persistent API memory path: Supabase client configured=${yesNo(memory.supabaseClientConfigured)}; fresh_ai_memory table readiness=${text(memory.tableReadiness)}. The API adapter scopes reads/writes by user ID and marks retrieved records untrusted.`,
    "- The explicit saved-memory endpoint requires versioned consent. A separate API memory adapter exposes an upsert method without an explicit consent check in that helper; FreshAIKernel currently calls search in its understand path, so active use of that write method is not demonstrated. Audit consent before enabling any such write path.",
    "- Conversation ledger records use fresh-e2ee-v1 pending-seal placeholders for later client-side sealing. A placeholder is not proof that encryption completed.",
    "- Implementation evidence: FreshMemoryFabric.ts, src/server/routes/ai/memory.ts and api/ai/ask.ts.",
    "- Encrypted-vault unlock state, key lifecycle and at-rest E2EE verification are not exposed by this server status response; those properties remain unverified here.",
    "",
    "### 5. Retrieval, research and source verification",
    `- External research endpoint configured: ${yesNo(research.externalEndpointConfigured)}; internal fallback route: ${text(research.internalFallbackRoute)} (declared=${yesNo(research.internalFallbackDeclared)}, health not probed); platform knowledge rows: ${typeof knowledge.platformRows === "number" ? knowledge.platformRows : "not available"}; training examples: ${typeof knowledge.trainingExamples === "number" ? knowledge.trainingExamples : "not available"}.`,
    "- Implementation evidence: api/ai/ask.ts, FreshAIIntelligenceGateway.ts and FreshAnswerGrounding.mjs.",
    "- The request path filters retrieved source URLs to HTTP(S) and records claim/source alignment. Source alignment is not independent proof of factual correctness.",
    "",
    "### 6. Code execution, builds and experiments",
    "- The gateway has planning and tool-execution boundaries, and the registered tools are listed above. This status does not expose a general sandboxed code runner or a Fresh-hosted build/test runner.",
    "- Implementation evidence: FreshAIIntelligenceGateway.ts, toolRegistry.ts and FreshAIEngineFabric.ts.",
    "- GitHub Actions and preview deployments are external engineering services; they must be verified from their own run/deployment records, not inferred from this report.",
    "",
    "### 7. Training, checkpoint and inference",
    `- Weights status: ${text(model.weights)}; checkpoint ID configured: ${yesNo(inference.checkpointRegistered)}; inference endpoint configured: ${yesNo(inference.endpointConfigured)}; inference token configured: ${yesNo(inference.tokenConfigured)}.`,
    `- Recorded checkpoint digest: ${text(model.latestCheckpointSha256)}. A recorded digest and completed training run do not mean the checkpoint is promoted or serving. Latest recorded training status: ${text(model.latestTrainingStatus)}; recorded perplexity: ${typeof model.latestTrainingPerplexity === "number" ? model.latestTrainingPerplexity : "not exposed"}.`,
    "- Engine inventory:",
    engineLines,
    "- Implementation evidence: FreshUnifiedModelCore.ts, FreshUnifiedModelInference.ts and FreshAIEngineFabric.ts.",
    "- The Fresh inference boundary validates checkpoint identity and response identity; actual inference is operational only after a registered checkpoint, configured endpoint and token, and successful live verification.",
    "",
    "### 8. Capability status",
    "- Deterministic procedural dimensional geometry is implemented in FreshNativeDimensionalEngines.ts; it is not trained neural 3D inference.",
    "- Engine state evidence comes from freshAIStatus.ts and FreshAIEngineFabric.ts.",
    `- Operational in the declared engine inventory: ${operational.length ? operational.join(", ") : "none reported as fully available"}.`,
    `- Partially operational or simulation-only: ${partial.length ? partial.join(", ") : "none reported"}.`,
    `- Unavailable, training-required, evaluation-required or blocked: ${unavailable.length ? unavailable.join(", ") : "none reported"}.`,
    "- Unverified: complete external model inventory, per-user third-party tool grants, live end-to-end inference unless separately verified, full memory-vault E2EE behavior, and benchmarked reasoning quality.",
    "",
    "### Five highest-priority engineering weaknesses",
    "1. A single runtime manifest must join model, engine, tool, permission, memory and research state without exposing secrets.",
    "2. Diagnostic and analytical requests need deterministic text-task routing ahead of all creative artifact generators.",
    "3. Fresh Unified needs a verified serving checkpoint and held-out evaluation before trained inference can be called operational.",
    "4. Audit every memory write path for explicit consent, and verify conversation sealing, vault key lifecycle and at-rest cryptography end to end.",
    "5. Retrieval quality and answer correctness need separate, reproducible evaluations with source-level provenance.",
    "",
    "### Prioritized acceptance tests",
    "- The exact eight-part self-diagnostic prompt returns all eight sections as text and never returns a dimensional artifact.",
    "- Every listed model, engine, tool and permission state is derived from a runtime field; absent fields are labelled not exposed/unverified.",
    "- A missing checkpoint or endpoint is reported as unavailable; configured-but-untested services are reported as configured-not-verified.",
    "- Tool inventories show approval and side-effect flags; no simulation tool is described as a live side-effect integration.",
    "- Memory status never claims E2EE unless a cryptographic implementation and an end-to-end vault test are independently verified.",
    "- The report does not expose secrets, bearer tokens, private chain-of-thought or raw environment values.",
  ].join("\n");
}
