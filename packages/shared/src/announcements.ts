export const ANNOUNCEMENT_TIMEZONE = "Asia/Kolkata";

export type AnnouncementLifecycleStatus =
  | "draft"
  | "scheduled"
  | "live"
  | "expired"
  | "disabled";

export type AnnouncementScheduleFields = {
  status?: string | null;
  is_enabled?: number | boolean | null;
  starts_at?: string | null;
  ends_at?: string | null;
  published_at?: string | null;
  expires_at?: string | null;
};

/**
 * Converts a YYYY-MM-DD date and HH:mm time entered in Asia/Kolkata (IST, UTC+05:30)
 * into a canonical UTC ISO-8601 timestamp string.
 */
export function istDateTimeToUtcIso(dateStr: string, timeStr: string): string | null {
  const cleanDate = dateStr.trim();
  const cleanTime = timeStr.trim() || "00:00";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return null;
  if (!/^\d{2}:\d{2}(:\d{2})?$/.test(cleanTime)) return null;
  const hhmmss = cleanTime.length === 5 ? `${cleanTime}:00` : cleanTime;
  const parsed = new Date(`${cleanDate}T${hhmmss}+05:30`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

/**
 * Converts a UTC ISO timestamp string to YYYY-MM-DD and HH:mm in Asia/Kolkata (IST).
 */
export function utcIsoToIstParts(utcIso: string | null | undefined): {
  date: string;
  time: string;
} {
  if (!utcIso) return { date: "", time: "" };
  const d = new Date(utcIso);
  if (Number.isNaN(d.getTime())) return { date: "", time: "" };
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: ANNOUNCEMENT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${hour}:${get("minute")}`,
  };
}

export function formatIstDateTime(utcIso: string | null | undefined): string {
  if (!utcIso) return "—";
  const d = new Date(utcIso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.toLocaleString("en-IN", {
    timeZone: ANNOUNCEMENT_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  })} IST`;
}

export function computeAnnouncementLifecycleStatus(
  row: AnnouncementScheduleFields,
  nowMs = Date.now(),
): AnnouncementLifecycleStatus {
  const enabled = row.is_enabled === undefined || row.is_enabled === null
    ? true
    : row.is_enabled === true || Number(row.is_enabled) === 1;
  if (!enabled || row.status === "disabled") return "disabled";
  if (row.status !== "published") return "draft";

  const startRaw = row.starts_at || row.published_at;
  const endRaw = row.ends_at || row.expires_at;
  const startMs = startRaw ? Date.parse(startRaw) : NaN;
  const endMs = endRaw ? Date.parse(endRaw) : NaN;

  if (Number.isFinite(startMs) && nowMs < startMs) return "scheduled";
  if (Number.isFinite(endMs) && nowMs >= endMs) return "expired";
  return "live";
}

export function isAnnouncementLiveAt(
  row: AnnouncementScheduleFields,
  nowMs = Date.now(),
): boolean {
  return computeAnnouncementLifecycleStatus(row, nowMs) === "live";
}

export function getSoonestAnnouncementBoundary(
  rows: AnnouncementScheduleFields[],
  nowMs = Date.now(),
): string | null {
  let soonestMs = Infinity;
  for (const row of rows) {
    const enabled = row.is_enabled === undefined || row.is_enabled === null
      ? true
      : row.is_enabled === true || Number(row.is_enabled) === 1;
    if (!enabled || row.status !== "published") continue;
    const startMs = row.starts_at ? Date.parse(row.starts_at) : NaN;
    const endMs = (row.ends_at || row.expires_at) ? Date.parse(String(row.ends_at || row.expires_at)) : NaN;
    if (Number.isFinite(startMs) && startMs > nowMs && startMs < soonestMs) {
      soonestMs = startMs;
    }
    if (Number.isFinite(endMs) && endMs > nowMs && endMs < soonestMs) {
      soonestMs = endMs;
    }
  }
  return Number.isFinite(soonestMs) ? new Date(soonestMs).toISOString() : null;
}
