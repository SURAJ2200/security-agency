import { Hono } from "hono";
import { attendanceCheckSchema } from "@sentricore/shared";
import { db, id } from "../db/index.js";
import { attendanceActionSchema, performAttendanceCheck } from "./employee-self-service.js";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import {
  enqueueTimesheetRecalculation,
  isAttendancePeriodFinalizedForScope,
} from "../services/attendance-timesheet-engine.js";
import { resolveDataScope } from "../services/data-isolation.js";
import { notifyRole } from "../services/notifications.js";
import { attendanceAdminRoutes } from "./attendance-admin.js";

export const attendanceRoutes = new Hono();
attendanceRoutes.route("/admin", attendanceAdminRoutes);

attendanceRoutes.post("/check", requireAuth, async (c) => {
  const user = c.get("user");

  if (!user.employee_id || !user.organization_id) {
    return c.json({ error: "Employee account required" }, 403);
  }

  const body = await c.req.json().catch(() => ({}));
  const parsed = attendanceCheckSchema.safeParse(body);

  if (!parsed.success) {
    return c.json({ error: parsed.error.flatten() }, 400);
  }

  const action = attendanceActionSchema.safeParse(parsed.data);

  if (!action.success) {
    return c.json({ error: action.error.flatten() }, 400);
  }

  const employee = await db.prepare(`
    SELECT id FROM employees
    WHERE id = ? AND user_id = ?
      AND organization_id = ? AND status = 'active'
  `).get(user.employee_id, user.id, user.organization_id);

  if (!employee) {
    return c.json({ error: "Active employee account required" }, 403);
  }

  const result = await db.transaction(async () =>
    performAttendanceCheck(
      user.id,
      user.employee_id!,
      parsed.data.type,
      action.data
    )
  )();

  if (result.status !== 201) {
    return c.json(result.body, result.status);
  }

  return c.json({
    ...result.body,
    unverifiedUntilServerOk: false
  }, 200);
});

attendanceRoutes.get("/mine", requireAuth, async (c) => {
  const user = c.get("user");
  if (!user.employee_id) return c.json({ error: "Forbidden" }, 403);
  const rows = await db
    .prepare(
      `SELECT a.*, s.name as site_name FROM attendance a
       JOIN client_sites s ON s.id = a.site_id
       WHERE a.employee_id = ? ORDER BY a.recorded_at DESC LIMIT 60`,
    )
    .all(user.employee_id);
  return c.json({ attendance: rows });
});

attendanceRoutes.post(
  "/corrections",
  requireAuth,
  async (c) => {
    const user = c.get("user");
    if (!user.employee_id) return c.json({ error: "Forbidden" }, 403);
    const body = await c.req.json().catch(() => ({}));

    if (typeof body.reason !== "string" || !body.reason.trim()) {
      return c.json({ error: "Correction reason required" }, 400);
    }

    if (body.attendanceId) {
      const owned = await db.prepare(`
        SELECT id FROM attendance
        WHERE id = ? AND employee_id = ?
      `).get(body.attendanceId, user.employee_id);

      if (!owned) return c.json({ error: "Attendance not found" }, 404);
    }

    const correctionId = id("ac_");
    await db.prepare(
      `INSERT INTO attendance_corrections (id, attendance_id, employee_id, reason, status)
       VALUES (?, ?, ?, ?, 'pending')`,
    ).run(correctionId, body.attendanceId || null, user.employee_id, body.reason);
    await notifyRole("field_supervisor", {
      title: "Attendance correction requested",
      body: user.full_name,
      category: "attendance_correction",
      meta: { correctionId },
    }, c.get("user").organization_id);
    return c.json({ id: correctionId }, 201);
  },
);

attendanceRoutes.post(
  "/corrections/:id/review",
  requireAuth,
  requireRoles("field_supervisor", "operations_manager", "hr_manager", "super_admin"),
  async (c) => {
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));

    if (!["approved", "rejected"].includes(body.status)) {
      return c.json({ error: "Invalid review status" }, 400);
    }

    const result = await db.transaction(async () => {
      const corr = await db.prepare(`
        SELECT ac.*, e.reporting_manager_id, e.branch_id, e.data_scope, a.recorded_at
        FROM attendance_corrections ac
        JOIN employees e ON e.id = ac.employee_id
        LEFT JOIN attendance a ON a.id = ac.attendance_id
        WHERE ac.id = ? AND e.organization_id = ?
        FOR UPDATE OF ac
      `).get(c.req.param("id"), user.organization_id) as any;

      if (!corr) return false;

      if (user.role === "field_supervisor" &&
          corr.reporting_manager_id !== user.id) return false;

      if (user.branch_id && user.role !== "super_admin" &&
          corr.branch_id !== user.branch_id) return false;

      const date = corr.shift_date || (
        corr.recorded_at
          ? new Date(corr.recorded_at).toLocaleDateString("en-CA", {
              timeZone: "Asia/Kolkata"
            })
          : null
      );

      if (!date) return false;
      const empScope = resolveDataScope(corr.data_scope);

      const periodLock = await isAttendancePeriodFinalizedForScope({
        organizationId: user.organization_id!,
        branchId: corr.branch_id ?? null,
        dataScope: empScope,
        periodMonth: String(date).slice(0, 7),
      });

      if (periodLock.finalized) return false;

      const updated = await db.prepare(`
        UPDATE attendance_corrections
        SET status = ?, reviewed_by = ?, reviewer_id = ?, reviewed_at = ?
        WHERE id = ? AND status = 'pending'
      `).run(body.status, user.id, user.id,
             new Date().toISOString(), c.req.param("id"));

      if (updated.changes === 1) {
        await enqueueTimesheetRecalculation({
          organizationId: user.organization_id!,
          branchId: corr.branch_id ?? null,
          dataScope: empScope,
          employeeId: corr.employee_id,
          shiftId: corr.shift_id ?? null,
          dutyDate: String(date).slice(0, 10),
          sourceEvent: `correction_${body.status}`,
          sourceEntityId: c.req.param("id"),
        });
      }

      return updated.changes === 1;
    })();

    if (!result) {
      return c.json({ error: "Correction unavailable, reviewed or locked" }, 409);
    }

    return c.json({ ok: true, status: body.status });
  },
);

attendanceRoutes.get(
  "/missed",
  requireAuth,
  requireRoles("field_supervisor", "operations_manager", "super_admin"),
  async (c) => {
    const user = c.get("user");
    const today = new Date().toLocaleDateString("en-CA", {
      timeZone: "Asia/Kolkata"
    });
    const missed = await db
      .prepare(
        `SELECT sh.*, e.full_name, e.id as employee_id, s.name as site_name
         FROM shifts sh
         JOIN employees e ON e.id = sh.employee_id
         JOIN client_sites s ON s.id = sh.site_id
         WHERE sh.shift_date = ? AND sh.status = 'scheduled'
         AND e.organization_id = ?
         AND (? IS NULL OR e.branch_id = ?)
         AND (? <> 'field_supervisor' OR e.reporting_manager_id = ?)
         AND NOT EXISTS (
           SELECT 1 FROM attendance a
           WHERE a.employee_id = sh.employee_id AND a.site_id = sh.site_id
             AND substr(a.recorded_at, 1, 10) = sh.shift_date AND a.type = 'check_in'
             AND a.validation_status = 'validated'
         )`,
      )
      .all(today, user.organization_id,
        user.role === "super_admin" ? null : user.branch_id,
        user.role === "super_admin" ? null : user.branch_id,
        user.role, user.id);
    return c.json({ missed });
  },
);
