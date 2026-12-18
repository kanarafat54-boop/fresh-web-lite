import React, { useEffect, useState } from "react";
import { deviceService } from "../services/deviceService";
import { NotificationService } from "../services/notificationService";
import { FeatureRegistry } from "../registry/FeatureRegistry";
import { LayoutContext } from "./LayoutContextValue";
import type { LayoutState, LayoutActions } from "./LayoutTypes";
import { isShortsPath, SHORTS_HOME_PATH } from "../../features/fresh-flow/core/shortsLinks";

function routeFromPath(pathname: string): string {
  const path = pathname.replace(/\/+$/, "") || "/";
  // Legacy Creator/Studio URLs now enter the canonical Creator Studio inside Fresh Flow.
  if (path === "/studio" || path === "/creation") return "fresh-flow-system-fresh-studio";
  // The previous on-device editing workspace remains available to Studio handoffs.
  if (path === "/studio-editor") return "studio-device-editor";
  if (path === "/welcome") return "welcome";
  if (path === "/onboarding") return "onboarding";
  if (path === "/") return "feed";
  if (path === "/auth/sign-in") return "auth-signin";
  if (path === "/auth/sign-up") return "auth-signup";
  if (isShortsPath(path)) return "fresh-flow-shorts";
  const feature = FeatureRegistry.getNavEntries().find((item) => item.route === path);
  if (feature) return feature.id;
  if (path === "/fresh-flow" || path.startsWith("/fresh-flow-")) return path.slice(1);
  return "feed";
}

function initialRoute(): string {
  if (typeof window === "undefined") return "feed";
  return routeFromPath(window.location.pathname);
}

function canonicalRoute(route: string): string {
  return route === "studio" || route === "creator" ? "fresh-flow-system-fresh-studio" : route;
}

function pathForRoute(route: string): string {
  if (route === "welcome" || route === "first-experience") return "/welcome";
  if (route === "onboarding") return "/onboarding";
  if (route === "auth-sign-in" || route === "auth-signin") return "/auth/sign-in";
  if (route === "auth-sign-up" || route === "auth-signup") return "/auth/sign-up";
  if (route === "fresh-flow-shorts") return SHORTS_HOME_PATH;
  if (route === "fresh-flow" || route.startsWith("fresh-flow-")) return `/${route}`;
  return FeatureRegistry.getFeature(route)?.route ?? "/";
}

export const LayoutProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeRoute, setActiveRouteState] = useState<string | undefined>(initialRoute);
  const [deviceType, setDeviceType] = useState(() => deviceService.getDeviceType());
  const [notifications, setNotifications] = useState<import("../services/notificationService").UINotification[]>([]);
  const [searchOverlayOpen, setSearchOverlayOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  useEffect(() => deviceService.subscribe(setDeviceType), []);
  useEffect(() => {
    const handlePopState = () => setActiveRouteState(routeFromPath(window.location.pathname));
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);
  useEffect(() => NotificationService.subscribe((notification) => {
    if (notification.display === "overlay") return;
    setNotifications((previous) => [notification, ...previous]);
  }), []);

  const actions: LayoutActions = {
    toggleSidebar: () => setSidebarOpen((value) => !value),
    openSidebar: () => setSidebarOpen(true),
    closeSidebar: () => setSidebarOpen(false),
    setActiveRoute: (requestedRoute) => {
      if (!requestedRoute) {
        setActiveRouteState("feed");
        return;
      }
      const route = canonicalRoute(requestedRoute);
      const isKnownFeature = Boolean(FeatureRegistry.getFeature(route));
      const isFreshFlowWorld = route === "fresh-flow" || route.startsWith("fresh-flow-");
      const isJourney = route === "welcome" || route === "onboarding" || route === "auth-signin" || route === "auth-signup";
      if (!isKnownFeature && !isFreshFlowWorld && !isJourney) {
        NotificationService.notify({
          title: "Fresh couldn't open that destination",
          message: `The destination "${route}" is not registered, so Fresh kept your current workspace.`,
          type: "warning",
        });
        return;
      }
      setActiveRouteState(route);
      if (typeof window !== "undefined") {
        const nextPath = pathForRoute(route);
        if (window.location.pathname !== nextPath) window.history.pushState({ freshRoute: route }, "", nextPath);
      }
    },
    openSearch: () => setSearchOverlayOpen(true),
    closeSearch: () => setSearchOverlayOpen(false),
    openNotifications: () => setNotificationsOpen(true),
    closeNotifications: () => setNotificationsOpen(false),
    pushNotification: (notification) => NotificationService.notify(notification),
    removeNotification: (id) => setNotifications((previous) => previous.filter((item) => item.id !== id)),
  };

  const state: LayoutState = {
    sidebarOpen,
    activeRoute,
    deviceType,
    notifications,
    searchOverlayOpen,
    notificationsOpen,
    engineContext: undefined,
  };
  return <LayoutContext.Provider value={{ state, actions }}>{children}</LayoutContext.Provider>;
};
