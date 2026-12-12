import type { SupabaseClient } from "@supabase/supabase-js";
import type { Evidence } from "./FreshAIArchitecture.js";
import { assessFreshKnowledge, isFreshKnowledgeUsable } from "./FreshKnowledgeFreshness.mjs";
import { markFreshEvidenceUntrusted } from "../ara6/freshTrustPropagation.mjs";
import { rankFreshEvidence } from "./FreshEvidenceReranker.mjs";

/**
 * Shared platform-knowledge retrieval for every Fresh AI endpoint.
 * PostgreSQL English/simple-text hybrid retrieval is primary; Unicode-aware BM25
 * reranking is the bounded fallback. No outside AI model is involved.
 */
const KB_PROJECT = "fresh-web-lite-platform";
const IDENTITY = /\b(who are you|what are you|what can you do|what are you able|introduce yourself|your (abilities|capabilities|powers))\b/i;
const EXTERNAL_FACT_QUESTION = /^\s*(?:who|what|when|where|why|how)\s+(?:is|was|are|were|did|does|do|has|have)\s+(?!you\b|your\b|fresh ai\b|fresh\b)[A-Z][A-Za-z0-9.-]*(?:\s+[A-Z][A-Za-z0-9.-]*)*/i;


type Row = { id: string; title: string; content: string; source: string | null; confidence: number | string | null; rank?: number | string; provenance?: Record<string, unknown>; metadata?: Record<string, unknown>; created_at?: string; updated_at?: string };

const toEvidence = (rows: Row[]): Evidence[] => {
  const freshness = assessFreshKnowledge(rows);
  return rows.flatMap((x, index) => {
    const status = freshness[index];
    if (!isFreshKnowledgeUsable(status)) return [];
    return [markFreshEvidenceUntrusted({
      id: `kb-${x.id}`,
      source: x.source || "fresh-platform-knowledge",
      claim: `Freshness status: ${status.status.toUpperCase()} (${status.reasons.join(", ")}). ${x.title}: ${x.content}`.slice(0, 900),
      confidence: Number.isFinite(Number(x.confidence)) ? Number(x.confidence) : 0.9,
      freshnessStatus: status.status,
      freshnessReasons: status.reasons,
      sourceVersion: typeof status.sourceVersion === "string" ? status.sourceVersion : undefined,
      observedAt: status.sourceTime ?? undefined,
    } as Evidence, "retrieval")];
  });
};

export async function retrieveFreshPlatformKnowledge(client: SupabaseClient | null, goal: string): Promise<Evidence[]> {
  if (!client || !goal.trim()) return [];

  // Product documentation must never answer an unrelated question about a
  // public person or outside topic. Those questions belong to web research.
  if (EXTERNAL_FACT_QUESTION.test(goal.trim())) return [];

  const searchGoal = IDENTITY.test(goal) ? "ai assistant capabilities" : goal;
  const ranked = await client.rpc("search_fresh_platform_knowledge_hybrid", { p_query: searchGoal, p_limit: 4 });
  if (!ranked.error && Array.isArray(ranked.data) && ranked.data.length) {
    const rows = ranked.data as Row[];
    const ids = rows.map((x) => x.id).filter(Boolean);
    const detailResult = ids.length ? await client.from("fresh_ai_knowledge").select("id,provenance,metadata,created_at,updated_at").in("id", ids) : { data: [], error: null };
    const details = new Map(((detailResult.data ?? []) as Array<Pick<Row, "id" | "provenance" | "metadata" | "created_at" | "updated_at">>).map((x) => [x.id, x]));
    if (!detailResult.error && details.size === ids.length) {
      const enriched = rows.map((x) => ({ ...x, ...(details.get(x.id) ?? {}) }));
      const best = rows.reduce((m, x) => Math.max(m, Number(x.rank) || 0), 0);
      if (best <= 0) return [];
      if (best > 0) {
        const evidence = rankFreshEvidence(searchGoal, toEvidence(enriched.filter((x) => (Number(x.rank) || 0) > 0 && (Number(x.rank) || 0) >= best * 0.6)));
        if (evidence.length) return evidence;
      }
    }
  }

  // If hybrid search has no usable hit, scan a bounded platform-only shortlist
  // and let the Unicode-aware BM25 reranker recover exact and low-resource terms.
  const fallback = await client.from("fresh_ai_knowledge")
    .select("id,title,content,source,confidence,provenance,metadata,created_at,updated_at")
    .is("user_id", null)
    .eq("project_id", KB_PROJECT)
    .limit(200);
  if (fallback.error || !fallback.data) return [];
  const fallbackEvidence = rankFreshEvidence(searchGoal, toEvidence(fallback.data as Row[]), { limit: 4 }) as Array<Evidence & { score?: number }>;
  return fallbackEvidence.filter((s) => (s.score ?? 0) >= 2);
}
