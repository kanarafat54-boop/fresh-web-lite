import { useEffect, useState } from "react";
import { formatChapterLines, parseChapterLines, VIDEO_KINDS, type VideoKind } from "../core/shortsCreatorMeta";
import { loadCreatorMeta, saveChapters, saveVideoKind, type CreatorMeta } from "../core/shortsCreatorMetaService";
import type { Chapter } from "../core/shortsMoments";

type Props = { userId: string; shortId: string; duration: number; onSaved: (patch: { chapters?: Chapter[]; kind?: VideoKind }) => void };

/** Creator-only: name the scenes in a Short, and say whether it is a 360, 180 or spatial video. */
export default function ShortsCreatorMetaSection({ userId, shortId, duration, onSaved }: Props) {
  const [meta, setMeta] = useState<CreatorMeta | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadCreatorMeta(shortId, duration).then((m) => { if (!cancelled) { setMeta(m); setText(formatChapterLines(m.chapters)); } });
    return () => { cancelled = true; };
  }, [shortId, duration]);

  async function submitChapters() {
    if (busy || !meta) return;
    const { chapters, rejected } = parseChapterLines(text, duration);
    setBusy(true); setError(null); setMessage(null);
    try {
      await saveChapters(userId, shortId, chapters);
      setMeta({ ...meta, chapters });
      setText(formatChapterLines(chapters));
      onSaved({ chapters });
      setMessage(`${chapters.length} ${chapters.length === 1 ? "chapter" : "chapters"} saved.${rejected.length ? ` Skipped ${rejected.length} line${rejected.length === 1 ? "" : "s"} that could not be used: ${rejected.slice(0, 3).join(" | ")}` : ""}`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Fresh could not save chapters."); } finally { setBusy(false); }
  }

  async function chooseKind(kind: VideoKind) {
    if (busy || !meta || kind === meta.kind) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      await saveVideoKind(userId, shortId, kind, meta.immersive);
      setMeta({ ...meta, kind });
      onSaved({ kind });
      setMessage(kind === "standard" ? "Marked as a standard video." : "Saved. Viewers get a Look around option in the More menu.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Fresh could not save that."); } finally { setBusy(false); }
  }

  if (!meta) return <p className="shorts-your-note">Loading chapters…</p>;
  return (
    <>
      <h4>Chapters</h4>
      <label className="shorts-tune-row">
        <span className="shorts-your-note">One per line, like <code>0:00 Intro</code> or <code>1:05 The reveal</code>.</span>
        <textarea className="shorts-chapters-input" rows={4} maxLength={4000} value={text} onChange={(event) => setText(event.target.value)} placeholder={"0:00 Intro\n0:30 The big moment"} />
      </label>
      <button type="button" className="shorts-your-short-link" disabled={busy} onClick={() => void submitChapters()}>Save chapters</button>
      <h4>Video type</h4>
      <div className="shorts-your-short-audience" role="radiogroup" aria-label="Video type">
        {VIDEO_KINDS.map((option) => (
          <button key={option.id} type="button" role="radio" aria-checked={meta.kind === option.id} disabled={busy} className={meta.kind === option.id ? "active" : ""} onClick={() => void chooseKind(option.id)}>
            <strong>{option.label}</strong><small>{option.hint}</small>
          </button>
        ))}
      </div>
      {message ? <p role="status">{message}</p> : null}
      {error ? <p role="alert">{error}</p> : null}
    </>
  );
}
