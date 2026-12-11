import { useEffect, useState } from "react";
import { addSource, deleteSource, loadSources } from "../core/shortsSourcesService";
import { MAX_SOURCES, SOURCES_NOTICE, orderSources, sourceHost, sourceTimeLabel, validateSourceInput, type ShortSource } from "../core/shortsSources";
import ShortsBottomSheet from "./ShortsBottomSheet";
import ShortsInfoStrip from "./ShortsInfoStrip";
import "./shortsYourShort.css";

type Props = { shortId: string; userId: string | null; isOwner: boolean; onChanged?: (count: number) => void; onClose: () => void };

/** The references behind a Short. Everyone can read them; only the creator can add or remove. */
export default function ShortsSourcesSheet({ shortId, userId, isOwner, onChanged, onClose }: Props) {
  const [sources, setSources] = useState<ShortSource[] | null>(null);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadSources(shortId).then((list) => { if (!cancelled) setSources(list); });
    return () => { cancelled = true; };
  }, [shortId]);

  async function submit() {
    if (busy || !userId) return;
    const checked = validateSourceInput(title, url, time);
    if (!checked.ok) { setError(checked.error); return; }
    setBusy(true); setError(null);
    try {
      const added = await addSource(userId, shortId, checked.value);
      const next = orderSources([...(sources ?? []), added]);
      setSources(next); onChanged?.(next.length);
      setTitle(""); setUrl(""); setTime("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Fresh could not save that source."); } finally { setBusy(false); }
  }

  async function remove(id: string) {
    if (busy || !userId) return;
    setBusy(true); setError(null);
    try {
      await deleteSource(userId, id);
      const next = (sources ?? []).filter((s) => s.id !== id);
      setSources(next); onChanged?.(next.length);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Fresh could not remove that source."); } finally { setBusy(false); }
  }

  return (
    <ShortsBottomSheet title="Sources" onClose={onClose}>
      <div className="shorts-credit">
        {sources === null ? <p className="shorts-your-note">Loading…</p> : null}
        {sources && sources.length === 0 ? <p className="shorts-your-note">{isOwner ? "No sources yet. Add the references behind this Short." : "The creator has not listed any sources for this Short."}</p> : null}
        {sources && sources.length > 0 ? (
          <ul className="shorts-sources-list">
            {sources.map((source) => (
              <li key={source.id}>
                <a href={source.url} target="_blank" rel="noopener noreferrer nofollow ugc"><strong>{source.title}</strong><span>{sourceHost(source.url)}{sourceTimeLabel(source) ? ` · ${sourceTimeLabel(source)}` : ""}</span></a>
                {isOwner ? <button type="button" disabled={busy} aria-label={`Remove source ${source.title}`} onClick={() => void remove(source.id)}>Remove</button> : null}
              </li>
            ))}
          </ul>
        ) : null}
        {isOwner && sources && sources.length < MAX_SOURCES ? (
          <form className="shorts-sources-form" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
            <h4>Add a source</h4>
            <input type="text" maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Title, e.g. WHO report 2025" aria-label="Source title" />
            <input type="url" maxLength={2000} value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://…" aria-label="Source link" />
            <input type="text" maxLength={8} value={time} onChange={(event) => setTime(event.target.value)} placeholder="Time in the video, e.g. 1:05 (optional)" aria-label="Time in the video" />
            <button type="submit" className="shorts-your-short-link" disabled={busy}>Add source</button>
          </form>
        ) : null}
        {error ? <p role="alert" className="shorts-your-error">{error}</p> : null}
        <ShortsInfoStrip kind="notice">{SOURCES_NOTICE}</ShortsInfoStrip>
      </div>
    </ShortsBottomSheet>
  );
}
