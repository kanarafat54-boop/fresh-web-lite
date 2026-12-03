import AppLayout from "../layouts/AppLayout";
import BusinessHome from "../features/business/BusinessHome";
import { isFeatureEnabled } from "../config/featureFlags";

/**
 * Default routes for the local-first business branch.
 * Platform "directions" home is no longer the primary product surface.
 */
export default function AppRoutes() {
  if (isFeatureEnabled("businessTools")) {
    return (
      <AppLayout>
        <BusinessHome />
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <section className="fresh-home" aria-labelledby="fresh-home-title">
        <header>
          <p className="fresh-home-kicker">Fresh Web Lite</p>
          <h1 id="fresh-home-title">Business tools are disabled</h1>
          <p>Enable businessTools in feature flags to show the local-first product path.</p>
        </header>
      </section>
    </AppLayout>
  );
}
