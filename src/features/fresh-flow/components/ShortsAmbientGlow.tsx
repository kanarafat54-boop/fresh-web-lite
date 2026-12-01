import { useEffect, useState } from "react";
import { averageColour, fallbackColour } from "../core/shortsCinematic";

type Props = { shortId: string | null; getVideo: () => HTMLVideoElement | null };

/** A soft coloured glow at the screen edges, taken from the playing video. Falls back to a stable tint when frames can't be read. */
export default function ShortsAmbientGlow({ shortId, getVideo }: Props) {
  const [colour, setColour] = useState<{ r: number; g: number; b: number } | null>(null);
  useEffect(() => {
    if (!shortId) return undefined;
    setColour(fallbackColour(shortId));
    const canvas = document.createElement("canvas");
    canvas.width = 12; canvas.height = 12;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return undefined;
    let blocked = false;
    const timer = window.setInterval(() => {
      const video = getVideo();
      if (blocked || !video || video.paused || video.readyState < 2) return;
      try {
        ctx.drawImage(video, 0, 0, 12, 12);
        const found = averageColour(ctx.getImageData(0, 0, 12, 12).data);
        if (found) setColour(found);
      } catch { blocked = true; /* cross-origin frames: keep the fallback tint */ }
    }, 800);
    return () => window.clearInterval(timer);
  }, [shortId, getVideo]);
  if (!colour) return null;
  const c = `${colour.r}, ${colour.g}, ${colour.b}`;
  return <div className="fresh-flow-ambient" aria-hidden="true" style={{ ["--glow" as string]: c }} />;
}
