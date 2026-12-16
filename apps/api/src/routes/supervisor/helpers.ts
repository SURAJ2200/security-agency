import { db } from "../../db/index.js";
import { sqlInClause, type SupervisorContext } from "../../middleware/supervisor-scope.js";

export type OperationalMetrics = {
  assignedSites: number;
  assignedWorkforce: number;
  pendingShiftAssignment: number;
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

export async function computeSiteOperationalMetrics(
  siteIds: string[],
  targetDate: string,
  supervisorEmployeeId?: string | null,
): Promise<OperationalMetrics> {
  if (siteIds.length === 0) {
    return {
      assignedSites: 0,
      assignedWorkforce: 0,
      pendingShiftAssignment: 0,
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
  const supFilter = supervisorEmployeeId ? ` AND supervisor_id = ?` : "";
  const supDepFilter = supervisorEmployeeId ? ` AND d.supervisor_id = ?` : "";
  const supParams = supervisorEmployeeId ? [supervisorEmployeeId] : [];

  const metrics = await db.prepare(`
  SELECT
    (SELECT COUNT(DISTINCT employee_id) as c FROM deployments WHERE site_id IN ${clause} AND status = 'active'${supFilter}) AS "assignedWorkforce",
    (SELECT COUNT(DISTINCT employee_id) as c FROM deployments WHERE site_id IN ${clause} AND status = 'active' AND pending_shift_assignment = 1${supFilter}) AS "pendingShiftAssignment",
    (SELECT COUNT(DISTINCT sh.employee_id) as c FROM shifts sh LEFT JOIN deployments d ON d.id = sh.deployment_id WHERE sh.site_id IN ${clause} AND sh.shift_date = ? AND sh.status != 'cancelled' AND sh.employee_id IS NOT NULL${supDepFilter}) AS "scheduledGuardsToday",
    (SELECT COUNT(DISTINCT a.employee_id) as c FROM attendance a WHERE a.site_id IN ${clause} AND substr(a.recorded_at, 1, 10) = ? AND a.type = 'check_in'${supervisorEmployeeId ? " AND a.employee_id IN (SELECT employee_id FROM deployments WHERE site_id IN " + clause + " AND status = 'active' AND supervisor_id = ?)" : ""}) AS "checkedInToday",
    (SELECT COUNT(DISTINCT a.employee_id) as c FROM attendance a WHERE a.site_id IN ${clause} AND substr(a.recorded_at, 1, 10) = ? AND a.type = 'check_out'${supervisorEmployeeId ? " AND a.employee_id IN (SELECT employee_id FROM deployments WHERE site_id IN " + clause + " AND status = 'active' AND supervisor_id = ?)" : ""}) AS "checkedOutToday",
    (SELECT COUNT(DISTINCT employee_id) as c FROM attendance WHERE site_id IN ${clause} AND substr(recorded_at, 1, 10) = ? AND type = 'check_in' AND late_minutes > 0) AS "lateEmployees",
    (SELECT COUNT(DISTINCT lr.employee_id) as c
         FROM leave_requests lr
         JOIN deployments d ON d.employee_id = lr.employee_id AND d.status = 'active'
         WHERE d.site_id IN ${clause} AND lr.status = 'approved' AND lr.start_date <= ? AND lr.end_date >= ?${supDepFilter}) AS "employeesOnLeave",
    (SELECT COUNT(*) as c FROM attendance a WHERE a.site_id IN ${clause} AND a.validation_status IN ('pending', 'needs_review', 'pending_verification')${supervisorEmployeeId ? " AND a.employee_id IN (SELECT employee_id FROM deployments WHERE site_id IN " + clause + " AND status = 'active' AND supervisor_id = ?)" : ""}) AS "pendingAttendanceVerification",
    (SELECT COUNT(*) as c FROM shifts WHERE site_id IN ${clause} AND shift_date >= ? AND uncovered = 1) AS "uncoveredShifts",
    (SELECT COUNT(DISTINCT lr.id) as c
         FROM leave_requests lr
         JOIN deployments d ON d.employee_id = lr.employee_id AND d.status = 'active'
         WHERE d.site_id IN ${clause} AND lr.status = 'pending'${supDepFilter}) AS "pendingLeaveRequests",
    (SELECT COUNT(*) as c FROM replacement_requests
         WHERE site_id IN ${clause} AND status IN ('open', 'submitted', 'under_review', 'candidate_identified', 'approved')) AS "pendingReplacementRequests",
    (SELECT COUNT(*) as c FROM patrol_checkpoints WHERE site_id IN ${clause}) AS "scheduledPatrols",
    (SELECT COUNT(DISTINCT pl.checkpoint_id) as c
         FROM patrol_logs pl
         JOIN patrol_checkpoints pc ON pc.id = pl.checkpoint_id
         WHERE pc.site_id IN ${clause} AND substr(pl.scanned_at, 1, 10) = ?) AS "completedPatrols",
    (SELECT COUNT(*) as c FROM client_inspection_requests WHERE site_id IN ${clause} AND status IN ('submitted', 'scheduled')) AS "pendingInspections",
    (SELECT COUNT(*) as c FROM site_inspections WHERE site_id IN ${clause} AND substr(COALESCE(inspection_date, created_at), 1, 10) = ?) AS "completedInspectionsToday",
    (SELECT COUNT(*) as c FROM incidents WHERE site_id IN ${clause} AND status NOT IN ('resolved', 'closed')) AS "openIncidents",
    (SELECT COUNT(*) as c FROM incidents WHERE site_id IN ${clause} AND status IN ('resolved', 'closed') AND substr(updated_at, 1, 10) = ?) AS "resolvedIncidentsToday",
    (SELECT COUNT(*) as c FROM incidents
         WHERE site_id IN ${clause} AND is_emergency = 1 AND status NOT IN ('resolved', 'closed') AND acknowledged_at IS NULL) AS "unacknowledgedEmergencies",
    (SELECT COUNT(*) as c FROM corrective_actions WHERE site_id IN ${clause} AND status NOT IN ('verified_closed', 'closed')) AS "pendingCorrectiveActions"
  `).get(
    ...params, ...supParams,
    ...params, ...supParams,
    ...params, targetDate, ...supParams,
    ...params, targetDate, ...(supervisorEmployeeId ? [...params, supervisorEmployeeId] : []),
    ...params, targetDate, ...(supervisorEmployeeId ? [...params, supervisorEmployeeId] : []),
    ...params, targetDate,
    ...params, targetDate, targetDate, ...supParams,
    ...params, ...(supervisorEmployeeId ? [...params, supervisorEmployeeId] : []),
    ...params, targetDate,
    ...params, ...supParams,
    ...params, ...params, ...params, targetDate,
    ...params, ...params, targetDate,
    ...params, ...params, targetDate,
    ...params, ...params,
  );

  if (!metrics) throw new Error("Metrics unavailable");

  const assignedWorkforce = Number(metrics.assignedWorkforce ?? 0);
  const pendingShiftAssignment = Number(metrics.pendingShiftAssignment ?? 0);
  const scheduledGuardsToday = Number(metrics.scheduledGuardsToday ?? 0);
  const checkedInToday = Number(metrics.checkedInToday ?? 0);
  const checkedOutToday = Number(metrics.checkedOutToday ?? 0);
  const lateEmployees = Number(metrics.lateEmployees ?? 0);
  const employeesOnLeave = Number(metrics.employeesOnLeave ?? 0);
  const pendingAttendanceVerification = Number(metrics.pendingAttendanceVerification ?? 0);
  const uncoveredShifts = Number(metrics.uncoveredShifts ?? 0);
  const pendingLeaveRequests = Number(metrics.pendingLeaveRequests ?? 0);
  const pendingReplacementRequests = Number(metrics.pendingReplacementRequests ?? 0);
  const scheduledPatrols = Number(metrics.scheduledPatrols ?? 0);
  const completedPatrols = Number(metrics.completedPatrols ?? 0);
  const pendingInspections = Number(metrics.pendingInspections ?? 0);
  const completedInspectionsToday = Number(metrics.completedInspectionsToday ?? 0);
  const openIncidents = Number(metrics.openIncidents ?? 0);
  const resolvedIncidentsToday = Number(metrics.resolvedIncidentsToday ?? 0);
  const unacknowledgedEmergencies = Number(metrics.unacknowledgedEmergencies ?? 0);
  const pendingCorrectiveActions = Number(metrics.pendingCorrectiveActions ?? 0);

  const onDutyGuards = Math.max(0, checkedInToday - checkedOutToday);
  const absentEmployees = Math.max(0, scheduledGuardsToday - checkedInToday - employeesOnLeave);
  const missedPatrols = Math.max(0, scheduledPatrols - completedPatrols);

  return {
    assignedSites: siteIds.length,
    assignedWorkforce,
    pendingShiftAssignment,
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
    if (ctx.authorizedSiteIds.includes(requestedSiteId)) {
      return [requestedSiteId];
    }
    return [];
  }
  return ctx.authorizedSiteIds;
}
