import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  CONSENT_STORAGE_KEY,
  type ConsentState,
  ensureGtagLoaded,
  isAnalyticsEnabledForEnvironment,
  persistConsent,
  readStoredConsent,
  trackPageView,
  validateMeasurementId,
} from "@/lib/analytics";
import { isNoIndexPath } from "@/lib/seo";

export function GoogleAnalytics() {
  const measurementId = validateMeasurementId(import.meta.env.VITE_GA_MEASUREMENT_ID);
  const location = useLocation();
  const [consent, setConsent] = useState<ConsentState>(() => readStoredConsent());
  const lastTrackedRouteRef = useRef<string | null>(null);

  const enabled = isAnalyticsEnabledForEnvironment(measurementId);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === CONSENT_STORAGE_KEY) {
        setConsent(readStoredConsent());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (!enabled || consent !== "granted" || !measurementId) return;

    const loaded = ensureGtagLoaded(measurementId);
    if (!loaded) return;

    const tracked = trackPageView({
      measurementId,
      pathname: location.pathname,
      search: location.search,
      lastTrackedRoute: lastTrackedRouteRef.current,
    });
    if (tracked) {
      lastTrackedRouteRef.current = tracked;
    }
  }, [enabled, consent, measurementId, location.pathname, location.search]);

  if (!enabled || consent !== null || isNoIndexPath(location.pathname)) {
    return null;
  }

  return (
    <aside
      aria-label="Analytics privacy preference"
      className="fixed bottom-4 left-4 z-40 max-w-sm rounded-[6px] border border-[#DEDEDA] bg-white p-4 shadow-lg"
    >
      <p className="text-[13px] font-semibold text-[#222222]">Analytics &amp; Privacy</p>
      <p className="mt-1 text-[12px] leading-[1.5] text-[#555555]">
        We use privacy-respecting Google Analytics to understand website traffic and improve our security services information.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            persistConsent("granted");
            if (measurementId) {
              ensureGtagLoaded(measurementId);
            }
            setConsent("granted");
          }}
          className="inline-flex min-h-[40px] items-center rounded-[4px] bg-[#8B252B] px-3.5 text-[13px] font-semibold text-white hover:bg-[#702026]"
        >
          Accept Analytics
        </button>
        <button
          type="button"
          onClick={() => {
            persistConsent("denied");
            setConsent("denied");
          }}
          className="inline-flex min-h-[40px] items-center rounded-[4px] border border-[#DEDEDA] bg-white px-3.5 text-[13px] font-medium text-[#222222] hover:bg-[#F5F4F0]"
        >
          Decline
        </button>
      </div>
    </aside>
  );
}
