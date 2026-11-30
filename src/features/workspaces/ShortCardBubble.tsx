import { parseShortCardMessage } from "../fresh-flow/core/shortsShareCard";

/** Message text, plus a card for a Short shared inside Fresh with the context Fresh had when it was sent. */
export default function ShortCardBubble({ body }: { body: string }) {
  const { text, card } = parseShortCardMessage(body);
  if (!card) return <p style={{ margin: 0 }}>{body}</p>;
  const href = `/fresh-flow-shorts?short=${encodeURIComponent(card.id)}`;
  return (
    <div>
      {text ? <p style={{ margin: "0 0 6px", whiteSpace: "pre-wrap" }}>{text.split("\n").filter((line) => !/^https?:\/\//.test(line)).join("\n")}</p> : null}
      <a href={href} className="short-card" style={{ display: "block", border: "1px solid var(--border)", borderRadius: 10, padding: 10, color: "inherit", textDecoration: "none" }}>
        <strong>▶ Fresh Short {card.by}</strong>
        {card.caption ? <div style={{ fontSize: 13, margin: "4px 0" }}>{card.caption}</div> : null}
        {card.context.length ? (
          <dl style={{ margin: "6px 0 0", fontSize: 12, opacity: 0.85, display: "grid", gridTemplateColumns: "auto 1fr", gap: "2px 8px" }}>
            {card.context.map((row) => (<><dt key={`k${row.label}`}>{row.label}</dt><dd key={`v${row.label}`} style={{ margin: 0 }}>{row.value}</dd></>))}
          </dl>
        ) : null}
        <span style={{ fontSize: 12, textDecoration: "underline" }}>Open Short</span>
      </a>
    </div>
  );
}
