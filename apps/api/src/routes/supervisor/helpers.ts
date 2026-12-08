import { db } from "../../db/index.js";
import { sqlInClause, type SupervisorContext } from "../../middleware/supervisor-scope.js";

export type OperationalMetrics = {
  assignedSites: number;
  assignedWorkforce: number;
  scheduledGuardsToday: number;
  onDutyGuards: number;
  checkedOutGuards: number;
  lateEmployees: number;
  absentEmployees: number;
  employeesOnLeave: number;
  pendingAttendanceVerification: number;
  uncoveredShifts: number;
  pendingLeaveRequests: number;
  pendingReplacementRequests: number;
  scheduledPatrols: number;
  completedPatrols: number;
  missedPatrols: number;
  pendingInspections: number;
  completedInspectionsToday: number;
  openIncidents: number;
  resolvedIncidentsToday: number;
  unacknowledgedEmergencies: number;
  pendingCorrectiveActions: number;
};

export async function computeSiteOperationalMetrics(siteIds: string[], targetDate: string): Promise<OperationalMetrics> {
  if (siteIds.length === 0) {
    return {
      assignedSites: 0,
      assignedWorkforce: 0,
      scheduledGuardsToday: 0,
      onDutyGuards: 0,
      checkedOutGuards: 0,
      lateEmployees: 0,
      absentEmployees: 0,
      employeesOnLeave: 0,
      pendingAttendanceVerification: 0,
      uncoveredShifts: 0,
      pendingLeaveRequests: 0,
      pendingReplacementRequests: 0,
      scheduledPatrols: 0,
      completedPatrols: 0,
      missedPatrols: 0,
      pendingInspections: 0,
      completedInspectionsToday: 0,
      openIncidents: 0,
      resolvedIncidentsToday: 0,
      unacknowledgedEmergencies: 0,
      pendingCorrectiveActions: 0,
    };
  }

  const { clause, params } = sqlInClause(siteIds);

  const assignedWorkforce = (
    (await db
      .prepare(`SELECT COUNT(DISTINCT employee_id) as c FROM deployments WHERE site_id IN ${clause} AND status = 'active'`)
      .get(...params)) as { c: number }
  ).c;

  const scheduledGuardsToday = (
    (await db
      .prepare(
        `SELECT COUNT(DISTINCT employee_id) as c FROM shifts WHERE site_id IN ${clause} AND shift_date = ? AND status != 'cancelled' AND employee_id IS NOT NULL`,
      )
      .get(...params, targetDate)) as { c: number }
  ).c;

  const checkedInToday = (
    (await db
      .prepare(
        `SELECT COUNT(DISTINCT employee_id) as c FROM attendance WHERE site_id IN ${clause} AND substr(recorded_at, 1, 10) = ? AND type = 'check_in'`,
      )
      .get(...params, targetDate)) as { c: number }
  ).c;

  const checkedOutToday = (
    (await db
      .prepare(
        `SELECT COUNT(DISTINCT employee_id) as c FROM attendance WHERE site_id IN ${clause} AND substr(recorded_at, 1, 10) = ? AND type = 'check_out'`,
      )
      .get(...params, targetDate)) as { c: number }
  ).c;

  const onDutyGuards = Math.max(0, checkedInToday - checkedOutToday);

  const lateEmployees = (
    (await db
      .prepare(
        `SELECT COUNT(DISTINCT employee_id) as c FROM attendance WHERE site_id IN ${clause} AND substr(recorded_at, 1, 10) = ? AND type = 'check_in' AND late_minutes > 0`,
      )
      .get(...params, targetDate)) as { c: number }
  ).c;

  const employeesOnLeave = (
    (await db
      .prepare(
        `SELECT COUNT(DISTINCT lr.employee_id) as c
         FROM leave_requests lr
         JOIN deployments d ON d.employee_id = lr.employee_id AND d.status = 'active'
         WHERE d.site_id IN ${clause} AND lr.status = 'approved' AND lr.start_date <= ? AND lr.end_date >= ?`,
      )
      .get(...params, targetDate, targetDate)) as { c: number }
  ).c;

  const absentEmployees = Math.max(0, scheduledGuardsToday - checkedInToday - employeesOnLeave);

  const pendingAttendanceVerification = (
    (await db
      .prepare(
        `SELECT COUNT(*) as c FROM attendance WHERE site_id IN ${clause} AND validation_status IN ('pending', 'needs_review')`,
      )
      .get(...params)) as { c: number }
  ).c;

  const uncoveredShifts = (
    (await db
      .prepare(`SELECT COUNT(*) as c FROM shifts WHERE site_id IN ${clause} AND shift_date >= ? AND uncovered = 1`)
      .get(...params, targetDate)) as { c: number }
  ).c;

  const pendingLeaveRequests = (
    (await db
      .prepare(
        `SELECT COUNT(DISTINCT lr.id) as c
         FROM leave_requests lr
         JOIN deployments d ON d.employee_id = lr.employee_id AND d.status = 'active'
         WHERE d.site_id IN ${clause} AND lr.status = 'pending'`,
      )
      .get(...params)) as { c: number }
  ).c;

  const pendingReplacementRequests = (
    (await db
      .prepare(
        `SELECT COUNT(*) as c FROM replacement_requests
         WHERE site_id IN ${clause} AND status IN ('open', 'submitted', 'under_review', 'candidate_identified', 'approved')`,
      )
      .get(...params)) as { c: number }
  ).c;

  const scheduledPatrols = (
    (await db.prepare(`SELECT COUNT(*) as c FROM patrol_checkpoints WHERE site_id IN ${clause}`).get(...params)) as {
      c: number;
    }
  ).c;

  const completedPatrols = (
    (await db
      .prepare(
        `SELECT COUNT(DISTINCT pl.checkpoint_id) as c
         FROM patrol_logs pl
         JOIN patrol_checkpoints pc ON pc.id = pl.checkpoint_id
         WHERE pc.site_id IN ${clause} AND substr(pl.scanned_at, 1, 10) = ?`,
      )
      .get(...params, targetDate)) as { c: number }
  ).c;

  const missedPatrols = Math.max(0, scheduledPatrols - completedPatrols);

  const pendingInspections = (
    (await db
      .prepare(
        `SELECT COUNT(*) as c FROM client_inspection_requests WHERE site_id IN ${clause} AND status IN ('submitted', 'scheduled')`,
      )
      .get(...params)) as { c: number }
  ).c;

  const completedInspectionsToday = (
    (await db
      .prepare(
        `SELECT COUNT(*) as c FROM site_inspections WHERE site_id IN ${clause} AND substr(COALESCE(inspection_date, created_at), 1, 10) = ?`,
      )
      .get(...params, targetDate)) as { c: number }
  ).c;

  const openIncidents = (
    (await db
      .prepare(`SELECT COUNT(*) as c FROM incidents WHERE site_id IN ${clause} AND status NOT IN ('resolved', 'closed')`)
      .get(...params)) as { c: number }
  ).c;

  const resolvedIncidentsToday = (
    (await db
      .prepare(
        `SELECT COUNT(*) as c FROM incidents WHERE site_id IN ${clause} AND status IN ('resolved', 'closed') AND substr(updated_at, 1, 10) = ?`,
      )
      .get(...params, targetDate)) as { c: number }
  ).c;

  const unacknowledgedEmergencies = (
    (await db
      .prepare(
        `SELECT COUNT(*) as c FROM incidents
         WHERE site_id IN ${clause} AND is_emergency = 1 AND status NOT IN ('resolved', 'closed') AND acknowledged_at IS NULL`,
      )
      .get(...params)) as { c: number }
  ).c;

  const pendingCorrectiveActions = (
    (await db
      .prepare(
        `SELECT COUNT(*) as c FROM corrective_actions WHERE site_id IN ${clause} AND status NOT IN ('verified_closed', 'closed')`,
      )
      .get(...params)) as { c: number }
  ).c;

  return {
    assignedSites: siteIds.length,
    assignedWorkforce,
    scheduledGuardsToday,
    onDutyGuards,
    checkedOutGuards: checkedOutToday,
    lateEmployees,
    absentEmployees,
    employeesOnLeave,
    pendingAttendanceVerification,
    uncoveredShifts,
    pendingLeaveRequests,
    pendingReplacementRequests,
    scheduledPatrols,
    completedPatrols,
    missedPatrols,
    pendingInspections,
    completedInspectionsToday,
    openIncidents,
    resolvedIncidentsToday,
    unacknowledgedEmergencies,
    pendingCorrectiveActions,
  };
}

export function resolveSiteScopeIds(ctx: SupervisorContext, requestedSiteId?: string | null): string[] {
  if (requestedSiteId && requestedSiteId !== "all") {
    if (ctx.isOpsOrAdmin || ctx.authorizedSiteIds.includes(requestedSiteId)) {
      return [requestedSiteId];
    }
    return [];
  }
  return ctx.authorizedSiteIds;
}
