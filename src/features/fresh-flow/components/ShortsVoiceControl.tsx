import { useEffect, useRef, useState } from "react";
import { parseVoiceCommand, speechRecognitionCtor, type VoiceCommand } from "../core/shortsVoice";

type Props = { onCommand: (command: VoiceCommand) => void; onUnavailable: (reason: string) => void };

/** Listens only while mounted. Shows a visible "Listening" chip so the microphone is never on silently. */
export default function ShortsVoiceControl({ onCommand, onUnavailable }: Props) {
  const [listening, setListening] = useState(false);
  const commandRef = useRef(onCommand);
  commandRef.current = onCommand;
  useEffect(() => {
    const Ctor = speechRecognitionCtor(typeof window === "undefined" ? null : window);
    if (!Ctor) { onUnavailable("This browser does not support voice control."); return undefined; }
    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = typeof navigator !== "undefined" && navigator.language ? navigator.language : "en-US";
    let stopped = false;
    recognition.onresult = (event: any) => {
      const result = event.results[event.results.length - 1];
      const command = result && result[0] ? parseVoiceCommand(result[0].transcript) : null;
      if (command) commandRef.current(command);
    };
    recognition.onerror = (event: any) => {
      if (event?.error === "not-allowed" || event?.error === "service-not-allowed") { stopped = true; setListening(false); onUnavailable("Microphone permission was denied."); }
    };
    recognition.onend = () => { if (!stopped) { try { recognition.start(); } catch { /* already started */ } } else setListening(false); };
    try { recognition.start(); setListening(true); } catch { onUnavailable("Fresh could not start listening."); }
    return () => { stopped = true; setListening(false); try { recognition.stop(); } catch { /* ignore */ } };
  }, [onUnavailable]);
  return listening ? <div className="fresh-flow-voice-chip" role="status">🎙 Listening · say "next", "save", "like"</div> : null;
}
