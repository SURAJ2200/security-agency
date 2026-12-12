import { db } from "../db/index.js";

export async function validateManualAttendance(
  employeeId: string,
  siteId: string,
  type: string,
  recordedAt: string,
  organizationId: string | null
): Promise<{ error?: string; checkInId?: string }> {

  if (!organizationId || !["check_in", "check_out"].includes(type)) {
    return { error: "Invalid attendance request" };
  }

  const timestamp = new Date(recordedAt);

  if (!Number.isFinite(timestamp.getTime()) || timestamp.getTime() > Date.now()) {
    return { error: "Invalid or future attendance timestamp" };
  }

  const employee = await db.prepare(`
    SELECT id FROM employees
    WHERE id = ? AND organization_id = ?
    FOR UPDATE
  `).get(employeeId, organizationId);

  if (!employee) return { error: "Employee outside authorized organization" };

  const date = timestamp.toLocaleDateString("en-CA", {
    timeZone: "Asia/Kolkata"
  });

  const period = await db.prepare(`
    SELECT status FROM attendance_periods
    WHERE period_month = ?
  `).get(date.slice(0, 7)) as any;

  if (period?.status === "finalized") {
    return { error: "Attendance period is finalized" };
  }

  const assignment = await db.prepare(`
    SELECT d.id
    FROM deployments d
    JOIN contracts ct ON ct.id = d.contract_id
    JOIN client_sites s ON s.id = d.site_id
    JOIN clients cl ON cl.id = s.client_id
    WHERE d.employee_id = ? AND d.site_id = ?
      AND cl.organization_id = ?
      AND ct.client_id = s.client_id
      AND ct.status IN ('active', 'expired', 'completed')
      AND ct.approval_status = 'approved'
      AND d.start_date <= ?
      AND ct.start_date <= ?
      AND ct.end_date >= ?
    LIMIT 1
  `).get(employeeId, siteId, organizationId, date, date, date);

  if (!assignment) {
    return { error: "No eligible assignment for attendance date" };
  }

  const latest = await db.prepare(`
    SELECT id, type, recorded_at
    FROM attendance
    WHERE employee_id = ? AND site_id = ?
    ORDER BY NULLIF(recorded_at, '')::timestamptz DESC NULLS LAST
    LIMIT 1
  `).get(employeeId, siteId) as any;

  if (latest && new Date(latest.recorded_at).getTime() >= timestamp.getTime()) {
    return { error: "Historical or duplicate attendance requires correction workflow" };
  }

  if (type === "check_in" && latest?.type === "check_in") {
    return { error: "Employee already checked in" };
  }

  if (type === "check_out") {
    if (latest?.type !== "check_in") {
      return { error: "No matching check-in" };
    }

    if (timestamp.getTime() - new Date(latest.recorded_at).getTime() > 86400000) {
      return { error: "Duty exceeds 24 hours; correction required" };
    }

    return { checkInId: latest.id };
  }

  return {};
}
