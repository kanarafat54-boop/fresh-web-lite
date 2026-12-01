import { normalizeImmersive } from "./shortsSpatial";
import { isMissingColumnError, normalizeDuration, normalizeLanguage } from "./shortsDuration";
import { supabase } from "../../../lib/supabase";
import type { Short } from "../../shorts/types/short";

export const FRESH_FLOW_SHORTS_PAGE_SIZE = 24;

export type FreshFlowLoadResult = {
  shorts: Short[];
  savedIds: Set<string>;
};

export type FreshFlowLoadOptions = {
  category?: "learn" | "relax";
  authorIds?: string[];
  limit?: number;
  offset?: number;
  /** Load exactly these Shorts (deep-link / "open this Short"). */
  shortIds?: string[];
};

const BASE_SHORT_COLUMNS = "id, author_id, caption, sound_name, chapters, video_url, like_count, comment_count, view_count, repost_count, created_at";
const EXTRA_SHORT_COLUMNS = "remix_of_short_id, duet_of_short_id, duration_seconds, language, allow_download, interaction_mode, immersive_metadata";

export async function loadFreshFlowShorts(
  userId: string | null,
  isGuest: boolean,
  options: FreshFlowLoadOptions = {},
): Promise<FreshFlowLoadResult> {
  // The Shorts runtime prefetch/pagination contract is a 24-item page.
  // Older callers may still pass 12; normalize them here so `hasMore` and
  // page offsets cannot disagree with the actual range returned by Supabase.
  const requestedLimit = options.limit ?? FRESH_FLOW_SHORTS_PAGE_SIZE;
  const limit = Math.max(FRESH_FLOW_SHORTS_PAGE_SIZE, requestedLimit);
  const offset = options.offset ?? 0;
  if (options.shortIds && options.shortIds.length === 0) return { shorts: [], savedIds: new Set() };
  if (options.authorIds && options.authorIds.length === 0) return { shorts: [], savedIds: new Set() };
  const buildQuery = (columns: string) => {
    let query = supabase
      .from("shorts")
      .select(columns)
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);
    if (options.shortIds) query = query.in("id", options.shortIds);
    if (options.category) query = query.eq("category", options.category);
    if (options.authorIds) query = query.in("author_id", options.authorIds);
    return query;
  };

  // The newer columns (remix links, duration, language) may not exist in an environment whose migrations are
  // not applied yet. Fall back to the original columns so the feed never breaks because of them.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let result: { data: any[] | null; error: { code?: string; message: string } | null } = await buildQuery(`${BASE_SHORT_COLUMNS}, ${EXTRA_SHORT_COLUMNS}`) as never;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if (result.error && isMissingColumnError(result.error)) result = await buildQuery(BASE_SHORT_COLUMNS) as never;
  const { data: shortsData, error: shortsError } = result;
  if (shortsError) throw new Error(`Couldn't load Fresh Flow: ${shortsError.message}`);
  const rows: any[] = shortsData ?? [];

  const authorIds = [...new Set(rows.map((row) => row.author_id))];
  let profileMap = new Map<string, { full_name: string; username: string; verified?: boolean | null }>();
  if (authorIds.length > 0) {
    const { data: profilesData } = await supabase.from("user_public_profiles").select("id, full_name, username, verified").in("id", authorIds);
    profileMap = new Map((profilesData ?? []).map((u: any) => [u.id, u]));
  }

  let reactionMap = new Map<string, string>();
  let savedIds = new Set<string>();
  let repostedIds = new Set<string>();
  let followingIds = new Set<string>();

  if (userId && !isGuest) {
    const { data: likesData } = await supabase.from("short_likes").select("short_id, reaction_type").eq("user_id", userId);
    reactionMap = new Map((likesData ?? []).map((l: any) => [l.short_id, l.reaction_type]));
    const { data: savedData } = await supabase.from("saved_shorts").select("short_id").eq("user_id", userId);
    savedIds = new Set((savedData ?? []).map((s: any) => s.short_id));
    const { data: repostData } = await supabase.from("short_reposts").select("short_id").eq("user_id", userId);
    repostedIds = new Set((repostData ?? []).map((r: any) => r.short_id));
    if (authorIds.length > 0) {
      const { data: followData } = await supabase.from("follows").select("followed_id").eq("follower_id", userId).in("followed_id", authorIds);
      followingIds = new Set((followData ?? []).map((f: any) => f.followed_id));
    }
  }

  const shortIds = rows.map((row) => row.id);
  let breakdownMap = new Map<string, Record<string, number>>();
  let hotIds = new Set<string>();
  if (shortIds.length > 0) {
    const { data: breakdownData } = await supabase.from("short_reaction_breakdown").select("short_id, reaction_type, count").in("short_id", shortIds);
    (breakdownData ?? []).forEach((row: any) => {
      const existing = breakdownMap.get(row.short_id) ?? {};
      existing[row.reaction_type] = row.count;
      breakdownMap.set(row.short_id, existing);
    });
    const { data: activityData } = await supabase.from("short_recent_activity").select("short_id, recent_count").in("short_id", shortIds).gte("recent_count", 3);
    hotIds = new Set((activityData ?? []).map((row: any) => row.short_id));
  }

  const shorts: Short[] = rows.map((row): Short => {
    const profile = profileMap.get(row.author_id);
    return {
      id: row.id,
      authorId: row.author_id,
      authorName: profile?.full_name ?? "Unknown",
      authorUsername: profile?.username ?? "unknown",
      authorVerified: Boolean(profile?.verified),
      caption: row.caption ?? "",
      soundName: row.sound_name,
      videoUrl: row.video_url,
      allowDownload: row.allow_download === true,
      likeCount: row.like_count,
      commentCount: row.comment_count,
      viewCount: row.view_count ?? 0,
      repostCount: row.repost_count ?? 0,
      myReaction: reactionMap.get(row.id) ?? null,
      repostedByMe: repostedIds.has(row.id),
      isFollowingAuthor: followingIds.has(row.author_id),
      reactionBreakdown: breakdownMap.get(row.id) ?? {},
      isHot: hotIds.has(row.id),
      chapters: row.chapters ?? [],
      createdAt: row.created_at,
      remixOfShortId: row.remix_of_short_id ?? null,
      duetOfShortId: row.duet_of_short_id ?? null,
      durationSeconds: normalizeDuration(row.duration_seconds),
      language: normalizeLanguage(row.language),
      interactionMode: normalizeImmersive(row).interactionMode,
      immersiveMetadata: normalizeImmersive(row).projection ? { projection: normalizeImmersive(row).projection as "flat" | "360" | "180" | "spatial" } : undefined,
    };
  });

  return { shorts, savedIds };
}
