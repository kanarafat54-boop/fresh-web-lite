export interface Chapter {
  time: number;
  label: string;
}

export type ShortsInteractionMode = "standard" | "ar" | "vr" | "spatial";

export interface ImmersiveMetadata {
  sceneId?: string;
  anchorId?: string;
  projection?: "flat" | "360" | "180" | "spatial";
  supportsHandTracking?: boolean;
  supportsHeadTracking?: boolean;
  metadataVersion?: number;
}

export interface Short {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  /** True only when the creator's public profile is marked verified. */
  authorVerified?: boolean;
  caption: string;
  soundName: string | null;
  videoUrl: string;
  /** Creator opt-in for the official Fresh Shorts download action. */
  allowDownload?: boolean;
  likeCount: number;
  commentCount: number;
  viewCount: number;
  repostCount: number;
  myReaction: string | null;
  repostedByMe: boolean;
  isFollowingAuthor: boolean;
  reactionBreakdown: Record<string, number>;
  isHot: boolean;
  chapters: Chapter[];
  createdAt: string;
  remixOfShortId?: string | null;
  durationSeconds?: number | null;
  language?: string | null;
  /** Creator-declared interaction style; "standard" for ordinary Shorts. */
  interactionMode?: "standard" | "ar" | "vr" | "spatial";
  immersiveMetadata?: { projection?: "flat" | "360" | "180" | "spatial" };
  duetOfShortId?: string | null;
  interactionMode?: ShortsInteractionMode;
  immersiveMetadata?: ImmersiveMetadata;
}
