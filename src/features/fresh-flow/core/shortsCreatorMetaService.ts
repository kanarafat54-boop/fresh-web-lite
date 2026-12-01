import { supabase } from "../../../lib/supabase";
import { kindFromColumns, spatialColumns, type VideoKind } from "./shortsCreatorMeta";
import { normalizeChapters, type Chapter } from "./shortsMoments";

export type CreatorMeta = { chapters: Chapter[]; kind: VideoKind; immersive: Record<string, unknown> };

export async function loadCreatorMeta(shortId: string, duration: number): Promise<CreatorMeta> {
  const { data } = await supabase.from("shorts").select("chapters, interaction_mode, immersive_metadata").eq("id", shortId).maybeSingle();
  const row = (data ?? {}) as { chapters?: unknown; interaction_mode?: unknown; immersive_metadata?: unknown };
  const immersive = row.immersive_metadata && typeof row.immersive_metadata === "object" ? (row.immersive_metadata as Record<string, unknown>) : {};
  return { chapters: normalizeChapters(row.chapters, duration), kind: kindFromColumns(row.interaction_mode, immersive), immersive };
}

/** Only the creator can change these: the database update policy allows the Short's author alone. */
export async function saveChapters(userId: string, shortId: string, chapters: Chapter[]): Promise<void> {
  const { data, error } = await supabase.from("shorts").update({ chapters }).eq("id", shortId).eq("author_id", userId).select("id").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Only the creator can edit chapters.");
}

export async function saveVideoKind(userId: string, shortId: string, kind: VideoKind, existing: Record<string, unknown>): Promise<void> {
  const { data, error } = await supabase.from("shorts").update(spatialColumns(kind, existing)).eq("id", shortId).eq("author_id", userId).select("id").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Only the creator can change the video type.");
}
