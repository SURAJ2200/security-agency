import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  checkIsIosSafari,
  checkStandaloneDisplay,
  computeDisplayMode,
  detectFormFactor,
  type AppFormFactor,
} from "@sentricore/shared";
import { AppModeContext } from "./app-mode-context";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt(): Promise<void>;
}

const INSTALL_DISMISSED_KEY = "sentricore_pwa_install_dismissed_at";
const INSTALL_DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function AppModeProvider({ children }: { children: ReactNode }) {
  const [isStandalone, setIsStandalone] = useState<boolean>(() => checkStandaloneDisplay());
  const [formFactor, setFormFactor] = useState<AppFormFactor>(() => detectFormFactor());
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState<boolean>(() => {
    if (typeof localStorage === "undefined") return false;
    try {
      const raw = localStorage.getItem(INSTALL_DISMISSED_KEY);
      if (!raw) return false;
      return Date.now() - Number(raw) < INSTALL_DISMISS_TTL_MS;
    } catch {
      return false;
    }
  });
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const isIosSafari = useMemo(() => checkIsIosSafari(), []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const updateMode = () => {
      setIsStandalone(checkStandaloneDisplay());
      setFormFactor(detectFormFactor(window.innerWidth));
    };

    const mqlStandalone = window.matchMedia?.("(display-mode: standalone)");
    const mqlFullscreen = window.matchMedia?.("(display-mode: fullscreen)");
    const mqlMinimal = window.matchMedia?.("(display-mode: minimal-ui)");

    mqlStandalone?.addEventListener?.("change", updateMode);
    mqlFullscreen?.addEventListener?.("change", updateMode);
    mqlMinimal?.addEventListener?.("change", updateMode);
    window.addEventListener("resize", updateMode);

    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onAppInstalled);

    const onSwUpdate = (e: Event) => {
      const worker = (e as CustomEvent<ServiceWorker | null>).detail;
      if (worker) setWaitingWorker(worker);
    };
    window.addEventListener("sentricore:sw-update", onSwUpdate);

    return () => {
      mqlStandalone?.removeEventListener?.("change", updateMode);
      mqlFullscreen?.removeEventListener?.("change", updateMode);
      mqlMinimal?.removeEventListener?.("change", updateMode);
      window.removeEventListener("resize", updateMode);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onAppInstalled);
      window.removeEventListener("sentricore:sw-update", onSwUpdate);
    };
  }, []);

  const triggerInstall = useCallback(async () => {
    if (!deferredPrompt) return "unavailable" as const;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setDeferredPrompt(null);
    }
    return choice.outcome;
  }, [deferredPrompt]);

  const dismissInstallPrompt = useCallback(() => {
    setDismissed(true);
    try {
      localStorage.setItem(INSTALL_DISMISSED_KEY, String(Date.now()));
    } catch {
      // ignore storage errors
    }
  }, []);

  const applyAppUpdate = useCallback(() => {
    if (!waitingWorker) return;
    waitingWorker.postMessage({ type: "SKIP_WAITING" });
    setWaitingWorker(null);
  }, [waitingWorker]);

  const displayMode = computeDisplayMode(isStandalone, formFactor);
  const isMobileApp = isStandalone && (formFactor === "mobile" || formFactor === "tablet");
  const installPromptVisible =
    !isStandalone && !dismissed && (Boolean(deferredPrompt) || (isIosSafari && formFactor === "mobile"));

  return (
    <AppModeContext.Provider
      value={{
        isStandalone,
        isMobileApp,
        formFactor,
        displayMode,
        isOnline,
        canInstallNative: Boolean(deferredPrompt),
        isIosSafari,
        installPromptVisible,
        updateAvailable: Boolean(waitingWorker),
        triggerInstall,
        dismissInstallPrompt,
        applyAppUpdate,
      }}
    >
      {children}
    </AppModeContext.Provider>
  );
}
