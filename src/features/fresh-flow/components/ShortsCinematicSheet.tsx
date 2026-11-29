import type { Cinematic } from "../core/shortsCinematic";
import ShortsBottomSheet from "./ShortsBottomSheet";
import "./shortsYourShort.css";

type Props = { value: Cinematic; reducedMotion: boolean; onChange: (next: Cinematic) => void; onClose: () => void };

export default function ShortsCinematicSheet({ value, reducedMotion, onChange, onClose }: Props) {
  return (
    <ShortsBottomSheet title="Cinematic" onClose={onClose}>
      <div className="shorts-credit">
        <button type="button" role="switch" aria-checked={value.glow} className="shorts-wellbeing-switch" onClick={() => onChange({ ...value, glow: !value.glow })}>Ambient glow: {value.glow ? "On" : "Off"}</button>
        <p className="shorts-your-note">A soft glow at the screen edges taken from the video. It pauses in Data Saver.</p>
        <button type="button" role="switch" aria-checked={value.depth} className="shorts-wellbeing-switch" onClick={() => onChange({ ...value, depth: !value.depth })}>Depth transitions: {value.depth ? "On" : "Off"}</button>
        <p className="shorts-your-note">Shorts slide in with a little depth as you swipe.</p>
        <button type="button" role="switch" aria-checked={value.notes} className="shorts-wellbeing-switch" onClick={() => onChange({ ...value, notes: !value.notes })}>Scene notes: {value.notes ? "On" : "Off"}</button>
        <p className="shorts-your-note">When a Short with chapters reaches a new scene, a small note shows its name. It uses only the creator's chapter titles, not the pictures.</p>
        {reducedMotion ? <p className="shorts-your-note">Your device asks for reduced motion, so both stay off.</p> : null}
      </div>
    </ShortsBottomSheet>
  );
}
