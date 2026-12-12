import { reasonAcrossDimensions } from "../fresh-ai/dimensionalIntelligence.js";
import { toolRegistry } from "./toolRegistry.js";
import type { AraToolExecutionContext, AraToolExecutionInput } from "./toolExecution.js";

const reasoningExecution = async (input: AraToolExecutionInput, context: AraToolExecutionContext) => {
  const query = typeof input.input === "string" ? input.input : typeof input.input === "object" && input.input !== null && "query" in input.input ? String((input.input as { query: unknown }).query) : input.action;
  return { execution: "fresh-dimensional-reasoning", agentId: context.agentId, query, dimensions: reasonAcrossDimensions(query), completedAt: new Date().toISOString() };
};

const searchExecution = async (input: AraToolExecutionInput, context: AraToolExecutionContext) => {
  if (typeof globalThis.fetch !== "function") throw new Error("Search transport is unavailable in this runtime.");
  const query = typeof input.input === "string" ? input.input : typeof input.input === "object" && input.input !== null && "query" in input.input ? String((input.input as { query: unknown }).query) : input.action;
  const origin = typeof context.metadata?.origin === "string" ? context.metadata.origin : undefined;
  if (!origin) throw new Error("Research transport requires an absolute request origin.");
  const response = await globalThis.fetch(new URL("/api/research/search", origin), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, mode: "deep" }), signal: context.signal });
  if (!response.ok) throw new Error(`Research transport returned ${response.status}.`);
  return { execution: "fresh-research", query, result: await response.json(), completedAt: new Date().toISOString() };
};

const analysisExecution = async (input: AraToolExecutionInput, context: AraToolExecutionContext) => ({ execution: "fresh-analysis", agentId: context.agentId, action: input.action, input: input.input ?? null, analysis: "Analysis capability executed through the ARA6 reasoning fabric.", completedAt: new Date().toISOString() });

toolRegistry.register({ id: "fresh-ai", name: "Fresh AI", category: "ai", description: "Fresh Intelligence reasoning boundary", version: "3.0.0", enabled: true, inputPolicy: { allowedInputKeys: ["query"], allowStringInput: true, maxBytes: 8192 }, handler: reasoningExecution });
toolRegistry.register({ id: "reasoning", name: "Dimensional Reasoning", category: "reasoning", description: "Operational 1D-11D computational reasoning lenses", version: "3.0.0", enabled: true, inputPolicy: { allowedInputKeys: ["query"], allowStringInput: true, maxBytes: 8192 }, handler: reasoningExecution });
toolRegistry.register({ id: "wallet", name: "Wallet", category: "finance", executionMode: "simulation", description: "Digital wallet operations", version: "3.0.0", enabled: true, policy: { requiresApproval: true, sideEffect: true }, inputPolicy: { allowedInputKeys: [], allowStringInput: false, maxBytes: 1024 }, handler: analysisExecution });
toolRegistry.register({ id: "feed", name: "Feed", category: "social", executionMode: "simulation", description: "Fresh social feed operations", version: "3.0.0", enabled: true, policy: { requiresApproval: true, sideEffect: true }, inputPolicy: { allowedInputKeys: [], allowStringInput: false, maxBytes: 1024 }, handler: analysisExecution });
toolRegistry.register({ id: "security", name: "Fresh Shield", category: "security", description: "Platform security analysis operations", version: "3.0.0", enabled: true, inputPolicy: { allowedInputKeys: ["query"], allowStringInput: true, maxBytes: 8192 }, handler: analysisExecution });
toolRegistry.register({ id: "search", name: "Universal Search", category: "search", description: "Fresh research and evidence synthesis transport", version: "3.0.0", enabled: true, inputPolicy: { allowedInputKeys: ["query"], allowStringInput: true, maxBytes: 8192 }, handler: searchExecution });
