import { useEffect, useState } from "react";
import { formatMomentTime } from "../core/shortsMoments";
import { deleteMoment, loadMoments, saveMoment, type ShortMoment } from "../core/shortsMomentsService";
import { loadMyShortCollections, type FreshShortPlaylist } from "../core/shortsPlaylists";
import ShortsBottomSheet from "./ShortsBottomSheet";
import "./shortsYourShort.css";

type Props = {
  userId: string;
  shortId: string;
  timeSeconds: number;
  chapterLabel: string | null;
  onJump: (seconds: number) => void;
  onClose: () => void;
};

/** Save the point you paused at, with a note and an optional collection, and jump back to saved moments later. */
export default function ShortsMomentSheet({ userId, shortId, timeSeconds, chapterLabel, onJump, onClose }: Props) {
  const [note, setNote] = useState("");
  const [collectionId, setCollectionId] = useState("");
  const [collections, setCollections] = useState<FreshShortPlaylist[]>([]);
  const [moments, setMoments] = useState<ShortMoment[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadMoments(userId, shortId).then((rows) => { if (!cancelled) setMoments(rows); }).catch((cause) => { if (!cancelled) { setMoments([]); setError(cause instanceof Error ? cause.message : "Could not load your moments."); } });
    void loadMyShortCollections(userId).then((rows) => { if (!cancelled) setCollections(rows); }).catch(() => { /* collections are optional here */ });
    return () => { cancelled = true; };
  }, [userId, shortId]);

  async function save() {
    if (busy) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      const created = await saveMoment(userId, shortId, timeSeconds, note, collectionId || null);
      setMoments((current) => [...(current ?? []), created].sort((a, b) => a.timeSeconds - b.timeSeconds));
      setNote("");
      setMessage(`Saved ${formatMomentTime(created.timeSeconds)}${created.note ? ` · ${created.note}` : ""}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Fresh could not save this moment.");
    } finally { setBusy(false); }
  }

  async function remove(moment: ShortMoment) {
    setError(null);
    try {
      await deleteMoment(userId, moment.id);
      setMoments((current) => (current ?? []).filter((item) => item.id !== moment.id));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not remove that moment."); }
  }

  return (
    <ShortsBottomSheet title="Save this moment" onClose={onClose} className="shorts-your-short shorts-moment-sheet">
      <p className="shorts-moment-time"><strong>{formatMomentTime(timeSeconds)}</strong>{chapterLabel ? <span> · {chapterLabel}</span> : null}</p>
      <label className="shorts-moment-field">Note (optional)
        <textarea value={note} maxLength={280} rows={2} onChange={(event) => setNote(event.target.value)} placeholder="What do you want to remember about this part?" />
      </label>
      {collections.length > 0 ? (
        <label className="shorts-moment-field">Add to a collection (optional)
          <select value={collectionId} onChange={(event) => setCollectionId(event.target.value)}>
            <option value="">Just save the moment</option>
            {collections.map((collection) => <option key={collection.id} value={collection.id}>{collection.title}</option>)}
          </select>
        </label>
      ) : null}
      <button type="button" className="shorts-moment-save" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save moment"}</button>
      {message ? <p role="status">{message}</p> : null}
      {error ? <p role="alert">{error}</p> : null}

      <h4>Your moments in this Short</h4>
      {moments === null ? <p>Loading…</p> : moments.length === 0 ? <p className="shorts-moment-empty">No saved moments yet.</p> : (
        <ul className="shorts-moment-list">
          {moments.map((moment) => (
            <li key={moment.id}>
              <button type="button" className="shorts-moment-jump" onClick={() => { onJump(moment.timeSeconds); onClose(); }} aria-label={`Jump to ${formatMomentTime(moment.timeSeconds)}`}>
                <strong>{formatMomentTime(moment.timeSeconds)}</strong>
                <span>{moment.note || "No note"}</span>
              </button>
              <button type="button" className="shorts-moment-remove" onClick={() => void remove(moment)} aria-label={`Remove moment at ${formatMomentTime(moment.timeSeconds)}`}>Remove</button>
            </li>
          ))}
        </ul>
      )}
    </ShortsBottomSheet>
  );
}
