import type { AraToolHandler, AraToolPolicy, AraToolExecutionContext, AraToolExecutionInput, AraToolExecutionResult } from "./toolExecution.js";
import { inspectFreshToolOutput, validateFreshToolBoundaryInput } from "./freshToolBoundary.mjs";
import { createFreshUntrustedOutputEnvelope } from "./freshTrustPropagation.mjs";
import { verifyAndConsumeFreshActionApproval } from "./freshActionApproval.mjs";

export interface AraTool {
  id: string;
  name: string;
  category: string;
  description: string;
  version: string;
  enabled: boolean;
  /** Only a real provider-backed handler may be marked live; simulations cannot mutate state. */
  executionMode?: "live" | "simulation" | "read-only";
  policy?: AraToolPolicy;
  /** Bounded input contract. Missing policies accept only null/undefined input. */
  inputPolicy?: { allowedInputKeys?: readonly string[]; allowStringInput?: boolean; maxBytes?: number };
  handler?: AraToolHandler;
}

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) return reject(new Error("Execution cancelled."));
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener("abort", () => { clearTimeout(timer); reject(new Error("Execution cancelled.")); }, { once: true });
});

const sha256Hex = async (value: string) => Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))), (byte) => byte.toString(16).padStart(2, "0")).join("");

type ApprovalNonceConsumer = (args: { nonceHash: string; userId: string; toolId: string; action: string; payloadDigest: string; requestId: string; taskId: string; expiresAt: string }) => Promise<boolean>;
type ApprovalReceiptRecord = { nonceHash: string; userId: string; toolId: string; action: string; payloadDigest: string; requestId: string; taskId: string; expiresAt: string; operationIntentId: string; idempotencyKeyHash: string };
type ApprovalReceiptWriter = {
  secret: string;
  consumeNonce: ApprovalNonceConsumer;
  recordAuthorized: (record: ApprovalReceiptRecord) => Promise<boolean>;
  reserveOperationIntent: (record: ApprovalReceiptRecord) => Promise<boolean>;
  resolveOperationIntent: (record: ApprovalReceiptRecord & { result: AraToolExecutionResult }) => Promise<boolean>;
  recordResult: (record: ApprovalReceiptRecord & { result: AraToolExecutionResult }) => Promise<boolean>;
};

class ToolRegistry {
  private tools: AraTool[] = [];
  private completedIdempotency = new Map<string, AraToolExecutionResult>();

  register(tool: AraTool): void { if (!this.get(tool.id)) this.tools.push(tool); }
  unregister(id: string): void { this.tools = this.tools.filter((tool) => tool.id !== id); }
  get(id: string): AraTool | undefined { return this.tools.find((tool) => tool.id === id); }
  getByCategory(category: string): AraTool[] { return this.tools.filter((tool) => tool.category === category); }
  list(): AraTool[] { return this.tools; }

  async execute(toolId: string, input: AraToolExecutionInput, context: AraToolExecutionContext): Promise<AraToolExecutionResult> { return this.run(toolId, input, context, false); }

  async executeWithApproval(
    toolId: string,
    input: AraToolExecutionInput,
    context: AraToolExecutionContext,
    token: Record<string, unknown>,
    approval: ApprovalReceiptWriter,
  ): Promise<AraToolExecutionResult> {
    if (!context.userId || !context.requestId || !context.taskId || !context.idempotencyKey || context.approved !== true) return this.reject(toolId, context, "Authenticated user, request and task IDs plus explicit confirmation are required.");
    const tool = this.get(toolId);
    if (!tool || !tool.enabled || tool.executionMode !== "live" || tool.policy?.sideEffect !== true || tool.policy.requiresApproval !== true || !tool.handler) {
      return this.reject(toolId, context, "This tool is not an eligible live side-effect tool.");
    }
    const inputValidation = validateFreshToolBoundaryInput({ action: input?.action, input: input?.input, policy: tool.inputPolicy });
    if (!inputValidation.valid) return this.reject(toolId, context, "Tool input policy refused execution: " + inputValidation.reason);
    if (!approval || typeof approval.secret !== "string" || typeof approval.consumeNonce !== "function" || typeof approval.recordAuthorized !== "function" || typeof approval.reserveOperationIntent !== "function" || typeof approval.resolveOperationIntent !== "function" || typeof approval.recordResult !== "function") {
      return this.reject(toolId, context, "A server signing secret and durable one-time nonce consumer are required.");
    }
    const verification = await verifyAndConsumeFreshActionApproval({
      secret: approval.secret,
      approval: token,
      expected: { userId: context.userId, toolId, action: input.action, input: input.input ?? null, requestId: context.requestId, taskId: context.taskId },
      consumeNonce: approval.consumeNonce,
    });
    if (!verification.allowed) return this.reject(toolId, context, verification.reason ?? "Action approval refused.");
    const receiptRecord: ApprovalReceiptRecord = {
      nonceHash: verification.nonceHash!,
      userId: context.userId,
      toolId,
      action: input.action,
      payloadDigest: verification.payloadDigest!,
      requestId: context.requestId,
      taskId: context.taskId,
      expiresAt: verification.expiresAt!,
      operationIntentId: globalThis.crypto.randomUUID(),
      idempotencyKeyHash: await sha256Hex(context.idempotencyKey),
    };
    let authorizationRecorded = false;
    try { authorizationRecorded = await approval.recordAuthorized(receiptRecord); } catch { authorizationRecorded = false; }
    if (!authorizationRecorded) return this.reject(toolId, context, "Durable authorization evidence could not be recorded; the side-effect handler was not invoked.");
    let operationReserved = false;
    try { operationReserved = await approval.reserveOperationIntent(receiptRecord); } catch { operationReserved = false; }
    if (!operationReserved) return this.reject(toolId, context, "A matching operation intent already exists or durable reservation failed. The side-effect handler was not invoked; reconcile the existing intent before any new approval.");
    const executed = await this.run(toolId, input, context, true);
    const authorizedEvidence = {
      id: "execution-receipt-authorization-recorded",
      kind: "audit",
      summary: "A durable authorization receipt was appended after exact approval verification and one-time nonce consumption.",
    };
    const result = { ...executed, evidence: [...(executed.evidence ?? []), authorizedEvidence, ...(executed.status === "reconciliation-required" ? [{ id: "provider-reconciliation-required", kind: "safety-warning", summary: "The side-effect outcome is ambiguous. Do not retry or infer failure until the provider is queried using its authoritative reference or idempotency key." }] : [])] };
    let intentResolved = false;
    try { intentResolved = await approval.resolveOperationIntent({ ...receiptRecord, result }); } catch { intentResolved = false; }
    const withIntentEvidence = { ...result, evidence: [...(result.evidence ?? []), ...(intentResolved
      ? [{ id: "operation-intent-resolved", kind: "audit", summary: result.status === "completed" ? "The handler returned successfully; this does not independently prove provider settlement." : "The operation remains blocked pending provider-authoritative reconciliation." }]
      : [{ id: "operation-intent-unresolved", kind: "safety-warning", summary: "Durable operation intent could not be resolved. Its reservation remains blocking; reconcile before retrying." }])] };
    let completionRecorded = false;
    try { completionRecorded = await approval.recordResult({ ...receiptRecord, result: withIntentEvidence }); } catch { completionRecorded = false; }
    if (!completionRecorded) return {
      ...withIntentEvidence,
      evidence: [...(withIntentEvidence.evidence ?? []), {
        id: "execution-receipt-completion-unrecorded",
        kind: "audit-warning",
        summary: "The handler outcome could not be appended to the execution receipt ledger. The authorization event remains recorded; reconcile the provider effect before retrying.",
      }],
    };
    return {
      ...withIntentEvidence,
      evidence: [...(withIntentEvidence.evidence ?? []), {
        id: "execution-receipt-completion-recorded",
        kind: "audit",
        summary: "The handler outcome was appended to the execution receipt ledger.",
      }],
    };
  }

  private reject(toolId: string, context: AraToolExecutionContext, error: string): AraToolExecutionResult {
    const now = new Date().toISOString();
    return { status: "rejected", toolId, agentId: context.agentId, error, retryable: false, startedAt: now, completedAt: now, durationMs: 0 };
  }

  private async run(toolId: string, input: AraToolExecutionInput, context: AraToolExecutionContext, actionApprovalVerified: boolean): Promise<AraToolExecutionResult> {
    const started = Date.now();
    const startedAt = new Date(started).toISOString();
    const tool = this.get(toolId);
    const finish = (result: Omit<AraToolExecutionResult, "startedAt" | "completedAt" | "durationMs">): AraToolExecutionResult => ({ ...result, startedAt, completedAt: new Date().toISOString(), durationMs: Date.now() - started });
    if (!tool || !tool.enabled) return finish({ status: "unavailable", toolId, agentId: context.agentId, error: "Tool is not registered or enabled.", retryable: false });
    // Final gate: ordinary execute() can never authorize a side effect. Only executeWithApproval()
    // can reach this path after server verification and atomic durable nonce consumption.
    if (tool.policy?.sideEffect === true && (tool.executionMode !== "live" || !actionApprovalVerified || tool.policy.requiresApproval !== true)) return finish({ status: "rejected", toolId, agentId: context.agentId, error: "Side-effect execution requires a server-verified, exact-action, one-time approval.", retryable: false });
    const inputValidation = validateFreshToolBoundaryInput({ action: input?.action, input: input?.input, policy: tool.inputPolicy });
    if (!inputValidation.valid) return finish({ status: "rejected", toolId, agentId: context.agentId, error: "Tool input policy refused execution: " + inputValidation.reason, retryable: false });
    if (tool.policy?.requiresApproval && !actionApprovalVerified && !context.approved) return finish({ status: "rejected", toolId, agentId: context.agentId, error: "Tool execution requires explicit approval.", retryable: false });
    if (!tool.handler) return finish({ status: "unavailable", toolId, agentId: context.agentId, error: "Tool is registered but has no execution handler.", retryable: false });
    const key = context.idempotencyKey ? [context.userId ?? "anonymous", toolId, input.action, context.idempotencyKey, JSON.stringify(input.input ?? null)].join(":") : undefined;
    if (key && this.completedIdempotency.has(key)) return this.completedIdempotency.get(key)!;
    const timeoutMs = Math.max(1, context.timeoutMs ?? tool.policy?.timeoutMs ?? 30_000);
    const maxRetries = tool.policy?.sideEffect === true ? 0 : Math.max(0, Math.min(3, tool.policy?.maxRetries ?? 0));
    let lastError: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        const controller = new AbortController();
        const forwardAbort = () => controller.abort();
        context.signal?.addEventListener("abort", forwardAbort, { once: true });
        const timeout = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const output = await Promise.race([
            Promise.resolve(tool.handler(input, { ...context, signal: controller.signal })),
            new Promise<never>((_, reject) => controller.signal.addEventListener("abort", () => reject(new Error("Tool execution timed out or was cancelled.")), { once: true })),
          ]);
          const outputInspection = inspectFreshToolOutput(output);
          const result = finish({ status: "completed", toolId, agentId: context.agentId, output, outputTrust: "untrusted", outputInspection: { findings: outputInspection.findings }, untrustedOutput: createFreshUntrustedOutputEnvelope({ value: output, toolId, findings: outputInspection.findings, upstream: context.untrustedContext as any }), retryable: false });
          if (key) this.completedIdempotency.set(key, result);
          return result;
        } finally { clearTimeout(timeout); context.signal?.removeEventListener("abort", forwardAbort); }
      } catch (error) {
        lastError = error;
        // After a side-effect handler is invoked, an unclassified exception is ambiguous:
        // the provider may have committed remotely before the client observed the error.
        if (tool.policy?.sideEffect === true) return finish({
          status: "reconciliation-required",
          toolId,
          agentId: context.agentId,
          error: context.signal?.aborted
            ? "Execution was cancelled or timed out after the side-effect handler started. Provider outcome is unknown; reconcile authoritative provider state before any retry."
            : "The side-effect handler failed after invocation. Provider outcome is unknown; reconcile authoritative provider state before any retry.",
          retryable: false,
        });
        if (context.signal?.aborted) return finish({ status: "failed", toolId, agentId: context.agentId, error: "Execution cancelled.", retryable: false });
        if (attempt < maxRetries) await sleep(Math.min(1000 * 2 ** attempt, 4000), context.signal);
      }
    }
    const message = lastError instanceof Error ? lastError.message : "Tool execution failed.";
    return finish({ status: tool.policy?.sideEffect === true && /timed out/i.test(message) ? "reconciliation-required" : /timed out/i.test(message) ? "timed-out" : "failed", toolId, agentId: context.agentId, error: tool.policy?.sideEffect === true && /timed out/i.test(message) ? "The side-effect handler timed out after invocation. Its remote effect may still have completed; reconcile authoritative provider state before any retry." : message, retryable: false });
  }
}

export const toolRegistry = new ToolRegistry();
