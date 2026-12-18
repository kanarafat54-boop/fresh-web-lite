import { useCallback, useEffect, useRef, useState } from "react";
import { useLayout } from "../contexts/useLayout";
import { NotificationService, type UINotification } from "../services/notificationService";
import {
  describeSpatialFallback,
  detectFreshPresenceSpatialCapabilities,
  type FreshPresenceSpatialCapabilities,
  type PresencePriority,
} from "../services/freshPresenceContract";
import { resolveSpatialRenderMode, startFreshPresenceSpatialSession } from "../services/freshPresenceSpatialRuntime";
import "./FreshPresenceOverlay.css";

const MAX_VISIBLE = 3;
const priorityRank: Record<PresencePriority, number> = { low: 0, normal: 1, high: 2, urgent: 3 };
const EMPTY_SPATIAL_CAPABILITIES: FreshPresenceSpatialCapabilities = {
  webXRAvailable: false,
  immersiveAR: false,
  immersiveVR: false,
  worldAnchors: "not-probed",
};

export default function FreshPresenceOverlay() {
  const { setActiveRoute } = useLayout();
  const [items, setItems] = useState<UINotification[]>([]);
  const [spatialCapabilities, setSpatialCapabilities] = useState(EMPTY_SPATIAL_CAPABILITIES);
  const timers = useRef<Map<string, number>>(new Map());
  const spatialSession = useRef<{ end: () => Promise<void> } | null>(null);
  const activeSpatialId = useRef<string | null>(null);
  const spatialStarting = useRef(false);
  const startingSpatialId = useRef<string | null>(null);
  const spatialCancelled = useRef(false);
  const spatialEndedDuringStart = useRef(false);
  const spatialFallbackOccurred = useRef(false);
  const mounted = useRef(true);
  const [activeSpatialIdState, setActiveSpatialIdState] = useState<string | null>(null);
  const [spatialStatus, setSpatialStatus] = useState("");

  const dismiss = useCallback((id: string) => {
    const timer = timers.current.get(id);
    if (timer !== undefined && typeof window !== "undefined") window.clearTimeout(timer);
    timers.current.delete(id);
    if (startingSpatialId.current === id) spatialCancelled.current = true;
    if (activeSpatialId.current === id) {
      activeSpatialId.current = null;
      setActiveSpatialIdState(null);
      void spatialSession.current?.end();
      spatialSession.current = null;
    }
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    const unsubscribe = NotificationService.subscribe((notification) => {
      if (notification.display === "center") return;
      setItems((current) => [
        notification,
        ...current.filter((item) => item.id !== notification.id),
      ].sort((a, b) => priorityRank[b.priority ?? "normal"] - priorityRank[a.priority ?? "normal"]
        || Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, MAX_VISIBLE));

      const existingTimer = timers.current.get(notification.id);
      if (existingTimer !== undefined) window.clearTimeout(existingTimer);
      const lifetime = Math.max(2500, Math.min(12000, notification.lifetimeMs ?? 6500));
      timers.current.set(notification.id, window.setTimeout(() => dismiss(notification.id), lifetime));
    });

    return () => {
      unsubscribe();
      timers.current.forEach((timer) => window.clearTimeout(timer));
      timers.current.clear();
    };
  }, [dismiss]);

  useEffect(() => {
    let cancelled = false;
    const runtime = typeof navigator === "undefined"
      ? null
      : navigator as Navigator & { xr?: { isSessionSupported?: (mode: "immersive-ar" | "immersive-vr") => Promise<boolean> } };
    void detectFreshPresenceSpatialCapabilities(runtime).then((capabilities) => {
      if (!cancelled) setSpatialCapabilities(capabilities);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      void spatialSession.current?.end();
      spatialSession.current = null;
    };
  }, []);

  const openSpatial = (notification: UINotification) => {
    if (spatialSession.current && activeSpatialId.current === notification.id) {
      void spatialSession.current.end();
      return;
    }
    if (spatialSession.current || spatialStarting.current || !notification.spatialAnchor) return;
    spatialStarting.current = true;
    startingSpatialId.current = notification.id;
    spatialCancelled.current = false;
    spatialEndedDuringStart.current = false;
    spatialFallbackOccurred.current = false;
    setSpatialStatus("Starting AR preview…");
    void startFreshPresenceSpatialSession(notification, {
      onFallback: (reason) => {
        spatialFallbackOccurred.current = true;
        if (mounted.current) setSpatialStatus(reason);
      },
      onEnded: () => {
        spatialEndedDuringStart.current = true;
        spatialSession.current = null;
        activeSpatialId.current = null;
        if (mounted.current) {
          setActiveSpatialIdState(null);
          if (!spatialFallbackOccurred.current) setSpatialStatus("AR preview ended.");
        }
      },
    }).then((result) => {
      spatialStarting.current = false;
      startingSpatialId.current = null;
      if (result.status === "started") {
        if (!mounted.current || spatialCancelled.current || spatialEndedDuringStart.current) {
          void result.end();
          return;
        }
        spatialSession.current = result;
        activeSpatialId.current = notification.id;
        setActiveSpatialIdState(notification.id);
        setSpatialStatus("AR preview active · this anchor lasts only for the current session.");
      } else if (mounted.current) {
        setSpatialStatus(result.reason);
      }
    }).catch(() => {
      spatialStarting.current = false;
      startingSpatialId.current = null;
      if (mounted.current) setSpatialStatus("AR preview unavailable; the 2D notification remains available.");
    });
  };

  const openNotification = (notification: UINotification) => {
    if (notification.route) setActiveRoute(notification.route);
    dismiss(notification.id);
  };

  return (
    <div className="fresh-presence-layer" aria-label="Fresh Presence notifications" aria-live="polite" aria-relevant="additions text" aria-atomic="false">
      {spatialStatus && <div className="fresh-presence-card__spatial-status" role="status">{spatialStatus}</div>}
      {items.map((notification) => (
        <article key={notification.id} className={`fresh-presence-card fresh-presence-card--${notification.type ?? "info"} fresh-presence-card--${notification.priority ?? "normal"}`} role="group" aria-label={notification.title}>
          <div className="fresh-presence-card__content">
            <strong className="fresh-presence-card__title">{notification.title}</strong>
            {notification.message && <p className="fresh-presence-card__message">{notification.message}</p>}
            {notification.spatialAnchor && (
              <span className="fresh-presence-card__spatial">
                {activeSpatialIdState === notification.id ? "Spatial preview active · temporary session anchor" : describeSpatialFallback(notification.spatialAnchor, spatialCapabilities)}
              </span>
            )}
          </div>
          <div className="fresh-presence-card__actions">
            {notification.spatialAnchor && spatialCapabilities.immersiveAR && resolveSpatialRenderMode(notification.spatialAnchor, true) !== "fallback" && (
              <button type="button" className="fresh-presence-card__action" title="Starts an AR session; your browser may ask for camera access." aria-label="View this notification in AR; your browser may ask for camera access" onClick={() => openSpatial(notification)}>
                {activeSpatialIdState === notification.id ? "End AR" : "View in AR"}
              </button>
            )}
            {notification.route && (
              <button type="button" className="fresh-presence-card__action" onClick={() => openNotification(notification)}>
                Open
              </button>
            )}
            <button type="button" className="fresh-presence-card__dismiss" onClick={() => dismiss(notification.id)} aria-label={`Dismiss ${notification.title}`}>
              Dismiss
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}
