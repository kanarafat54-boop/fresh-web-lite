import type { AraToolExecutionContext, AraToolExecutionResult } from "../toolExecution.js";

export interface AraAgent {
  id: string;
  name: string;
  description: string;
  ecosystem: string;
  status: "idle" | "working";
  version: string;
  role?: string;
  active?: boolean;
  capabilities?: readonly string[];
  tools?: readonly string[];
}

export interface AgentTask {
  action: string;
  toolId?: string;
  input?: unknown;
  taskId?: string;
  requestId?: string;
  approved?: boolean;
  /** Set by trusted orchestration when task input derives from a tool/retrieval output. */
  untrustedInput?: boolean;
  /** Set only by trusted approval UI after showing the exact untrusted input to the user. */
  untrustedInputReviewed?: boolean;
  metadata?: Record<string, unknown>;
}

export interface AgentExecutionResult {
  accepted: boolean;
  result?: AraToolExecutionResult;
  error?: string;
}

export type AgentExecutionContext = AraToolExecutionContext;
