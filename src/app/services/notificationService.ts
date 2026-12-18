import {
  normalizePresenceNotification,
  type PresenceNotificationInput,
} from "./freshPresenceContract";

export type UINotification = PresenceNotificationInput & {
  id: string;
  createdAt: string;
};

type Listener = (notification: UINotification) => void;

class NotificationServiceImpl {
  private listeners: Set<Listener> = new Set();

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  notify(notification: PresenceNotificationInput): void {
    const normalized = normalizePresenceNotification(notification);
    if (!normalized) return;

    const full: UINotification = {
      ...normalized,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };
    this.listeners.forEach((listener) => listener(full));
  }
}

export const NotificationService = new NotificationServiceImpl();
