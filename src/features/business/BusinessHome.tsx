import { businessTools, originNote } from "./businessTools";

/**
 * Business home — main product surface on the local-first branch.
 * Unfinished platform features are not linked here.
 */
export default function BusinessHome() {
  return (
    <main className="business-home" style={{ maxWidth: 720, margin: "0 auto", padding: "1.5rem" }}>
      <header>
        <p style={{ opacity: 0.75, marginBottom: "0.5rem" }}>Fresh Web Lite · Business</p>
        <h1 style={{ fontSize: "1.75rem", marginBottom: "0.5rem" }}>
          Tools for businesses in Kampala
        </h1>
        <p style={{ lineHeight: 1.5 }}>{originNote}</p>
      </header>

      <section aria-labelledby="tools-heading" style={{ marginTop: "2rem" }}>
        <h2 id="tools-heading" style={{ fontSize: "1.15rem" }}>
          Business tools
        </h2>
        <ul style={{ listStyle: "none", padding: 0, margin: "1rem 0 0" }}>
          {businessTools.map((tool) => (
            <li
              key={tool.id}
              style={{
                border: "1px solid rgba(0,0,0,0.12)",
                borderRadius: 12,
                padding: "1rem",
                marginBottom: "0.75rem",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
                <strong>{tool.title}</strong>
                <span style={{ fontSize: "0.85rem", opacity: 0.7 }}>{tool.status}</span>
              </div>
              <p style={{ margin: "0.5rem 0 0", lineHeight: 1.45 }}>{tool.localProblem}</p>
              <p style={{ margin: "0.35rem 0 0", fontSize: "0.9rem", opacity: 0.8 }}>
                Later: {tool.globalPath}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <footer style={{ marginTop: "2.5rem", fontSize: "0.9rem", opacity: 0.75 }}>
        <p>
          Advanced platform features (Flow, Studio, research labs, training) are reserved and hidden
          from this path until they are ready. See docs/business/reserved-features.md.
        </p>
      </footer>
    </main>
  );
}
