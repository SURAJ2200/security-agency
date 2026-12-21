export const DEFAULT_ORG_TIMEZONE = "Asia/Kolkata";

const TZ_OFFSET_MAP: Record<string, string> = {
  "Asia/Kolkata": "+05:30",
  UTC: "+00:00",
};

/**
 * Formats an instant into YYYY-MM-DD in the target timezone (defaults to Asia/Kolkata).
 */
export function toDateInTimezone(dateOrIso: Date | string = new Date(), timezone = DEFAULT_ORG_TIMEZONE): string {
  const dt = typeof dateOrIso === "string" ? new Date(dateOrIso) : dateOrIso;
  if (!Number.isFinite(dt.getTime())) {
    return new Date().toLocaleDateString("en-CA", { timeZone: timezone });
  }
  return dt.toLocaleDateString("en-CA", { timeZone: timezone });
}

export function todayInTimezone(timezone = DEFAULT_ORG_TIMEZONE, now = new Date()): string {
  return toDateInTimezone(now, timezone);
}

export function currentMonthInTimezone(timezone = DEFAULT_ORG_TIMEZONE, now = new Date()): string {
  return todayInTimezone(timezone, now).slice(0, 7);
}

export function addDaysIsoDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  return dt.toISOString().slice(0, 10);
}

export function zonedDateTimeToIso(dateStr: string, hhmm: string, timezone = DEFAULT_ORG_TIMEZONE): string {
  const offset = TZ_OFFSET_MAP[timezone] ?? "+05:30";
  const normalizedTime = hhmm.length === 5 ? `${hhmm}:00` : hhmm;
  return new Date(`${dateStr}T${normalizedTime}${offset}`).toISOString();
}

export function formatTimeInTimezone(isoOrDate: Date | string | null | undefined, timezone = DEFAULT_ORG_TIMEZONE): string | null {
  if (!isoOrDate) return null;
  const dt = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (!Number.isFinite(dt.getTime())) return null;
  return dt.toLocaleTimeString("en-IN", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

/**
 * Postgres SQL snippet that extracts YYYY-MM-DD in Asia/Kolkata from an ISO timestamp column.
 */
export function pgIstDateExpr(columnSql: string): string {
  return `to_char((NULLIF(${columnSql}, '')::timestamptz AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM-DD')`;
}

export type OperationalShiftStatus =
  | "upcoming"
  | "awaiting_checkin"
  | "on_duty"
  | "late"
  | "awaiting_checkout"
  | "pending_verification"
  | "verified"
  | "absent"
  | "missing_checkout"
  | "missing_checkin"
  | "rejected"
  | "unscheduled"
  | "weekly_off"
  | "paid_holiday"
  | "approved_leave"
  | "cancelled";

export const OPERATIONAL_STATUS_LABELS: Record<OperationalShiftStatus, string> = {
  upcoming: "Upcoming",
  awaiting_checkin: "Awaiting Check-in",
  on_duty: "On Duty",
  late: "Late",
  awaiting_checkout: "Awaiting Checkout",
  pending_verification: "Pending Verification",
  verified: "Verified",
  absent: "Absent",
  missing_checkout: "Missing Checkout",
  missing_checkin: "Missing Check-in",
  rejected: "Rejected",
  unscheduled: "Unscheduled",
  weekly_off: "Weekly Off",
  paid_holiday: "Paid Holiday",
  approved_leave: "Approved Leave",
  cancelled: "Cancelled",
};

export type OperationalStatusInput = {
  dutyDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  shiftStatus?: string | null;
  checkInIso?: string | null;
  checkOutIso?: string | null;
  checkInVerificationStatus?: string | null;
  checkOutVerificationStatus?: string | null;
  isWeeklyOff?: boolean;
  holidayType?: "paid" | "unpaid" | null;
  leaveStatus?: string | null;
  graceWindowMinutes?: number;
  lateThresholdMinutes?: number;
  checkInWindowBeforeMinutes?: number;
  timezone?: string;
  now?: Date;
};

export type OperationalStatusResult = {
  operationalStatus: OperationalShiftStatus;
  operationalLabel: string;
  isOnDuty: boolean;
  isLate: boolean;
  lateMinutes: number;
  isIncomplete: boolean;
  isVerified: boolean;
};

export function resolveOperationalShiftStatus(input: OperationalStatusInput): OperationalStatusResult {
  const tz = input.timezone || DEFAULT_ORG_TIMEZONE;
  const now = input.now || new Date();
  const nowMs = now.getTime();
  const graceMin = Math.max(0, Number(input.graceWindowMinutes ?? 120));
  const lateThresholdMin = Math.max(0, Number(input.lateThresholdMinutes ?? 15));
  const checkInLeadMin = Math.max(0, Number(input.checkInWindowBeforeMinutes ?? 60));

  if (input.shiftStatus === "cancelled") {
    return {
      operationalStatus: "cancelled",
      operationalLabel: OPERATIONAL_STATUS_LABELS.cancelled,
      isOnDuty: false,
      isLate: false,
      lateMinutes: 0,
      isIncomplete: false,
      isVerified: false,
    };
  }

  if (!input.dutyDate || !input.startTime || !input.endTime) {
    return {
      operationalStatus: "unscheduled",
      operationalLabel: OPERATIONAL_STATUS_LABELS.unscheduled,
      isOnDuty: Boolean(input.checkInIso && !input.checkOutIso),
      isLate: false,
      lateMinutes: 0,
      isIncomplete: Boolean((input.checkInIso && !input.checkOutIso) || (!input.checkInIso && input.checkOutIso)),
      isVerified: false,
    };
  }

  const startMin = parseInt(input.startTime.slice(0, 2), 10) * 60 + parseInt(input.startTime.slice(3, 5), 10);
  const endMin = parseInt(input.endTime.slice(0, 2), 10) * 60 + parseInt(input.endTime.slice(3, 5), 10);
  const overnight = Number.isFinite(startMin) && Number.isFinite(endMin) && endMin <= startMin;
  const endDateStr = overnight ? addDaysIsoDate(input.dutyDate, 1) : input.dutyDate;

  const schedStartMs = Date.parse(zonedDateTimeToIso(input.dutyDate, input.startTime, tz));
  const schedEndMs = Date.parse(zonedDateTimeToIso(endDateStr, input.endTime, tz));

  const ciStatus = input.checkInVerificationStatus || null;
  const coStatus = input.checkOutVerificationStatus || null;

  if (ciStatus === "rejected" || coStatus === "rejected") {
    return {
      operationalStatus: "rejected",
      operationalLabel: OPERATIONAL_STATUS_LABELS.rejected,
      isOnDuty: false,
      isLate: false,
      lateMinutes: 0,
      isIncomplete: !input.checkInIso || !input.checkOutIso,
      isVerified: false,
    };
  }

  // Paired punches present
  if (input.checkInIso && input.checkOutIso) {
    const ciMs = Date.parse(input.checkInIso);
    const lateMinutes = Number.isFinite(ciMs) && Number.isFinite(schedStartMs) && ciMs > schedStartMs
      ? Math.round((ciMs - schedStartMs) / 60_000)
      : 0;
    const isVerified = ciStatus === "validated" && coStatus === "validated";
    const status: OperationalShiftStatus = isVerified ? "verified" : "pending_verification";
    return {
      operationalStatus: status,
      operationalLabel: OPERATIONAL_STATUS_LABELS[status],
      isOnDuty: false,
      isLate: lateMinutes > lateThresholdMin,
      lateMinutes,
      isIncomplete: false,
      isVerified,
    };
  }

  // Orphan checkout without check-in
  if (!input.checkInIso && input.checkOutIso) {
    return {
      operationalStatus: "missing_checkin",
      operationalLabel: OPERATIONAL_STATUS_LABELS.missing_checkin,
      isOnDuty: false,
      isLate: false,
      lateMinutes: 0,
      isIncomplete: true,
      isVerified: false,
    };
  }

  // Checked in, awaiting checkout or missing checkout (BUG-004)
  if (input.checkInIso && !input.checkOutIso) {
    const ciMs = Date.parse(input.checkInIso);
    const lateMinutes = Number.isFinite(ciMs) && Number.isFinite(schedStartMs) && ciMs > schedStartMs
      ? Math.round((ciMs - schedStartMs) / 60_000)
      : 0;
    const graceCutoffMs = schedEndMs + graceMin * 60_000;
    if (nowMs <= schedEndMs) {
      return {
        operationalStatus: "on_duty",
        operationalLabel: OPERATIONAL_STATUS_LABELS.on_duty,
        isOnDuty: true,
        isLate: lateMinutes > lateThresholdMin,
        lateMinutes,
        isIncomplete: false,
        isVerified: false,
      };
    }
    if (nowMs < graceCutoffMs) {
      return {
        operationalStatus: "awaiting_checkout",
        operationalLabel: OPERATIONAL_STATUS_LABELS.awaiting_checkout,
        isOnDuty: true,
        isLate: lateMinutes > lateThresholdMin,
        lateMinutes,
        isIncomplete: false,
        isVerified: false,
      };
    }
    return {
      operationalStatus: "missing_checkout",
      operationalLabel: OPERATIONAL_STATUS_LABELS.missing_checkout,
      isOnDuty: false,
      isLate: lateMinutes > lateThresholdMin,
      lateMinutes,
      isIncomplete: true,
      isVerified: false,
    };
  }

  // Non-working classifications when no punches exist
  if (input.leaveStatus === "approved_paid" || input.leaveStatus === "approved_unpaid" || input.leaveStatus === "approved") {
    return {
      operationalStatus: "approved_leave",
      operationalLabel: OPERATIONAL_STATUS_LABELS.approved_leave,
      isOnDuty: false,
      isLate: false,
      lateMinutes: 0,
      isIncomplete: false,
      isVerified: false,
    };
  }
  if (input.holidayType === "paid") {
    return {
      operationalStatus: "paid_holiday",
      operationalLabel: OPERATIONAL_STATUS_LABELS.paid_holiday,
      isOnDuty: false,
      isLate: false,
      lateMinutes: 0,
      isIncomplete: false,
      isVerified: false,
    };
  }
  if (input.isWeeklyOff) {
    return {
      operationalStatus: "weekly_off",
      operationalLabel: OPERATIONAL_STATUS_LABELS.weekly_off,
      isOnDuty: false,
      isLate: false,
      lateMinutes: 0,
      isIncomplete: false,
      isVerified: false,
    };
  }

  // No punch recorded yet (BUG-005 time-aware classification)
  const checkInOpenMs = schedStartMs - checkInLeadMin * 60_000;
  const lateCutoffMs = schedStartMs + lateThresholdMin * 60_000;
  const absentCutoffMs = schedEndMs + graceMin * 60_000;

  if (nowMs < checkInOpenMs) {
    return {
      operationalStatus: "upcoming",
      operationalLabel: OPERATIONAL_STATUS_LABELS.upcoming,
      isOnDuty: false,
      isLate: false,
      lateMinutes: 0,
      isIncomplete: false,
      isVerified: false,
    };
  }
  if (nowMs <= lateCutoffMs) {
    return {
      operationalStatus: "awaiting_checkin",
      operationalLabel: OPERATIONAL_STATUS_LABELS.awaiting_checkin,
      isOnDuty: false,
      isLate: false,
      lateMinutes: 0,
      isIncomplete: false,
      isVerified: false,
    };
  }
  if (nowMs < absentCutoffMs) {
    const lateMinutes = Math.max(0, Math.round((nowMs - schedStartMs) / 60_000));
    return {
      operationalStatus: "late",
      operationalLabel: OPERATIONAL_STATUS_LABELS.late,
      isOnDuty: false,
      isLate: true,
      lateMinutes,
      isIncomplete: false,
      isVerified: false,
    };
  }
  return {
    operationalStatus: "absent",
    operationalLabel: OPERATIONAL_STATUS_LABELS.absent,
    isOnDuty: false,
    isLate: false,
    lateMinutes: 0,
    isIncomplete: false,
    isVerified: false,
  };
}

export type ParsedPagination = {
  page: number;
  pageSize: number;
  offset: number;
  limit: number;
  search: string;
  sortBy: string;
  sortDir: "asc" | "desc";
  hasExplicitPagination: boolean;
};

export function parsePagination(
  query: Record<string, string | undefined>,
  opts?: {
    defaultPageSize?: number;
    maxPageSize?: number;
    sortAllowlist?: readonly string[];
    defaultSortBy?: string;
    defaultSortDir?: "asc" | "desc";
  },
): ParsedPagination {
  const defaultPageSize = opts?.defaultPageSize ?? 25;
  const maxPageSize = opts?.maxPageSize ?? 100;
  const rawPage = query.page !== undefined ? Number(query.page) : NaN;
  const rawPageSize = query.pageSize !== undefined ? Number(query.pageSize) : query.limit !== undefined ? Number(query.limit) : NaN;
  const hasExplicitPagination = Number.isFinite(rawPage) || Number.isFinite(rawPageSize);

  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const requestedSize = Number.isFinite(rawPageSize) && rawPageSize >= 1 ? Math.floor(rawPageSize) : defaultPageSize;
  const pageSize = Math.min(maxPageSize, Math.max(1, requestedSize));
  const offset = (page - 1) * pageSize;

  const search = String(query.search ?? query.q ?? "").trim().slice(0, 120);
  const requestedSortBy = String(query.sortBy ?? "").trim();
  const sortBy =
    opts?.sortAllowlist && opts.sortAllowlist.includes(requestedSortBy)
      ? requestedSortBy
      : opts?.defaultSortBy ?? "";
  const rawSortDir = String(query.sortDir ?? "").toLowerCase();
  const sortDir: "asc" | "desc" =
    rawSortDir === "asc" || rawSortDir === "desc" ? rawSortDir : opts?.defaultSortDir ?? "desc";

  return {
    page,
    pageSize,
    offset,
    limit: pageSize,
    search,
    sortBy,
    sortDir,
    hasExplicitPagination,
  };
}

export function buildPaginationMeta(total: number, page: number, pageSize: number) {
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
  return {
    total,
    page,
    pageSize,
    totalPages,
    hasMore: page < totalPages,
  };
}

export function paginateArray<T>(rows: T[], pagination: ParsedPagination) {
  const total = rows.length;
  const items = rows.slice(pagination.offset, pagination.offset + pagination.limit);
  return {
    items,
    pagination: buildPaginationMeta(total, pagination.page, pagination.pageSize),
  };
}
