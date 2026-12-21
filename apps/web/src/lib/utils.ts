import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const ORG_TIMEZONE = "Asia/Kolkata";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatINR(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function todayIST(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: ORG_TIMEZONE });
}

export function currentMonthIST(): string {
  return todayIST().slice(0, 7);
}

export function addDaysIST(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  return dt.toISOString().slice(0, 10);
}

export function formatDateTimeIST(iso?: string | Date | null): string {
  if (!iso) return "—";
  const dt = typeof iso === "string" ? new Date(iso) : iso;
  if (!Number.isFinite(dt.getTime())) return String(iso);
  return (
    dt.toLocaleString("en-IN", {
      timeZone: ORG_TIMEZONE,
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }) + " IST"
  );
}

export function formatTimeIST(iso?: string | Date | null): string {
  if (!iso) return "—";
  const dt = typeof iso === "string" ? new Date(iso) : iso;
  if (!Number.isFinite(dt.getTime())) return String(iso);
  return (
    dt.toLocaleTimeString("en-IN", {
      timeZone: ORG_TIMEZONE,
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }) + " IST"
  );
}

export function formatDateIST(iso?: string | Date | null): string {
  if (!iso) return "—";
  if (typeof iso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", {
      timeZone: "UTC",
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }
  const dt = typeof iso === "string" ? new Date(iso) : iso;
  if (!Number.isFinite(dt.getTime())) return String(iso);
  return dt.toLocaleDateString("en-IN", {
    timeZone: ORG_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}
