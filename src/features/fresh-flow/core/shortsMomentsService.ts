import { supabase } from "../../../lib/supabase";

export type ShortMoment = { id: string; shortId: string; timeSeconds: number; note: string | null; collectionId: string | null; createdAt: string };

const COLUMNS = "id,short_id,time_seconds,note,collection_id,created_at";
function toMoment(row: any): ShortMoment {
  return { id: row.id, shortId: row.short_id, timeSeconds: Number(row.time_seconds), note: row.note ?? null, collectionId: row.collection_id ?? null, createdAt: row.created_at };
}

export async function loadMoments(userId: string, shortId: string): Promise<ShortMoment[]> {
  const { data, error } = await supabase.from("fresh_short_moments").select(COLUMNS).eq("user_id", userId).eq("short_id", shortId).order("time_seconds", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map(toMoment);
}

export async function saveMoment(userId: string, shortId: string, timeSeconds: number, note: string, collectionId: string | null): Promise<ShortMoment> {
  const trimmed = note.trim().slice(0, 280);
  const { data, error } = await supabase
    .from("fresh_short_moments")
    .insert({ user_id: userId, short_id: shortId, time_seconds: Math.round(Math.max(0, timeSeconds) * 100) / 100, note: trimmed || null, collection_id: collectionId })
    .select(COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return toMoment(data);
}

export async function deleteMoment(userId: string, momentId: string): Promise<void> {
  const { error } = await supabase.from("fresh_short_moments").delete().eq("id", momentId).eq("user_id", userId);
  if (error) throw new Error(error.message);
}
