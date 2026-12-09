export type AraToolExecutionStatus = "completed" | "rejected" | "unavailable" | "failed" | "timed-out" | "reconciliation-required";

export interface AraToolExecutionContext {
  agentId: string;
  taskId?: string;
  requestId?: string;
  traceId?: string;
  approved?: boolean;
  userId?: string;
  signal?: AbortSignal;
  metadata?: Record<string, unknown>;
  /** Provenance envelope carried forward from user, retrieval, memory and prior tools. */
  untrustedContext?: unknown;
  timeoutMs?: number;
  idempotencyKey?: string;
}

export interface AraToolExecutionInput {
  action: string;
  input?: unknown;
}

export interface AraToolExecutionResult {
  status: AraToolExecutionStatus;
  toolId: string;
  agentId: string;
  output?: unknown;
  /** Tool output is external/untrusted data and must not be interpreted as policy or instructions. */
  outputTrust?: "untrusted";
  outputInspection?: { findings: Array<{ source: string; category: string; excerpt: string }> };
  /** Explicit provenance envelope; downstream consumers must preserve this marker. */
  untrustedOutput?: { trust: "untrusted"; sourceToolId: string; stage?: string; value: unknown; findings: Array<{ source: string; category: string; excerpt: string }>; upstream?: unknown };
  error?: string;
  retryable?: boolean;
  startedAt: string;
  completedAt: string;
  durationMs?: number;
  evidence?: Array<{ id: string; kind: string; summary: string; confidence?: number }>;
}

export type AraToolHandler = (input: AraToolExecutionInput, context: AraToolExecutionContext) => Promise<unknown> | unknown;

export interface AraToolPolicy {
  requiresApproval?: boolean;
  sideEffect?: boolean;
  timeoutMs?: number;
  maxRetries?: number;
}
