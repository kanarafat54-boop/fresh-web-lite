import { supabase } from "../../../lib/supabase";
import { buildCreditChain, toCreditNode, type CreditNode, type RawCreditRow } from "./shortsCredits";

const COLUMNS = "id, author_id, caption, remix_of_short_id, duet_of_short_id";
export type CreditPerson = { name: string; username: string | null };
export type CreditTrail = { chain: CreditNode[]; broken: boolean; truncated: boolean; remixes: CreditNode[]; remixCount: number; people: Map<string, CreditPerson> };

/** Upstream chain to the original, plus public Shorts that remix or duet this one. Only Shorts the viewer may see are returned. */
export async function loadCreditTrail(shortId: string): Promise<CreditTrail> {
  const fetchOne = async (id: string) => {
    const { data } = await supabase.from("shorts").select(COLUMNS).eq("id", id).maybeSingle();
    return data ? toCreditNode(data as RawCreditRow) : null;
  };
  const [{ chain, broken, truncated }, down] = await Promise.all([
    buildCreditChain(shortId, fetchOne),
    supabase.from("shorts").select(COLUMNS, { count: "exact" }).or(`remix_of_short_id.eq.${shortId},duet_of_short_id.eq.${shortId}`).order("created_at", { ascending: false }).limit(20),
  ]);
  const remixes = ((down.data ?? []) as RawCreditRow[]).map(toCreditNode);
  const ids = [...new Set([...chain, ...remixes].map((node) => node.authorId))];
  const people = new Map<string, CreditPerson>();
  if (ids.length) {
    const { data } = await supabase.from("user_public_profiles").select("id, full_name, username").in("id", ids);
    for (const row of (data ?? []) as Array<{ id: string; full_name: string | null; username: string | null }>) people.set(row.id, { name: row.full_name || row.username || "Fresh creator", username: row.username });
  }
  return { chain, broken, truncated, remixes, remixCount: down.count ?? remixes.length, people };
}
