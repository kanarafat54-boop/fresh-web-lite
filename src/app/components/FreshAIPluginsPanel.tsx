import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import type { PluginAction } from "../../features/ai/plugins/freshPlugins";

type CatalogAction = Omit<PluginAction, "slug">;
type Preview = { risk: "read" | "write"; summary: string[]; approval: string | null };

async function call(body: Record<string, unknown>): Promise<any> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Sign in to use Fresh AI plugins.");
  const response = await fetch("/api/ai/plugins", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) { const error = new Error(payload.error || "Plugins could not complete that request.") as Error & { needsConnection?: boolean }; error.needsConnection = Boolean(payload.needsConnection); throw error; }
  return payload;
}

/** Your own apps, as plugins. Anything that changes something outside Fresh shows the exact details and waits for your approval. */
export default function FreshAIPluginsPanel({ onClose }: { onClose: () => void }) {
  const [actions, setActions] = useState<CatalogAction[] | null>(null);
  const [configured, setConfigured] = useState(true);
  const [picked, setPicked] = useState<CatalogAction | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsConnection, setNeedsConnection] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => { void call({ op: "catalog" }).then((d) => { setActions(d.actions); setConfigured(Boolean(d.configured)); }).catch((e) => setError(e.message)); }, []);

  const reset = () => { setPreview(null); setResult(null); setError(null); setNeedsConnection(false); };
  async function run(op: "preview" | "run" | "connect") {
    if (!picked || busy) return;
    setBusy(true); setError(null); setNeedsConnection(false);
    try {
      const d = await call({ op, action: picked.id, input: values, approval: preview?.approval });
      if (op === "preview") setPreview(d);
      else if (op === "connect") window.open(d.redirectUrl, "_blank", "noopener,noreferrer");
      else { setResult(d.result); setPreview(null); }
    } catch (cause) { const e = cause as Error & { needsConnection?: boolean }; setError(e.message); setNeedsConnection(Boolean(e.needsConnection)); }
    finally { setBusy(false); }
  }

  return (
    <div className="fresh-ai-plugins" role="dialog" aria-modal="true" aria-label="Fresh AI plugins">
      <header><strong>Plugins</strong><button type="button" onClick={onClose} aria-label="Close plugins">✕</button></header>
      <p><small>Plugins use your own accounts. Fresh AI's reasoning stays Fresh-owned, and nothing here sends your text to an outside AI.</small></p>
      {!configured ? <p role="status">Plugins are not set up on this server yet.</p> : null}
      {!picked ? (
        <ul>{(actions ?? []).map((a) => <li key={a.id}><button type="button" onClick={() => { setPicked(a); setValues({}); reset(); }}><strong>{a.label}</strong> <small>{a.risk === "write" ? "asks before it acts" : "read only"}</small><br /><small>{a.description}</small></button></li>)}</ul>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void run("preview"); }}>
          <button type="button" onClick={() => { setPicked(null); reset(); }}>← All plugins</button>
          <h4>{picked.label}</h4>
          {picked.fields.map((f) => (
            <label key={f.name}><span>{f.label}</span>
              {f.multiline ? <textarea rows={4} maxLength={f.max} value={values[f.name] ?? ""} onChange={(e) => { setValues({ ...values, [f.name]: e.target.value }); setPreview(null); }} /> : <input type="text" maxLength={f.max} placeholder={f.hint} value={values[f.name] ?? ""} onChange={(e) => { setValues({ ...values, [f.name]: e.target.value }); setPreview(null); }} />}
            </label>
          ))}
          {!preview ? <button type="submit" disabled={busy}>{picked.risk === "write" ? "Review before sending" : "Preview"}</button> : null}
        </form>
      )}
      {preview ? (
        <section aria-label="Approval">
          <h4>{preview.risk === "write" ? "Approve exactly this" : "This will run"}</h4>
          <ul>{preview.summary.map((line, i) => <li key={i}>{line}</li>)}</ul>
          <button type="button" disabled={busy} onClick={() => void run("run")}>{preview.risk === "write" ? "Approve and run" : "Run"}</button>
          <button type="button" onClick={() => setPreview(null)}>Cancel</button>
        </section>
      ) : null}
      {result ? <pre aria-label="Result">{result}</pre> : null}
      {error ? <p role="alert">{error}</p> : null}
      {needsConnection ? <button type="button" disabled={busy} onClick={() => void run("connect")}>Connect your account</button> : null}
    </div>
  );
}
