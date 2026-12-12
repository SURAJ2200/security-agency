import { validateManualAttendance } from "../services/attendance-integrity.js";
import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAdmin, requirePermission, isOrgWideUser, assertBranchAccess } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";

export const attendanceAdminRoutes = new Hono();

attendanceAdminRoutes.use("*", requireAdmin);

attendanceAdminRoutes.get("/live", requirePermission("attendance", "view"), async (c) => {
  const user = c.get("user");
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Kolkata"
  });

  const orgWide = await isOrgWideUser(user);
  const scope = orgWide
    ? "e.organization_id = ?"
    : "e.organization_id = ? AND e.branch_id = ?";
  const params = orgWide
    ? [user.organization_id]
    : [user.organization_id, user.branch_id ?? null];

  const result = await db.prepare(`
    SELECT
      (
        SELECT COUNT(*)
        FROM shifts sh
        JOIN employees e ON e.id = sh.employee_id
        WHERE sh.shift_date = ? AND ${scope}
      ) AS scheduled,
      (
        SELECT row_to_json(q)
        FROM (
          SELECT
            COUNT(DISTINCT CASE WHEN a.type = 'check_in'
              THEN a.employee_id END) AS checked_in,
            COUNT(CASE WHEN a.validation_status IN
              ('pending', 'needs_review', 'pending_verification')
              THEN 1 END) AS pending_verification,
            COUNT(CASE WHEN a.source = 'admin_manual'
              THEN 1 END) AS manual_entries
          FROM attendance a
          JOIN employees e ON e.id = a.employee_id
          WHERE ${scope}
            AND to_char(a.recorded_at::timestamptz
              AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') = ?
        ) q
      ) AS summary,
      (
        SELECT COALESCE(json_agg(q ORDER BY q.recorded_at DESC), '[]'::json)
        FROM (
          SELECT a.*, e.full_name, e.employee_code,
            s.name AS site_name,
            u.full_name AS verified_by_name
          FROM attendance a
          JOIN employees e ON e.id = a.employee_id
          JOIN client_sites s ON s.id = a.site_id
          LEFT JOIN users u ON u.id = a.verified_by
          WHERE ${scope}
          ORDER BY a.recorded_at DESC LIMIT 50
        ) q
      ) AS records
  `).get(today, ...params, ...params, today, ...params) as any;

  const scheduled = { c: result?.scheduled ?? 0 };
  const summary = result?.summary;
  const records = result?.records ?? [];

  return c.json({
    summary: {
      scheduled: Number(scheduled?.c || 0),
      checkedIn: Number(summary?.checked_in || 0),
      pendingVerification: Number(summary?.pending_verification || 0),
      manualEntries: Number(summary?.manual_entries || 0)
    },
    records
  });
});

attendanceAdminRoutes.post(
  "/records/:id/review",
  requirePermission("attendance", "approve"),
  async (c) => {
    const user = c.get("user");
    const attId = c.req.param("id");
    const body = await c.req.json().catch(() => ({})) as {
      decision?: string;
      remarks?: string;
    };

    const decision = body.decision;
    const remarks = String(body.remarks || "").trim();

    if (!["approved", "rejected"].includes(decision || "")) {
      return c.json({ error: "Invalid review decision" }, 400);
    }

    if (decision === "rejected" && !remarks) {
      return c.json({ error: "Rejection reason is required" }, 400);
    }

    const result = await db.transaction(async () => {
      const att = await db.prepare(`
        SELECT a.*, e.branch_id
        FROM attendance a
        JOIN employees e ON e.id = a.employee_id
        WHERE a.id = ? AND e.organization_id = ?
        FOR UPDATE OF a
      `).get(attId, user.organization_id) as any;

      if (!att) return { error: "Attendance not found" };

      if (!(await assertBranchAccess(user, att.branch_id))) {
        return { error: "Attendance outside authorized branch" };
      }

      if (!["pending", "needs_review", "pending_verification"]
          .includes(att.validation_status)) {
        return { error: "Attendance already reviewed" };
      }

      const date = new Date(att.recorded_at)
        .toLocaleDateString("en-CA", {
          timeZone: "Asia/Kolkata"
        });

      const period = await db.prepare(`
        SELECT status FROM attendance_periods
        WHERE period_month = ?
      `).get(date.slice(0, 7)) as any;

      if (period?.status === "finalized") {
        return { error: "Attendance period is finalized" };
      }

      if (decision === "approved") {
        const eligible = await db.prepare(`
          SELECT d.id
          FROM deployments d
          JOIN contracts ct ON ct.id = d.contract_id
          WHERE d.employee_id = ?
            AND d.site_id = ?
            AND d.status = 'active'
            AND ct.status = 'active'
            AND d.start_date <= ?
            AND ct.start_date <= ?
            AND ct.end_date >= ?
          LIMIT 1
        `).get(att.employee_id, att.site_id, date, date, date);

        if (!eligible) {
          return { error: "Attendance outside eligible contract or assignment dates" };
        }
      }

      const status = decision === "approved"
        ? "validated" : "rejected";

      await db.prepare(`
        UPDATE attendance
        SET validation_status = ?,
            server_validated = ?,
            flagged = ?,
            verified_by = ?,
            verified_at = ?,
            verification_remarks = ?
        WHERE id = ?
      `).run(
        status,
        decision === "approved" ? 1 : 0,
        decision === "approved" ? 0 : 1,
        user.id,
        nowIso(),
        remarks,
        attId
      );

      await auditExtended({
        actorUserId: user.id,
        organizationId: user.organization_id,
        action: "admin_attendance_" + decision,
        entityType: "attendance",
        entityId: attId,
        previousValue: {
          validation_status: att.validation_status
        },
        newValue: { validation_status: status },
        reason: remarks
      });

      return { ok: true, validationStatus: status };
    })();

    if ("error" in result) {
      return c.json(result, 409);
    }

    return c.json(result);
  }
);

attendanceAdminRoutes.get("/daily", requirePermission("attendance", "view"), async (c) => {
  const date = c.req.query("date") || new Date().toISOString().slice(0, 10);
  const records = await db
    .prepare(
      `SELECT a.*, e.full_name, e.employee_code, s.name as site_name
       FROM attendance a
       JOIN employees e ON e.id = a.employee_id
       JOIN client_sites s ON s.id = a.site_id
       WHERE substr(a.recorded_at, 1, 10) = ?
       ORDER BY a.recorded_at DESC`,
    )
    .all(date);
  return c.json({ date, records });
});

attendanceAdminRoutes.post("/manual", requirePermission("attendance", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    employeeId: string;
    siteId: string;
    type: "check_in" | "check_out";
    date: string;
    time: string;
    reason: string;
  };
  if (!body.employeeId || !body.siteId || !body.type || !body.date || !body.time || !body.reason?.trim()) {
    return c.json({ error: "employeeId, siteId, type, date, time, and reason are required" }, 400);
  }

  const periodMonth = body.date.slice(0, 7);
  const finalized = await db
    .prepare(`SELECT status FROM attendance_periods WHERE period_month = ?`)
    .get(periodMonth) as { status: string } | undefined;
  if (finalized?.status === "finalized") {
    return c.json({ error: `Attendance period ${periodMonth} is finalized and locked.` }, 409);
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.time)) {
    return c.json({ error: "Invalid date or time" }, 400);
  }

  const timestamp = new Date(`${body.date}T${body.time}:00+05:30`);

  if (!Number.isFinite(timestamp.getTime()) ||
      timestamp.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) !== body.date) {
    return c.json({ error: "Invalid attendance date" }, 400);
  }

  const recordedAt = timestamp.toISOString();
  const attId = id("att_");

  const result = await db.transaction(async () => {
    const employee = await db.prepare(`
      SELECT branch_id FROM employees
      WHERE id = ? AND organization_id = ?
    `).get(body.employeeId, user.organization_id) as any;

    if (!employee || !(await assertBranchAccess(user, employee.branch_id))) {
      return { error: "Employee outside authorized scope" };
    }

    const validation = await validateManualAttendance(
      body.employeeId, body.siteId, body.type,
      recordedAt, user.organization_id
    );

    if (validation.error) return { error: validation.error };

  await db.prepare(
    `INSERT INTO attendance (
       id, employee_id, site_id, type, recorded_at, server_validated, validation_status,
       qr_verified, source, manual_reason, entered_by, check_in_id
     ) VALUES (?, ?, ?, ?, ?, 1, 'validated', 0, 'admin_manual', ?, ?, ?)`,
  ).run(attId, body.employeeId, body.siteId, body.type, recordedAt, body.reason.trim(), user.id, validation.checkInId ?? null);

  await auditExtended({
    actorUserId: user.id,
    action: "manual_attendance_recorded",
    entityType: "attendance",
    entityId: attId,
    organizationId: user.organization_id,
    reason: body.reason.trim(),
    newValue: { source: "admin_manual", employeeId: body.employeeId, siteId: body.siteId, type: body.type },
  });
    return { ok: true };
  })();

  if ("error" in result) return c.json(result, 409);

  return c.json({ id: attId, source: "admin_manual" }, 201);
});

attendanceAdminRoutes.get("/monthly", requirePermission("attendance", "view"), async (c) => {
  const user = c.get("user");
  const month = c.req.query("month") || new Date().toISOString().slice(0, 7);
  const rows = await db
    .prepare(
      `SELECT e.branch_id, e.id as employee_id, e.employee_code, e.full_name, e.designation,
         COUNT(DISTINCT CASE WHEN a.type = 'check_in' THEN substr(a.recorded_at, 1, 10) END) as present_days,
         COALESCE(SUM(a.overtime_minutes), 0) as overtime_minutes
       FROM employees e
       LEFT JOIN attendance a ON a.employee_id = e.id AND substr(a.recorded_at, 1, 7) = ?
       WHERE e.status = 'active' AND e.organization_id = ?
       GROUP BY e.id
       ORDER BY e.full_name`,
    )
    .all(month, user.organization_id);
  const scopedRows = [];
  for (const row of rows as any[]) {
    if (await assertBranchAccess(user, row.branch_id)) {
      scopedRows.push(row);
    }
  }
  return c.json({ month, summary: scopedRows });
});

// Corrections
attendanceAdminRoutes.get("/corrections", requirePermission("attendance", "view"), async (c) => {
  const rows = await db
    .prepare(
      `SELECT ac.*, e.full_name, e.employee_code
       FROM attendance_corrections ac
       JOIN employees e ON e.id = ac.employee_id
       ORDER BY COALESCE(ac.created_at, ac.requested_at) DESC`,
    )
    .all();
  return c.json({ corrections: rows });
});

attendanceAdminRoutes.post("/corrections", requirePermission("attendance", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    employeeId: string;
    shiftDate: string;
    originalStatus?: string;
    proposedStatus: string;
    reason: string;
  };
  if (!body.employeeId || !body.shiftDate || !body.proposedStatus || !body.reason) {
    return c.json({ error: "employeeId, shiftDate, proposedStatus, and reason are required" }, 400);
  }
  const cId = id("ac_");
  await db.prepare(
    `INSERT INTO attendance_corrections (id, employee_id, shift_date, original_status, proposed_status, reason, status)
     VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
  ).run(cId, body.employeeId, body.shiftDate, body.originalStatus ?? "absent", body.proposedStatus, body.reason);
  return c.json({ id: cId }, 201);
});

attendanceAdminRoutes.post("/corrections/:id/review", requirePermission("attendance", "approve"), async (c) => {
  const user = c.get("user");
  const cId = c.req.param("id");
  const { status } = await c.req.json().catch(() => ({}));

  if (!["approved", "rejected"].includes(status)) {
    return c.json({ error: "Invalid review status" }, 400);
  }

  const result = await db.transaction(async () => {
    const corr = await db.prepare(`
      SELECT ac.*, e.branch_id, a.recorded_at
      FROM attendance_corrections ac
      JOIN employees e ON e.id = ac.employee_id
      LEFT JOIN attendance a ON a.id = ac.attendance_id
      WHERE ac.id = ? AND e.organization_id = ?
      FOR UPDATE OF ac
    `).get(cId, user.organization_id) as any;

    if (!corr || !(await assertBranchAccess(user, corr.branch_id))) {
      return { error: "Correction outside authorized scope" };
    }

    if (corr.status !== "pending") {
      return { error: "Correction already reviewed" };
    }

    const date = corr.shift_date || (
      corr.recorded_at
        ? new Date(corr.recorded_at).toLocaleDateString("en-CA", {
            timeZone: "Asia/Kolkata"
          })
        : null
    );

    if (!date) return { error: "Correction has no identifiable attendance date" };

    const period = await db.prepare(`
      SELECT status FROM attendance_periods WHERE period_month = ?
    `).get(date.slice(0, 7)) as any;

    if (period?.status === "finalized") {
      return { error: "Attendance period is finalized" };
    }

    const updated = await db.prepare(`
      UPDATE attendance_corrections
      SET status = ?, reviewer_id = ?, reviewed_at = ?
      WHERE id = ? AND status = 'pending'
    `).run(status, user.id, nowIso(), cId);

    if (updated.changes !== 1) {
      return { error: "Correction already reviewed" };
    }

    await auditExtended({
      actorUserId: user.id,
      organizationId: user.organization_id,
      action: `attendance_correction_${status}`,
      entityType: "attendance_correction",
      entityId: cId
    });

    return { ok: true };
  })();

  if ("error" in result) return c.json(result, 409);
  return c.json(result);
});

// Overtime
attendanceAdminRoutes.get("/overtime", requirePermission("attendance", "view"), async (c) => {
  const rows = await db
    .prepare(
      `SELECT o.*, e.full_name, e.employee_code, s.name as site_name
       FROM overtime_requests o
       JOIN employees e ON e.id = o.employee_id
       LEFT JOIN client_sites s ON s.id = o.site_id
       ORDER BY o.created_at DESC`,
    )
    .all();
  return c.json({ overtime: rows });
});

attendanceAdminRoutes.post("/overtime", requirePermission("attendance", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    employeeId: string;
    siteId?: string;
    shiftDate: string;
    requestedHours: number;
    reason?: string;
  };
  if (!body.employeeId || !body.shiftDate || !body.requestedHours) {
    return c.json({ error: "employeeId, shiftDate, and requestedHours are required" }, 400);
  }
  const otId = id("ot_");
  await db.prepare(
    `INSERT INTO overtime_requests (id, employee_id, site_id, shift_date, requested_hours, reason, status)
     VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
  ).run(otId, body.employeeId, body.siteId ?? null, body.shiftDate, body.requestedHours, body.reason ?? null);
  return c.json({ id: otId }, 201);
});

attendanceAdminRoutes.post("/overtime/:id/review", requirePermission("attendance", "approve"), async (c) => {
  const user = c.get("user");
  const { status, approvedHours } = (await c.req.json().catch(() => ({}))) as {
    status: "approved" | "rejected";
    approvedHours?: number;
  };
  const row = await db.prepare(`SELECT requested_hours FROM overtime_requests WHERE id = ?`).get(c.req.param("id")) as
    | { requested_hours: number }
    | undefined;
  if (!row) return c.json({ error: "Overtime request not found" }, 404);
  await db.prepare(`UPDATE overtime_requests SET status = ?, approved_hours = ?, approved_by = ? WHERE id = ?`).run(
    status,
    status === "approved" ? (approvedHours ?? row.requested_hours) : 0,
    user.id,
    c.req.param("id"),
  );
  return c.json({ ok: true });
});

// Period Finalization
attendanceAdminRoutes.get("/periods", requirePermission("attendance", "view"), async (c) => {
  const periods = await db
    .prepare(
      `SELECT ap.*, u.full_name as finalized_by_name
       FROM attendance_periods ap
       LEFT JOIN users u ON u.id = ap.finalized_by
       ORDER BY ap.period_month DESC`,
    )
    .all();
  return c.json({ periods });
});

attendanceAdminRoutes.post("/periods/finalize", requirePermission("attendance", "finalize"), async (c) => {
  const user = c.get("user");
  const { periodMonth } = (await c.req.json().catch(() => ({}))) as { periodMonth?: string };
  if (!periodMonth) return c.json({ error: "periodMonth (YYYY-MM) is required" }, 400);

  await db.prepare(
    `INSERT INTO attendance_periods (id, period_month, branch_id, status, finalized_by, finalized_at)
     VALUES (?, ?, ?, 'finalized', ?, ?)
     ON CONFLICT(period_month) DO UPDATE SET status = 'finalized', finalized_by = excluded.finalized_by, finalized_at = excluded.finalized_at`,
  ).run(id("ap_"), periodMonth, user.branch_id ?? null, user.id, nowIso());

  await auditExtended({
    actorUserId: user.id,
    action: "attendance_period_finalized",
    entityType: "attendance_period",
    entityId: periodMonth,
    organizationId: user.organization_id,
  });
  return c.json({ ok: true, periodMonth, status: "finalized" });
});

attendanceAdminRoutes.post("/periods/reopen", requirePermission("attendance", "reopen"), async (c) => {
  const user = c.get("user");
  const { periodMonth, reason } = (await c.req.json().catch(() => ({}))) as {
    periodMonth?: string;
    reason?: string;
  };
  if (!periodMonth || !reason?.trim()) {
    return c.json({ error: "periodMonth and reason are required" }, 400);
  }
  await db.prepare(`UPDATE attendance_periods SET status = 'reopened', reopen_reason = ? WHERE period_month = ?`).run(
    reason.trim(),
    periodMonth,
  );
  await auditExtended({
    actorUserId: user.id,
    action: "attendance_period_reopened",
    entityType: "attendance_period",
    entityId: periodMonth,
    organizationId: user.organization_id,
    reason: reason.trim(),
  });
  return c.json({ ok: true, periodMonth, status: "reopened" });
});
