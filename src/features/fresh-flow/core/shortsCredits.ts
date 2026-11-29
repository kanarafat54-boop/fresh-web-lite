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

export type ConstellationNode = { id: string; x: number; y: number; r: number; role: "this" | "ancestor" | "remix"; kind: CreditNode["kind"] };
export type ConstellationEdge = { from: string; to: string };
export const CONSTELLATION_SIZE = 320;

/**
 * Positions for the credit map in a CONSTELLATION_SIZE square. This Short sits in the centre, earlier Shorts climb
 * in a column above it (the original at the top), and remixes and duets sit on a ring below and around it.
 * Pure and deterministic, so the same trail always draws the same map.
 */
export function layoutConstellation(thisId: string, upstream: CreditNode[], remixes: CreditNode[], maxRemixes = 12): { nodes: ConstellationNode[]; edges: ConstellationEdge[] } {
  const c = CONSTELLATION_SIZE / 2;
  const nodes: ConstellationNode[] = [{ id: thisId, x: c, y: c, r: 16, role: "this", kind: "original" }];
  const edges: ConstellationEdge[] = [];
  const up = upstream.slice(-4);
  up.forEach((node, i) => {
    const y = 28 + i * ((c - 56) / Math.max(1, up.length));
    nodes.push({ id: node.id, x: c, y, r: 11, role: "ancestor", kind: node.kind });
  });
  for (let i = 0; i < up.length; i += 1) edges.push({ from: up[i].id, to: i + 1 < up.length ? up[i + 1].id : thisId });
  const ring = remixes.slice(0, maxRemixes);
  ring.forEach((node, i) => {
    const angle = Math.PI * (0.1 + (0.8 * (i + 0.5)) / ring.length); // arc across the lower half
    const radius = i % 2 ? 125 : 90; // alternate rings so neighbours do not overlap
    const clamp = (v: number) => Math.round(Math.min(CONSTELLATION_SIZE - 12, Math.max(12, v)) * 10) / 10;
    nodes.push({ id: node.id, x: clamp(c + Math.cos(angle) * radius), y: clamp(c + Math.sin(angle) * radius), r: 9, role: "remix", kind: node.kind });
    edges.push({ from: thisId, to: node.id });
  });
  return { nodes, edges };
}
