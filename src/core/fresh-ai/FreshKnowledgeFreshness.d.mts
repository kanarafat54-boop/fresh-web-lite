export type FreshKnowledgeFreshnessStatus = "current" | "unknown" | "stale" | "superseded" | "not-yet-effective" | "conflict";
export type FreshKnowledgeFreshness = { id: string | null; status: FreshKnowledgeFreshnessStatus; reasons: string[]; sourceTime: string | null; validFrom: string | null; validUntil: string | null; supersededBy: unknown; conflictGroup: unknown; contentHash: unknown; sourceVersion: unknown };
export function assessFreshKnowledge(rows: Array<{id?: string; metadata?: Record<string, unknown>; provenance?: Record<string, unknown>; created_at?: string; updated_at?: string}>, now?: Date | string): FreshKnowledgeFreshness[];
export function isFreshKnowledgeUsable(item: FreshKnowledgeFreshness): boolean;
