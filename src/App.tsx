import "./features/shorts/components/shorts-flow.css";
import AppShell from "./app/AppShell";
import MemphisArafatPage from "./features/creator/MemphisArafatPage";
import FreshTechPage from "./features/creator/FreshTechPage";
import BusinessHome from "./features/business/BusinessHome";
import PaymentRequestPanel from "./features/business/PaymentRequestPanel";
import BusinessProfilePanel from "./features/business/BusinessProfilePanel";
import { isFeatureEnabled } from "./config/featureFlags";

/**
 * Root application is intentionally thin.
 * Local-first business path: home, profile, payments. Platform surfaces stay in AppShell.
 */
export default function App() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";

  if (path === "/memphis-arafat") {
    return <MemphisArafatPage />;
  }

  if (path === "/fresh-tech") {
    return <FreshTechPage />;
  }

  if (isFeatureEnabled("businessProfile") && path === "/business/profile") {
    return <BusinessProfilePanel />;
  }

  if (isFeatureEnabled("businessPaymentRequest") && path === "/business/payments") {
    return <PaymentRequestPanel />;
  }

  if (isFeatureEnabled("businessTools") && (path === "/" || path === "/business")) {
    return <BusinessHome />;
  }

  return <AppShell />;
}
