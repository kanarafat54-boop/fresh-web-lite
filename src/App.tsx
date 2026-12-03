import "./features/shorts/components/shorts-flow.css";
import AppShell from "./app/AppShell";
import MemphisArafatPage from "./features/creator/MemphisArafatPage";
import FreshTechPage from "./features/creator/FreshTechPage";
import BusinessHome from "./features/business/BusinessHome";
import { isFeatureEnabled } from "./config/featureFlags";

/**
 * Root application is intentionally thin.
 * On the local-first business branch, the default product path is business tools.
 * Unfinished platform surfaces remain in AppShell / reserved routes, not the primary entry.
 */
export default function App() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";

  if (path === "/memphis-arafat") {
    return <MemphisArafatPage />;
  }

  if (path === "/fresh-tech") {
    return <FreshTechPage />;
  }

  if (isFeatureEnabled("businessTools") && (path === "/" || path === "/business")) {
    return <BusinessHome />;
  }

  return <AppShell />;
}
