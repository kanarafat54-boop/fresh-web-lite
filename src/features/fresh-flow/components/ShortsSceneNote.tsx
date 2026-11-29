import { useEffect, useRef, useState } from "react";
import { chapterAt } from "../core/shortsMoments";
import { sceneNoteFor } from "../core/shortsCinematic";
import type { Chapter } from "../../shorts/types/short";

type Props = { shortId: string; chapters: Chapter[]; getVideo: () => HTMLVideoElement | null; onAsk: (label: string, time: number) => void };

/** A dismissible note when playback enters a new chapter, with a shortcut to ask Fresh AI about that scene. */
export default function ShortsSceneNote({ shortId, chapters, getVideo, onAsk }: Props) {
  const [note, setNote] = useState<{ label: string; time: number } | null>(null);
  const lastRef = useRef<string | null>(null);
  useEffect(() => { lastRef.current = null; setNote(null); }, [shortId]);
  useEffect(() => {
    if (chapters.length === 0) return undefined;
    let hide = 0;
    const timer = window.setInterval(() => {
      const video = getVideo();
      if (!video || video.paused) return;
      const current = chapterAt(chapters, video.currentTime);
      const label = sceneNoteFor(lastRef.current, current);
      if (current && label) {
        lastRef.current = label;
        setNote({ label, time: current.time });
        window.clearTimeout(hide);
        hide = window.setTimeout(() => setNote(null), 5000);
      }
    }, 500);
    return () => { window.clearInterval(timer); window.clearTimeout(hide); };
  }, [chapters, getVideo]);
  if (!note) return null;
  return (
    <div className="fresh-flow-scene-note" role="status">
      <span>Scene: {note.label}</span>
      <button type="button" onClick={() => onAsk(note.label, note.time)}>Ask Fresh AI</button>
      <button type="button" aria-label="Dismiss scene note" onClick={() => setNote(null)}>✕</button>
    </div>
  );
}
