import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CONSENT_STORAGE_KEY,
  GA_SCRIPT_ID,
  ensureGtagLoaded,
  isAnalyticsEnabledForEnvironment,
  persistConsent,
  readStoredConsent,
  sanitizeGaPath,
  trackPageView,
  validateMeasurementId,
} from "../../../../web/src/lib/analytics.js";

function installBrowserMocks(opts?: {
  hostname?: string;
  origin?: string;
  doNotTrack?: string | null;
  globalPrivacyControl?: boolean;
}) {
  const storage = new Map<string, string>();
  const appendedScripts: Array<Record<string, any>> = [];
  const headNodes: Array<Record<string, any>> = [];

  const mockDocument = {
    title: "RajForce Security Services",
    getElementById(id: string) {
      return headNodes.find((n) => n.id === id) || null;
    },
    querySelector(selector: string) {
      if (selector.includes("googletagmanager.com/gtag/js")) {
        return headNodes.find((n) => typeof n.src === "string" && n.src.includes("googletagmanager.com/gtag/js")) || null;
      }
      return null;
    },
    createElement(tag: string) {
      return { tagName: tag.toUpperCase(), id: "", async: false, src: "" };
    },
    head: {
      appendChild(node: Record<string, any>) {
        headNodes.push(node);
        appendedScripts.push(node);
        return node;
      },
    },
  };

  const mockLocalStorage = {
    getItem: (k: string) => (storage.has(k) ? storage.get(k)! : null),
    setItem: (k: string, v: string) => {
      storage.set(k, v);
    },
    removeItem: (k: string) => {
      storage.delete(k);
    },
  };

  const mockWindow: Record<string, any> = {
    localStorage: mockLocalStorage,
    location: {
      hostname: opts?.hostname ?? "security-agency-teal.vercel.app",
      origin: opts?.origin ?? "https://security-agency-teal.vercel.app",
    },
  };

  const mockNavigator: Record<string, any> = {
    doNotTrack: opts?.doNotTrack ?? null,
    globalPrivacyControl: opts?.globalPrivacyControl ?? false,
  };

  vi.stubGlobal("window", mockWindow);
  vi.stubGlobal("document", mockDocument);
  vi.stubGlobal("navigator", mockNavigator);

  return { storage, appendedScripts, headNodes, mockWindow };
}

describe("Google Analytics 4 integration & privacy consent lifecycle", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    installBrowserMocks();
  });

  it("validates GA4 measurement IDs cleanly and rejects empty or placeholder IDs", () => {
    expect(validateMeasurementId(" G-ABC123DEF4 ")).toBe("G-ABC123DEF4");
    expect(validateMeasurementId("GT-XYZ9876")).toBe("GT-XYZ9876");
    expect(validateMeasurementId("")).toBeNull();
    expect(validateMeasurementId("undefined")).toBeNull();
    expect(validateMeasurementId("G-XXXXXXXXXX")).toBeNull();
    expect(validateMeasurementId("invalid-id")).toBeNull();
  });

  it("persists and restores consent state and prevents initialization before consent or on decline", () => {
    expect(readStoredConsent()).toBeNull();
    expect((window as any).gtag).toBeUndefined();
    expect((window as any).dataLayer).toBeUndefined();

    persistConsent("denied");
    expect(readStoredConsent()).toBe("denied");
    expect((window as any).localStorage.getItem(CONSENT_STORAGE_KEY)).toBe("denied");
    expect((window as any).gtag).toBeUndefined();
    expect((window as any).dataLayer).toBeUndefined();
    expect(document.getElementById(GA_SCRIPT_ID)).toBeNull();

    persistConsent("granted");
    expect(readStoredConsent()).toBe("granted");
  });

  it("disables analytics when DNT or GPC browser privacy opt-out signals are enabled", () => {
    expect(isAnalyticsEnabledForEnvironment("G-TEST12345")).toBe(true);

    installBrowserMocks({ doNotTrack: "1" });
    expect(isAnalyticsEnabledForEnvironment("G-TEST12345")).toBe(false);

    installBrowserMocks({ globalPrivacyControl: true });
    expect(isAnalyticsEnabledForEnvironment("G-TEST12345")).toBe(false);
  });

  it("initializes window.dataLayer and window.gtag using native Arguments objects and loads gtag.js once", () => {
    const { appendedScripts, mockWindow } = installBrowserMocks();

    const loaded = ensureGtagLoaded("G-TEST12345");
    expect(loaded).toBe(true);
    expect(typeof mockWindow.gtag).toBe("function");
    expect(Array.isArray(mockWindow.dataLayer)).toBe(true);
    expect(appendedScripts).toHaveLength(1);
    expect(appendedScripts[0].id).toBe(GA_SCRIPT_ID);
    expect(appendedScripts[0].async).toBe(true);
    expect(appendedScripts[0].src).toBe("https://www.googletagmanager.com/gtag/js?id=G-TEST12345");

    // Critical gtag.js compatibility check: every queued command must be an `Arguments` object, not a plain Array
    expect(mockWindow.dataLayer.length).toBe(3);
    for (const item of mockWindow.dataLayer) {
      expect(Object.prototype.toString.call(item)).toBe("[object Arguments]");
      expect(Array.isArray(item)).toBe(false);
    }

    expect(Array.from(mockWindow.dataLayer[0])).toEqual([
      "consent",
      "default",
      {
        analytics_storage: "granted",
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied",
      },
    ]);
    expect(mockWindow.dataLayer[1][0]).toBe("js");
    expect(Array.from(mockWindow.dataLayer[2])).toEqual([
      "config",
      "G-TEST12345",
      { anonymize_ip: true, send_page_view: false },
    ]);

    // Repeated calls (e.g. click + effect + route change) must not duplicate scripts or config calls
    ensureGtagLoaded("G-TEST12345");
    expect(appendedScripts).toHaveLength(1);
    expect(mockWindow.dataLayer.length).toBe(3);
  });

  it("tracks initial and SPA route-change page views without duplicates while blocking PII and private routes", () => {
    const { mockWindow } = installBrowserMocks();
    ensureGtagLoaded("G-TEST12345");

    // 1. Initial public route
    const first = trackPageView({
      measurementId: "G-TEST12345",
      pathname: "/",
      title: "RajForce Security Services",
      lastTrackedRoute: null,
    });
    expect(first).toBe("/");
    expect(mockWindow.dataLayer.length).toBe(4);
    expect(Array.from(mockWindow.dataLayer[3])).toEqual([
      "event",
      "page_view",
      {
        send_to: "G-TEST12345",
        page_path: "/",
        page_location: "https://security-agency-teal.vercel.app/",
        page_title: "RajForce Security Services",
      },
    ]);

    // 2. Same route re-render / StrictMode duplicate guard
    const dup = trackPageView({
      measurementId: "G-TEST12345",
      pathname: "/",
      title: "RajForce Security Services",
      lastTrackedRoute: first,
    });
    expect(dup).toBeNull();
    expect(mockWindow.dataLayer.length).toBe(4);

    // 3. SPA route transition
    const second = trackPageView({
      measurementId: "G-TEST12345",
      pathname: "/services/corporate-office-security/",
      search: "?utm_source=google&token=secret123&email=user@example.com",
      title: "Corporate Office Security | RajForce",
      lastTrackedRoute: first,
    });
    expect(second).toBe("/services/corporate-office-security?utm_source=google");
    expect(mockWindow.dataLayer.length).toBe(5);
    expect(Array.from(mockWindow.dataLayer[4])).toEqual([
      "event",
      "page_view",
      {
        send_to: "G-TEST12345",
        page_path: "/services/corporate-office-security?utm_source=google",
        page_location:
          "https://security-agency-teal.vercel.app/services/corporate-office-security?utm_source=google",
        page_title: "Corporate Office Security | RajForce",
      },
    ]);

    // 4. Sanitizer guarantees sensitive query params never leak
    expect(sanitizeGaPath("/contact", "?phone=9876543210&utm_medium=cpc&reset=abc")).toBe(
      "/contact?utm_medium=cpc",
    );

    // 5. Private / auth / request-deployment noindex paths are never tracked
    for (const privPath of [
      "/app/admin/dashboard",
      "/login/employee",
      "/signup",
      "/reset-password",
      "/request-deployment",
    ]) {
      const skipped = trackPageView({
        measurementId: "G-TEST12345",
        pathname: privPath,
        lastTrackedRoute: second,
      });
      expect(skipped).toBeNull();
    }
    expect(mockWindow.dataLayer.length).toBe(5);
  });
});
