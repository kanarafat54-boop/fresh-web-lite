import { formatMomentTime } from "../core/shortsMoments";
import type { Chapter } from "../../shorts/types/short";
import ShortThumbnail from "./ShortThumbnail";
import ShortsBottomSheet from "./ShortsBottomSheet";
import "./shortsYourShort.css";

type Props = { videoUrl: string; chapters: Chapter[]; currentTime: number; onJump: (seconds: number) => void; onClose: () => void };

/** A filmstrip of the Short's chapters, each with a frame from that moment. Tap one to jump there. */
export default function ShortsChapterFilmstrip({ videoUrl, chapters, currentTime, onJump, onClose }: Props) {
  let activeIndex = -1;
  chapters.forEach((chapter, i) => { if (chapter.time <= currentTime) activeIndex = i; });
  return (
    <ShortsBottomSheet title="Chapters" onClose={onClose}>
      <ul className="shorts-filmstrip" aria-label="Chapters">
        {chapters.map((chapter, i) => (
          <li key={`${chapter.time}-${chapter.label}`}>
            <button type="button" aria-current={i === activeIndex ? "true" : undefined} onClick={() => { onJump(chapter.time); onClose(); }}>
              <ShortThumbnail videoUrl={videoUrl} atSeconds={chapter.time} showDuration={false} className="shorts-filmstrip-frame" />
              <span className="shorts-filmstrip-time">{formatMomentTime(chapter.time)}</span>
              <span className="shorts-filmstrip-label">{chapter.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </ShortsBottomSheet>
  );
}
