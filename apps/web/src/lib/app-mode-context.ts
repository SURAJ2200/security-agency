import { createContext, useContext } from "react";
import type { AppDisplayMode, AppFormFactor } from "@sentricore/shared";

export type AppModeContextValue = {
  isStandalone: boolean;
  isMobileApp: boolean;
  formFactor: AppFormFactor;
  displayMode: AppDisplayMode;
  isOnline: boolean;
  canInstallNative: boolean;
  isIosSafari: boolean;
  installPromptVisible: boolean;
  updateAvailable: boolean;
  triggerInstall: () => Promise<"accepted" | "dismissed" | "unavailable">;
  dismissInstallPrompt: () => void;
  applyAppUpdate: () => void;
};

export const AppModeContext = createContext<AppModeContextValue | null>(null);

export function useAppMode(): AppModeContextValue {
  const ctx = useContext(AppModeContext);
  if (!ctx) {
    throw new Error("useAppMode must be used within AppModeProvider");
  }
  return ctx;
}
