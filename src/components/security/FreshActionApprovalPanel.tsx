import { useState } from "react";

type ApprovalToken = Record<string, unknown>;
type Props = {
  accessToken: string;
  agentId: string;
  toolId: string;
  action: string;
  input: unknown;
  requestId: string;
  taskId: string;
  endpoint?: string;
  onResult?: (result: unknown) => void;
};

export function FreshActionApprovalPanel({
  accessToken, agentId, toolId, action, input, requestId, taskId,
  endpoint = "/api/ara6/execute", onResult,
}: Props) {
  const [approval, setApproval] = useState<ApprovalToken | null>(null);
  const [preview, setPreview] = useState<unknown>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<unknown>(null);

  async function post(body: Record<string, unknown>) {
    const response = await fetch(endpoint, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json", authorization: "Bearer " + accessToken },
      body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : "Action request failed.");
    return payload as Record<string, unknown>;
  }

  async function prepare() {
    setBusy(true); setError(null); setResult(null); setApproval(null); setPreview(null);
    try {
      const payload = await post({ operation: "prepare", agentId, toolId, action, input, requestId, taskId });
      if (payload.confirmationRequired !== true || !payload.exactAction) throw new Error("Server did not return a complete action preview.");
      setPreview(payload.exactAction);
      setApproval(null);
      setExpiresAt(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not prepare action.");
    } finally { setBusy(false); }
  }

  async function confirmAndExecute() {
    if (!approval) return;
    setBusy(true); setError(null);
    try {
      if (!preview || typeof preview !== "object") throw new Error("Review the exact action before confirming.");
      const exact = preview as Record<string, unknown>;
      const approved = await post({ operation: "approve", ...exact });
      if (!approved.approval || !approved.exactAction || typeof approved.expiresAt !== "string") throw new Error("Server did not issue a complete, expiring approval.");
      if (JSON.stringify(approved.exactAction) !== JSON.stringify(preview)) throw new Error("The action changed between review and approval. Prepare it again.");
      const token = approved.approval as ApprovalToken;
      setApproval(token);
      setExpiresAt(approved.expiresAt);
      const payload = await post({ operation: "execute", ...exact, approval: token });
      setResult(payload.result ?? payload);
      setApproval(null);
      onResult?.(payload.result ?? payload);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Action execution failed.");
      setApproval(null);
    } finally { setBusy(false); }
  }

  return (
    <section aria-label="Action approval" className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-4">
      <h3 className="text-base font-semibold">Confirm a sensitive action</h3>
      <p className="mt-1 text-sm text-slate-600">Review the exact action and payload. Nothing executes until you press the confirmation button.</p>
      {!approval && <button type="button" disabled={busy || !accessToken} onClick={prepare} className="mt-3 rounded-lg border px-4 py-2 text-sm disabled:opacity-50">{busy ? "Preparing…" : "Review exact action"}</button>}
      {approval && (
        <div className="mt-3 space-y-3">
          <p className="text-sm font-medium">This is the exact action the server will verify:</p>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950 p-3 text-xs text-slate-100">{JSON.stringify(preview, null, 2)}</pre>
          <p className="text-xs text-slate-500">Approval expires: {expiresAt ? new Date(expiresAt).toLocaleString() : "soon"}. Changing any action detail invalidates it.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={confirmAndExecute} className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Verifying…" : "Confirm and execute this action"}</button>
            <button type="button" disabled={busy} onClick={() => { setApproval(null); setPreview(null); }} className="rounded-lg border px-4 py-2 text-sm disabled:opacity-50">Cancel</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
      {result !== null && <pre className="mt-3 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-100 p-3 text-xs">{JSON.stringify(result, null, 2)}</pre>}
    </section>
  );
}