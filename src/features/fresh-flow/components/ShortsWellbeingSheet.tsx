import { NUDGE_CHOICES, type Wellbeing } from "../core/shortsWellbeing";
import ShortsBottomSheet from "./ShortsBottomSheet";
import "./shortsYourShort.css";

type Props = { value: Wellbeing; onChange: (next: Wellbeing) => void; onClose: () => void };

/** Healthy-viewing options. Both are off until the viewer turns them on. */
export default function ShortsWellbeingSheet({ value, onChange, onClose }: Props) {
  return (
    <ShortsBottomSheet title="Healthy viewing" onClose={onClose}>
      <div className="shorts-credit">
        <label className="shorts-tune-row">
          <span className="shorts-tune-label">"You've watched a while" reminder</span>
          <select value={value.nudgeMinutes} onChange={(event) => onChange({ ...value, nudgeMinutes: Number(event.target.value) as Wellbeing["nudgeMinutes"] })}>
            {NUDGE_CHOICES.map((m) => <option key={m} value={m}>{m === 0 ? "Off" : `After ${m} minutes`}</option>)}
          </select>
        </label>
        <p className="shorts-your-note">A small message you can dismiss. It never stops playback.</p>
        <button type="button" role="switch" aria-checked={value.calmEnd} className="shorts-wellbeing-switch" onClick={() => onChange({ ...value, calmEnd: !value.calmEnd })}>
          Calm end of feed: {value.calmEnd ? "On" : "Off"}
        </button>
        <p className="shorts-your-note">When you reach the last Short, Fresh says you're all caught up instead of showing more. Saved on this device only.</p>
      </div>
    </ShortsBottomSheet>
  );
}
