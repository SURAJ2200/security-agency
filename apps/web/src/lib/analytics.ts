import { isPrivacyOptOutEnabled } from "@sentricore/shared";
import { isNonIndexableDeployment } from "./seo";

export {
  CONSENT_STORAGE_KEY,
  GA_SCRIPT_ID,
  ensureGtagLoaded,
  isPrivacyOptOutEnabled,
  persistConsent,
  readStoredConsent,
  sanitizeGaLocation,
  sanitizeGaPath,
  trackPageView,
  validateMeasurementId,
  type ConsentState,
} from "@sentricore/shared";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    __rfGaConfiguredIds?: Set<string>;
  }
}

export function isAnalyticsEnabledForEnvironment(measurementId: string | null): boolean {
  return Boolean(measurementId) && !isNonIndexableDeployment() && !isPrivacyOptOutEnabled();
}
