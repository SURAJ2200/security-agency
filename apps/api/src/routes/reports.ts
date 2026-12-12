import { Hono } from "hono";
import { db } from "../db/index.js";
import { requireAuth, requireRoles } from "../middleware/auth.js";

export const reportRoutes = new Hono();

reportRoutes.get(
  "/kpis",
  requireAuth,
  requireRoles(
    "super_admin",
    "operations_manager",
    "finance_manager",
    "hr_manager",
    "branch_admin",
    "client_org_admin",
  ),
  async (c) => {
    const attendanceTrend = await db
      .prepare(
        `SELECT substr(recorded_at, 1, 10) as day, COUNT(*) as checkins
         FROM attendance
         WHERE type = 'check_in' AND validation_status = 'validated'
           AND recorded_at >= date('now', '-14 days')
         GROUP BY substr(recorded_at, 1, 10)
         ORDER BY day`,
      )
      .all();

    const incidentPerf = await db
      .prepare(
        `SELECT status, COUNT(*) as c FROM incidents GROUP BY status`,
      )
      .all();

    const leaveUtil = await db
      .prepare(
        `SELECT status, COUNT(*) as c FROM leave_requests GROUP BY status`,
      )
      .all();

    const revenue = await db
      .prepare(
        `SELECT substr(created_at,1,7) as month, SUM(amount + gst_amount) as total
         FROM invoices GROUP BY substr(created_at,1,7) ORDER BY month`,
      )
      .all();

    const coverage = await db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM shifts WHERE shift_date = date('now') AND uncovered = 0) as covered,
           (SELECT COUNT(*) FROM shifts WHERE shift_date = date('now')) as total`,
      )
      .get();

    return c.json({
      definitions: {
        attendanceTrend: "Validated check-ins per day over last 14 days",
        coverage: "Scheduled shifts today that are not flagged uncovered",
        leaveUtil: "Leave requests grouped by workflow status",
        incidentPerf: "Incidents grouped by lifecycle status",
        revenue: "Invoice totals including GST by month",
      },
      attendanceTrend,
      incidentPerf,
      leaveUtil,
      revenue,
      coverage,
    });
  },
);
