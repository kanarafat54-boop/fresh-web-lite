import { useEffect, useState } from "react";
import { supabase } from "../../../lib/supabase";
import { parseLens, type Lens } from "../core/audienceLensLogic.js";

type State = { kind: "loading" } | { kind: "unavailable" } | { kind: "error"; message: string } | { kind: "ready"; lens: Lens };

/** Totals-only viewing insights for the creator's own Short. Never shows individual viewers; withheld under 5 viewers. */
export default function ShortsYourShortInsights({ shortId, viewCount }: { shortId: string; viewCount: number }) {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let live = true;
    setState({ kind: "loading" });
    void supabase.rpc("fresh_short_audience_lens", { p_short_id: shortId }).then(({ data, error }) => {
      if (!live) return;
      if (error) {
        const missing = error.code === "PGRST202" || /could not find the function/i.test(error.message);
        setState(missing ? { kind: "unavailable" } : { kind: "error", message: error.message });
        return;
      }
      setState({ kind: "ready", lens: parseLens(data) });
    });
    return () => { live = false; };
  }, [shortId]);

  const lens = state.kind === "ready" ? state.lens : null;
  const finished = lens && lens.enough ? lens.steps[lens.steps.length - 1] : null;

  return (
    <section className="shorts-your-short-insights" aria-label="Short insights">
      <h4>Insights</h4>
      <div className="shorts-your-short-stats">
        <div><strong>{viewCount.toLocaleString()}</strong><span>{viewCount === 1 ? "view" : "views"}</span></div>
        <div><strong>{lens ? lens.viewers.toLocaleString() : "–"}</strong><span>watching viewers</span></div>
        <div><strong>{finished ? `${finished.pct}%` : "–"}</strong><span>finished</span></div>
      </div>
      {state.kind === "loading" && <p className="shorts-your-short-muted">Loading viewing data…</p>}
      {state.kind === "unavailable" && <p className="shorts-your-short-muted">Viewing insights are not switched on yet, so Fresh shows nothing rather than an estimate.</p>}
      {state.kind === "error" && <p role="alert">Could not load insights: {state.message}</p>}
      {lens && !lens.enough && (
        <p className="shorts-your-short-muted">Retention appears once {lens.minViewers} people have watched ({lens.viewers} so far), so no single viewer can be picked out.</p>
      )}
      {lens && lens.enough && (
        <>
          <div className="shorts-your-short-retention" role="img" aria-label="Share of viewers still watching at each point">
            {lens.steps.map((step) => (
              <div key={step.key} title={`${step.label} · ${step.viewers} viewers · ${step.pct}%`}>
                <i style={{ height: `${Math.max(4, step.pct)}%` }} />
                <span>{step.label}</span>
              </div>
            ))}
          </div>
          <p className="shorts-your-short-muted">
            {lens.biggestDrop ? `Most viewers leave between ${lens.biggestDrop.from} and ${lens.biggestDrop.to}.` : "No clear drop-off point."} Based on {lens.viewers} real viewers.
          </p>
        </>
      )}
    </section>
  );
}
