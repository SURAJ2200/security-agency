import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { isNoIndexPath, isNonIndexableDeployment } from "@/lib/seo";

const CONSENT_STORAGE_KEY = "rf_analytics_consent";

type ConsentState = "granted" | "denied" | null;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

function isPrivacyOptOutEnabled(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return true;
  if (navigator.doNotTrack === "1") return true;
  if ((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true) {
    return true;
  }
  return false;
}

function readStoredConsent(): ConsentState {
  if (typeof window === "undefined") return null;
  try {
    const val = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (val === "granted" || val === "denied") return val;
  } catch {
    return null;
  }
  return null;
}

function persistConsent(val: "granted" | "denied") {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, val);
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function ensureGtagLoaded(measurementId: string) {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (document.getElementById("rf-ga4-script")) return;

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer?.push(args);
  };

  window.gtag("consent", "default", {
    analytics_storage: "granted",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });
  window.gtag("js", new Date());
  window.gtag("config", measurementId, {
    anonymize_ip: true,
    send_page_view: false,
  });

  const script = document.createElement("script");
  script.id = "rf-ga4-script";
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.appendChild(script);
}

export function GoogleAnalytics() {
  const measurementId = import.meta.env.VITE_GA_MEASUREMENT_ID?.trim() || "";
  const location = useLocation();
  const [consent, setConsent] = useState<ConsentState>(() => readStoredConsent());

  const enabled =
    Boolean(measurementId) &&
    !isNonIndexableDeployment() &&
    !isPrivacyOptOutEnabled();

  useEffect(() => {
    if (!enabled || consent !== "granted") return;

    const scheduleLoad = () => {
      ensureGtagLoaded(measurementId);
      if (!isNoIndexPath(location.pathname) && window.gtag) {
        window.gtag("event", "page_view", {
          page_path: location.pathname,
          page_title: document.title,
        });
      }
    };

    const idleWindow = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof idleWindow.requestIdleCallback === "function") {
      const id = idleWindow.requestIdleCallback(scheduleLoad, { timeout: 2500 });
      return () => idleWindow.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(scheduleLoad, 800);
    return () => window.clearTimeout(timer);
  }, [enabled, consent, measurementId, location.pathname]);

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
