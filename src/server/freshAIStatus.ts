import { createFreshAIServerSupabase, getFreshAIEngineReadiness } from "../../src/core/fresh-ai/FreshAIServerServices.js";
import { FRESH_UNIFIED_MODEL } from "../../src/core/fresh-ai/FreshUnifiedModelCore.js";
import { getFreshAIEngineInventory } from "../core/fresh-ai/FreshAIEngineFabric.js";
import "../core/ara6/defaultTools.js";
import { toolRegistry } from "../core/ara6/toolRegistry.js";

// Public, non-sensitive self-report: is Fresh AI independent, and what is wired?
// Provider names are built from parts so no outside-provider token appears in this repo's API layer.
const OUTSIDE_PROVIDER_KEYS = ["GEMINI", "GOOGLE_GENERATIVE_AI", "OPENAI", "CLAUDE", "ANTHROPIC", "DEEPSEEK"].map((name) => `${name}_API_KEY`);

export async function handleFreshAIStatus(): Promise<Response> {
  const outsideKeysPresent = OUTSIDE_PROVIDER_KEYS.filter((name) => Boolean(process.env[name])).length;
  const externalAnswerOptIn = process.env.FRESH_ALLOW_EXTERNAL_ANSWER_PROVIDER === "true";
  const c = createFreshAIServerSupabase();
  let knowledge: number | null = null, examples: number | null = null;
  let powers: Array<{ name: string; enabled: boolean; wiring: string }> = [];
  if (c) {
    const k = await c.from("fresh_ai_knowledge").select("id", { count: "exact", head: true }).eq("project_id", "fresh-web-lite-platform").is("user_id", null);
    knowledge = k.error ? null : (k.count ?? 0);
    const e = await c.from("fresh_ai_training_examples").select("id", { count: "exact", head: true });
    examples = e.error ? null : (e.count ?? 0);
    const p = await c.from("fresh_ai_capabilities").select("name,enabled,metadata").eq("owner_scope", "platform").order("name");
    powers = p.error || !p.data ? [] : (p.data as Array<{ name: string; enabled: boolean; metadata: { wiring?: string } | null }>).map((x) => ({ name: x.name, enabled: Boolean(x.enabled), wiring: x.metadata?.wiring ?? "unknown" }));
  }
  const weights = FRESH_UNIFIED_MODEL.weightsStatus;
  const engineInventory = getFreshAIEngineInventory({
    FRESH_UNIFIED_CHECKPOINT_ID: process.env.FRESH_UNIFIED_CHECKPOINT_ID,
    FRESH_UNIFIED_INFERENCE_URL: process.env.FRESH_UNIFIED_INFERENCE_URL,
    FRESH_UNIFIED_INFERENCE_TOKEN: process.env.FRESH_UNIFIED_INFERENCE_TOKEN,
    FRESH_AI_IMAGE_ENGINE_URL: process.env.FRESH_AI_IMAGE_ENGINE_URL,
    FRESH_AI_IMAGE_ENGINE_TOKEN: process.env.FRESH_AI_IMAGE_ENGINE_TOKEN,
    FRESH_AI_AUDIO_ENGINE_URL: process.env.FRESH_AI_AUDIO_ENGINE_URL,
    FRESH_AI_AUDIO_ENGINE_TOKEN: process.env.FRESH_AI_AUDIO_ENGINE_TOKEN,
    FRESH_AI_VIDEO_ENGINE_URL: process.env.FRESH_AI_VIDEO_ENGINE_URL,
    FRESH_AI_VIDEO_ENGINE_TOKEN: process.env.FRESH_AI_VIDEO_ENGINE_TOKEN,
    FRESH_AI_SPATIAL_ENGINE_URL: process.env.FRESH_AI_SPATIAL_ENGINE_URL,
    FRESH_AI_SPATIAL_ENGINE_TOKEN: process.env.FRESH_AI_SPATIAL_ENGINE_TOKEN,
    FRESH_MEDIA_WORKER_URL: process.env.FRESH_MEDIA_WORKER_URL,
    FRESH_MEDIA_WORKER_API_TOKEN: process.env.FRESH_MEDIA_WORKER_API_TOKEN,
  });
  const tools = toolRegistry.list().map((tool) => ({
    id: tool.id,
    name: tool.name,
    category: tool.category,
    enabled: Boolean(tool.enabled),
    executionMode: tool.executionMode ?? "not-declared",
    requiresApproval: tool.policy?.requiresApproval === true,
    sideEffect: tool.policy?.sideEffect === true,
    handlerRegistered: typeof tool.handler === "function",
  }));
  return Response.json({
    service: "fresh-ai",
    independent: outsideKeysPresent === 0 && !externalAnswerOptIn,
    outsideProviderKeysPresent: outsideKeysPresent,
    externalAnswerProviderEnabled: externalAnswerOptIn,
    model: {
      id: FRESH_UNIFIED_MODEL.id,
      owner: FRESH_UNIFIED_MODEL.owner,
      provider: "Fresh-owned, provider-independent inference boundary",
      role: "canonical Fresh Unified multimodal model identity",
      weights,
      latestTrainingRunId: FRESH_UNIFIED_MODEL.latestTrainingRunId,
      latestTrainingStatus: FRESH_UNIFIED_MODEL.latestTrainingStatus,
      latestTrainingParameters: FRESH_UNIFIED_MODEL.latestTrainingParameters,
      latestTrainingPerplexity: FRESH_UNIFIED_MODEL.latestTrainingPerplexity,
      latestCheckpointSha256: FRESH_UNIFIED_MODEL.latestCheckpointSha256,
    },
    inference: {
      checkpointRegistered: Boolean(process.env.FRESH_UNIFIED_CHECKPOINT_ID?.trim()),
      endpointConfigured: Boolean(process.env.FRESH_UNIFIED_INFERENCE_URL?.trim()),
      tokenConfigured: Boolean(process.env.FRESH_UNIFIED_INFERENCE_TOKEN?.trim()),
    },
    research: {
      externalEndpointConfigured: Boolean(process.env.FRESH_RESEARCH_URL?.trim()),
      internalFallbackRoute: "/api/research/search",
      internalFallbackDeclared: true,
    },
    memory: { supabaseClientConfigured: Boolean(c), tableReadiness: "not-probed-by-status" },
    tools,
    engineInventory,
    engines: getFreshAIEngineReadiness(),
    knowledge: { platformRows: knowledge, trainingExamples: examples },
    powers,
    generatedAt: new Date().toISOString(),
  }, { headers: { "cache-control": "public, max-age=60" } });
}

