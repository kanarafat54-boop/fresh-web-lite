import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import {
  startFreshPresenceSpatialSession,
  type SpatialSessionStartResult,
} from "../services/freshPresenceSpatialRuntime";

type XRSystemProbe = {
  isSessionSupported?: (mode: "immersive-ar") => Promise<boolean>;
};

type DeviceReport = {
  checkedAt: string;
  userAgent: string;
  secureContext: boolean;
  webXRApi: boolean;
  immersiveAR: boolean | null;
  immersiveARError: string | null;
  xrWebGLLayer: boolean;
  xrRigidTransform: boolean;
  webGL: boolean;
  makeXRCompatible: boolean;
};

type ActiveSession = Extract<SpatialSessionStartResult, { status: "started" }>;
type LocalDiagnostic = { at: string; stage: string; detail?: string };

const buttonStyle: CSSProperties = {
  minHeight: 48,
  padding: "12px 16px",
  borderRadius: 12,
  border: "1px solid #334155",
  background: "#0f172a",
  color: "#f8fafc",
  fontWeight: 700,
  cursor: "pointer",
};

function rowStyle(): CSSProperties {
  return { display: "flex", justifyContent: "space-between", gap: 16, padding: "10px 0", borderBottom: "1px solid #e2e8f0" };
}

export default function FreshPresenceDeviceValidation() {
  const [report, setReport] = useState<DeviceReport | null>(null);
  const [checking, setChecking] = useState(false);
  const [starting, setStarting] = useState(false);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("Capability check has not run yet.");
  const [copyStatus, setCopyStatus] = useState("");
  const [diagnostics, setDiagnostics] = useState<LocalDiagnostic[]>([]);
  const sessionRef = useRef<ActiveSession | null>(null);
  const mounted = useRef(true);

  const recordDiagnostic = useCallback((stage: string, detail?: string) => {
    if (!mounted.current) return;
    const entry: LocalDiagnostic = { at: new Date().toISOString(), stage, ...(detail ? { detail: detail.slice(0, 180) } : {}) };
    setDiagnostics((current) => [...current.slice(-59), entry]);
  }, []);

  const refresh = useCallback(async () => {
    setChecking(true);
    setStatus("Checking browser capabilities. No AR session or permission prompt is started.");
    const xr = (navigator as Navigator & { xr?: XRSystemProbe }).xr;
    let immersiveAR: boolean | null = null;
    let immersiveARError: string | null = null;
    if (typeof xr?.isSessionSupported === "function") {
      try {
        immersiveAR = await xr.isSessionSupported("immersive-ar");
      } catch (error) {
        immersiveARError = error instanceof Error ? error.message : "The browser capability check failed.";
      }
    } else {
      immersiveARError = "navigator.xr or isSessionSupported is unavailable.";
    }

    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl");
    const globals = globalThis as typeof globalThis & {
      XRWebGLLayer?: unknown;
      XRRigidTransform?: unknown;
    };
    const next: DeviceReport = {
      checkedAt: new Date().toISOString(),
      userAgent: navigator.userAgent,
      secureContext: window.isSecureContext,
      webXRApi: typeof xr?.isSessionSupported === "function",
      immersiveAR,
      immersiveARError,
      xrWebGLLayer: typeof globals.XRWebGLLayer === "function",
      xrRigidTransform: typeof globals.XRRigidTransform === "function",
      webGL: Boolean(gl),
      makeXRCompatible: typeof (gl as (WebGLRenderingContext & { makeXRCompatible?: () => Promise<void> }) | null)?.makeXRCompatible === "function",
    };
    if (!mounted.current) return;
    setReport(next);
    setChecking(false);
    setStatus(immersiveAR
      ? "This browser reports immersive AR support. A real session still needs an explicit user click."
      : "Immersive AR is not currently available in this browser/device combination. The normal 2D app remains the fallback.");
  }, []);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = "Fresh Presence Device Validation";
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex,nofollow";
    document.head.appendChild(robots);
    return () => {
      document.title = previousTitle;
      robots.remove();
    };
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => {
      mounted.current = false;
      void sessionRef.current?.end();
      sessionRef.current = null;
    };
  }, [refresh]);

  const startTest = async (mode: "viewer" | "world") => {
    if (starting || sessionRef.current || report?.immersiveAR !== true) return;
    setStarting(true);
    setDiagnostics([]);
    recordDiagnostic("button.clicked", `mode=${mode}`);
    setStatus("Requesting an AR session after your explicit click. Your browser may ask for camera access.");
    let fallbackOccurred = false;
    let endedDuringStart = false;
    try {
      const result = await startFreshPresenceSpatialSession({
        title: mode === "world" ? "Fresh Presence world-anchor test" : "Fresh Presence viewer-lock test",
        message: mode === "world"
          ? "Test card: this should remain fixed in the room while you move the phone, if native anchors are supported."
          : "Test card: this should remain in front of your view as you move the phone.",
        spatialAnchor: mode === "world"
          ? { mode: "world-locked", anchorId: "fresh-presence-device-validation", position: { x: 0, y: 0, z: -1.5 } }
          : { mode: "head-locked", offset: { x: 0, y: 0, z: -1.5 } },
      }, {
        onDiagnostic: ({ stage, detail }) => recordDiagnostic(stage, detail),
        onFallback: (reason) => {
          recordDiagnostic("fallback.reported", reason);
          fallbackOccurred = true;
          if (mounted.current) setStatus(reason);
        },
        onEnded: () => {
          recordDiagnostic("session.end-callback", "Runtime cleanup callback fired.");
          endedDuringStart = true;
          sessionRef.current = null;
          if (mounted.current) {
            setRunning(false);
            if (!fallbackOccurred) setStatus("The AR session ended. The browser should have returned to this page.");
          }
        },
      });

      if (result.status === "fallback") {
        recordDiagnostic("start.result.fallback", result.reason);
        if (mounted.current) setStatus(result.reason);
      } else if (!mounted.current || endedDuringStart) {
        recordDiagnostic("start.result.ended-before-ready");
        void result.end();
      } else {
        sessionRef.current = result;
        recordDiagnostic("start.result.started", "Runtime setup completed; awaiting frame and draw diagnostics.");
        setRunning(true);
        setStatus(mode === "world"
          ? "AR session started. Watch for the test card; if anchor creation fails, a fallback message will appear."
          : "AR session started. Look for the test card in front of your view, then move the phone gently.");
      }
    } catch (error) {
      recordDiagnostic("start.unhandled-error", error instanceof Error ? error.name : "unknown error");
      if (mounted.current) setStatus(error instanceof Error ? error.message : "The AR test could not start.");
    } finally {
      if (mounted.current) setStarting(false);
    }
  };

  const stopTest = async () => {
    const active = sessionRef.current;
    sessionRef.current = null;
    if (active) await active.end();
    if (mounted.current) {
      setRunning(false);
      setStatus("AR test stopped. The browser should return to the normal page.");
    }
  };

  const copyReport = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify({ ...report, diagnostics }, null, 2));
      setCopyStatus("Diagnostics copied. Nothing was sent to Fresh Tech.");
    } catch {
      setCopyStatus("Clipboard access was unavailable. You can select and copy the report below.");
    }
  };

  const value = (input: boolean | null) => input === null ? "Not available / not checked" : input ? "Yes" : "No";

  return (
    <main style={{ minHeight: "100vh", background: "#f8fafc", color: "#0f172a", padding: "24px 16px 48px", fontFamily: "system-ui, sans-serif" }}>
      <section style={{ maxWidth: 760, margin: "0 auto", display: "grid", gap: 18 }}>
        <header>
          <p style={{ margin: 0, fontSize: 12, fontWeight: 800, letterSpacing: 1.4, color: "#475569" }}>FRESH PRESENCE · DEVICE VALIDATION</p>
          <h1 style={{ fontSize: "clamp(28px, 6vw, 40px)", lineHeight: 1.1, margin: "10px 0" }}>Check AR compatibility</h1>
          <p style={{ color: "#475569", lineHeight: 1.6, margin: 0 }}>
            This page checks browser capabilities and lets you run the actual Fresh Presence renderer. It does not start AR automatically.
          </p>
        </header>

        <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 16, padding: 18 }}>
          <h2 style={{ fontSize: 18, margin: "0 0 8px" }}>1. Browser capability report</h2>
          <p style={{ color: "#475569", lineHeight: 1.5, marginTop: 0 }}>
            The check below does not open the camera or request permissions. The report stays in this page unless you choose to copy it.
          </p>
          <div role="status" aria-live="polite" style={{ padding: 12, background: "#f1f5f9", borderRadius: 10, marginBottom: 12 }}>{status}</div>
          <button type="button" style={buttonStyle} disabled={checking} onClick={() => void refresh()}>
            {checking ? "Checking…" : "Refresh capability check"}
          </button>
          {report && (
            <div style={{ marginTop: 14 }}>
              {[
                ["Secure HTTPS context", value(report.secureContext)],
                ["WebXR API", value(report.webXRApi)],
                ["Immersive AR supported", value(report.immersiveAR)],
                ["XRWebGLLayer constructor", value(report.xrWebGLLayer)],
                ["XRRigidTransform constructor", value(report.xrRigidTransform)],
                ["WebGL", value(report.webGL)],
                ["WebGL makeXRCompatible()", value(report.makeXRCompatible)],
              ].map(([label, result]) => (
                <div key={label} style={rowStyle()}>
                  <span>{label}</span><strong>{result}</strong>
                </div>
              ))}
              {report.immersiveARError && <p style={{ color: "#9a3412", lineHeight: 1.5 }}>{report.immersiveARError}</p>}
              <details style={{ marginTop: 14 }}>
                <summary style={{ cursor: "pointer", fontWeight: 700 }}>Show device report</summary>
                <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 12, background: "#f1f5f9", padding: 12, borderRadius: 10 }}>{JSON.stringify(report, null, 2)}</pre>
              </details>
              <button type="button" style={{ ...buttonStyle, marginTop: 10, background: "#334155" }} onClick={() => void copyReport()}>
                Copy device report
              </button>
              {copyStatus && <p role="status">{copyStatus}</p>}
            </div>
          )}
        </section>

        <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 16, padding: 18 }}>
          <h2 style={{ fontSize: 18, margin: "0 0 8px" }}>2. 2D fallback baseline</h2>
          <article style={{ borderRadius: 12, padding: 16, background: "#0f172a", color: "#f8fafc", border: "1px solid #64748b" }}>
            <strong>Fresh Presence test notification</strong>
            <p style={{ color: "#cbd5e1", lineHeight: 1.5, marginBottom: 0 }}>If this card is readable, the page's ordinary 2D display is working. No camera or sensor is used.</p>
          </article>
        </section>

        <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 16, padding: 18 }}>
          <h2 style={{ fontSize: 18, margin: "0 0 8px" }}>3. Run the real AR renderer</h2>
          <p style={{ color: "#475569", lineHeight: 1.5 }}>
            Only use these buttons if the capability report says immersive AR is supported. Starting a session is a separate, explicit action and may display the browser's camera permission prompt.
          </p>
          <div style={{ display: "grid", gap: 10 }}>
            <button type="button" style={buttonStyle} disabled={starting || running || report?.immersiveAR !== true} onClick={() => void startTest("viewer")}>
              {starting ? "Starting…" : "Test viewer-relative AR card"}
            </button>
            <button type="button" style={buttonStyle} disabled={starting || running || report?.immersiveAR !== true} onClick={() => void startTest("world")}>
              Test temporary world anchor
            </button>
            <button type="button" style={{ ...buttonStyle, background: "#7f1d1d", borderColor: "#991b1b" }} disabled={!running} onClick={() => void stopTest()}>
              End AR test
            </button>
          </div>
          <div style={{ marginTop: 16, borderTop: "1px solid #e2e8f0", paddingTop: 14 }}>
            <h3 style={{ fontSize: 16, margin: "0 0 8px" }}>Local session diagnostics</h3>
            <p style={{ color: "#475569", lineHeight: 1.5, marginTop: 0 }}>Events are kept only in this page. Use Copy device report above to share them manually; nothing is uploaded.</p>
            {diagnostics.length === 0 ? <p style={{ color: "#64748b" }}>No AR test events recorded yet.</p> : (
              <ol style={{ paddingLeft: 22, display: "grid", gap: 7, fontSize: 13 }}>
                {diagnostics.map((entry, index) => (
                  <li key={`${entry.at}-${index}`}>
                    <strong>{entry.stage}</strong>{entry.detail ? ` — ${entry.detail}` : ""}
                    <div style={{ color: "#64748b", fontSize: 11 }}>{entry.at}</div>
                  </li>
                ))}
              </ol>
            )}
          </div>
          <p style={{ color: "#475569", lineHeight: 1.5, marginBottom: 0 }}>
            If immersive AR hides this page, use the browser's own Exit AR control. Returning to this page should end the session and release its resources.
          </p>
        </section>

        <section style={{ background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: 16, padding: 18, color: "#7c2d12" }}>
          <h2 style={{ fontSize: 18, margin: "0 0 8px" }}>Privacy and safety</h2>
          <ul style={{ lineHeight: 1.6, paddingLeft: 20, marginBottom: 0 }}>
            <li>No automatic AR session.</li>
            <li>No analytics, telemetry, upload or background recording.</li>
            <li>No microphone, location or motion permission request.</li>
            <li>Only the explicit AR test button can invoke the browser's WebXR permission flow.</li>
            <li>Use a clear, stationary space and stop if tracking or rendering behaves unexpectedly.</li>
          </ul>
        </section>
      </section>
    </main>
  );
}
