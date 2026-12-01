import { useEffect, useState } from "react";
import { supabase } from "../../../lib/supabase";
import { listAcceptedConnections } from "../../workspaces/connectionService";
import { sendMessage } from "../../workspaces/messagingService";
import { loadMoments } from "../core/shortsMomentsService";
import { loadSources } from "../core/shortsSourcesService";
import { MAIL_DRAFT_KEY, buildMailDraft, buildQuiz, buildTurnInto, composeShareText, encodeMailDraft, type TurnIntoInput, type TurnIntoKind, type TurnIntoMoment } from "../core/shortsTurnInto";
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
  /** Opens Fresh Mail (the draft is handed over through session storage; nothing is sent from here). */
  onOpenMail?: () => void;
  onClose: () => void;
};

/** Turns what Fresh already holds about a Short into editable Notes or a To-do list, then sends it to a chat. */
export default function ShortsTurnIntoSheet({ shortId, authorUsername, caption, chapters, originLine, userId, link, onOpenMail, onClose }: Props) {
  const [kind, setKind] = useState<TurnIntoKind | "mail" | "quiz">("notes");
  const [subject, setSubject] = useState("");
  const [picked, setPicked] = useState<Record<number, number>>({});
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
  const mail = ready && kind === "mail" ? buildMailDraft(input, link) : null;
  const quiz = ready && kind === "quiz" ? buildQuiz(input) : null;
  const result = ready && kind !== "mail" && kind !== "quiz" ? buildTurnInto(kind, input) : mail ? { kind: "notes" as const, title: "", madeFrom: mail.madeFrom, text: mail.text, empty: mail.empty } : null;

  // Rebuild when the inputs or the kind change, unless the viewer has typed their own edits (switching kind resets that).
  useEffect(() => { if (result && !edited) setText(result.text); }, [result?.text, edited]);
  useEffect(() => { if (mail && !edited) setSubject(mail.subject); }, [mail?.subject, edited]);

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

  function pick(next: TurnIntoKind | "mail" | "quiz") { setKind(next); setEdited(false); setSent(new Set()); setNote(null); setPicked({}); }

  function openMail() {
    try { sessionStorage.setItem(MAIL_DRAFT_KEY, encodeMailDraft({ subject, text })); } catch { setNote("Fresh could not hand the draft to Fresh Mail on this device. Use Copy text instead."); return; }
    onOpenMail?.();
  }

  async function sendTo(person: Person) {
    if (busyId || !text.trim()) return;
    setBusyId(person.id); setNote(null);
    try { await sendMessage(person.id, composeShareText(text, link)); setSent((s) => new Set(s).add(person.id)); }
    catch (cause) { setNote(cause instanceof Error ? cause.message : "Could not send the message."); }
    finally { setBusyId(null); }
  }

  async function copy() {
    try { await navigator.clipboard.writeText(kind === "mail" ? `${subject}\n\n${text}` : composeShareText(text, link)); setNote("Copied."); }
    catch { setNote("Fresh could not copy on this device."); }
  }

  return (
    <ShortsBottomSheet title="Turn into…" onClose={onClose}>
      <div className="shorts-credit">
        <div role="tablist" aria-label="Output" className="shorts-turn-tabs">
          <button type="button" role="tab" aria-selected={kind === "notes"} onClick={() => pick("notes")}>Notes</button>
          <button type="button" role="tab" aria-selected={kind === "todo"} onClick={() => pick("todo")}>To-do list</button>
          <button type="button" role="tab" aria-selected={kind === "mail"} onClick={() => pick("mail")}>Mail draft</button>
          <button type="button" role="tab" aria-selected={kind === "quiz"} onClick={() => pick("quiz")}>Quiz</button>
        </div>
        {!ready ? <p className="shorts-your-note">Gathering what Fresh has on this Short…</p> : null}
        {quiz ? (
          <>
            <ShortsInfoStrip kind="notice">{quiz.note}</ShortsInfoStrip>
            {quiz.questions.length === 0 ? <p className="shorts-your-note">Not enough to quiz on yet. A quiz needs at least three chapters, or three sources from the creator, so every question has real choices.</p> : null}
            {quiz.questions.map((q, qi) => (
              <fieldset key={qi} className="shorts-quiz-q">
                <legend>{qi + 1}. {q.prompt}</legend>
                {q.options.map((o, oi) => {
                  const chosen = picked[qi];
                  const state = chosen === undefined ? "" : oi === q.answer ? " is-right" : oi === chosen ? " is-wrong" : "";
                  return <button key={oi} type="button" className={`shorts-quiz-opt${state}`} disabled={chosen !== undefined} onClick={() => setPicked((p) => ({ ...p, [qi]: oi }))}>{o}</button>;
                })}
              </fieldset>
            ))}
            {quiz.questions.length > 0 && Object.keys(picked).length === quiz.questions.length ? <p role="status" className="shorts-share-note">Score: {quiz.questions.filter((q, qi) => picked[qi] === q.answer).length} of {quiz.questions.length}</p> : null}
          </>
        ) : null}
        {result ? (
          <>
            <ShortsInfoStrip kind="notice">{result.madeFrom.length ? `Made only from ${result.madeFrom.join(", ")}. Not the creator's words, and not a transcript.` : "Fresh has no chapters, saved moments, sources or caption to use for this Short yet."}</ShortsInfoStrip>
            {kind === "mail" ? <label className="shorts-share-message"><span>Subject</span><input type="text" maxLength={120} value={subject} onChange={(e) => { setSubject(e.target.value); setEdited(true); }} /></label> : null}
            <label className="shorts-share-message"><span>{kind === "mail" ? "Message" : "Edit before you send"}</span>
              <textarea className="shorts-turn-text" rows={12} maxLength={4000} value={text} onChange={(e) => { setText(e.target.value); setEdited(true); }} />
            </label>
            {edited ? <button type="button" className="shorts-turn-reset" onClick={() => setEdited(false)}>Reset to what Fresh made</button> : null}
            {kind === "mail" ? (
              <>
                <p className="shorts-your-note">This is a draft. It opens in Fresh Mail without a recipient; you add the address and press send there. Nothing is sent from here.</p>
                <div className="shorts-share-rows">
                  {onOpenMail ? <button type="button" onClick={openMail} disabled={!text.trim()}>Open in Fresh Mail</button> : null}
                  <button type="button" onClick={() => void copy()} disabled={!text.trim()}>Copy text</button>
                </div>
              </>
            ) : <>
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
            </>}
          </>
        ) : null}
        {note ? <p role="status" className="shorts-share-note">{note}</p> : null}
      </div>
    </ShortsBottomSheet>
  );
}
