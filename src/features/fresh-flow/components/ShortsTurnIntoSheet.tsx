import { useEffect, useState } from "react";
import { supabase } from "../../../lib/supabase";
import { listAcceptedConnections } from "../../workspaces/connectionService";
import { sendMessage } from "../../workspaces/messagingService";
import { loadMoments } from "../core/shortsMomentsService";
import { loadSources } from "../core/shortsSourcesService";
import { buildTurnInto, composeShareText, type TurnIntoInput, type TurnIntoKind, type TurnIntoMoment } from "../core/shortsTurnInto";
import type { Chapter } from "../core/shortsMoments";
import type { ShortSource } from "../core/shortsSources";
import ShortsBottomSheet from "./ShortsBottomSheet";
import ShortsInfoStrip from "./ShortsInfoStrip";
import "./shortsYourShort.css";

type Person = { id: string; name: string };
type Props = {
  shortId: string;
  authorUsername: string;
  caption: string;
  chapters: Chapter[];
  originLine: string | null;
  userId: string | null;
  link: string;
  onClose: () => void;
};

/** Turns what Fresh already holds about a Short into editable Notes or a To-do list, then sends it to a chat. */
export default function ShortsTurnIntoSheet({ shortId, authorUsername, caption, chapters, originLine, userId, link, onClose }: Props) {
  const [kind, setKind] = useState<TurnIntoKind>("notes");
  const [sources, setSources] = useState<ShortSource[] | null>(null);
  const [moments, setMoments] = useState<TurnIntoMoment[] | null>(null);
  const [text, setText] = useState("");
  const [edited, setEdited] = useState(false);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadSources(shortId).then((list) => { if (!cancelled) setSources(list); });
    if (userId) void loadMoments(userId, shortId).then((list) => { if (!cancelled) setMoments(list.map((m) => ({ timeSeconds: m.timeSeconds, note: m.note }))); }).catch(() => { if (!cancelled) setMoments([]); });
    else setMoments([]);
    return () => { cancelled = true; };
  }, [shortId, userId]);

  const ready = sources !== null && moments !== null;
  const input: TurnIntoInput = { shortId, authorUsername, caption, chapters, moments: moments ?? [], sources: sources ?? [], originLine };
  const result = ready ? buildTurnInto(kind, input) : null;

  // Rebuild when the inputs or the kind change, unless the viewer has typed their own edits (switching kind resets that).
  useEffect(() => { if (result && !edited) setText(result.text); }, [result?.text, edited]);

  useEffect(() => {
    if (!userId) { setPeople([]); return; }
    let cancelled = false;
    (async () => {
      try {
        const ids = await listAcceptedConnections();
        if (ids.length === 0) { if (!cancelled) setPeople([]); return; }
        const { data } = await supabase.from("user_public_profiles").select("id, full_name, username").in("id", ids);
        if (!cancelled) setPeople(((data ?? []) as any[]).map((row) => ({ id: row.id, name: row.full_name || row.username || "Fresh member" })));
      } catch { if (!cancelled) setPeople([]); }
    })();
    return () => { cancelled = true; };
  }, [userId]);

  function pick(next: TurnIntoKind) { setKind(next); setEdited(false); setSent(new Set()); setNote(null); }

  async function sendTo(person: Person) {
    if (busyId || !text.trim()) return;
    setBusyId(person.id); setNote(null);
    try { await sendMessage(person.id, composeShareText(text, link)); setSent((s) => new Set(s).add(person.id)); }
    catch (cause) { setNote(cause instanceof Error ? cause.message : "Could not send the message."); }
    finally { setBusyId(null); }
  }

  async function copy() {
    try { await navigator.clipboard.writeText(composeShareText(text, link)); setNote("Copied."); }
    catch { setNote("Fresh could not copy on this device."); }
  }

  return (
    <ShortsBottomSheet title="Turn into…" onClose={onClose}>
      <div className="shorts-credit">
        <div role="tablist" aria-label="Output" className="shorts-turn-tabs">
          <button type="button" role="tab" aria-selected={kind === "notes"} onClick={() => pick("notes")}>Notes</button>
          <button type="button" role="tab" aria-selected={kind === "todo"} onClick={() => pick("todo")}>To-do list</button>
        </div>
        {!ready ? <p className="shorts-your-note">Gathering what Fresh has on this Short…</p> : null}
        {result ? (
          <>
            <ShortsInfoStrip kind="notice">{result.madeFrom.length ? `Made only from ${result.madeFrom.join(", ")}. Not the creator's words, and not a transcript.` : "Fresh has no chapters, saved moments, sources or caption to use for this Short yet."}</ShortsInfoStrip>
            <label className="shorts-share-message"><span>Edit before you send</span>
              <textarea className="shorts-turn-text" rows={12} maxLength={4000} value={text} onChange={(e) => { setText(e.target.value); setEdited(true); }} />
            </label>
            {edited ? <button type="button" className="shorts-turn-reset" onClick={() => setEdited(false)}>Reset to what Fresh made</button> : null}
            <h4>Send to a chat</h4>
            {!userId ? <p className="shorts-your-note">Sign in to send this to your connections.</p> : null}
            {userId && people === null ? <p className="shorts-your-note">Loading your connections…</p> : null}
            {userId && people?.length === 0 ? <p className="shorts-your-note">You have no accepted connections yet. Messages go to accepted connections only.</p> : null}
            {people && people.length > 0 ? (
              <ul className="shorts-share-people">
                {people.map((p) => (
                  <li key={p.id}><span>{p.name}</span>
                    <button type="button" onClick={() => void sendTo(p)} disabled={busyId === p.id || sent.has(p.id) || !text.trim()}>{sent.has(p.id) ? "Sent" : "Send"}</button>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="shorts-share-rows"><button type="button" onClick={() => void copy()} disabled={!text.trim()}>Copy text</button></div>
          </>
        ) : null}
        {note ? <p role="status" className="shorts-share-note">{note}</p> : null}
      </div>
    </ShortsBottomSheet>
  );
}
