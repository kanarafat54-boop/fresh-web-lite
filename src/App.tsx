import { lazy, Suspense } from "react";
import "./features/shorts/components/shorts-flow.css";
import AppShell from "./app/AppShell";
import MemphisArafatPage from "./features/creator/MemphisArafatPage";
import FreshTechPage from "./features/creator/FreshTechPage";
const FreshPresenceDeviceValidation = lazy(() => import("./app/components/FreshPresenceDeviceValidation"));

/**
 * The root application is intentionally thin.
 * Runtime providers are owned by main.tsx; application composition lives in AppShell.
 */
export default function App() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";

  if (path === "/memphis-arafat") {
    return <MemphisArafatPage />;
  }

  if (path === "/fresh-tech") {
    return <FreshTechPage />;
  }

  if (path === "/__diagnostics/fresh-presence") {
    return <Suspense fallback={<div role="status" style={{ padding: 24 }}>Loading device check…</div>}><FreshPresenceDeviceValidation /></Suspense>;
  }

  return <AppShell />;
}
