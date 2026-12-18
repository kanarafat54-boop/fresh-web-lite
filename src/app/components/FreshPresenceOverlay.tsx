import { useCallback, useEffect, useRef, useState } from "react";
import { useLayout } from "../contexts/useLayout";
import { NotificationService, type UINotification } from "../services/notificationService";
import {
  describeSpatialFallback,
  detectFreshPresenceSpatialCapabilities,
  type FreshPresenceSpatialCapabilities,
  type PresencePriority,
} from "../services/freshPresenceContract";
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

  const dismiss = useCallback((id: string) => {
    const timer = timers.current.get(id);
    if (timer !== undefined && typeof window !== "undefined") window.clearTimeout(timer);
    timers.current.delete(id);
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

  const openNotification = (notification: UINotification) => {
    if (notification.route) setActiveRoute(notification.route);
    dismiss(notification.id);
  };

  return (
    <div className="fresh-presence-layer" aria-label="Fresh Presence notifications" aria-live="polite" aria-relevant="additions text" aria-atomic="false">
      {items.map((notification) => (
        <article key={notification.id} className={`fresh-presence-card fresh-presence-card--${notification.type ?? "info"} fresh-presence-card--${notification.priority ?? "normal"}`} role="group" aria-label={notification.title}>
          <div className="fresh-presence-card__content">
            <strong className="fresh-presence-card__title">{notification.title}</strong>
            {notification.message && <p className="fresh-presence-card__message">{notification.message}</p>}
            {notification.spatialAnchor && (
              <span className="fresh-presence-card__spatial">
                {describeSpatialFallback(notification.spatialAnchor, spatialCapabilities)}
              </span>
            )}
          </div>
          <div className="fresh-presence-card__actions">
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
