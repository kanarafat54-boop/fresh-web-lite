import { useEffect, useState } from "react";
import { CONSTELLATION_SIZE, creditLabel, layoutConstellation } from "../core/shortsCredits";
import { loadCreditTrail, type CreditTrail } from "../core/shortsCreditsService";
import ShortsBottomSheet from "./ShortsBottomSheet";
import "./shortsYourShort.css";

type Props = { shortId: string; isOwner: boolean; linkFor: (id: string) => string; onClose: () => void };

/** Who made what: the chain back to the original, and where this Short went next. */
export default function ShortsCreditTrailSheet({ shortId, isOwner, linkFor, onClose }: Props) {
  const [trail, setTrail] = useState<CreditTrail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"map" | "list">("map");
  useEffect(() => {
    let cancelled = false;
    void loadCreditTrail(shortId).then((t) => { if (!cancelled) setTrail(t); }).catch(() => { if (!cancelled) setError("Fresh could not load the credit trail."); });
    return () => { cancelled = true; };
  }, [shortId]);

  const who = (authorId: string) => { const p = trail?.people.get(authorId); return p ? (p.username ? `${p.name} (@${p.username})` : p.name) : "Fresh creator"; };
  const upstream = trail ? trail.chain.filter((node) => node.id !== shortId) : [];
  return (
    <ShortsBottomSheet title="Credit trail" onClose={onClose}>
      {error ? <p role="alert" className="shorts-your-error">{error}</p> : null}
      {!trail && !error ? <p className="shorts-your-note">Loading…</p> : null}
      {trail ? (
        <div className="shorts-credit">
          <div role="group" aria-label="View" className="shorts-credit-views">
            <button type="button" aria-pressed={view === "map"} onClick={() => setView("map")}>Map</button>
            <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>List</button>
          </div>
          {view === "map" ? (() => {
            const map = layoutConstellation(shortId, upstream, trail.remixes);
            const byId = new Map(map.nodes.map((n) => [n.id, n]));
            const info = new Map([...trail.chain, ...trail.remixes].map((n) => [n.id, n]));
            return (
              <svg className="shorts-constellation" viewBox={`0 0 ${CONSTELLATION_SIZE} ${CONSTELLATION_SIZE}`} role="group" aria-label="Credit map: earlier Shorts above, remixes below">
                {map.edges.map((e) => { const a = byId.get(e.from)!; const b = byId.get(e.to)!; return <line key={`${e.from}-${e.to}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="shorts-constellation-edge" />; })}
                {map.nodes.map((n) => {
                  const node = info.get(n.id);
                  const label = n.role === "this" ? "This Short" : `${n.role === "ancestor" ? creditLabel(node?.kind ?? "original") : node?.kind === "duet" ? "Duet" : "Remix"} · ${node ? who(node.authorId) : "Fresh creator"}`;
                  const circle = <circle cx={n.x} cy={n.y} r={n.r} className={`shorts-constellation-node is-${n.role}`} />;
                  return n.role === "this" ? <g key={n.id} aria-label={label}>{circle}</g> : <a key={n.id} href={linkFor(n.id)} aria-label={label}><title>{label}</title>{circle}</a>;
                })}
              </svg>
            );
          })() : null}
          {view === "list" ? <>
          <h4>Where this came from</h4>
          {upstream.length === 0 && !trail.broken ? <p className="shorts-your-note">This is an original Short. Nothing earlier is credited.</p> : (
            <ol className="shorts-credit-chain">
              {upstream.map((node, i) => (
                <li key={node.id}><a href={linkFor(node.id)}><strong>{i === 0 && !trail.broken && !trail.truncated ? "Original" : creditLabel(node.kind)}</strong> · {who(node.authorId)}{node.caption ? ` — ${node.caption.slice(0, 80)}` : ""}</a></li>
              ))}
              <li aria-current="true"><strong>This Short</strong></li>
            </ol>
          )}
          {trail.broken ? <p className="shorts-your-note">An earlier Short in this chain was removed or is private, so the trail stops here.</p> : null}
          {trail.truncated ? <p className="shorts-your-note">The chain is longer than this view shows.</p> : null}
          <h4>{isOwner ? "Where your Short went" : "Made from this Short"}</h4>
          {trail.remixCount === 0 ? <p className="shorts-your-note">No public remixes or duets yet.</p> : (
            <>
              <p className="shorts-your-note">{trail.remixCount} public {trail.remixCount === 1 ? "remix or duet" : "remixes and duets"}</p>
              <ul className="shorts-credit-chain">
                {trail.remixes.map((node) => <li key={node.id}><a href={linkFor(node.id)}><strong>{node.kind === "duet" ? "Duet" : "Remix"}</strong> · {who(node.authorId)}{node.caption ? ` — ${node.caption.slice(0, 80)}` : ""}</a></li>)}
              </ul>
            </>
          )}
          </> : null}
          {view === "map" ? <p className="shorts-your-note">{upstream.length} earlier · {trail.remixCount} made from this. Tap a dot to open it.</p> : null}
        </div>
      ) : null}
    </ShortsBottomSheet>
  );
}
