import { useEffect, useRef, useState } from "react";
import { useLayout } from "../../../app/contexts/useLayout";
import {
  searchVideos, searchPosts, searchNews, searchWebInfo, searchPeople, searchTopics, searchSounds, searchExternalImages, searchArchiveVideos,
  type VideoResult, type PostResult, type PersonResult, type TopicResult, type SoundResult, type ExternalImageResult, type ArchiveVideoResult,
} from "../core/searchService";
import type { IntelligenceResponse } from "../../ai/intelligence";
import ShortsExplore from "./ShortsExplore";
import ShortsTopicPage from "./ShortsTopicPage";
import { requestOpenShort } from "../core/shortsExplore";
import { addRecent, cleanQuery, readRecent, removeRecent, writeRecent } from "../core/recentSearches";
import "./FreshFlowSearchSurface.css";

type SearchTab = "videos" | "posts" | "news" | "web" | "images" | "archive-videos" | "people" | "sounds" | "topics";

const TABS: Array<{ id: SearchTab; label: string }> = [
  { id: "videos", label: "Videos" },
  { id: "posts", label: "Posts" },
  { id: "news", label: "News" },
  { id: "web", label: "Web Info" },
  { id: "images", label: "Images" },
  { id: "archive-videos", label: "Archive Videos" },
  { id: "people", label: "People" },
  { id: "sounds", label: "Sounds" },
  { id: "topics", label: "Topics" },
];

type FreshFlowSearchSurfaceProps = {
  onClose: () => void;
  initialTab?: SearchTab;
  initialQuery?: string;
  /** "shorts" shows Explore (Trending Now, topics) before a query and a Shorts-specific placeholder. */
  scope?: "flow" | "shorts";
  /** Open a creator profile (People results). */
  onOpenCreator?: (authorId: string) => void;
};

export default function FreshFlowSearchSurface({ onClose, initialTab, initialQuery, scope = "flow", onOpenCreator }: FreshFlowSearchSurfaceProps) {
  const { setActiveRoute } = useLayout();
  const [tab, setTab] = useState<SearchTab>(initialTab ?? "videos");
  const [query, setQuery] = useState(initialQuery ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [videos, setVideos] = useState<VideoResult[]>([]);
  const [posts, setPosts] = useState<PostResult[]>([]);
  const [news, setNews] = useState<PostResult[]>([]);
  const [webInfo, setWebInfo] = useState<IntelligenceResponse | null>(null);
  const [people, setPeople] = useState<PersonResult[]>([]);
  const [topics, setTopics] = useState<TopicResult[]>([]);
  const [sounds, setSounds] = useState<SoundResult[]>([]);
  const [images, setImages] = useState<ExternalImageResult[]>([]);
  const [archiveVideos, setArchiveVideos] = useState<ArchiveVideoResult[]>([]);
  const [soundPage, setSoundPage] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const soundTriggerRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const soundPageRef = useRef(soundPage);
  onCloseRef.current = onClose;
  soundPageRef.current = soundPage;
  const [recent, setRecent] = useState<string[]>(() => readRecent(scope));

  const run = async (activeTab: SearchTab, q: string) => {
    if (!q.trim()) return;
    if (cleanQuery(q)) setRecent((current) => writeRecent(scope, addRecent(current, q)));
    setLoading(true);
    setError(null);
    setSearched(true);
    try {
      if (activeTab === "videos") setVideos(await searchVideos(q));
      else if (activeTab === "posts") setPosts(await searchPosts(q));
      else if (activeTab === "news") setNews(await searchNews(q));
      else if (activeTab === "web") setWebInfo(await searchWebInfo(q));
      else if (activeTab === "people") setPeople(await searchPeople(q));
      else if (activeTab === "sounds") setSounds(await searchSounds(q));
      else if (activeTab === "images") setImages(await searchExternalImages(q));
      else if (activeTab === "archive-videos") setArchiveVideos(await searchArchiveVideos(q));
      else if (activeTab === "topics") setTopics(await searchTopics(q));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Search failed.");
    } finally {
      setLoading(false);
    }
  };

  const selectTab = (next: SearchTab) => {
    setTab(next);
    if (query.trim()) void run(next, query);
  };

  useEffect(() => {
    if (initialQuery?.trim()) void run(initialTab ?? "videos", initialQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const surface = surfaceRef.current;
    if (!surface) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusableSelector = 'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';
    const focusable = () => Array.from(surface.querySelectorAll<HTMLElement>(focusableSelector))
      .filter((element) => element.getAttribute("aria-hidden") !== "true" && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden");
    (focusable()[0] ?? surface).focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (soundPageRef.current) {
          setSoundPage(null);
          requestAnimationFrame(() => soundTriggerRef.current?.focus());
        } else onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (!items.length) {
        event.preventDefault();
        surface.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    surface.addEventListener("keydown", handleKeyDown);
    return () => {
      surface.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus();
    };
  }, []);

  return (
    <div ref={surfaceRef} className="fresh-flow-search-surface" role="dialog" aria-modal="true" aria-label="Fresh search" tabIndex={-1}>
      <header className="fresh-flow-search-header">
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void run(tab, query)}
          placeholder={scope === "shorts" ? "Search Fresh Shorts..." : "Search anything on Fresh..."}
          aria-label={scope === "shorts" ? "Search Fresh Shorts" : "Search anything on Fresh"}
        />
        <button onClick={() => void run(tab, query)} aria-label="Search">⌕</button>
        <button onClick={onClose} aria-label="Close search">×</button>
      </header>

      <nav className="fresh-flow-search-tabs" aria-label="Search categories">
        {TABS.map((item) => (
          <button
            key={item.id}
            className={`fresh-flow-search-tab ${tab === item.id ? "active" : ""} ${item.id === "videos" ? "dominant" : ""}`}
            onClick={() => selectTab(item.id)}
            aria-pressed={tab === item.id}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <div className="fresh-flow-search-results">
        {loading && <p className="fresh-flow-empty">Searching…</p>}
        {error && <p className="fresh-flow-empty" role="alert">{error}</p>}
        {!loading && !error && searched && tab === "videos" && (
          videos.length === 0 ? <p className="fresh-flow-empty">No videos found.</p> : (
            <div className="fresh-flow-search-video-grid">
              {videos.map((v) => (
                <button key={v.id} className="fresh-flow-search-video-card" onClick={() => { requestOpenShort(v.id); setActiveRoute("fresh-flow-shorts"); onClose(); }}>
                  <video src={v.videoUrl} muted />
                  <div><strong>{v.authorName}</strong><p>{v.caption}</p><small>{v.likeCount} likes</small></div>
                </button>
              ))}
            </div>
          )
        )}
        {!loading && !error && searched && tab === "posts" && (
          posts.length === 0 ? <p className="fresh-flow-empty">No posts found.</p> : (
            <ul className="fresh-flow-search-list">
              {posts.map((p) => <li key={p.id}><strong>{p.authorName}</strong><p>{p.content}</p></li>)}
            </ul>
          )
        )}
        {!loading && !error && searched && tab === "news" && (
          news.length === 0 ? <p className="fresh-flow-empty">No results found.</p> : (
            <ul className="fresh-flow-search-list">
              {news.map((p) => <li key={p.id}><strong>{p.authorName}</strong><p>{p.content}</p></li>)}
            </ul>
          )
        )}
        {!loading && !error && searched && tab === "web" && webInfo && (
          <div className="fresh-flow-search-web">
            <p>{webInfo.text}</p>
            {webInfo.sources?.map((s) => (
              <a key={`${s.url}-${s.title}`} href={s.url} target="_blank" rel="noreferrer">
                <span>{s.title}</span>{s.snippet && <small>{s.snippet}</small>}
              </a>
            ))}
          </div>
        )}
        {!loading && !error && searched && tab === "images" && (
          images.length === 0 ? <p className="fresh-flow-empty">No matching Wikimedia Commons images found. Try a broader search.</p> : (
            <section className="fresh-flow-external-media">
              <p className="fresh-flow-provider-note">Images from Wikimedia Commons. Open each source page for creator and license details.</p>
              <div className="fresh-flow-image-grid">
                {images.map((item) => (
                  <article className="fresh-flow-image-card" key={item.sourceUrl}>
                    <a href={item.sourceUrl} target="_blank" rel="noreferrer" aria-label={`Open source page for ${item.title}`}>
                      <img src={item.thumbnailUrl} alt={item.description || item.title} loading="lazy" />
                    </a>
                    <div><strong>{item.title}</strong><small>{item.author} · {item.license}</small><a href={item.sourceUrl} target="_blank" rel="noreferrer">Source and license</a></div>
                  </article>
                ))}
              </div>
            </section>
          )
        )}
        {!loading && !error && searched && tab === "archive-videos" && (
          archiveVideos.length === 0 ? <p className="fresh-flow-empty">No playable Internet Archive videos found. Try another query.</p> : (
            <section className="fresh-flow-external-media">
              <p className="fresh-flow-provider-note">Playable video files from the Internet Archive. This is a focused archive index, not the entire public video web.</p>
              <div className="fresh-flow-archive-video-list">
                {archiveVideos.map((item) => (
                  <article className="fresh-flow-archive-video-card" key={item.id}>
                    <video controls preload="metadata" poster={item.thumbnailUrl} src={item.videoUrl} />
                    <div><strong>{item.title}</strong>{item.description ? <p>{item.description}</p> : null}<small>{item.creator}{item.date ? ` · ${item.date}` : ""} · Internet Archive</small><a href={item.sourceUrl} target="_blank" rel="noreferrer">Open source record</a></div>
                  </article>
                ))}
              </div>
            </section>
          )
        )}
        {!loading && !error && searched && tab === "people" && (
          people.length === 0 ? <p className="fresh-flow-empty">No people found.</p> : (
            <ul className="fresh-flow-search-list">
              {people.map((p) => <li key={p.id}>{onOpenCreator ? <button type="button" className="fresh-flow-search-person" onClick={() => onOpenCreator(p.id)}><strong>{p.fullName || p.username}</strong><small>@{p.username}</small></button> : <><strong>{p.fullName || p.username}</strong><small>@{p.username}</small></>}</li>)}
            </ul>
          )
        )}
        {!loading && !error && searched && tab === "sounds" && (
          sounds.length === 0 ? <p className="fresh-flow-empty">No matching sounds found.</p> : (
            <ul className="fresh-flow-search-list" aria-label="Sound results">
              {sounds.map((sound) => (
                <li key={sound.name}>
                  <button type="button" className="fresh-flow-search-person" onClick={(event) => { soundTriggerRef.current = event.currentTarget; setSoundPage(sound.name); }}>
                    <strong>♪ {sound.name}</strong>
                    <small>{sound.useCount}{sound.capped ? "+" : ""} {sound.useCount === 1 && !sound.capped ? "Short" : "Shorts"}</small>
                  </button>
                </li>
              ))}
            </ul>
          )
        )}
        {!loading && !error && searched && tab === "topics" && (
          topics.length === 0 ? <p className="fresh-flow-empty">No matching topics found.</p> : (
            <ul className="fresh-flow-search-list">
              {topics.map((t, i) => <li key={`${t.sourceKind}-${t.sourceId}-${i}`}><strong>#{t.tag}</strong><p>{t.sampleCaption}</p></li>)}
            </ul>
          )
        )}
        {!searched && recent.length > 0 && (
          <section className="fresh-flow-recent-searches" aria-label="Recent searches">
            <div className="fresh-flow-recent-head">
              <strong>Recent searches</strong>
              <button type="button" onClick={() => setRecent(writeRecent(scope, []))}>Clear recent searches</button>
            </div>
            <ul>
              {recent.map((item) => (
                <li key={item}>
                  <button type="button" className="fresh-flow-recent-use" onClick={() => { setQuery(item); void run(tab, item); }}>{item}</button>
                  <button type="button" className="fresh-flow-recent-remove" aria-label={`Remove recent search ${item}`} onClick={() => setRecent(writeRecent(scope, removeRecent(recent, item)))}>×</button>
                </li>
              ))}
            </ul>
            <p className="fresh-flow-recent-note">Saved on this device only.</p>
          </section>
        )}
        {!searched && scope === "shorts" && (
          <ShortsExplore
            onOpenShort={() => { setActiveRoute("fresh-flow-shorts"); onClose(); }}
            onSearchTopic={(tag) => { setQuery(tag); setTab("videos"); void run("videos", tag); }}
          />
        )}
        {!searched && scope !== "shorts" && <p className="fresh-flow-empty">Search Videos, Posts, News, Web Info, People, Sounds and Topics across Fresh.</p>}
      </div>
      {soundPage && (
        <ShortsTopicPage kind="sound" value={soundPage} onClose={() => { setSoundPage(null); requestAnimationFrame(() => soundTriggerRef.current?.focus()); }} onOpenShort={() => { setSoundPage(null); setActiveRoute("fresh-flow-shorts"); onClose(); }} />
      )}
    </div>
  );
}
