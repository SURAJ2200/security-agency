import { getToken } from "./api";
const KEY = "sc_offline_duty_v1";
export type OfflineDuty = { accountId: string; siteId: string; siteName: string; state: string; expires: number; tokenHash: string };
async function hash(token: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))), b => b.toString(16).padStart(2, "0")).join("");
}
export async function rememberDuty(accountId: string, data: any) {
  const token = getToken();
  if (!token || !data) return;
  try {
    if (!data.duty?.site_id || data.employee?.status !== "active" || !["not_started", "checked_in", "completed"].includes(data.dutyState)) {
      sessionStorage.removeItem(KEY); return;
    }
    const tokenHash = await hash(token);
    if (getToken() !== token) return;
    const snapshot: OfflineDuty = { accountId, siteId: data.duty.site_id, siteName: data.duty.site_name, state: data.dutyState, expires: Date.now() + 8 * 3600000, tokenHash };
    sessionStorage.setItem(KEY, JSON.stringify(snapshot));
  } catch { /* Offline recovery is optional on unsupported storage. */ }
}
export async function recoverDuty(): Promise<OfflineDuty | null> {
  try {
    const token = getToken();
    const data = JSON.parse(sessionStorage.getItem(KEY) || "null") as OfflineDuty | null;
    if (!token || !data || data.expires <= Date.now() || data.tokenHash !== await hash(token) || getToken() !== token) return null;
    return data;
  } catch { return null; }
}
