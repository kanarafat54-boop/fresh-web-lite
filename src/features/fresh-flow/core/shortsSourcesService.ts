import { supabase } from "../../../lib/supabase";
import { fromRow, orderSources, type ShortSource, type SourceInput } from "./shortsSources";

/** Sources for a Short. Empty when there are none, or when the table is not available yet. */
export async function loadSources(shortId: string): Promise<ShortSource[]> {
  const { data, error } = await supabase.from("fresh_short_sources").select("id, short_id, author_id, url, title, at_seconds, created_at").eq("short_id", shortId).limit(20);
  if (error || !data) return [];
  return orderSources((data as Record<string, unknown>[]).map(fromRow).filter((s): s is ShortSource => s !== null));
}

/** Only the Short's author can add one: the database enforces it. */
export async function addSource(userId: string, shortId: string, input: SourceInput): Promise<ShortSource> {
  const { data, error } = await supabase.from("fresh_short_sources").insert({ short_id: shortId, author_id: userId, url: input.url, title: input.title, at_seconds: input.atSeconds }).select("id, short_id, author_id, url, title, at_seconds, created_at").single();
  if (error) throw new Error(/at most 20/i.test(error.message) ? "A Short can list at most 20 sources." : "Fresh could not save that source.");
  const source = fromRow(data as Record<string, unknown>);
  if (!source) throw new Error("Fresh could not save that source.");
  return source;
}

export async function deleteSource(userId: string, sourceId: string): Promise<void> {
  const { error } = await supabase.from("fresh_short_sources").delete().eq("id", sourceId).eq("author_id", userId);
  if (error) throw new Error("Fresh could not remove that source.");
}
