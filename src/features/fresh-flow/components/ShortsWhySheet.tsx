import { useEffect, useRef } from "react";
import { explainShort, mutedOverlap, type WhyInput } from "../core/shortsWhy";
import { isTuned, NEUTRAL_TUNING, type FeedTuning } from "../../shorts/core/feedTuning";
import "./shortsContextPanel.css";

const SLIDERS: { key: keyof FeedTuning; label: string; low: string; high: string }[] = [
  { key: "learn", label: "Learn", low: "Less", high: "More" },
  { key: "viral", label: "Viral", low: "Less", high: "More" },
  { key: "following", label: "From people I follow", low: "Less", high: "More" },
];

type Props = { input: WhyInput; tuning: FeedTuning; onTune: (next: FeedTuning) => void; onClose: () => void; onOpenControls: () => void };

/** "Why am I seeing this?" Lists only reasons backed by real signals and links to the controls that change them. */
export default function ShortsWhySheet({ input, tuning, onTune, onClose, onOpenControls }: Props) {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const reasons = explainShort(input);
  const overlap = mutedOverlap(input);
  return (
    <div className="shorts-sheet-backdrop" onClick={onClose}>
      <div className="shorts-sheet" role="dialog" aria-modal="true" aria-label="Why am I seeing this?" onClick={(event) => event.stopPropagation()}>
        <div className="shorts-sheet-header">
          <h3>Why am I seeing this?</h3>
          <button ref={closeRef} type="button" className="shorts-sheet-close" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <ul className="shorts-why-list">
          {reasons.map((reason) => <li key={reason.id}>{reason.text}</li>)}
        </ul>
        {overlap.length > 0 ? <p className="shorts-why-note">You asked to see less of {overlap.map((t) => `#${t}`).join(", ")}. Other signals still brought this Short up.</p> : null}
        {input.signedIn ? (
          <section className="shorts-tune" aria-label="Tune your feed">
            <h4>Tune your feed</h4>
            {SLIDERS.map((slider) => (
              <label key={slider.key} className="shorts-tune-row">
                <span className="shorts-tune-label">{slider.label}</span>
                <input type="range" min={-2} max={2} step={1} value={tuning[slider.key]} aria-label={`${slider.label}: ${slider.low} to ${slider.high}`} onChange={(event) => onTune({ ...tuning, [slider.key]: Number(event.target.value) })} />
                <span className="shorts-tune-ends"><span>{slider.low}</span><span>{slider.high}</span></span>
              </label>
            ))}
            <p className="shorts-why-note">Applies to Shorts that load next. Saved on this device.</p>
            {isTuned(tuning) ? <button type="button" className="shorts-why-controls" onClick={() => onTune(NEUTRAL_TUNING)}>Reset tuning</button> : null}
          </section>
        ) : null}
        {input.signedIn ? <button type="button" className="shorts-why-controls" onClick={onOpenControls}>Change what Fresh shows me</button> : null}
      </div>
    </div>
  );
}
