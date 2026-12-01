import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FlagIcon } from "../../../components/Icons";
import * as ShortsIcons from "./shortsIcons";
import ShortsContextPanel from "./ShortsContextPanel";
import ShortsWhySheet from "./ShortsWhySheet";
import ShortsCreditTrailSheet from "./ShortsCreditTrailSheet";
import ShortsWellbeingSheet from "./ShortsWellbeingSheet";
import ShortsCinematicSheet from "./ShortsCinematicSheet";
import ShortsChapterFilmstrip from "./ShortsChapterFilmstrip";
import ShortsSceneNote from "./ShortsSceneNote";
import ShortsVoiceControl from "./ShortsVoiceControl";
import ShortsSourcesSheet from "./ShortsSourcesSheet";
import ShortsTurnIntoSheet from "./ShortsTurnIntoSheet";
import { loadSources } from "../core/shortsSourcesService";
import { originMark, type OriginMark } from "../core/originMark";
import { verdictFor } from "../core/originVerification";
import { loadFingerprint } from "../core/originVerificationService";
import { canLookAround, lookTransform, panFromTilt } from "../core/shortsSpatial";
import { readVoice, VOICE_KEY, type VoiceCommand } from "../core/shortsVoice";
import ShortsAmbientGlow from "./ShortsAmbientGlow";
import { depthAllowed, glowAllowed, readCinematic, writeCinematic, type Cinematic } from "../core/shortsCinematic";
import { nudgeDue, nudgeText, readWellbeing, showCalmEnd, writeWellbeing, type Wellbeing } from "../core/shortsWellbeing";
import ShortsPredictionSheet from "./ShortsPredictionSheet";
import ShortsHistorySheet from "./ShortsHistorySheet";
import ShortsInfoStrip from "./ShortsInfoStrip";
import { AUTO_ADVANCE_KEY, HOLD_SPEED_RATE, haptic, isHoldSpeedZone, readAutoAdvance, seekRatio } from "../core/shortsGestures";
import ShortsYourShortSheet from "./ShortsYourShortSheet";
import ShortsMomentSheet from "./ShortsMomentSheet";
import { buildMomentGoal, chapterAt, normalizeChapters } from "../core/shortsMoments";
import ShortsSavedSheet from "./ShortsSavedSheet";
import ShortsCollectionsSheet from "./ShortsCollectionsSheet";
import type { WhyInput } from "../core/shortsWhy";
import { activeCue, nextCaptionSize, nextTrackLanguage, parseCaptionFile, pickTrack, readCaptionStyle, readCaptionsOn, writeCaptionStyle, writeCaptionsOn, type CaptionCue, type CaptionStyle, type CaptionTrack } from "../core/shortsCaptions";
import { loadCaptionTracks, saveCreatorCaptions } from "../core/shortCaptionsService";
import { dataSaverLabel, isDataSaverActive, nextDataSaverMode, prefetchRadiusFor, preloadFor, readConnectionHint, readDataSaverMode, writeDataSaverMode, type DataSaverMode } from "../core/shortsDataSaver";
import { ShortsStateScreen } from "./ShortsStateScreen";
import { ShortsFilterSheet } from "./ShortsFilterSheet";
import { applyShortFilters, activeFilterCount, normalizeShortFilters, DEFAULT_SHORT_FILTERS, type ShortFilters } from "../core/shortsFilters";
import { useFreshId } from "../../fresh-id/context/FreshIdContext";
import { useLayout } from "../../../app/contexts/useLayout";
import { CommentPanel } from "../../comments/components/CommentPanel";
import { ReactionPicker } from "../../reactions/components/ReactionPicker";
import { loadFreshFlowShorts, FRESH_FLOW_SHORTS_PAGE_SIZE, type FreshFlowLoadOptions } from "../core/loadFreshFlowShorts";
import { rankFreshFlow, rankTrending } from "../core/FreshFlowRanking";
import { rankPersonal, type TasteProfile } from "../../shorts/core/PersonalRanking";
import { loadTasteProfile } from "../core/loadTasteProfile";
import { loadTuning, saveTuning, NEUTRAL_TUNING, type FeedTuning } from "../../shorts/core/feedTuning";
import {
  FRESH_SHORTS_PREFETCH_RADIUS,
  getActiveIndex,
  releaseDistantMedia,
  retryVideo,
  shouldFetchNextPage,
} from "../../shorts/core/FreshShortsRuntime";
import { sendGift, getGiftTotals, type GiftTotal } from "../core/giftService";
import { interactWithShort, removeShortInteraction } from "../../shorts/core/ShortsUniversalInteractionAdapter";
import type { UniversalReactionKind } from "../../../core/interactions/FreshReactionModel";
import type { Short } from "../../shorts/types/short";
import { getFriendAuthorIds, getSocialAuthorIds, setAuthorFollow } from "../core/social";
import { useFreshFlowFeedRefresh } from "../core/useFreshFlowFeedRefresh";
import { useFreshFlowRuntime } from "../core/useFreshFlowRuntime";
import { FreshFlowTelemetryBuffer, type FreshFlowTelemetryEvent } from "../core/freshFlowTelemetry";
import { WatchTracker } from "../core/shortWatchSignals";
import { recordFreshFlowEvents } from "../../../core/platform/freshPlatformRuntime";
import {
  shortDiscoveryToCategory,
  type ShortDiscoveryId,
} from "../core/shortDiscovery";
import ShortsCreatorProfile from "./ShortsCreatorProfile";
import { consumeOpenShortRequest } from "../core/shortsExplore";
import ShortsTopicPage from "./ShortsTopicPage";
import ShortsSharePanel from "./ShortsSharePanel";
import { splitCaption, type TopicKind } from "../core/shortsTopics";
import { partLabel, readSeriesAutoplay, seriesPosition, SERIES_AUTOPLAY_KEY, type SeriesPlaylist } from "../core/shortsSeries";
import { loadCreatorPlaylists } from "../core/shortsPlaylists";
import { requestOpenShort } from "../core/shortsExplore";
import ShortsRecommendationControls from "./ShortsRecommendationControls";
import { EMPTY_PREFS, addUnique, applyShortPrefs, hashtagsOf, loadShortPrefs, removeValue, saveShortPrefs, type ShortPrefs } from "../core/shortsPreferences";
import { setCreatorMuted, shortDeepLink } from "../core/shortsSafety";
import ShortsReportSheet from "./ShortsReportSheet";
import ShortsBlockedSheet from "./ShortsBlockedSheet";
import ShortsModerationSheet from "./ShortsModerationSheet";
import ShortsProvenanceSheet from "./ShortsProvenanceSheet";
import ShortsCaptionWriterSheet from "./ShortsCaptionWriterSheet";
import { startDeviceNotifications } from "../core/notificationDeliveryRunner";
import { isReviewer } from "../core/moderationReview";
import ShortsPrivacySheet from "./ShortsPrivacySheet";
import { DEFAULT_PRIVACY, explainControlError, type AudienceChoice, type ShortsPrivacySettings } from "../core/shortsPrivacy";
import { loadPrivacy, setShortCommentsMode } from "../core/shortsPrivacyService";
import { useQuietBreak } from "../core/useQuietBreak";
import { loadBlockedIds } from "../core/userBlocksService";
import { addressForPlayingShort } from "../core/shortsLinks";
import { requestShortDownload, setShortDownloadPermission } from "../core/shortsDownloadService";
import "./FreshFlow.css";

type SubTab = ShortDiscoveryId;
type FilterMode = "all" | "social";
type AdvancedAction = "quote" | "remix" | "duet" | "collaborate" | "edit" | "captions" | "effects";

type FreshFlowShortsStreamProps = {
  onImmersiveChange?: (immersive: boolean) => void;
  onOpenTopic?: (topic: string) => void;
  immersive?: boolean;
  onOpenCreate?: (intent?: { action?: string; sourceShortId?: string; sourceAuthorId?: string; sourceVideoUrl?: string; sourceCaption?: string }) => void;
};

/** Layer B from architecture: For You · Following · Trending · Learn · Relax · More */
/** Spec section 2A: For You · Social · Trending · Fresh Picks · Learn · Relax (Filters is the gear). Ids stay compatible with saved positions. */
const SUB_TABS: Array<{ id: SubTab; label: string; icon: ReactNode }> = [
  { id: "for-you", label: "For You", icon: <ShortsIcons.ForYouIcon size={16} /> },
  { id: "following", label: "Following", icon: <ShortsIcons.FollowingIcon size={16} /> },
  { id: "friends", label: "Friends", icon: <ShortsIcons.FriendsIcon size={16} /> },
  { id: "trending", label: "Trending", icon: <ShortsIcons.FlameIcon size={16} filled /> },
  { id: "more", label: "Fresh Picks", icon: <ShortsIcons.PicksIcon size={16} /> },
  { id: "learn", label: "Learn", icon: <ShortsIcons.LearnTabIcon size={16} /> },
  { id: "relax", label: "Relax", icon: <ShortsIcons.RelaxIcon size={16} /> },
];

const PRIMARY_SUB_TAB_ORDER: SubTab[] = ["more", "learn", "relax", "for-you"];
const SECONDARY_SUB_TAB_ORDER: SubTab[] = ["trending", "friends", "following"];
const orderedSubTabs = (ids: SubTab[]) => ids.flatMap((id) => {
  const tab = SUB_TABS.find((candidate) => candidate.id === id);
  return tab ? [tab] : [];
});
const PRIMARY_SUB_TABS = orderedSubTabs(PRIMARY_SUB_TAB_ORDER);
const SECONDARY_SUB_TABS = orderedSubTabs(SECONDARY_SUB_TAB_ORDER);

const ADVANCED_ACTIONS: Array<{ id: AdvancedAction; label: string; icon: ReactNode; description: string }> = [
  { id: "quote", label: "Quote", icon: <ShortsIcons.QuoteIcon size={18} />, description: "Create a quoted response to this Short." },
  { id: "remix", label: "Remix", icon: <ShortsIcons.RemixIcon size={18} />, description: "Open Creator Studio to remix this Short." },
  { id: "duet", label: "Duet", icon: <ShortsIcons.DuetIcon size={18} />, description: "Open Creator Studio for a side-by-side duet." },
  { id: "collaborate", label: "Collaborate", icon: <ShortsIcons.CollabIcon size={18} />, description: "Invite this creator into a collaboration." },
  { id: "edit", label: "Edit tools", icon: <ShortsIcons.EditToolsIcon size={18} />, description: "Rotate, speed, text overlay and True Mode editor tools." },
  { id: "captions", label: "Captions", icon: <ShortsIcons.CaptionsIcon size={18} />, description: "Generate or edit captions for this Short." },
  { id: "effects", label: "Effects", icon: <ShortsIcons.EffectsIcon size={18} />, description: "Apply effects and filters in Creator Studio." },
];

const FRESH_FLOW_POSITION_KEY = "fresh-flow-position";
const EMPTY_TASTE: TasteProfile = { author: new Map(), topic: new Map(), media: new Map(), skipped: new Set(), completed: new Set(), events: 0 };
const FRESH_FLOW_SOUND_KEY = "fresh-flow-sound";
const DOUBLE_TAP_MS = 280;

function normalizeSubTab(raw: unknown): SubTab {
  if (raw === "fresh-picks") return "more";
  const ids = new Set(SUB_TABS.map((t) => t.id));
  if (typeof raw === "string" && ids.has(raw as SubTab)) return raw as SubTab;
  return "for-you";
}

function readSavedPosition(): { subTab?: SubTab; filterMode?: FilterMode; currentIndex?: number } {
  try {
    const raw = sessionStorage.getItem(FRESH_FLOW_POSITION_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return {
      subTab: normalizeSubTab(parsed.subTab),
      filterMode: parsed.filterMode === "social" ? "social" : "all",
      currentIndex: typeof parsed.currentIndex === "number" ? parsed.currentIndex : undefined,
    };
  } catch {
    return {};
  }
}

export default function FreshFlowShortsStream({
  onImmersiveChange: _onImmersiveChange,
  onOpenTopic: _onOpenTopic,
  immersive: _immersiveProp,
  onOpenCreate,
}: FreshFlowShortsStreamProps = {}) {
  const { user, isGuest } = useFreshId();
  const { pushNotification, setActiveRoute } = useLayout();
  const [subTab, setSubTab] = useState<SubTab>(() => readSavedPosition().subTab ?? "for-you");
  const [filterOpen, setFilterOpen] = useState(false);
  const [shortFilters, setShortFilters] = useState<ShortFilters>(() => {
    try { return normalizeShortFilters(JSON.parse(window.sessionStorage.getItem("fresh-flow-short-filters") ?? "null")); } catch { return DEFAULT_SHORT_FILTERS; }
  });
  const shortFiltersRef = useRef<ShortFilters>(shortFilters);
  shortFiltersRef.current = shortFilters;
  const shortFiltersKey = JSON.stringify(shortFilters);
  const [filterMode, setFilterMode] = useState<FilterMode>(() => readSavedPosition().filterMode ?? "all");
  const restoreIndexRef = useRef<number | null>(readSavedPosition().currentIndex ?? null);
  const [shorts, setShorts] = useState<Short[]>([]);
  const [giftTotals, setGiftTotals] = useState<Map<string, GiftTotal>>(new Map());
  const [loading, setLoading] = useState(true);
  const [online, setOnline] = useState<boolean>(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  const [unavailableNotice, setUnavailableNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [openCommentsFor, setOpenCommentsFor] = useState<string | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [freshAiPanelOpen, setFreshAiPanelOpen] = useState(false);
  const [followingAuthors, setFollowingAuthors] = useState<Set<string>>(new Set());
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pageRef = useRef(0);
  const loadMoreInFlightRef = useRef(false);
  const viewedRef = useRef<Set<string>>(new Set());
  const telemetryRef = useRef(new FreshFlowTelemetryBuffer());
  const sessionIdRef = useRef<string>(crypto.randomUUID());
  const { replaceQueue, appendQueue, setActive: setRuntimeActive } = useFreshFlowRuntime();
  const [contextShortId, setContextShortId] = useState<string | null>(null);
  const [whyShortId, setWhyShortId] = useState<string | null>(null);
  const [predictionShortId, setPredictionShortId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [watchHistoryEnabled, setWatchHistoryEnabled] = useState(true);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [provenanceShortId, setProvenanceShortId] = useState<string | null>(null);
  const [creditShortId, setCreditShortId] = useState<string | null>(null);
  const [wellbeing, setWellbeing] = useState<Wellbeing>(() => readWellbeing(typeof window === "undefined" ? null : window.localStorage));
  const [wellbeingOpen, setWellbeingOpen] = useState(false);
  const [cinematic, setCinematic] = useState<Cinematic>(() => readCinematic(typeof window === "undefined" ? null : window.localStorage));
  const [cinematicOpen, setCinematicOpen] = useState(false);
  // Origin marks, loaded for the Short on screen (and the one being shared) and cached. null = no mark to show.
  const [originMarks, setOriginMarks] = useState<Record<string, OriginMark | null>>({});
  const originRequested = useRef<Set<string>>(new Set());
  const ensureOriginMark = useCallback((shortId: string, authorId: string, authorUsername: string | null) => {
    if (originRequested.current.has(shortId)) return;
    originRequested.current.add(shortId);
    void loadFingerprint(shortId).then((fp) => {
      const mark = fp.available ? originMark(verdictFor(shortId, authorId, null, fp.own, fp.matches), fp.own, authorUsername) : null;
      setOriginMarks((current) => ({ ...current, [shortId]: mark }));
    }).catch(() => { originRequested.current.delete(shortId); });
  }, []);
  const [sourcesShortId, setSourcesShortId] = useState<string | null>(null);
  const [turnIntoId, setTurnIntoId] = useState<string | null>(null);
  const [sourceCounts, setSourceCounts] = useState<Record<string, number>>({});
  const sourcesRequested = useRef<Set<string>>(new Set());
  const [cinemaMode, setCinemaMode] = useState(false);
  const [lookShortId, setLookShortId] = useState<string | null>(null);
  // Look around: tilt pans a zoomed frame. Needs a tap first because iOS asks permission for motion sensors.
  useEffect(() => {
    if (!lookShortId || typeof window === "undefined") return undefined;
    const video = document.querySelector<HTMLVideoElement>(`video[data-short-id="${CSS.escape(lookShortId)}"]`);
    if (!video) return undefined;
    const onTilt = (event: DeviceOrientationEvent) => { video.style.transform = lookTransform(panFromTilt(event.gamma)); };
    window.addEventListener("deviceorientation", onTilt);
    return () => { window.removeEventListener("deviceorientation", onTilt); video.style.transform = ""; };
  }, [lookShortId]);
  async function startLookAround(shortId: string) {
    const Orientation = (typeof DeviceOrientationEvent === "undefined" ? null : DeviceOrientationEvent) as (typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> }) | null;
    if (!Orientation) { pushNotification({ title: "Look around unavailable", message: "This device has no motion sensor." }); return; }
    try {
      if (typeof Orientation.requestPermission === "function" && (await Orientation.requestPermission()) !== "granted") { pushNotification({ title: "Look around off", message: "Motion access was not allowed." }); return; }
    } catch { pushNotification({ title: "Look around off", message: "Motion access was not allowed." }); return; }
    setLookShortId(shortId);
  }
  const [voiceOn, setVoiceOn] = useState<boolean>(() => (typeof window === "undefined" ? false : readVoice(window.localStorage)));
  const setVoice = (on: boolean) => { setVoiceOn(on); try { window.localStorage.setItem(VOICE_KEY, on ? "on" : "off"); } catch { /* ignore */ } };
  const pushRef = useRef(pushNotification);
  pushRef.current = pushNotification;
  const voiceUnavailable = useCallback((reason: string) => { setVoiceOn(false); pushRef.current({ title: "Voice control off", message: reason }); }, []);
  const [filmstrip, setFilmstrip] = useState<{ shortId: string; index: number; time: number } | null>(null);
  // Cinema mode hides every control and letterboxes the video. A class on <body> reaches the nav, which lives outside this component.
  useEffect(() => {
    if (!cinemaMode) return undefined;
    document.body.classList.add("fresh-cinema");
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setCinemaMode(false); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.classList.remove("fresh-cinema"); window.removeEventListener("keydown", onKey); };
  }, [cinemaMode]);
  const reducedMotion = typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const changeCinematic = (next: Cinematic) => { setCinematic(next); if (typeof window !== "undefined") writeCinematic(window.localStorage, next); };
  const [nudgeShown, setNudgeShown] = useState(false);
  const [calmDismissed, setCalmDismissed] = useState(false);
  const watchedSecondsRef = useRef(0);
  const changeWellbeing = (next: Wellbeing) => {
    setWellbeing(next);
    watchedSecondsRef.current = 0;
    if (typeof window !== "undefined") writeWellbeing(window.localStorage, next);
  };
  // Foreground watch time only counts while the tab is visible; the reminder is dismissible and never pauses playback.
  useEffect(() => {
    if (wellbeing.nudgeMinutes === 0) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      watchedSecondsRef.current += 1;
      if (nudgeDue(watchedSecondsRef.current, wellbeing.nudgeMinutes)) { watchedSecondsRef.current = 0; setNudgeShown(true); }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [wellbeing.nudgeMinutes]);
  const [captionWriter, setCaptionWriter] = useState<{ shortId: string; duration: number } | null>(null);
  const [privacy, setPrivacy] = useState<ShortsPrivacySettings>({ ...DEFAULT_PRIVACY });
  const [savedOpen, setSavedOpen] = useState(false);
  const [collectionShortId, setCollectionShortId] = useState<string | null>(null);
  const [yourShortId, setYourShortId] = useState<string | null>(null);
  const [momentFor, setMomentFor] = useState<{ shortId: string; index: number; time: number } | null>(null);
  const [durations, setDurations] = useState<Record<string, number>>({});
  const currentShort = shorts[currentIndex] ?? null;
  const currentChapters = useMemo(() => (currentShort ? normalizeChapters(currentShort.chapters, durations[currentShort.id] ?? 0) : []), [currentShort, durations]);
  const [blockSheet, setBlockSheet] = useState<{ target: { id: string; name: string } | null } | null>(null);
  const quiet = useQuietBreak(privacy, Boolean(user && !isGuest));
  useEffect(() => {
    if (!user || isGuest) { setPrivacy({ ...DEFAULT_PRIVACY }); return; }
    let alive = true;
    void loadPrivacy(user.id).then((loaded) => { if (alive) setPrivacy(loaded.settings); }).catch(() => { /* defaults stay in place */ });
    return () => { alive = false; };
  }, [user, isGuest]);
  useEffect(() => {
    if (!user || isGuest) return;
    return startDeviceNotifications(user.id);
  }, [user, isGuest]);
  useEffect(() => {
    if (quiet.reason) document.querySelectorAll("video").forEach((video) => video.pause());
  }, [quiet.reason]);
  async function changeWatchHistory(enabled: boolean) {
    if (!user || isGuest) return;
    const next = { ...prefsRef.current, watchHistoryEnabled: enabled };
    try {
      await saveShortPrefs(user.id, next);
      prefsRef.current = next;
      setWatchHistoryEnabled(enabled);
      pushNotification({ title: enabled ? "Watch History on" : "Watch History paused", message: enabled ? "New watched Shorts can appear in your history and inform recommendations." : "New watch milestones will not be added to your history or taste profile. Existing history is kept.", type: "success" });
    } catch {
      pushNotification({ title: "Watch History setting not saved", message: "Fresh could not save this preference. Try again.", type: "error" });
    }
  }

  async function changeShortDownloadPermission(short: Short) {
    if (!user || isGuest || short.authorId !== user.id) return;
    const next = !short.allowDownload;
    try {
      const saved = await setShortDownloadPermission(user.id, short.id, next);
      setShorts((current) => current.map((item) => item.id === short.id ? { ...item, allowDownload: saved } : item));
      pushNotification({
        title: saved ? "Downloads allowed" : "Downloads disabled",
        message: saved ? "Viewers can now use Fresh's official download action for this Short." : "Fresh's official download action is now hidden for this Short.",
        type: "success",
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      pushNotification({
        title: "Download permission not saved",
        message: /allow_download|schema cache|column/i.test(message)
          ? "This setting is waiting for the Fresh Shorts download-permission database migration."
          : message || "Fresh could not save this setting. Try again.",
        type: "error",
      });
    }
  }

  async function downloadShort(short: Short) {
    if (!short.allowDownload) {
      pushNotification({ title: "Download unavailable", message: "The creator has not allowed downloads for this Short.", type: "error" });
      return;
    }
    try {
      const url = await requestShortDownload(short.id);
      window.location.assign(url);
    } catch (error) {
      pushNotification({
        title: "Download unavailable",
        message: error instanceof Error ? error.message : "Fresh could not prepare this download. Try again.",
        type: "error",
      });
    }
  }

  async function changeCommentsMode(shortId: string, mode: AudienceChoice) {
    const result = await setShortCommentsMode(shortId, mode);
    pushNotification({
      title: result.ok ? "Comment settings saved" : "Comment settings",
      message: result.ok ? (mode === "nobody" ? "Comments are off for this Short." : mode === "following" ? "Only people you follow can comment on this Short." : "Everyone can comment on this Short.") : result.unavailable ? "Comment settings are not available yet." : (explainControlError(result.message) ?? "Fresh could not save that. Try again."),
      type: result.ok ? "success" : "error",
    });
  }
  const [captionsOn, setCaptionsOn] = useState<boolean>(() => readCaptionsOn());
  const [captionTracks, setCaptionTracks] = useState<Record<string, CaptionTrack | null>>({});
  const [captionAllTracks, setCaptionAllTracks] = useState<Record<string, CaptionTrack[]>>({});
  const [captionLangPick, setCaptionLangPick] = useState<Record<string, string>>({});
  const [captionStyle, setCaptionStyle] = useState<CaptionStyle>(() => readCaptionStyle());
  const [captionText, setCaptionText] = useState<string | null>(null);
  const [captionNotice, setCaptionNotice] = useState<string | null>(null);
  const captionFileRef = useRef<HTMLInputElement | null>(null);
  const [dataSaverMode, setDataSaverMode] = useState<DataSaverMode>(() => readDataSaverMode());
  const dataSaverActive = isDataSaverActive(dataSaverMode, readConnectionHint());
  const prefetchRadius = prefetchRadiusFor(dataSaverActive, FRESH_SHORTS_PREFETCH_RADIUS);
  const [soundOn, setSoundOn] = useState<boolean>(() => {
    try { return window.localStorage.getItem(FRESH_FLOW_SOUND_KEY) !== "off"; } catch { return true; }
  });
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [playFlash, setPlayFlash] = useState<{ id: string; paused: boolean; key: number } | null>(null);
  const [heartBurst, setHeartBurst] = useState<{ id: string; key: number; x: number; y: number } | null>(null);
  const [seriesByAuthor, setSeriesByAuthor] = useState<Record<string, SeriesPlaylist[]>>({});
  const [seriesAutoplay, setSeriesAutoplay] = useState<boolean>(() => (typeof window === "undefined" ? true : readSeriesAutoplay(window.localStorage)));
  const [autoAdvance, setAutoAdvance] = useState<boolean>(() => (typeof window === "undefined" ? false : readAutoAdvance(window.localStorage)));
  const [holdSpeed, setHoldSpeed] = useState<string | null>(null);
  const tapPointRef = useRef<{ x: number; y: number }>({ x: 50, y: 50 });
  const holdSpeedRef = useRef<{ video: HTMLVideoElement; rate: number } | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const lastTapRef = useRef<{ id: string; at: number; count: number } | null>(null);
  // More actions sections: the everyday ones are open; library, moderation, create, safety and about start collapsed.
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(() => new Set(["about", "library", "moderation", "create", "safety"]));
  const sectionOpen = (id: string) => !collapsedSections.has(id);
  const sectionHeading = (id: string, label: string) => (
    <button type="button" aria-expanded={sectionOpen(id)} onClick={() => setCollapsedSections((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; })} className="fresh-flow-advanced-heading">{label}</button>
  );
  const holdTimerRef = useRef<number | null>(null);
  const holdFiredRef = useRef(false);
  const tapTimerRef = useRef<number | null>(null);
  const flashKeyRef = useRef(0);

  const track = (event: FreshFlowTelemetryEvent, mediaId: string, positionMs?: number, durationMs?: number) => {
    telemetryRef.current.push({ event, mediaId, world: "short", sessionId: sessionIdRef.current, positionMs, durationMs });
    if (telemetryRef.current.size() >= 10) void flushTelemetry();
  };

  const tasteRef = useRef<TasteProfile | null>(null);
  const tuningRef = useRef<FeedTuning>(NEUTRAL_TUNING);
  const [tuning, setTuning] = useState<FeedTuning>(NEUTRAL_TUNING);
  useEffect(() => {
    const next = user && !isGuest ? loadTuning(user.id) : NEUTRAL_TUNING;
    tuningRef.current = next;
    setTuning(next);
  }, [user, isGuest]);
  const changeTuning = (next: FeedTuning) => {
    tuningRef.current = next;
    setTuning(next);
    if (user && !isGuest) saveTuning(user.id, next);
  };
  const [openCreatorId, setOpenCreatorId] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<Short | null>(null);
  const [shareTarget, setShareTarget] = useState<Short | null>(null);
  useEffect(() => { if (currentShort) ensureOriginMark(currentShort.id, currentShort.authorId, currentShort.authorUsername ?? null); }, [currentShort, ensureOriginMark]);
  useEffect(() => {
    if (!currentShort || sourcesRequested.current.has(currentShort.id)) return;
    sourcesRequested.current.add(currentShort.id);
    const id = currentShort.id;
    void loadSources(id).then((list) => setSourceCounts((current) => ({ ...current, [id]: list.length }))).catch(() => sourcesRequested.current.delete(id));
  }, [currentShort]);
  useEffect(() => { if (shareTarget) ensureOriginMark(shareTarget.id, shareTarget.authorId, shareTarget.authorUsername ?? null); }, [shareTarget, ensureOriginMark]);
  const [recoOpen, setRecoOpen] = useState(false);
  const [expandedCaptions, setExpandedCaptions] = useState<Set<string>>(new Set());
  const [playbackFor, setPlaybackFor] = useState<{ index: number; rate: number } | null>(null);
  const [topicPage, setTopicPage] = useState<{ kind: TopicKind; value: string } | null>(null);
  const mutedCreatorsRef = useRef<Set<string>>(new Set());
  const prefsRef = useRef<ShortPrefs>(EMPTY_PREFS);
  const shortsRef = useRef<Short[]>([]);
  shortsRef.current = shorts;

  /** Start the feed on a specific Short (from Explore, Search or a creator profile). */
  const focusRequestedShort = async () => {
    const id = consumeOpenShortRequest();
    if (!id) return;
    const index = shortsRef.current.findIndex((item) => item.id === id);
    const container = containerRef.current;
    if (index >= 0) {
      container?.scrollTo({ top: index * container.clientHeight, behavior: "instant" });
      setCurrentIndex(index);
      return;
    }
    try {
      const result = await loadFreshFlowShorts(user?.id ?? null, isGuest, { shortIds: [id] });
      if (result.shorts.length === 0) { setUnavailableNotice(true); return; }
      setShorts((current) => [result.shorts[0], ...current.filter((item) => item.id !== id)]);
      setCurrentIndex(0);
      containerRef.current?.scrollTo({ top: 0, behavior: "instant" });
    } catch { setUnavailableNotice(true); }
  };

  const flushTelemetry = async () => {
    if (!user || isGuest || telemetryRef.current.size() === 0) return;
    const records = telemetryRef.current.drain();
    try {
      await recordFreshFlowEvents(records.map((record) => ({
        actorId: user.id,
        mediaId: record.mediaId,
        world: record.world,
        event: record.event,
        sessionId: record.sessionId,
        positionMs: record.positionMs,
        durationMs: record.durationMs,
      })));
    } catch {
      // Telemetry must never block media playback.
    }
  };

  const load = async (tab: SubTab, mode: FilterMode) => {
    setLoading(true);
    setError(null);
    pageRef.current = 0;
    try {
      const options: FreshFlowLoadOptions = { limit: FRESH_FLOW_SHORTS_PAGE_SIZE, offset: 0 };
      const category = shortDiscoveryToCategory(tab);
      if (category) options.category = category;
      const result = await loadFreshFlowShorts(user?.id ?? null, isGuest, options);
      if (user && !isGuest) {
        prefsRef.current = await loadShortPrefs(user.id);
        setWatchHistoryEnabled(prefsRef.current.watchHistoryEnabled);
        // Blocked accounts are hidden from the feed the same way muted creators are.
        const blockedIds = await loadBlockedIds(user.id);
        mutedCreatorsRef.current = new Set([...prefsRef.current.mutedCreators, ...blockedIds]);
      } else { prefsRef.current = EMPTY_PREFS; setWatchHistoryEnabled(true); mutedCreatorsRef.current = new Set(); }
      let candidates = result.shorts.filter((s) => !mutedCreatorsRef.current.has(s.authorId));
      if (tab === "following") candidates = candidates.filter((s) => s.isFollowingAuthor);
      else if (tab === "friends") {
        if (!user || isGuest) candidates = [];
        else {
          const friendIds = new Set(await getFriendAuthorIds(user.id));
          candidates = candidates.filter((s) => friendIds.has(s.authorId));
        }
      } else if (mode === "social") {
        if (!user || isGuest) candidates = [];
        else {
          const socialIds = new Set(await getSocialAuthorIds(user.id));
          candidates = candidates.filter((s) => socialIds.has(s.authorId));
        }
      }
      // Fresh Picks is discovery: personalised ranking over creators you do not already follow.
      if (tab === "more") candidates = candidates.filter((s) => !s.isFollowingAuthor);
      if (user && !isGuest && (tab === "for-you" || tab === "more")) { await flushTelemetry(); tasteRef.current = await loadTasteProfile(user.id, prefsRef.current.tasteResetAt); }
      else if (!user || isGuest) tasteRef.current = null;
      const rankedBase =
        tab === "trending"
          ? rankTrending(candidates)
          : tab === "for-you" || tab === "more"
            ? rankPersonal(candidates, tasteRef.current ?? EMPTY_TASTE, viewedRef.current, tuningRef.current)
            : rankFreshFlow(candidates);
      const ranked = applyShortFilters(applyShortPrefs(rankedBase, prefsRef.current), shortFiltersRef.current);
      setShorts(ranked);
      setSavedIds(new Set(result.savedIds));
      replaceQueue(ranked.map((short) => ({
        id: short.id,
        kind: "short",
        world: "short",
        authorId: short.authorId,
        title: short.caption || "Fresh Short",
        description: short.caption || "",
        mediaUrl: short.videoUrl,
        posterUrl: null,
        createdAt: new Date().toISOString(),
        safety: "approved",
      })), null, result.shorts.length >= FRESH_FLOW_SHORTS_PAGE_SIZE);
      setHasMore(result.shorts.length >= FRESH_FLOW_SHORTS_PAGE_SIZE);
      if (user && !isGuest) {
        try {
          setGiftTotals(await getGiftTotals(ranked.map((s) => s.id)));
        } catch {
          /* ignore */
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load Fresh Flow.");
    } finally {
      setLoading(false);
    }
  };

  const loadMore = async () => {
    if (loadMoreInFlightRef.current || !hasMore || !navigator.onLine) return;
    loadMoreInFlightRef.current = true;
    const nextPage = pageRef.current + 1;
    try {
      const options: FreshFlowLoadOptions = {
        limit: FRESH_FLOW_SHORTS_PAGE_SIZE,
        offset: nextPage * FRESH_FLOW_SHORTS_PAGE_SIZE,
      };
      const category = shortDiscoveryToCategory(subTab);
      if (category) options.category = category;
      const result = await loadFreshFlowShorts(user?.id ?? null, isGuest, options);
      let candidates = result.shorts.filter((s) => !mutedCreatorsRef.current.has(s.authorId));
      if (subTab === "following") candidates = candidates.filter((s) => s.isFollowingAuthor);
      else if (subTab === "friends") {
        if (!user || isGuest) candidates = [];
        else {
          const friendIds = new Set(await getFriendAuthorIds(user.id));
          candidates = candidates.filter((s) => friendIds.has(s.authorId));
        }
      } else if (filterMode === "social") {
        if (!user || isGuest) candidates = [];
        else {
          const socialIds = new Set(await getSocialAuthorIds(user.id));
          candidates = candidates.filter((s) => socialIds.has(s.authorId));
        }
      }
      if (subTab === "more") candidates = candidates.filter((s) => !s.isFollowingAuthor);
      const rankedBase =
        subTab === "trending"
          ? rankTrending(candidates)
          : subTab === "for-you" || subTab === "more"
            ? rankPersonal(candidates, tasteRef.current ?? EMPTY_TASTE, viewedRef.current, tuningRef.current)
            : rankFreshFlow(candidates);
      const ranked = applyShortFilters(applyShortPrefs(rankedBase, prefsRef.current), shortFiltersRef.current);
      setShorts((current) => {
        const existing = new Set(current.map((s) => s.id));
        return [...current, ...ranked.filter((s) => !existing.has(s.id))];
      });
      appendQueue(ranked.map((short) => ({
        id: short.id,
        kind: "short",
        world: "short",
        authorId: short.authorId,
        title: short.caption || "Fresh Short",
        description: short.caption || "",
        mediaUrl: short.videoUrl,
        posterUrl: null,
        createdAt: new Date().toISOString(),
        safety: "approved",
      })), null, result.shorts.length >= FRESH_FLOW_SHORTS_PAGE_SIZE);
      pageRef.current = nextPage;
      setHasMore(result.shorts.length >= FRESH_FLOW_SHORTS_PAGE_SIZE);
    } catch {
      /* keep current feed */
    } finally {
      loadMoreInFlightRef.current = false;
    }
  };

  useEffect(() => {
    try { window.sessionStorage.setItem("fresh-flow-short-filters", shortFiltersKey); } catch { /* filters just reset next visit */ }
    void load(subTab, filterMode);
  }, [subTab, filterMode, user?.id, isGuest, shortFiltersKey]);

  useFreshFlowFeedRefresh(() => {
    void load(subTab, filterMode);
  });

  // Offline awareness: show the state, and reload the feed by itself when the connection returns.
  useEffect(() => {
    const goOnline = () => { setOnline(true); void load(subTab, filterMode); };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => { window.removeEventListener("online", goOnline); window.removeEventListener("offline", goOffline); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab, filterMode, user?.id, isGuest]);

  useEffect(() => {
    if (!loading) void focusRequestedShort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  useEffect(() => {
    const onOpenShort = () => { void focusRequestedShort(); };
    const onOpenCreator = (event: Event) => {
      const authorId = (event as CustomEvent<{ authorId?: string }>).detail?.authorId;
      if (authorId) setOpenCreatorId(authorId);
    };
    window.addEventListener("fresh-shorts-open-short", onOpenShort);
    window.addEventListener("fresh-shorts-open-creator", onOpenCreator);
    try {
      const pending = sessionStorage.getItem("fresh-shorts-open-creator");
      if (pending) { sessionStorage.removeItem("fresh-shorts-open-creator"); setOpenCreatorId(pending); }
    } catch { /* ignore */ }
    return () => {
      window.removeEventListener("fresh-shorts-open-short", onOpenShort);
      window.removeEventListener("fresh-shorts-open-creator", onOpenCreator);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || shorts.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const candidates = entries
          .map((entry) => ({
            index: Number((entry.target as HTMLElement).dataset.index),
            ratio: entry.intersectionRatio,
          }))
          .filter((candidate) => Number.isFinite(candidate.index));
        const activeIndex = getActiveIndex(candidates);
        if (activeIndex < 0) return;
        setCurrentIndex((previous) => (previous === activeIndex ? previous : activeIndex));
        if (shorts[activeIndex]) {
          // Keep the address bar on the playing Short so the page can be refreshed, bookmarked and shared.
          const address = addressForPlayingShort(window.location.pathname, shorts[activeIndex].id);
          if (address) { try { window.history.replaceState(window.history.state, "", address); } catch { /* address stays as it was */ } }
          viewedRef.current.add(shorts[activeIndex].id);
          setRuntimeActive(shorts[activeIndex].id);
          telemetryRef.current.push({
            event: "impression",
            mediaId: shorts[activeIndex].id,
            world: "short",
            sessionId: sessionIdRef.current,
          });
          if (telemetryRef.current.size() >= 10) void flushTelemetry();
        }
      },
      { root: container, threshold: [0, 0.6, 1] },
    );
    container.querySelectorAll<HTMLElement>(".fresh-flow-item").forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, [shorts.length]);

  useEffect(() => {
    return () => {
      if (tapTimerRef.current !== null) window.clearTimeout(tapTimerRef.current);
      void flushTelemetry();
    };
  }, [user?.id, isGuest]);

  useEffect(() => {
    try {
      sessionStorage.setItem(FRESH_FLOW_POSITION_KEY, JSON.stringify({ subTab, filterMode, currentIndex }));
    } catch {
      /* ignore */
    }
  }, [subTab, filterMode, currentIndex]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const onScroll = () => {
      if (shouldFetchNextPage(currentIndex, shorts.length, hasMore)) {
        void loadMore();
      }
    };
    container.addEventListener("scroll", onScroll, { passive: true });
    return () => container.removeEventListener("scroll", onScroll);
  }, [currentIndex, shorts.length, hasMore, subTab, filterMode]);

  // Exactly one video plays. Sound is on after the first gesture; if the browser
  // blocks unmuted autoplay we fall back to muted playback and say so.
  useEffect(() => {
    const nodes = containerRef.current?.querySelectorAll<HTMLVideoElement>("video[data-short-id]") ?? [];
    const videos = new Map<number, HTMLVideoElement>();
    nodes.forEach((video) => {
      const index = Number(video.closest<HTMLElement>(".fresh-flow-item")?.dataset.index);
      if (Number.isFinite(index)) videos.set(index, video);
    });
    videos.forEach((video, index) => {
      if (index !== currentIndex) {
        video.muted = true;
        if (!video.paused) video.pause();
      }
    });
    releaseDistantMedia(videos, currentIndex, prefetchRadius + 2);
    const active = videos.get(currentIndex);
    if (!active) return;
    if (openCreatorId) { active.pause(); return; }
    let cancelled = false;
    active.muted = !soundOn;
    void active.play().then(() => {
      if (!cancelled) setSoundBlocked(false);
    }).catch(async () => {
      if (cancelled || active.muted) return;
      active.muted = true;
      if (soundOn) setSoundBlocked(true);
      try { await active.play(); } catch { /* playback needs a tap; the tap layer starts it */ }
    });
    return () => { cancelled = true; };
  }, [currentIndex, shorts, soundOn, openCreatorId, prefetchRadius]);

  // Pause when the tab/app is hidden; resume the active video when it returns.
  useEffect(() => {
    const onVisibility = () => {
      const video = containerRef.current?.querySelector<HTMLVideoElement>(`.fresh-flow-item[data-index="${currentIndex}"] video`);
      if (!video) return;
      if (document.hidden) { video.pause(); void flushTelemetry(); }
      else void video.play().catch(() => undefined);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [currentIndex, user?.id, isGuest]);

  // Watch behavior for the active Short: quartiles, loop completions and skips.
  const activeShortId = shorts[currentIndex]?.id;
  const activeAuthorId = shorts[currentIndex]?.authorId;
  const activeSeries = activeShortId && activeAuthorId ? seriesPosition(seriesByAuthor[activeAuthorId] ?? [], activeShortId) : null;
  function toggleSeriesAutoplay() {
    const next = !seriesAutoplay;
    setSeriesAutoplay(next);
    try { window.localStorage.setItem(SERIES_AUTOPLAY_KEY, next ? "on" : "off"); } catch { /* ignore */ }
  }
  // Look up the creator's public playlists once, so a Short in a playlist can show "Part N of M".
  useEffect(() => {
    if (!activeAuthorId || activeAuthorId in seriesByAuthor) return;
    let cancelled = false;
    loadCreatorPlaylists(activeAuthorId)
      .then((lists) => { if (!cancelled) setSeriesByAuthor((all) => ({ ...all, [activeAuthorId]: lists })); })
      .catch(() => { if (!cancelled) setSeriesByAuthor((all) => ({ ...all, [activeAuthorId]: [] })); });
    return () => { cancelled = true; };
  }, [activeAuthorId, seriesByAuthor]);
  const activeShortTracks = activeShortId ? captionAllTracks[activeShortId] ?? [] : [];
  const pickedLanguage = activeShortId ? captionLangPick[activeShortId] : undefined;
  const activeCaptionTrack = activeShortId
    ? (pickedLanguage ? activeShortTracks.find((t) => t.language === pickedLanguage) : null) ?? captionTracks[activeShortId] ?? null
    : null;
  function updateCaptionStyle(next: CaptionStyle) { setCaptionStyle(next); writeCaptionStyle(next); }

  // Look up real stored captions for the Short on screen (once per Short).
  useEffect(() => {
    if (!activeShortId || activeShortId in captionTracks) return;
    let cancelled = false;
    loadCaptionTracks(activeShortId)
      .then((tracks) => { if (!cancelled) { setCaptionAllTracks((all) => ({ ...all, [activeShortId]: tracks })); setCaptionTracks((all) => ({ ...all, [activeShortId]: pickTrack(tracks, navigator.language) })); } })
      .catch(() => { if (!cancelled) setCaptionTracks((all) => ({ ...all, [activeShortId]: null })); });
    return () => { cancelled = true; };
  }, [activeShortId, captionTracks]);

  // Follow the playing video and show the cue that covers the current time.
  useEffect(() => {
    setCaptionText(null);
    if (!captionsOn || !activeCaptionTrack || !activeShortId) return;
    const video = containerRef.current?.querySelector<HTMLVideoElement>(`video[data-short-id="${activeShortId}"]`);
    if (!video) return;
    const cues = activeCaptionTrack.cues;
    const update = () => setCaptionText((previous) => { const next = activeCue(cues, video.currentTime)?.text ?? null; return next === previous ? previous : next; });
    update();
    video.addEventListener("timeupdate", update);
    video.addEventListener("seeked", update);
    return () => { video.removeEventListener("timeupdate", update); video.removeEventListener("seeked", update); };
  }, [captionsOn, activeCaptionTrack, activeShortId]);

  async function importCaptionFile(file: File, short: Short) {
    if (!user) return;
    try {
      const parsed = parseCaptionFile(await file.text());
      if (parsed.error) { setCaptionNotice(parsed.error); return; }
      const language = (navigator.language || "en").toLowerCase().split("-")[0];
      await saveCreatorCaptions({ shortId: short.id, userId: user.id, language, cues: parsed.cues });
      setCaptionTracks((all) => ({ ...all, [short.id]: { language, cues: parsed.cues } }));
      setCaptionsOn(true); writeCaptionsOn(true);
      setCaptionNotice(`Captions saved (${parsed.cues.length} lines).`);
    } catch (cause) {
      setCaptionNotice(cause instanceof Error && cause.message ? `Captions could not be saved: ${cause.message}` : "Captions could not be saved.");
    }
  }
  async function saveTypedCaptions(shortId: string, cues: CaptionCue[], spokenLanguage?: string) {
    if (!user) throw new Error("Sign in first.");
    const language = spokenLanguage || (navigator.language || "en").toLowerCase().split("-")[0];
    await saveCreatorCaptions({ shortId, userId: user.id, language, cues });
    setCaptionTracks((all) => ({ ...all, [shortId]: { language, cues } }));
    setCaptionsOn(true); writeCaptionsOn(true);
    setCaptionNotice(`Captions saved (${cues.length} lines).`);
  }

  function openCaptionWriter(short: Short) {
    const item = containerRef.current?.querySelector<HTMLElement>(`.fresh-flow-item[data-index="${currentIndex}"]`);
    const video = item?.querySelector<HTMLVideoElement>("video");
    const duration = video && Number.isFinite(video.duration) ? video.duration : short.durationSeconds ?? 0;
    setAdvancedOpen(false);
    setCaptionWriter({ shortId: short.id, duration });
  }

  useEffect(() => {
    if (!activeShortId) return;
    const item = containerRef.current?.querySelector<HTMLElement>(`.fresh-flow-item[data-index="${currentIndex}"]`);
    const video = item?.querySelector<HTMLVideoElement>("video");
    if (!item || !video) return;
    const fill = item.querySelector<HTMLElement>(".fresh-flow-progress-fill");
    let tracker = new WatchTracker();
    let historyWasEnabled = prefsRef.current.watchHistoryEnabled;
    let started = false;
    const onTime = () => {
      const durationMs = video.duration * 1000;
      const positionMs = video.currentTime * 1000;
      if (!Number.isFinite(durationMs) || durationMs <= 0) return;
      if (fill) fill.style.width = `${Math.min(100, (positionMs / durationMs) * 100)}%`;
      if (video.paused) return;
      if (!started) { started = true; track("play_start", activeShortId, positionMs, durationMs); }
      const historyEnabled = prefsRef.current.watchHistoryEnabled;
      if (historyEnabled !== historyWasEnabled) {
        tracker = new WatchTracker();
        historyWasEnabled = historyEnabled;
      }
      if (historyEnabled) {
        const tick = tracker.update(positionMs, durationMs);
        for (const milestone of tick.milestones) track(milestone, activeShortId, positionMs, durationMs);
        if (tick.completedLoop) track("complete", activeShortId, positionMs, durationMs);
      }
    };
    video.addEventListener("timeupdate", onTime);
    return () => {
      video.removeEventListener("timeupdate", onTime);
      if (!started) return;
      const durationMs = video.duration * 1000;
      if (historyWasEnabled && tracker.leave(durationMs) === "skip") track("skip", activeShortId, Math.round(video.currentTime * 1000), Number.isFinite(durationMs) ? Math.round(durationMs) : undefined);
    };
  }, [activeShortId]);

  // Desktop/keyboard paging: ↓ / PageDown / J next, ↑ / PageUp / K previous.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.closest("input, textarea, select, [contenteditable='true']") || target.closest("[role='dialog']"))) return;
      const container = containerRef.current;
      if (!container) return;
      const next = event.key === "ArrowDown" || event.key === "PageDown" || event.key.toLowerCase() === "j";
      const previous = event.key === "ArrowUp" || event.key === "PageUp" || event.key.toLowerCase() === "k";
      if (!next && !previous) return;
      event.preventDefault();
      const target_index = Math.max(0, Math.min(shorts.length - 1, currentIndex + (next ? 1 : -1)));
      container.scrollTo({ top: target_index * container.clientHeight, behavior: "smooth" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [currentIndex, shorts.length]);

  useEffect(() => {
    if (restoreIndexRef.current != null && shorts.length > restoreIndexRef.current) {
      const idx = restoreIndexRef.current;
      restoreIndexRef.current = null;
      setCurrentIndex(idx);
      const el = containerRef.current?.querySelector(`[data-index="${idx}"]`);
      el?.scrollIntoView({ block: "nearest" });
    }
  }, [shorts.length]);

  async function handleReaction(shortId: string, kind: UniversalReactionKind) {
    if (!user || isGuest) {
      pushNotification({ title: "Sign in to react", message: "Sign in to react to Fresh Shorts." });
      return;
    }
    const current = shorts.find((short) => short.id === shortId);
    if (!current) return;
    const previous = current.myReaction as UniversalReactionKind | null | undefined;
    try {
      if (previous === kind) {
        await removeShortInteraction(user.id, shortId, "react");
        setShorts((prev) =>
          prev.map((s) =>
            s.id === shortId
              ? {
                  ...s,
                  myReaction: null,
                  reactionBreakdown: {
                    ...s.reactionBreakdown,
                    [kind]: Math.max(0, (s.reactionBreakdown[kind] ?? 0) - 1),
                  },
                }
              : s,
          ),
        );
        return;
      }

      await interactWithShort(user.id, shortId, "react", { reaction: kind });
      track("like", shortId);
      setShorts((prev) =>
        prev.map((s) =>
          s.id === shortId
            ? {
                ...s,
                myReaction: kind,
                reactionBreakdown: {
                  ...s.reactionBreakdown,
                  ...(previous
                    ? { [previous]: Math.max(0, (s.reactionBreakdown[previous] ?? 0) - 1) }
                    : {}),
                  [kind]: (s.reactionBreakdown[kind] ?? 0) + 1,
                },
              }
            : s,
        ),
      );
    } catch (error) {
      pushNotification({
        title: "Reaction failed",
        message: error instanceof Error ? error.message : "Fresh could not save your reaction. Try again.",
        type: "error",
      });
    }
  }

  async function handleGift(short: Short, amountMinor: string) {
    if (!user || isGuest) {
      pushNotification({ title: "Sign in to send gifts", message: "Sign in to send gifts to creators." });
      return;
    }
    if (short.authorId === user.id) {
      pushNotification({ title: "Gift unavailable", message: "You cannot send a gift to yourself." });
      return;
    }
    try {
      await sendGift(short.id, short.authorId, amountMinor);
      const totals = await getGiftTotals([short.id]);
      setGiftTotals((prev) => {
        const next = new Map(prev);
        const t = totals.get(short.id);
        if (t) next.set(short.id, t);
        return next;
      });
      pushNotification({ title: "Gift sent", message: "Your gift was recorded successfully.", type: "success" });
    } catch (error) {
      pushNotification({
        title: "Gift failed",
        message: error instanceof Error ? error.message : "Fresh could not send the gift. Try again.",
        type: "error",
      });
    }
  }

  async function handleFollow(short: Short) {
    if (!user || isGuest) { pushNotification({ title: "Sign in to follow", message: "Follow creators and keep their content in your Following feed." }); return; }
    const next = !followingAuthors.has(short.authorId);
    try {
      await setAuthorFollow(user.id, short.authorId, next);
      setFollowingAuthors((current) => { const copy = new Set(current); if (next) copy.add(short.authorId); else copy.delete(short.authorId); return copy; });
      pushNotification({ title: next ? "Following creator" : "Unfollowed creator", message: `@${short.authorUsername} is ${next ? "now in" : "removed from"} your Following feed.` });
    } catch (error) {
      pushNotification({ title: "Follow failed", message: error instanceof Error ? error.message : "Fresh could not update the follow right now." });
    }
  }

  function activeVideo(index: number): HTMLVideoElement | null {
    return containerRef.current?.querySelector<HTMLVideoElement>(`.fresh-flow-item[data-index="${index}"] video`) ?? null;
  }

  function runVoiceCommand(command: VoiceCommand) {
    const short = shorts[currentIndex];
    const container = containerRef.current;
    if (command === "stop") { setVoice(false); return; }
    if (command === "cinema") { setCinemaMode(true); return; }
    if (command === "exit-cinema") { setCinemaMode(false); return; }
    if (!short) return;
    haptic(10);
    if (command === "next" && container && currentIndex < shorts.length - 1) container.scrollTo({ top: (currentIndex + 1) * container.clientHeight, behavior: "smooth" });
    else if (command === "previous" && container && currentIndex > 0) container.scrollTo({ top: (currentIndex - 1) * container.clientHeight, behavior: "smooth" });
    else if (command === "pause") activeVideo(currentIndex)?.pause();
    else if (command === "play") void activeVideo(currentIndex)?.play().catch(() => undefined);
    else if (command === "like") { if (short.myReaction !== "like") void handleReaction(short.id, "like" as UniversalReactionKind); }
    else if (command === "save") void handleSave(short);
    else if (command === "comments") setOpenCommentsFor(short.id);
    else if (command === "ask") { const t = activeVideo(currentIndex)?.currentTime ?? 0; openFreshAI(buildMomentGoal({ caption: short.caption ?? "", authorUsername: short.authorUsername }, t, chapterAt(currentChapters, t)?.label ?? null)); }
  }

  function togglePlayback(short: Short, index: number) {
    const video = activeVideo(index);
    if (!video) return;
    flashKeyRef.current += 1;
    if (video.paused) {
      void video.play().catch(() => undefined);
      setPlayFlash({ id: short.id, paused: false, key: flashKeyRef.current });
    } else {
      video.pause();
      setPlayFlash({ id: short.id, paused: true, key: flashKeyRef.current });
    }
  }

  /** Single tap = play/pause, double tap = like (never un-like), like TikTok. */
  function startHold(event: React.PointerEvent<HTMLElement>, short: Short, index: number) {
    holdFiredRef.current = false;
    const rect = event.currentTarget.getBoundingClientRect();
    tapPointRef.current = { x: ((event.clientX - rect.left) / Math.max(1, rect.width)) * 100, y: ((event.clientY - rect.top) / Math.max(1, rect.height)) * 100 };
    const speedZone = isHoldSpeedZone(event.clientX, rect.left, rect.width);
    if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      holdFiredRef.current = true;
      haptic(12);
      if (speedZone) {
        // Hold the right third of the video: play at 2x until the finger lifts.
        const video = activeVideo(index);
        if (video) { holdSpeedRef.current = { video, rate: video.playbackRate }; video.playbackRate = HOLD_SPEED_RATE; setHoldSpeed(short.id); }
      } else {
        setAdvancedOpen(true);
      }
    }, 450);
  }
  function cancelHold() {
    if (holdTimerRef.current !== null) { window.clearTimeout(holdTimerRef.current); holdTimerRef.current = null; }
    const active = holdSpeedRef.current;
    if (active) { active.video.playbackRate = active.rate; holdSpeedRef.current = null; setHoldSpeed(null); }
  }
  function handleTap(short: Short, index: number) {
    const now = Date.now();
    const last = lastTapRef.current;
    if (last && last.id === short.id && last.count === 2 && now - last.at < DOUBLE_TAP_MS) {
      // Triple tap = open the More actions panel (Download, Remix, Collection, Sound, Report...).
      lastTapRef.current = null;
      setAdvancedOpen(true);
      return;
    }
    if (last && last.id === short.id && last.count === 1 && now - last.at < DOUBLE_TAP_MS) {
      lastTapRef.current = { id: short.id, at: now, count: 2 };
      if (tapTimerRef.current !== null) { window.clearTimeout(tapTimerRef.current); tapTimerRef.current = null; }
      flashKeyRef.current += 1;
      setHeartBurst({ id: short.id, key: flashKeyRef.current, x: tapPointRef.current.x, y: tapPointRef.current.y });
      haptic(14);
      if (short.myReaction !== "like") void handleReaction(short.id, "like" as UniversalReactionKind);
      return;
    }
    lastTapRef.current = { id: short.id, at: now, count: 1 };
    if (tapTimerRef.current !== null) window.clearTimeout(tapTimerRef.current);
    tapTimerRef.current = window.setTimeout(() => {
      tapTimerRef.current = null;
      lastTapRef.current = null;
      togglePlayback(short, index);
    }, DOUBLE_TAP_MS);
  }

  function setRate(rate: number) {
    if (!playbackFor) return;
    const video = activeVideo(playbackFor.index);
    if (video) video.playbackRate = rate;
    setPlaybackFor({ ...playbackFor, rate });
  }

  function seekFromPointer(event: React.PointerEvent<HTMLDivElement>, index: number) {
    event.stopPropagation();
    const video = activeVideo(index);
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    video.currentTime = seekRatio(event.clientX, rect.left, rect.width) * video.duration;
  }
  /** Drag along the bar to scrub: the pointer is captured so the Short does not scroll while scrubbing. */
  function scrubStart(event: React.PointerEvent<HTMLDivElement>, index: number) {
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* capture is optional */ }
    seekFromPointer(event, index);
  }
  function scrubMove(event: React.PointerEvent<HTMLDivElement>, index: number) {
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) seekFromPointer(event, index);
  }
  function toggleAutoAdvance() {
    const next = !autoAdvance;
    setAutoAdvance(next);
    try { window.localStorage.setItem(AUTO_ADVANCE_KEY, next ? "on" : "off"); } catch { /* ignore */ }
  }
  /** With auto-advance on, a finished Short moves to the next one instead of looping. */
  function advanceFrom(index: number) {
    if (!autoAdvance || index !== currentIndex || index >= shorts.length - 1) return;
    const container = containerRef.current;
    container?.scrollTo({ top: (index + 1) * container.clientHeight, behavior: "smooth" });
  }

  function toggleSound() {
    const next = !soundOn;
    setSoundOn(next);
    setSoundBlocked(false);
    try { window.localStorage.setItem(FRESH_FLOW_SOUND_KEY, next ? "on" : "off"); } catch { /* ignore */ }
  }

  /** Called from a real tap, so the browser allows unmuted playback now. */
  function enableSound(index: number) {
    const video = activeVideo(index);
    setSoundOn(true);
    setSoundBlocked(false);
    try { window.localStorage.setItem(FRESH_FLOW_SOUND_KEY, "on"); } catch { /* ignore */ }
    if (video) { video.muted = false; void video.play().catch(() => undefined); }
  }

  async function handleSave(short: Short) {
    if (!user || isGuest) { pushNotification({ title: "Sign in to save", message: "Sign in to save Shorts to your collection." }); return; }
    const saved = savedIds.has(short.id);
    haptic(10);
    try {
      if (saved) await removeShortInteraction(user.id, short.id, "save");
      else await interactWithShort(user.id, short.id, "save");
      setSavedIds((current) => { const next = new Set(current); if (saved) next.delete(short.id); else next.add(short.id); return next; });
      if (!saved) track("save", short.id);
    } catch (error) {
      pushNotification({ title: "Save failed", message: error instanceof Error ? error.message : "Fresh could not update your saved Shorts.", type: "error" });
    }
  }

  async function handleRepost(short: Short) {
    setAdvancedOpen(false);
    if (!user || isGuest) { pushNotification({ title: "Sign in to repost", message: "Sign in to share Shorts with your followers." }); return; }
    if (short.authorId === user.id) { pushNotification({ title: "Repost unavailable", message: "You cannot repost your own Short." }); return; }
    const reposted = Boolean(short.repostedByMe);
    haptic(10);
    try {
      if (reposted) await removeShortInteraction(user.id, short.id, "repost");
      else await interactWithShort(user.id, short.id, "repost");
      setShorts((prev) => prev.map((item) => item.id === short.id ? { ...item, repostedByMe: !reposted, repostCount: Math.max(0, item.repostCount + (reposted ? -1 : 1)) } : item));
    } catch (error) {
      pushNotification({ title: "Repost failed", message: error instanceof Error ? error.message : "Fresh could not update your repost.", type: "error" });
    }
  }

  function handleShare(short: Short) {
    setAdvancedOpen(false);
    setShareTarget(short);
  }

  function recordShare(short: Short, channel: "messages" | "copy" | "native") {
    track("share", short.id);
    if (user && !isGuest) void interactWithShort(user.id, short.id, "share", { payload: { channel } }).catch(() => undefined);
  }

  function handleNotInterested(short: Short) {
    setAdvancedOpen(false);
    // Recorded as a skip so ranking learns from it; hides the item for this session.
    track("skip", short.id);
    setShorts((prev) => prev.filter((item) => item.id !== short.id));
    pushNotification({ title: "Hidden", message: "This Short is hidden for now." });
  }

  function handleReported(short: Short) {
    track("skip", short.id);
    setShorts((prev) => prev.filter((item) => item.id !== short.id));
    pushNotification({ title: "Report sent", message: "Thanks. The Short is hidden for you and saved for review.", type: "success" });
  }

  async function handleMuteCreator(short: Short) {
    setAdvancedOpen(false);
    if (!user || isGuest) { pushNotification({ title: "Sign in to mute", message: "Muted creators are saved to your account.", type: "error" }); return; }
    try {
      mutedCreatorsRef.current = await setCreatorMuted(user.id, short.authorId, true);
      prefsRef.current = { ...prefsRef.current, mutedCreators: [...mutedCreatorsRef.current] };
      setShorts((prev) => prev.filter((item) => item.authorId !== short.authorId));
      pushNotification({ title: `Muted @${short.authorUsername}`, message: "You won't see their Shorts in your feed.", type: "success" });
    } catch {
      pushNotification({ title: "Mute failed", message: "Fresh could not save this. Try again.", type: "error" });
    }
  }

  /** Show more / less / hide topic: saved to the viewer's own preferences and applied to the feed right away. */
  async function updateTopicPrefs(short: Short, mode: "more" | "less" | "hide", onlyTag?: string) {
    setAdvancedOpen(false);
    if (!user || isGuest) { pushNotification({ title: "Sign in to tune your feed", message: "Recommendation controls are saved to your account.", type: "error" }); return; }
    const tags = onlyTag ? [onlyTag] : hashtagsOf(short.caption || "");
    if (tags.length === 0) {
      pushNotification({ title: "No topic on this Short", message: "It has no hashtags, so Fresh can't tell what to change. Not interested still teaches your feed." });
      return;
    }
    const current = prefsRef.current;
    const next: ShortPrefs = mode === "more"
      ? { ...current, interests: addUnique(current.interests, tags), showLessTopics: tags.reduce((list, tag) => removeValue(list, tag), current.showLessTopics) }
      : mode === "less"
        ? { ...current, showLessTopics: addUnique(current.showLessTopics, tags), interests: tags.reduce((list, tag) => removeValue(list, tag), current.interests) }
        : { ...current, mutedTopics: addUnique(current.mutedTopics, tags) };
    try {
      await saveShortPrefs(user.id, next);
      prefsRef.current = next;
      setShorts((prev) => applyShortPrefs(prev, next));
      if (mode === "less") track("skip", short.id);
      pushNotification({ title: mode === "more" ? "You'll see more like this" : mode === "less" ? "You'll see less like this" : `Hidden ${tags.map((t) => `#${t}`).join(" ")}`, message: "Saved to your recommendation controls.", type: "success" });
    } catch {
      pushNotification({ title: "Not saved", message: "Fresh could not save that change. Try again.", type: "error" });
    }
  }

  function openFreshAI(prompt: string) {
    setFreshAiPanelOpen(false);
    setAdvancedOpen(false);
    try { sessionStorage.setItem("fresh-ai-prompt", prompt); } catch { /* ignore */ }
    setActiveRoute("ai");
    window.dispatchEvent(new CustomEvent("fresh-ai-open", { detail: { prompt } }));
  }

  function openAdvanced(action: AdvancedAction, short: Short) {
    setAdvancedOpen(false);
    const intent = {
      action,
      sourceShortId: short.id,
      sourceAuthorId: short.authorId,
      sourceVideoUrl: short.videoUrl,
      sourceCaption: short.caption,
      requestedAt: new Date().toISOString(),
    };
    try {
      sessionStorage.setItem("fresh-flow-create-intent", JSON.stringify(intent));
    } catch {
      /* ignore */
    }
    onOpenCreate?.({ action, sourceShortId: short.id, sourceAuthorId: short.authorId, sourceVideoUrl: short.videoUrl, sourceCaption: short.caption });
    window.dispatchEvent(new CustomEvent("fresh-open-creator", { detail: intent }));
  }

  if (loading && shorts.length === 0) {
    return (
      <div className="fresh-flow-stream fresh-flow-loading">
        <ShortsStateScreen kind="loading" title="Loading Fresh Shorts…" />
      </div>
    );
  }

  if (error && shorts.length === 0) {
    return (
      <div className="fresh-flow-stream fresh-flow-error">
        {online ? (
          <ShortsStateScreen kind="error" title="Fresh Shorts could not load" message={error} primary={{ label: "Try again", onClick: () => void load(subTab, filterMode) }} />
        ) : (
          <ShortsStateScreen kind="offline" title="No internet connection" message="Check your connection and try again." primary={{ label: "Try again", onClick: () => void load(subTab, filterMode) }} />
        )}
      </div>
    );
  }

  return (
    <div className="fresh-flow-stream" data-discovery={subTab} data-depth={depthAllowed(cinematic, reducedMotion) ? "on" : "off"}>
      {cinematic.notes && currentShort && currentChapters.length > 0 ? <ShortsSceneNote shortId={currentShort.id} chapters={currentChapters} getVideo={() => activeVideo(currentIndex)} onAsk={(label, time) => openFreshAI(buildMomentGoal({ caption: currentShort.caption ?? "", authorUsername: currentShort.authorUsername }, time, label))} /> : null}
      {glowAllowed(cinematic, reducedMotion, dataSaverActive) ? <ShortsAmbientGlow shortId={shorts[currentIndex]?.id ?? null} getVideo={() => activeVideo(currentIndex)} /> : null}
      <header className="fresh-flow-tabs fresh-flow-tabs-primary" role="tablist" aria-label="Fresh Shorts primary discovery">
        {PRIMARY_SUB_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={subTab === tab.id}
            className={subTab === tab.id ? "active" : ""}
            onClick={() => setSubTab(tab.id)}
          >
            <span aria-hidden>{tab.icon}</span> {tab.label}
          </button>
        ))}
        <button type="button" className="fresh-flow-filter-toggle" onClick={() => setFilterOpen((v) => !v)} aria-expanded={filterOpen} aria-label="Filters">
          <ShortsIcons.ManageIcon size={20} />
          {activeFilterCount(shortFilters) > 0 ? <span className="fresh-flow-filter-badge" aria-hidden="true">{activeFilterCount(shortFilters)}</span> : null}
        </button>
      </header>
      <nav className="fresh-flow-tabs fresh-flow-tabs-secondary" role="tablist" aria-label="Shorts community discovery">
        {SECONDARY_SUB_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={subTab === tab.id}
            className={subTab === tab.id ? "active" : ""}
            onClick={() => setSubTab(tab.id)}
          >
            <span aria-hidden>{tab.icon}</span> {tab.label}
          </button>
        ))}
      </nav>
      {!online && shorts.length > 0 ? <div className="fresh-shorts-offline-banner" role="status">You are offline. Showing Shorts already loaded.</div> : null}
      {blockSheet && user && !isGuest ? (
        <ShortsBlockedSheet
          userId={user.id}
          target={blockSheet.target}
          onClose={() => setBlockSheet(null)}
          onChanged={(accountId, blocked) => {
            if (blocked) {
              mutedCreatorsRef.current = new Set([...mutedCreatorsRef.current, accountId]);
              setShorts((prev) => prev.filter((item) => item.authorId !== accountId));
            } else {
              const next = new Set(mutedCreatorsRef.current);
              if (!prefsRef.current.mutedCreators.includes(accountId)) next.delete(accountId);
              mutedCreatorsRef.current = next;
            }
          }}
        />
      ) : null}
      {savedOpen && user && !isGuest ? <ShortsSavedSheet userId={user.id} onClose={() => setSavedOpen(false)} onUnsaved={(id) => setSavedIds((current) => { const next = new Set(current); next.delete(id); return next; })} /> : null}
      {captionWriter ? <ShortsCaptionWriterSheet durationSeconds={captionWriter.duration} mediaUrl={shorts.find((item) => item.id === captionWriter.shortId)?.videoUrl} onSave={(cues, spokenLanguage) => saveTypedCaptions(captionWriter.shortId, cues, spokenLanguage)} onClose={() => setCaptionWriter(null)} /> : null}
      {reviewOpen && user && isReviewer(user.role) ? <ShortsModerationSheet onClose={() => setReviewOpen(false)} /> : null}
      {privacyOpen && user && !isGuest ? <ShortsPrivacySheet userId={user.id} onClose={() => setPrivacyOpen(false)} onOpenBlocked={() => setBlockSheet({ target: null })} onSaved={setPrivacy} /> : null}
      {quiet.reason && user && !isGuest ? (
        <div className="fresh-shorts-break" role="alertdialog" aria-modal="true" aria-label="Take a break">
          <ShortsStateScreen
            kind="empty"
            title={quiet.reason === "quiet-hours" ? "Quiet hours" : "You reached your daily limit"}
            message={quiet.reason === "quiet-hours" ? "Shorts is paused because you asked for a break during these hours." : "You set a daily watch limit and reached it today. Time on this device only."}
            primary={{ label: "Keep watching for 10 more minutes", onClick: quiet.keepWatching }}
            secondary={{ label: "Quiet Mode settings", onClick: () => setPrivacyOpen(true) }}
          />
        </div>
      ) : null}
      {historyOpen && user && !isGuest ? <ShortsHistorySheet userId={user.id} historyEnabled={watchHistoryEnabled} onHistoryEnabledChange={changeWatchHistory} onClose={() => setHistoryOpen(false)} /> : null}
      {momentFor && user && !isGuest ? (() => {
        const target = shorts.find((item) => item.id === momentFor.shortId);
        if (!target) return null;
        const label = chapterAt(normalizeChapters(target.chapters, durations[target.id] ?? 0), momentFor.time)?.label ?? null;
        return <ShortsMomentSheet userId={user.id} shortId={target.id} timeSeconds={momentFor.time} chapterLabel={label} onJump={(seconds) => { const video = activeVideo(momentFor.index); if (video) video.currentTime = seconds; }} onClose={() => setMomentFor(null)} />;
      })() : null}
      {yourShortId && user && !isGuest ? (() => {
        const mine = shorts.find((item) => item.id === yourShortId && item.authorId === user.id);
        return mine ? <ShortsYourShortSheet userId={user.id} shortId={mine.id} videoUrl={mine.videoUrl} caption={mine.caption ?? ""} viewCount={mine.viewCount ?? 0} allowDownload={Boolean(mine.allowDownload)} onToggleDownload={() => void changeShortDownloadPermission(mine)} onAddToCollection={() => { setYourShortId(null); setCollectionShortId(mine.id); }} duration={durations[mine.id] ?? 0} onMetaSaved={(patch) => setShorts((current) => current.map((item) => item.id !== mine.id ? item : { ...item, ...(patch.chapters ? { chapters: patch.chapters } : {}), ...(patch.kind ? { interactionMode: patch.kind === "standard" ? "standard" as const : "spatial" as const, immersiveMetadata: patch.kind === "standard" ? undefined : { projection: patch.kind } } : {}) }))} onClose={() => setYourShortId(null)} /> : null;
      })() : null}
      {collectionShortId && user && !isGuest ? <ShortsCollectionsSheet userId={user.id} shortId={collectionShortId} onClose={() => setCollectionShortId(null)} /> : null}
      {filmstrip && shorts.find((item) => item.id === filmstrip.shortId) ? (() => {
        const target = shorts.find((item) => item.id === filmstrip.shortId)!;
        return <ShortsChapterFilmstrip videoUrl={target.videoUrl} chapters={normalizeChapters(target.chapters, durations[target.id] ?? 0)} currentTime={filmstrip.time} onJump={(seconds) => { const video = activeVideo(filmstrip.index); if (video) video.currentTime = seconds; }} onClose={() => setFilmstrip(null)} />;
      })() : null}
      {voiceOn ? <ShortsVoiceControl onCommand={runVoiceCommand} onUnavailable={voiceUnavailable} /> : null}
      {cinemaMode ? <button type="button" className="fresh-flow-cinema-exit" onClick={() => setCinemaMode(false)} aria-label="Exit cinema mode">Exit cinema ✕</button> : null}
      {cinematicOpen ? <ShortsCinematicSheet value={cinematic} reducedMotion={reducedMotion} onChange={changeCinematic} onClose={() => setCinematicOpen(false)} /> : null}
      {sourcesShortId && shorts.find((item) => item.id === sourcesShortId) ? <ShortsSourcesSheet shortId={sourcesShortId} userId={user && !isGuest ? user.id : null} isOwner={Boolean(user && !isGuest && shorts.find((item) => item.id === sourcesShortId)!.authorId === user.id)} onChanged={(count) => setSourceCounts((current) => ({ ...current, [sourcesShortId]: count }))} onClose={() => setSourcesShortId(null)} /> : null}
      {turnIntoId && shorts.find((item) => item.id === turnIntoId) ? (() => {
        const target = shorts.find((item) => item.id === turnIntoId)!;
        return <ShortsTurnIntoSheet shortId={target.id} authorUsername={target.authorUsername} caption={target.caption ?? ""} chapters={normalizeChapters(target.chapters, durations[target.id] ?? 0)} originLine={originMarks[target.id]?.line ?? null} userId={user && !isGuest ? user.id : null} link={shortDeepLink(target.id, window.location.origin)} onOpenMail={() => { setTurnIntoId(null); setActiveRoute("fresh-mail"); }} onClose={() => setTurnIntoId(null)} />;
      })() : null}
      {wellbeingOpen ? <ShortsWellbeingSheet value={wellbeing} onChange={changeWellbeing} onClose={() => setWellbeingOpen(false)} /> : null}
      {nudgeShown ? (
        <div className="fresh-flow-wellbeing-banner" role="status">
          <span>{nudgeText(wellbeing.nudgeMinutes)}</span>
          <button type="button" onClick={() => setNudgeShown(false)}>Keep watching</button>
        </div>
      ) : null}
      {showCalmEnd(wellbeing, hasMore, currentIndex, shorts.length) && !calmDismissed ? (
        <div className="fresh-flow-calm-end" role="status">
          <strong>You're all caught up</strong>
          <span>That's everything for now. Come back later for new Shorts.</span>
          <button type="button" onClick={() => { setCalmDismissed(true); containerRef.current?.scrollTo({ top: 0, behavior: "smooth" }); }}>Back to the start</button>
          <button type="button" onClick={() => setCalmDismissed(true)}>Dismiss</button>
        </div>
      ) : null}
      {creditShortId && shorts.find((item) => item.id === creditShortId) ? <ShortsCreditTrailSheet shortId={creditShortId} isOwner={shorts.find((item) => item.id === creditShortId)!.authorId === user?.id} linkFor={(id) => shortDeepLink(id, window.location.origin)} onClose={() => setCreditShortId(null)} /> : null}
      {provenanceShortId && shorts.find((item) => item.id === provenanceShortId) ? (() => {
        const target = shorts.find((item) => item.id === provenanceShortId)!;
        return <ShortsProvenanceSheet shortId={target.id} authorId={target.authorId} authorName={target.authorUsername ? `@${target.authorUsername}` : target.authorName} onClose={() => setProvenanceShortId(null)} />;
      })() : null}
      {predictionShortId && shorts.find((item) => item.id === predictionShortId) ? (() => {
        const target = shorts.find((item) => item.id === predictionShortId)!;
        return <ShortsPredictionSheet shortId={target.id} authorId={target.authorId} authorName={target.authorUsername ? `@${target.authorUsername}` : target.authorName} onClose={() => setPredictionShortId(null)} />;
      })() : null}
      {whyShortId && shorts.find((item) => item.id === whyShortId) ? (() => {
        const target = shorts.find((item) => item.id === whyShortId)!;
        const taste = tasteRef.current;
        const tags = hashtagsOf(target.caption || "");
        const input: WhyInput = {
          tab: subTab,
          signedIn: Boolean(user && !isGuest),
          isFollowingAuthor: target.isFollowingAuthor,
          isHot: target.isHot,
          hashtags: tags,
          interests: prefsRef.current.interests,
          showLessTopics: prefsRef.current.showLessTopics,
          authorWeight: taste ? taste.author.get(target.authorId) ?? null : null,
          topicWeights: Object.fromEntries(tags.map((tag) => [tag, taste?.topic.get(tag) ?? 0])),
          authorName: target.authorUsername ? `@${target.authorUsername}` : target.authorName || "this creator",
        };
        return <ShortsWhySheet input={input} tuning={tuning} onTune={changeTuning} onClose={() => setWhyShortId(null)} onOpenControls={() => { setWhyShortId(null); setRecoOpen(true); }} />;
      })() : null}
      {contextShortId && shorts.find((item) => item.id === contextShortId) ? (
        <ShortsContextPanel short={shorts.find((item) => item.id === contextShortId)!} onClose={() => setContextShortId(null)} onOpenInFreshAI={(prompt) => { setContextShortId(null); openFreshAI(prompt); }} />
      ) : null}
      <input ref={captionFileRef} type="file" accept=".vtt,.srt,text/vtt,application/x-subrip,text/plain" hidden onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; const target = shorts[currentIndex]; if (file && target) void importCaptionFile(file, target); }} />
      {captionNotice ? <div className="fresh-shorts-offline-banner" role="status">{captionNotice} <button type="button" onClick={() => setCaptionNotice(null)} aria-label="Dismiss">Dismiss</button></div> : null}
      {unavailableNotice ? (
        <div className="fresh-shorts-offline-banner" role="status">
          This Short is no longer available.{" "}
          <button type="button" onClick={() => setUnavailableNotice(false)} aria-label="Dismiss">Dismiss</button>
        </div>
      ) : null}

      {filterOpen && (
        <ShortsFilterSheet
          filters={shortFilters}
          shorts={shorts}
          mode={filterMode}
          onApply={setShortFilters}
          onModeChange={setFilterMode}
          onClose={() => setFilterOpen(false)}
        />
      )}

      {!online && shorts.length > 0 ? <div className="fresh-flow-offline-banner"><ShortsInfoStrip kind="notice">You are offline. You can keep watching Shorts that already loaded.</ShortsInfoStrip></div> : null}
      <div className="fresh-flow-viewport" ref={containerRef}>
        {shorts.length === 0 ? (
          <div className="fresh-flow-empty">
            <ShortsStateScreen
              kind="empty"
              title={activeFilterCount(shortFilters) > 0 ? "No Shorts match your filters" : subTab === "following" ? "Nothing from people you follow yet" : subTab === "friends" ? "No Shorts from friends yet" : subTab === "learn" || subTab === "relax" ? `No ${subTab} Shorts yet` : "No Shorts yet"}
              message={activeFilterCount(shortFilters) > 0 ? "Try removing a filter to see more." : subTab === "following" ? "Follow creators and their Shorts will appear here." : subTab === "friends" ? (isGuest || !user ? "Sign in to see Shorts from people you follow who follow you back." : "Friends are people you follow who follow you back. Their Shorts will appear here.") : "Be the first to create something amazing."}
              primary={activeFilterCount(shortFilters) > 0 ? { label: "Clear filters", onClick: () => setShortFilters(DEFAULT_SHORT_FILTERS) } : { label: "Create Short", onClick: () => setActiveRoute("fresh-flow-system-fresh-studio") }}
              secondary={subTab === "following" || subTab === "friends" ? { label: "Browse For You", onClick: () => setSubTab("for-you") } : undefined}
            />
          </div>
        ) : (
          shorts.map((short, index) => (
            <article
              key={short.id}
              className="fresh-flow-item"
              data-index={index}
              data-short-id={short.id}
            >
              <video
                className="fresh-flow-video"
                data-short-id={short.id}
                src={short.videoUrl}
                playsInline
                muted={!soundOn || index !== currentIndex}
                loop={!autoAdvance && !(index === currentIndex && seriesAutoplay && activeSeries?.nextId)}
                onEnded={() => { if (index === currentIndex && seriesAutoplay && activeSeries?.nextId) requestOpenShort(activeSeries.nextId); else advanceFrom(index); }}
                onLoadedMetadata={(event) => { const d = event.currentTarget.duration; if (Number.isFinite(d)) setDurations((current) => (current[short.id] === d ? current : { ...current, [short.id]: d })); }}
                preload={preloadFor(index, currentIndex, prefetchRadius)}
                onError={(e) => retryVideo(e.currentTarget, 0)}
              />
              <button type="button" className="fresh-flow-tap-layer" onPointerDown={(event) => startHold(event, short, index)} onPointerUp={cancelHold} onPointerLeave={cancelHold} onPointerCancel={cancelHold} onContextMenu={(event) => event.preventDefault()} onClick={() => { if (holdFiredRef.current) { holdFiredRef.current = false; return; } handleTap(short, index); }} aria-label="Play or pause. Double tap to like. Press and hold, or triple tap, for more actions." />
              {playFlash?.id === short.id && <span key={playFlash.key} className="fresh-flow-play-flash" aria-hidden="true">{playFlash.paused ? "❚❚" : "▶"}</span>}
              {heartBurst?.id === short.id && <span key={heartBurst.key} className="fresh-flow-heart-burst" style={{ left: `${heartBurst.x}%`, top: `${heartBurst.y}%` }} aria-hidden="true">❤</span>}
              {holdSpeed === short.id && <span className="fresh-flow-speed-flash" role="status">2× speed</span>}
              {index === currentIndex && (
                <button type="button" className="fresh-flow-corner-mute" onClick={() => (soundBlocked ? enableSound(index) : toggleSound())} aria-label={soundOn && !soundBlocked ? "Mute sound" : "Turn sound on"} aria-pressed={soundOn && !soundBlocked}>
                  {soundOn && !soundBlocked ? <ShortsIcons.VolumeOnIcon size={20} /> : <ShortsIcons.VolumeOffIcon size={20} />}
                </button>
              )}
              {index === currentIndex && soundBlocked && (
                <button type="button" className="fresh-flow-sound-pill" onClick={() => enableSound(index)} aria-label="Turn sound on"><ShortsIcons.VolumeOffIcon size={18} /> <span>Tap for sound</span></button>
              )}
              {index === currentIndex && captionsOn && captionText && <div className={`fresh-flow-live-captions size-${captionStyle.size}${captionStyle.background ? " has-bg" : ""}`} role="status" aria-live="off"><span>{captionText}</span></div>}
              <div className="fresh-flow-progress" role="slider" aria-label="Seek" aria-valuemin={0} aria-valuemax={100} aria-valuenow={0} onPointerDown={(event) => scrubStart(event, index)} onPointerMove={(event) => scrubMove(event, index)} onTouchStart={(event) => event.stopPropagation()} tabIndex={0} onKeyDown={(event) => { const video = activeVideo(index); if (!video || !Number.isFinite(video.duration)) return; if (event.key === "ArrowRight") { video.currentTime = Math.min(video.duration, video.currentTime + 5); event.preventDefault(); } else if (event.key === "ArrowLeft") { video.currentTime = Math.max(0, video.currentTime - 5); event.preventDefault(); } }}><i className="fresh-flow-progress-fill" />{normalizeChapters(short.chapters, durations[short.id] ?? 0).map((chapter) => durations[short.id] ? <i key={`${chapter.time}-${chapter.label}`} className="fresh-flow-chapter-tick" title={chapter.label} style={{ left: `${(chapter.time / durations[short.id]) * 100}%` }} /> : null)}</div>
              <div className="fresh-flow-overlay">
                <div className="fresh-flow-meta">
                  <div className="fresh-flow-author-row">
                    <button type="button" className="fresh-flow-author-link" onClick={() => setOpenCreatorId(short.authorId)} aria-label={`Open @${short.authorUsername} profile`}>
                      <span className="fresh-flow-author-avatar" aria-hidden="true">{(short.authorUsername || "F")[0]?.toUpperCase()}</span>
                      <strong>@{short.authorUsername}</strong>{short.authorVerified && <span className="fresh-flow-verified" title="Verified" aria-label="Verified creator">✔</span>}
                    </button>
                    <button type="button" className={`fresh-flow-follow-btn${followingAuthors.has(short.authorId) ? " following" : ""}`} onClick={() => void handleFollow(short)} aria-label={followingAuthors.has(short.authorId) ? `Following @${short.authorUsername}` : `Follow @${short.authorUsername}`}>{followingAuthors.has(short.authorId) ? <span aria-hidden="true">✓</span> : <ShortsIcons.NavCreateIcon size={12} strokeWidth={3.4} />}</button>
                  </div>
                  {index === currentIndex && activeSeries && (
                    <div className="fresh-flow-series" role="group" aria-label={`Playlist ${activeSeries.title}`}>
                      <button type="button" disabled={!activeSeries.prevId} onClick={() => activeSeries.prevId && requestOpenShort(activeSeries.prevId)} aria-label="Previous part">‹</button>
                      <span><strong>{partLabel(activeSeries)}</strong> · {activeSeries.title}</span>
                      <button type="button" disabled={!activeSeries.nextId} onClick={() => activeSeries.nextId && requestOpenShort(activeSeries.nextId)} aria-label={activeSeries.nextId ? `Next part, Part ${activeSeries.part + 1}` : "No next part"}>Next ›</button>
                    </div>
                  )}
                  <h3 className={expandedCaptions.has(short.id) ? "expanded" : "clamped"} onClick={(event) => { if ((short.caption?.length ?? 0) <= 80 || (event.target as HTMLElement).closest("button")) return; setExpandedCaptions((current) => { const next = new Set(current); if (next.has(short.id)) next.delete(short.id); else next.add(short.id); return next; }); }}>{short.caption ? splitCaption(short.caption).map((segment, i) => segment.tag
                    ? <button key={i} type="button" className="fresh-flow-hashtag" onClick={() => setTopicPage({ kind: "hashtag", value: segment.tag as string })}>{segment.text}</button>
                    : <span key={i}>{segment.text}</span>) : "Fresh Short"}</h3>
                  {(short.caption?.length ?? 0) > 80 && (
                    <button type="button" className="fresh-flow-caption-toggle" aria-expanded={expandedCaptions.has(short.id)} onClick={() => setExpandedCaptions((current) => { const next = new Set(current); if (next.has(short.id)) next.delete(short.id); else next.add(short.id); return next; })}>{expandedCaptions.has(short.id) ? "less" : "more"}</button>
                  )}
                  <div className="fresh-flow-tags">
                    {index === currentIndex && (sourceCounts[short.id] ?? 0) > 0 ? (
                      <button type="button" className="fresh-flow-origin-chip is-note" onClick={() => setSourcesShortId(short.id)} aria-label={`${sourceCounts[short.id]} creator sources. Open the list`}>
                        📎 Sources ({sourceCounts[short.id]})
                      </button>
                    ) : null}
                    {index === currentIndex && originMarks[short.id] ? (
                      <button type="button" className={`fresh-flow-origin-chip is-${originMarks[short.id]!.tone}`} onClick={() => setProvenanceShortId(short.id)} title={originMarks[short.id]!.line} aria-label={`${originMarks[short.id]!.label}. Open origin details`}>
                        {originMarks[short.id]!.tone === "ok" ? "✓ " : "ⓘ "}{originMarks[short.id]!.label}
                      </button>
                    ) : null}
                    {short.soundName ? <button type="button" className="fresh-flow-sound-link" onClick={() => setTopicPage({ kind: "sound", value: short.soundName as string })}><ShortsIcons.SoundNoteIcon size={15} /> {short.soundName}</button> : <span><ShortsIcons.SoundNoteIcon size={15} /> Original Sound – {short.authorUsername ? `@${short.authorUsername}` : short.authorName || "Fresh creator"}</span>}
                    {short.isHot ? <span>🔥 Hot</span> : null}
                  </div>
                </div>
                <div className="fresh-flow-actions">
                  <ReactionPicker
                    myReaction={short.myReaction ?? null}
                    count={Object.values(short.reactionBreakdown).reduce((total, value) => total + value, 0)}
                    variant="short"
                    onReact={(kind) => { haptic(10); void handleReaction(short.id, kind as UniversalReactionKind); }}
                  />
                  <button type="button" onClick={() => { setOpenCommentsFor(short.id); track("comment_open", short.id); }} aria-label="Comments">
                    <span><ShortsIcons.RailBubbleSolidIcon size={30} /></span>
                    {short.commentCount > 0 ? <span>{short.commentCount}</span> : null}
                  </button>
                  <button type="button" onClick={() => void handleShare(short)} aria-label="Share">
                    <span><ShortsIcons.RailShareSolidIcon size={30} /></span>
                  </button>
                  <button type="button" className="fresh-flow-sound-disc" onClick={() => { if (short.soundName) setTopicPage({ kind: "sound", value: short.soundName }); else setOpenCreatorId(short.authorId); }} aria-label={short.soundName ? `Sound: ${short.soundName}` : `Original sound by @${short.authorUsername}`}>
                    <span aria-hidden="true">{(short.authorUsername || "F")[0]?.toUpperCase()}</span>
                    <i aria-hidden="true"><ShortsIcons.SoundNoteIcon size={11} /></i>
                  </button>
                  <button type="button" className="fresh-flow-more-button fresh-flow-more-hidden" data-saved={savedIds.has(short.id) || short.repostedByMe ? "true" : undefined} onClick={() => setAdvancedOpen((v) => !v)} aria-label="More actions" title="More actions (or press and hold the video)" aria-expanded={advancedOpen && index === currentIndex}>
                    <span aria-hidden="true">⋯</span>
                  </button>
                </div>
                {short.allowDownload ? (
                  <ShortsInfoStrip kind="download" placement="overlay" onClick={() => setAdvancedOpen(true)}>Download is available because this creator enabled it.</ShortsInfoStrip>
                ) : (
                  <ShortsInfoStrip kind="context" placement="overlay" onClick={() => setContextShortId(short.id)}><strong>Fresh Context:</strong> {short.caption?.trim() ? "Learn more about this topic" : "About this Short"}</ShortsInfoStrip>
                )}
                {freshAiPanelOpen && index === currentIndex && (
                  <div className="fresh-flow-ai-panel">
                    <div className="fresh-flow-ai-panel-header"><div><strong>Fresh AI</strong><small>Understand this Short without leaving Flow.</small></div><button type="button" onClick={() => setFreshAiPanelOpen(false)} aria-label="Close Fresh AI">×</button></div>
                    <button type="button" onClick={() => openFreshAI(`Explain this Fresh Short in a concise way. Include the main idea, important context, and anything a viewer should know. Caption: ${short.caption || "No caption provided."}`)}><strong>Instant Knowledge</strong><small>Get an AI-generated explanation and context.</small></button>
                    <button type="button" onClick={() => openFreshAI(`Research this Fresh Short and identify relevant supporting context, related topics, and trustworthy sources. Clearly separate verified facts from uncertain claims. Caption: ${short.caption || "No caption provided."}`)}><strong>Context & Sources</strong><small>Explore related knowledge and source integrity.</small></button>
                    <button type="button" onClick={() => openFreshAI(`Create a concise multi-format digest of this Fresh Short for me. Summarize what happens, why it matters, and key takeaways. Caption: ${short.caption || "No caption provided."}`)}><strong>Generate Fresh AI Digest</strong><small>Turn the Short into a quick knowledge card.</small></button>
                    <button type="button" onClick={() => openFreshAI(`Help me discover useful products, services, or creator-support options related to this Fresh Short. Do not invent listings or prices. Caption: ${short.caption || "No caption provided."}`)}><strong>Shop / Support Creator</strong><small>Explore useful commerce or creator-support paths.</small></button>
                    <button type="button" onClick={() => openFreshAI(`Explain how I could preserve or collect this memorable moment responsibly, including ownership, rights, and provenance considerations. Do not assume NFT availability. Caption: ${short.caption || "No caption provided."}`)}><strong>Collectible & Provenance</strong><small>Explore ownership and provenance with Fresh AI.</small></button>
                  </div>
                )}
                {advancedOpen && index === currentIndex && (
                  <button type="button" className="fresh-flow-advanced-backdrop" tabIndex={-1} aria-label="Close more actions" onClick={() => setAdvancedOpen(false)} />
                )}
                {advancedOpen && index === currentIndex && (
                  <div className="fresh-flow-advanced" role="group" aria-label="More actions">
                    <div className="fresh-flow-quick-actions" role="group" aria-label="Quick actions">
                      {user && !isGuest && short.authorId === user.id ? (
                        <button type="button" onClick={() => { setAdvancedOpen(false); setYourShortId(short.id); }}>
                          <ShortsIcons.ManageIcon size={22} /><span>Your Short</span>
                        </button>
                      ) : null}
                      {short.allowDownload ? (
                        <button type="button" onClick={() => { setAdvancedOpen(false); void downloadShort(short); }}>
                          <ShortsIcons.DownloadIcon size={22} /><span>Download</span>
                        </button>
                      ) : null}
                      <button type="button" onClick={() => { setAdvancedOpen(false); void handleSave(short); }} aria-pressed={savedIds.has(short.id)}>
                        <ShortsIcons.RailSaveSolidIcon size={22} /><span>{savedIds.has(short.id) ? "Saved" : "Save"}</span>
                      </button>
                      <button type="button" onClick={() => { setAdvancedOpen(false); void handleRepost(short); }} aria-pressed={Boolean(short.repostedByMe)}>
                        <ShortsIcons.RailRepostIcon size={22} /><span>{short.repostedByMe ? "Undo repost" : "Repost"}</span>
                      </button>
                      {user && !isGuest ? (
                        <button type="button" onClick={() => { const t = activeVideo(index)?.currentTime ?? 0; setAdvancedOpen(false); setMomentFor({ shortId: short.id, index, time: t }); }}>
                          <ShortsIcons.BookmarkPlusIcon size={22} /><span>Save moment</span>
                        </button>
                      ) : null}
                      <button type="button" onClick={() => { const t = activeVideo(index)?.currentTime ?? 0; const label = chapterAt(normalizeChapters(short.chapters, durations[short.id] ?? 0), t)?.label ?? null; setAdvancedOpen(false); openFreshAI(buildMomentGoal({ caption: short.caption ?? "", authorUsername: short.authorUsername }, t, label)); }}>
                        <ShortsIcons.AskAIIcon size={22} /><span>Ask about this</span>
                      </button>
                      <button type="button" onClick={() => openAdvanced("remix", short)}>
                        <ShortsIcons.RemixIcon size={22} /><span>Remix</span>
                      </button>
                      {user && !isGuest ? (
                        <button type="button" onClick={() => { setAdvancedOpen(false); setCollectionShortId(short.id); }}>
                          <ShortsIcons.RailSaveIcon size={22} /><span>Add to Collection</span>
                        </button>
                      ) : null}
                      {short.soundName ? (
                        <button type="button" onClick={() => { setAdvancedOpen(false); setTopicPage({ kind: "sound", value: short.soundName as string }); }}>
                          <ShortsIcons.SoundNoteIcon size={22} /><span>Use Sound</span>
                        </button>
                      ) : null}
                      {short.authorId !== user?.id && !followingAuthors.has(short.authorId) ? (
                        <button type="button" onClick={() => { setAdvancedOpen(false); void handleFollow(short); }}>
                          <ShortsIcons.FollowingIcon size={22} /><span>Follow Creator</span>
                        </button>
                      ) : null}
                      <button type="button" onClick={() => { setAdvancedOpen(false); setReportTarget(short); }}>
                        <FlagIcon size={22} /><span>Report</span>
                      </button>
                    </div>
                    {sectionHeading("support", "Support and explore")}
                    {sectionOpen("support") && (<>
                    <button type="button" onClick={() => { setAdvancedOpen(false); void handleGift(short, "100"); }} aria-label="Send gift">
                      <span className="fresh-flow-menu-icon"><ShortsIcons.GiftIcon size={18} /></span> Send gift{(giftTotals.get(short.id)?.count ?? 0) > 0 ? ` · ${giftTotals.get(short.id)?.count}` : ""}
                    </button>
                    <button type="button" onClick={() => { setAdvancedOpen(false); setFreshAiPanelOpen(true); }}>
                      <span className="fresh-flow-menu-icon"><ShortsIcons.AskAIIcon size={18} /></span> Ask Fresh AI
                    </button>
                    </>)}
                    {sectionHeading("playback", "Playback and captions")}
                    {sectionOpen("playback") && (<>
                    <button type="button" onClick={toggleSound}>
                      <span className="fresh-flow-menu-icon">{soundOn ? <ShortsIcons.VolumeOnIcon size={18} /> : <ShortsIcons.VolumeOffIcon size={18} />}</span> {soundOn ? "Mute sound" : "Turn sound on"}
                    </button>
                    <button type="button" onClick={() => { setAdvancedOpen(false); setPlaybackFor({ index, rate: activeVideo(index)?.playbackRate ?? 1 }); }}>
                      <span className="fresh-flow-menu-icon"><ShortsIcons.SpeedIcon size={18} /></span> Playback speed
                    </button>
                    {activeSeries && (
                      <button type="button" onClick={toggleSeriesAutoplay} role="switch" aria-checked={seriesAutoplay}>
                        <span className="fresh-flow-menu-icon"><ShortsIcons.ChevronRightIcon size={18} /></span> {seriesAutoplay ? "Playlist autoplay: On" : "Playlist autoplay: Off"}
                      </button>
                    )}
                    <button type="button" onClick={toggleAutoAdvance} aria-pressed={autoAdvance} role="switch" aria-checked={autoAdvance}>
                      <span className="fresh-flow-menu-icon"><ShortsIcons.ChevronRightIcon size={18} /></span> {autoAdvance ? "Auto-advance: On" : "Auto-advance: Off"}
                    </button>
                    {activeCaptionTrack ? (
                      <button type="button" onClick={() => { const next = !captionsOn; setCaptionsOn(next); writeCaptionsOn(next); }} aria-pressed={captionsOn}>
                        <span className="fresh-flow-menu-icon"><ShortsIcons.CaptionsIcon size={18} /></span> {captionsOn ? "Captions: On" : "Captions: Off"}
                      </button>
                    ) : null}
                    {activeCaptionTrack ? (
                      <>
                        <button type="button" onClick={() => updateCaptionStyle({ ...captionStyle, size: nextCaptionSize(captionStyle.size) })}>
                          <span className="fresh-flow-menu-icon"><ShortsIcons.CaptionsIcon size={18} /></span> Caption size: {captionStyle.size[0].toUpperCase() + captionStyle.size.slice(1)}
                        </button>
                        <button type="button" role="switch" aria-checked={captionStyle.background} onClick={() => updateCaptionStyle({ ...captionStyle, background: !captionStyle.background })}>
                          <span className="fresh-flow-menu-icon"><ShortsIcons.CaptionsIcon size={18} /></span> Caption background: {captionStyle.background ? "On" : "Off"}
                        </button>
                        {activeShortTracks.length > 1 && activeShortId ? (
                          <button type="button" onClick={() => { const next = nextTrackLanguage(activeShortTracks, activeCaptionTrack.language); if (next) setCaptionLangPick((all) => ({ ...all, [activeShortId]: next })); }}>
                            <span className="fresh-flow-menu-icon"><ShortsIcons.CaptionsIcon size={18} /></span> Caption language: {activeCaptionTrack.language.toUpperCase()}
                          </button>
                        ) : null}
                      </>
                    ) : (
                      <button type="button" disabled title="The creator has not added captions to this Short.">
                        <span className="fresh-flow-menu-icon"><ShortsIcons.CaptionsIcon size={18} /></span> Captions: not available
                      </button>
                    )}
                    {user && short.authorId === user.id && (
                      <button type="button" onClick={() => openCaptionWriter(short)} title="Type what is said and Fresh times the lines across the video.">
                        <span className="fresh-flow-menu-icon"><ShortsIcons.CaptionsIcon size={18} /></span> Write captions
                      </button>
                    )}
                    {user && short.authorId === user.id && (
                      <button type="button" onClick={() => captionFileRef.current?.click()} title="Upload a WebVTT (.vtt) or SRT (.srt) caption file for this Short.">
                        <span className="fresh-flow-menu-icon"><ShortsIcons.CaptionsIcon size={18} /></span> Upload captions (.vtt / .srt)
                      </button>
                    )}
                    <button type="button" onClick={() => { const next = nextDataSaverMode(dataSaverMode); setDataSaverMode(next); writeDataSaverMode(next); }} title="Stops downloading upcoming Shorts ahead of time. Does not change video quality.">
                      <span className="fresh-flow-menu-icon"><ShortsIcons.DataSaverIcon size={18} /></span> {dataSaverLabel(dataSaverMode, dataSaverActive)}
                    </button>
                    </>)}
                    {sectionHeading("about", "About this Short")}
                    {sectionOpen("about") && (<>
                    <button type="button" onClick={() => { setAdvancedOpen(false); setContextShortId(short.id); }} title="Details about this Short and an on-demand evidence check">
                      <span className="fresh-flow-menu-icon"><ShortsIcons.InfoIcon size={18} /></span> Context and sources
                    </button>
                    <button type="button" onClick={() => { setAdvancedOpen(false); setWhyShortId(short.id); }} title="The signals behind this Short showing up in your feed">
                      <span className="fresh-flow-menu-icon"><ShortsIcons.InfoIcon size={18} /></span> Why am I seeing this?
                    </button>
                    <button type="button" onClick={() => { setAdvancedOpen(false); setPredictionShortId(short.id); }} title="Dated predictions by the creator, with a public track record">
                      <span className="fresh-flow-menu-icon"><ShortsIcons.InfoIcon size={18} /></span> Predictions
                    </button>
                    {normalizeChapters(short.chapters, durations[short.id] ?? 0).length > 0 ? (
                      <button type="button" onClick={() => { setAdvancedOpen(false); setFilmstrip({ shortId: short.id, index, time: activeVideo(index)?.currentTime ?? 0 }); }} title="Jump to a chapter by its frame">
                        <span className="fresh-flow-menu-icon"><ShortsIcons.InfoIcon size={18} /></span> Chapters
                      </button>
                    ) : null}
                    {canLookAround(short) ? (
                      <button type="button" aria-pressed={lookShortId === short.id} onClick={() => { setAdvancedOpen(false); if (lookShortId === short.id) setLookShortId(null); else void startLookAround(short.id); }} title="Tilt your phone to look around this Short">
                        <span className="fresh-flow-menu-icon"><ShortsIcons.InfoIcon size={18} /></span> {lookShortId === short.id ? "Look around: On" : "Look around"}
                      </button>
                    ) : null}
                    <button type="button" onClick={() => { setAdvancedOpen(false); setSourcesShortId(short.id); }} title="The references the creator lists behind this Short">
                      <span className="fresh-flow-menu-icon"><ShortsIcons.InfoIcon size={18} /></span> Sources
                    </button>
                    <button type="button" role="switch" aria-checked={voiceOn} onClick={() => { setVoice(!voiceOn); }} title="Hands-free commands: next, previous, like, save, comments. Uses your microphone while on">
                      <span className="fresh-flow-menu-icon"><ShortsIcons.InfoIcon size={18} /></span> {voiceOn ? "Voice control: On" : "Voice control: Off"}
                    </button>
                    <button type="button" onClick={() => { setAdvancedOpen(false); setCinemaMode(true); }} aria-pressed={cinemaMode} title="Hide every control and letterbox the video">
                      <span className="fresh-flow-menu-icon"><ShortsIcons.InfoIcon size={18} /></span> Cinema mode
                    </button>
                    <button type="button" onClick={() => { setAdvancedOpen(false); setCinematicOpen(true); }} title="Ambient glow and depth transitions">
                      <span className="fresh-flow-menu-icon"><ShortsIcons.InfoIcon size={18} /></span> Cinematic
                    </button>
                    <button type="button" onClick={() => { setAdvancedOpen(false); setWellbeingOpen(true); }} title="Optional reminders and a calm end of feed. Off by default">
                      <span className="fresh-flow-menu-icon"><ShortsIcons.InfoIcon size={18} /></span> Healthy viewing
                    </button>
                    <button type="button" onClick={() => { setAdvancedOpen(false); setCreditShortId(short.id); }} title="The chain of remixes back to the original, and where this Short went">
                      <span className="fresh-flow-menu-icon"><ShortsIcons.InfoIcon size={18} /></span> Credit trail
                    </button>
                    <button type="button" onClick={() => { setAdvancedOpen(false); setProvenanceShortId(short.id); }} title="Where this Short comes from, as declared by its creator">
                      <span className="fresh-flow-menu-icon"><ShortsIcons.InfoIcon size={18} /></span> Origin
                    </button>
                    </>)}
                    {user && !isGuest ? sectionHeading("library", "Your library and privacy") : null}
                    {user && !isGuest && sectionOpen("library") ? (
                      <>
                        <button type="button" onClick={() => { setAdvancedOpen(false); setSavedOpen(true); }} title="Shorts you saved">
                          <span className="fresh-flow-menu-icon"><ShortsIcons.InfoIcon size={18} /></span> Saved Shorts
                        </button>
                      </>
                    ) : null}
                    {user && !isGuest && sectionOpen("library") ? (
                      <button type="button" onClick={() => { setAdvancedOpen(false); setHistoryOpen(true); }} title="Shorts you watched, with remove and clear controls">
                        <span className="fresh-flow-menu-icon"><ShortsIcons.InfoIcon size={18} /></span> Watch history
                      </button>
                    ) : null}
                    {user && !isGuest && sectionOpen("library") ? (
                      <button type="button" onClick={() => { setAdvancedOpen(false); setPrivacyOpen(true); }} title="Comments, messages, Quiet Mode, restricted and blocked accounts">
                        <span className="fresh-flow-menu-icon"><ShortsIcons.ManageIcon size={18} /></span> Privacy and safety
                      </button>
                    ) : null}
                    {user && !isGuest && isReviewer(user.role) ? sectionHeading("moderation", "Moderation") : null}
                    {user && !isGuest && isReviewer(user.role) && sectionOpen("moderation") ? (
                      <button type="button" onClick={() => { setAdvancedOpen(false); setReviewOpen(true); }} title="Reports and appeals waiting for a reviewer">
                        <span className="fresh-flow-menu-icon"><ShortsIcons.InfoIcon size={18} /></span> Review queue
                      </button>
                    ) : null}
                    {user && !isGuest && short.authorId === user.id ? (
                      <>
                      {sectionHeading("yourShort", "Your Short")}
                      {sectionOpen("yourShort") && (<>
                        <button type="button" onClick={() => { setAdvancedOpen(false); setYourShortId(short.id); }} title="Who can watch, downloads and collections for this Short">
                          <span className="fresh-flow-menu-icon"><ShortsIcons.ManageIcon size={18} /></span> Your Short controls
                        </button>
                        <button type="button" onClick={() => { setAdvancedOpen(false); void changeCommentsMode(short.id, "everyone"); }}>
                          <span className="fresh-flow-menu-icon"><ShortsIcons.InfoIcon size={18} /></span> Comments here: everyone
                        </button>
                        <button type="button" onClick={() => { setAdvancedOpen(false); void changeCommentsMode(short.id, "following"); }}>
                          <span className="fresh-flow-menu-icon"><ShortsIcons.InfoIcon size={18} /></span> Comments here: people I follow
                        </button>
                        <button type="button" onClick={() => { setAdvancedOpen(false); void changeCommentsMode(short.id, "nobody"); }}>
                          <span className="fresh-flow-menu-icon"><ShortsIcons.InfoIcon size={18} /></span> Comments here: off
                        </button>
                        <button type="button" onClick={() => { setAdvancedOpen(false); void changeShortDownloadPermission(short); }} aria-pressed={Boolean(short.allowDownload)} title="Let viewers use Fresh's official download action for this Short.">
                          <span className="fresh-flow-menu-icon">⬇</span> Allow downloads: {short.allowDownload ? "On" : "Off"}
                        </button>
                      </>)}
                      </>
                    ) : null}
                    {sectionHeading("create", "Create from this Short")}
                    {sectionOpen("create") && (<>
                    {ADVANCED_ACTIONS.filter((a) => a.id !== "remix").map((a) => (
                      <button key={a.id} type="button" onClick={() => openAdvanced(a.id, short)} title={a.description}>
                        <span className="fresh-flow-menu-icon">{a.icon}</span> {a.label}
                      </button>
                    ))}
                    <button type="button" onClick={() => { setAdvancedOpen(false); setTurnIntoId(short.id); }} title="Make editable Notes or a To-do list from this Short's caption, chapters, your moments and sources">
                      <span className="fresh-flow-menu-icon"><ShortsIcons.InfoIcon size={18} /></span> Turn into…
                    </button>
                    </>)}
                    <hr className="fresh-flow-advanced-divider" aria-hidden="true" />
                    {sectionHeading("safety", "Your feed and safety")}
                    {sectionOpen("safety") && (<>
                    <button type="button" onClick={() => void updateTopicPrefs(short, "more")}>
                      <span className="fresh-flow-menu-icon"><ShortsIcons.MoreLikeIcon size={18} /></span> Show more like this
                    </button>
                    <button type="button" onClick={() => void updateTopicPrefs(short, "less")}>
                      <span className="fresh-flow-menu-icon"><ShortsIcons.LessLikeIcon size={18} /></span> Show less like this
                    </button>
                    {hashtagsOf(short.caption || "").slice(0, 3).map((tag) => (
                      <button key={tag} type="button" onClick={() => void updateTopicPrefs(short, "hide", tag)}>
                        <span className="fresh-flow-menu-icon"><ShortsIcons.HideTopicIcon size={18} /></span> Hide topic #{tag}
                      </button>
                    ))}
                    <button type="button" onClick={() => { setAdvancedOpen(false); if (!user || isGuest) pushNotification({ title: "Sign in", message: "Recommendation controls are saved to your account.", type: "error" }); else setRecoOpen(true); }}>
                      <span className="fresh-flow-menu-icon"><ShortsIcons.ManageIcon size={18} /></span> Manage recommendations
                    </button>
                    <button type="button" onClick={() => handleNotInterested(short)}>
                      <span className="fresh-flow-menu-icon"><ShortsIcons.NotInterestedIcon size={18} /></span> Not interested
                    </button>
                    <button type="button" onClick={() => void handleMuteCreator(short)}>
                      <span className="fresh-flow-menu-icon"><ShortsIcons.MuteCreatorIcon size={18} /></span> Mute @{short.authorUsername}
                    </button>
                    {user && !isGuest && short.authorId !== user.id ? (
                      <button type="button" onClick={() => { setAdvancedOpen(false); setBlockSheet({ target: { id: short.authorId, name: `@${short.authorUsername}` } }); }}>
                        <span className="fresh-flow-menu-icon"><ShortsIcons.MuteCreatorIcon size={18} /></span> Block @{short.authorUsername}
                      </button>
                    ) : null}
                    {user && !isGuest ? (
                      <button type="button" onClick={() => { setAdvancedOpen(false); setBlockSheet({ target: null }); }}>
                        <span className="fresh-flow-menu-icon"><ShortsIcons.MuteCreatorIcon size={18} /></span> Blocked accounts
                      </button>
                    ) : null}
                    </>)}
                  </div>
                )}
              </div>
            </article>
          ))
        )}
      </div>

      {openCreatorId && (
        <ShortsCreatorProfile
          authorId={openCreatorId}
          onClose={() => setOpenCreatorId(null)}
          onOpenShort={() => setOpenCreatorId(null)}
          onMessage={() => { setOpenCreatorId(null); setActiveRoute("communication"); }}
          onSignIn={() => { setOpenCreatorId(null); setActiveRoute("auth-signin"); }}
        />
      )}

      {playbackFor && (
        <div className="shorts-sheet-backdrop" onClick={() => setPlaybackFor(null)}>
          <div className="shorts-sheet" role="dialog" aria-modal="true" aria-label="Playback options" onClick={(event) => event.stopPropagation()}>
            <div className="shorts-sheet-header"><h3>Playback options</h3><button type="button" className="shorts-sheet-close" onClick={() => setPlaybackFor(null)} aria-label="Close">✕</button></div>
            <h4>Speed for this Short</h4>
            <div className="shorts-rate-row" role="group" aria-label="Playback speed">
              {[0.5, 1, 1.5, 2].map((rate) => (
                <button key={rate} type="button" aria-pressed={playbackFor.rate === rate} onClick={() => setRate(rate)}>{rate}×</button>
              ))}
            </div>
            <button type="button" onClick={() => { toggleSound(); }}>{soundOn ? "🔊 Mute sound" : "🔇 Turn sound on"}</button>
            <p>Captions: this Short has no caption track yet. Auto captions need the video worker connection.</p>
          </div>
        </div>
      )}

      {recoOpen && user && (
        <ShortsRecommendationControls userId={user.id} onClose={() => setRecoOpen(false)} onChanged={() => { void loadShortPrefs(user.id).then((fresh) => { prefsRef.current = fresh; mutedCreatorsRef.current = new Set(fresh.mutedCreators); }); }} />
      )}

      {shareTarget && (
        <ShortsSharePanel
          url={shortDeepLink(shareTarget.id, window.location.origin)}
          text={shareTarget.caption ? `${shareTarget.caption} — @${shareTarget.authorUsername} on Fresh` : `A Short by @${shareTarget.authorUsername} on Fresh`}
          signedIn={Boolean(user && !isGuest)}
          originLine={originMarks[shareTarget.id]?.line ?? null}
          short={{ id: shareTarget.id, authorName: shareTarget.authorName, authorUsername: shareTarget.authorUsername, authorVerified: shareTarget.authorVerified, caption: shareTarget.caption, soundName: shareTarget.soundName, createdAt: shareTarget.createdAt }}
          onClose={() => setShareTarget(null)}
          onShared={(channel) => recordShare(shareTarget, channel)}
        />
      )}

      {topicPage && (
        <ShortsTopicPage kind={topicPage.kind} value={topicPage.value} onClose={() => setTopicPage(null)} onOpenShort={() => setTopicPage(null)} />
      )}

      {reportTarget && (
        <ShortsReportSheet targetType="short" targetId={reportTarget.id} userId={user && !isGuest ? user.id : null} onClose={() => setReportTarget(null)} onSent={() => handleReported(reportTarget)} />
      )}

      {openCommentsFor && (
        <CommentPanel targetType="short" targetId={openCommentsFor} onClose={() => setOpenCommentsFor(null)} />
      )}
    </div>
  );
}
