export type FreshActionExecutionReceiptEvent = {
  eventId: string;
  outcome: "completed" | "rejected" | "unavailable" | "failed" | "timed-out" | "reconciliation-required" | string;
  outputDigest: string;
  providerReference: string | null;
  summary: Record<string, unknown>;
};
export function createFreshActionExecutionReceiptEvent(result: {
  status?: string;
  output?: unknown;
  durationMs?: number;
}): FreshActionExecutionReceiptEvent;
