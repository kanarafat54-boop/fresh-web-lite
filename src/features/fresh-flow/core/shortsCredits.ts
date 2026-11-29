/**
 * Remix credit trail. A remix or duet points at the Short it came from; following those links back gives the
 * chain to the original. Pure logic here; the lookups live in shortsCreditsService.ts.
 */
export type CreditNode = { id: string; authorId: string; caption: string; parentId: string | null; kind: "remix" | "duet" | "original" };

export const MAX_CHAIN_DEPTH = 8;

export type RawCreditRow = { id: string; author_id: string; caption: string | null; remix_of_short_id: string | null; duet_of_short_id: string | null };

export function toCreditNode(row: RawCreditRow): CreditNode {
  const parentId = row.remix_of_short_id ?? row.duet_of_short_id ?? null;
  return { id: row.id, authorId: row.author_id, caption: row.caption ?? "", parentId, kind: row.remix_of_short_id ? "remix" : row.duet_of_short_id ? "duet" : "original" };
}

/**
 * Walk from a Short back to its original. `fetchOne` returns null when a Short is gone or not visible to the viewer;
 * the walk then stops and reports `broken`. Cycles and over-long chains stop safely.
 * Result is ordered original first, the starting Short last.
 */
export async function buildCreditChain(startId: string, fetchOne: (id: string) => Promise<CreditNode | null>, maxDepth = MAX_CHAIN_DEPTH): Promise<{ chain: CreditNode[]; broken: boolean; truncated: boolean }> {
  const chain: CreditNode[] = [];
  const seen = new Set<string>();
  let nextId: string | null = startId;
  let broken = false;
  let truncated = false;
  while (nextId) {
    if (seen.has(nextId)) break;
    if (chain.length >= maxDepth) { truncated = true; break; }
    seen.add(nextId);
    const node = await fetchOne(nextId);
    if (!node) { broken = chain.length > 0; break; }
    chain.push(node);
    nextId = node.parentId;
  }
  return { chain: chain.reverse(), broken, truncated };
}

export function creditLabel(kind: CreditNode["kind"]): string {
  return kind === "remix" ? "Remix of" : kind === "duet" ? "Duet with" : "Original";
}
