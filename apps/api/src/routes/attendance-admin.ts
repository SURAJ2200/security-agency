import { validateManualAttendance } from "../services/attendance-integrity.js";
import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAdmin, requirePermission, isOrgWideUser, assertBranchAccess } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";
import { dispatchNotifications, type NotifyInput } from "../services/notifications.js";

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

    const notificationsToSend: NotifyInput[] = [];
    const result = await db.transaction(async () => {
      const att = await db.prepare(`
        SELECT a.*, e.branch_id, e.user_id as employee_user_id, e.full_name as employee_name, s.name as site_name
        FROM attendance a
        JOIN employees e ON e.id = a.employee_id
        LEFT JOIN client_sites s ON s.id = a.site_id
        WHERE a.id = ? AND e.organization_id = ?
        FOR UPDATE OF a
      `).get(attId, user.organization_id) as any;

      if (!att) return { statusCode: 404 as const, error: "Attendance not found" };

      if (!(await assertBranchAccess(user, att.branch_id))) {
        return { statusCode: 403 as const, error: "Attendance outside authorized branch" };
      }

      if (!["pending", "needs_review", "pending_verification"]
          .includes(att.validation_status)) {
        return { statusCode: 409 as const, error: "Attendance already reviewed" };
      }

      if (decision === "approved" && att.type === "check_in" && !att.check_out_id) {
        const pairedCo = await db.prepare(`SELECT id FROM attendance WHERE check_in_id = ? AND type = 'check_out' LIMIT 1`).get(att.id);
        if (!pairedCo) {
          return { statusCode: 409 as const, error: "Cannot approve incomplete attendance: check-out is missing" };
        }
      }

      const date = String(att.duty_date || new Date(att.recorded_at)
        .toLocaleDateString("en-CA", {
          timeZone: "Asia/Kolkata"
        })).slice(0, 10);

      const period = await db.prepare(`
        SELECT status FROM attendance_periods
        WHERE period_month = ?
      `).get(date.slice(0, 7)) as any;

      if (period?.status === "finalized") {
        return { statusCode: 409 as const, error: "Attendance period is finalized" };
      }

      if (decision === "approved") {
        const eligible = await db.prepare(`
          SELECT d.id
          FROM deployments d
          JOIN contracts ct ON ct.id = d.contract_id
          WHERE d.employee_id = ?
            AND d.site_id = ?
            AND d.status = 'active'
            AND ct.status IN ('active', 'approved')
            AND d.start_date <= ?
            AND ct.start_date <= ?
            AND ct.end_date >= ?
          LIMIT 1
        `).get(att.employee_id, att.site_id, date, date, date);

        if (!eligible) {
          return { statusCode: 409 as const, error: "Attendance outside eligible contract or assignment dates" };
        }
      }

      const status = decision === "approved"
        ? "validated" : "rejected";
      const verifiedAt = nowIso();

      const updated = await db.prepare(`
        UPDATE attendance
        SET validation_status = ?,
            server_validated = ?,
            flagged = ?,
            verified_by = ?,
            verified_at = ?,
            verification_remarks = ?
        WHERE id = ?
          AND validation_status IN ('pending', 'needs_review', 'pending_verification')
      `).run(
        status,
        decision === "approved" ? 1 : 0,
        decision === "approved" ? 0 : 1,
        user.id,
        verifiedAt,
        remarks || (decision === "approved" ? "Approved by Admin" : ""),
        attId
      );

      if (updated.changes !== 1) {
        return { statusCode: 409 as const, error: "Attendance already reviewed" };
      }

      // Synchronize decision to paired check-in / check-out row
      const pairedId = att.check_in_id || att.check_out_id;
      if (pairedId) {
        await db.prepare(`
          UPDATE attendance
          SET validation_status = ?, server_validated = ?, flagged = ?,
              verified_by = ?, verified_at = ?, verification_remarks = ?
          WHERE id = ? AND validation_status IN ('pending', 'needs_review', 'pending_verification')
        `).run(
          status,
          decision === "approved" ? 1 : 0,
          decision === "approved" ? 0 : 1,
          user.id,
          verifiedAt,
          remarks || (decision === "approved" ? "Approved by Admin" : ""),
          pairedId,
        );
      }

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

      if (att.employee_user_id) {
        notificationsToSend.push({
          userId: att.employee_user_id,
          title: decision === "approved" ? "Attendance approved" : "Attendance rejected",
          body: `${att.site_name || "Site"} (${date}): Your attendance was ${decision}.${remarks ? ` Reason: ${remarks}` : ""}`,
          category: "attendance",
          meta: { attendanceId: attId, path: "/app/employee/attendance" },
          dedupeKey: `att_review:${attId}:${status}`,
        });
      }

      return { ok: true, validationStatus: status, verifiedAt };
    })();

    if ("error" in result) {
      return c.json({ error: result.error }, result.statusCode);
    }

    const notificationDelivery = await dispatchNotifications(notificationsToSend);
    return c.json({ ...result, notificationDelivery });
  }
);

attendanceAdminRoutes.post(
  "/records/bulk-review",
  requirePermission("attendance", "approve"),
  async (c) => {
    const user = c.get("user");
    const body = (await c.req.json().catch(() => ({}))) as {
      ids?: string[];
      decision?: "approved" | "rejected";
      remarks?: string;
    };
    const ids = Array.from(new Set((body.ids || []).map(String).filter(Boolean)));
    const decision = body.decision;
    const remarks = String(body.remarks || "").trim();
    if (!ids.length) return c.json({ error: "Select at least one attendance record" }, 400);
    if (!["approved", "rejected"].includes(decision || "")) return c.json({ error: "Invalid review decision" }, 400);
    if (decision === "rejected" && !remarks) return c.json({ error: "Rejection reason is required" }, 400);

    const status = decision === "approved" ? "validated" : "rejected";
    const verifiedAt = nowIso();
    const notificationsToSend: NotifyInput[] = [];
    const processed: string[] = [];
    const skipped: Array<{ id: string; reason: string }> = [];

    await db.transaction(async () => {
      for (const attId of ids) {
        const att = (await db
          .prepare(
            `SELECT a.*, e.branch_id, e.user_id as employee_user_id, s.name as site_name
             FROM attendance a
             JOIN employees e ON e.id = a.employee_id
             LEFT JOIN client_sites s ON s.id = a.site_id
             WHERE a.id = ? AND e.organization_id = ?
             FOR UPDATE OF a`,
          )
          .get(attId, user.organization_id)) as any;

        if (!att) {
          skipped.push({ id: attId, reason: "Not found" });
          continue;
        }
        if (!(await assertBranchAccess(user, att.branch_id))) {
          skipped.push({ id: attId, reason: "Outside branch scope" });
          continue;
        }
        if (!["pending", "needs_review", "pending_verification"].includes(att.validation_status)) {
          skipped.push({ id: attId, reason: "Already reviewed" });
          continue;
        }
        if (decision === "approved" && att.type === "check_in" && !att.check_out_id) {
          const pairedCo = await db.prepare(`SELECT id FROM attendance WHERE check_in_id = ? AND type = 'check_out' LIMIT 1`).get(att.id);
          if (!pairedCo) {
            skipped.push({ id: attId, reason: "Incomplete: check-out missing" });
            continue;
          }
        }
        const date = String(att.duty_date || new Date(att.recorded_at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })).slice(0, 10);
        const period = (await db.prepare(`SELECT status FROM attendance_periods WHERE period_month = ?`).get(date.slice(0, 7))) as any;
        if (period?.status === "finalized") {
          skipped.push({ id: attId, reason: "Period finalized" });
          continue;
        }

        const updated = await db
          .prepare(
            `UPDATE attendance
             SET validation_status = ?, server_validated = ?, flagged = ?,
                 verified_by = ?, verified_at = ?, verification_remarks = ?
             WHERE id = ? AND validation_status IN ('pending', 'needs_review', 'pending_verification')`,
          )
          .run(status, decision === "approved" ? 1 : 0, decision === "approved" ? 0 : 1, user.id, verifiedAt, remarks || "Bulk approved by Admin", attId);

        if (updated.changes === 1) {
          const pairedId = att.check_in_id || att.check_out_id;
          if (pairedId) {
            await db
              .prepare(
                `UPDATE attendance
                 SET validation_status = ?, server_validated = ?, flagged = ?,
                     verified_by = ?, verified_at = ?, verification_remarks = ?
                 WHERE id = ? AND validation_status IN ('pending', 'needs_review', 'pending_verification')`,
              )
              .run(status, decision === "approved" ? 1 : 0, decision === "approved" ? 0 : 1, user.id, verifiedAt, remarks || "Bulk approved by Admin", pairedId);
          }
          processed.push(attId);
          if (att.employee_user_id) {
            notificationsToSend.push({
              userId: att.employee_user_id,
              title: decision === "approved" ? "Attendance approved" : "Attendance rejected",
              body: `${att.site_name || "Site"} (${date}): Your attendance was ${decision}.${remarks ? ` Reason: ${remarks}` : ""}`,
              category: "attendance",
              meta: { attendanceId: attId, path: "/app/employee/attendance" },
              dedupeKey: `att_review:${attId}:${status}`,
            });
          }
        }
      }
    })();

    const notificationDelivery = await dispatchNotifications(notificationsToSend);
    return c.json({ ok: true, processed, skipped, notificationDelivery });
  },
);

attendanceAdminRoutes.get("/consolidated", requirePermission("attendance", "view"), async (c) => {
  const user = c.get("user");
  const tab = c.req.query("tab") || "today";
  const date = c.req.query("date");
  const from = c.req.query("from");
  const to = c.req.query("to");
  const clientId = c.req.query("clientId");
  const siteId = c.req.query("siteId");
  const supervisorId = c.req.query("supervisorId");
  const employeeId = c.req.query("employeeId");
  const shiftId = c.req.query("shiftId");
  const status = c.req.query("status");
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

  const orgWide = await isOrgWideUser(user);
  let sql = `
    SELECT a.id, a.employee_id, a.site_id, a.shift_id, a.deployment_id,
           COALESCE(a.client_id, s.client_id) as client_id,
           COALESCE(a.supervisor_id, sh.supervisor_id, d.supervisor_id) as supervisor_id,
           a.type, a.recorded_at, COALESCE(a.duty_date, substr(a.recorded_at, 1, 10)) as duty_date,
           COALESCE(a.scheduled_start_time, sh.start_time) as scheduled_start_time,
           COALESCE(a.scheduled_end_time, sh.end_time) as scheduled_end_time,
           a.scheduled_work_minutes, a.actual_work_minutes, a.short_minutes, a.potential_overtime_minutes,
           a.overtime_minutes, a.late_minutes,
           a.latitude, a.longitude, a.accuracy_meters, a.qr_verified,
           a.source, a.validation_status, a.flagged, a.flag_reason,
           a.verified_by, a.verified_at, a.verification_remarks,
           a.check_in_id, a.check_out_id,
           e.employee_code, e.full_name, e.designation, e.photo_url,
           s.name as site_name, cl.name as client_name,
           sup.full_name as supervisor_name,
           sh.name as shift_name,
           verifier.full_name as verified_by_name,
           ci.recorded_at as paired_check_in_at, ci.latitude as check_in_lat, ci.longitude as check_in_lng, ci.accuracy_meters as check_in_accuracy,
           co.recorded_at as paired_check_out_at, co.latitude as check_out_lat, co.longitude as check_out_lng, co.accuracy_meters as check_out_accuracy
    FROM attendance a
    JOIN employees e ON e.id = a.employee_id
    JOIN client_sites s ON s.id = a.site_id
    JOIN clients cl ON cl.id = s.client_id
    LEFT JOIN shifts sh ON sh.id = a.shift_id
    LEFT JOIN deployments d ON d.id = a.deployment_id
    LEFT JOIN employees sup ON sup.id = COALESCE(a.supervisor_id, sh.supervisor_id, d.supervisor_id)
    LEFT JOIN users verifier ON verifier.id = a.verified_by
    LEFT JOIN attendance ci ON ci.id = a.check_in_id
    LEFT JOIN attendance co ON co.id = a.check_out_id
    WHERE e.organization_id = ?
      AND (a.type = 'check_out' OR (a.type = 'check_in' AND a.check_out_id IS NULL))
  `;
  const params: unknown[] = [user.organization_id];
  if (!orgWide) {
    sql += ` AND e.branch_id = ?`;
    params.push(user.branch_id ?? null);
  }
  if (tab === "today") {
    sql += ` AND COALESCE(a.duty_date, substr(a.recorded_at, 1, 10)) = ?`;
    params.push(date || today);
  } else if (date) {
    sql += ` AND COALESCE(a.duty_date, substr(a.recorded_at, 1, 10)) = ?`;
    params.push(date);
  }
  if (from) {
    sql += ` AND COALESCE(a.duty_date, substr(a.recorded_at, 1, 10)) >= ?`;
    params.push(from);
  }
  if (to) {
    sql += ` AND COALESCE(a.duty_date, substr(a.recorded_at, 1, 10)) <= ?`;
    params.push(to);
  }
  if (tab === "pending") {
    sql += ` AND a.validation_status IN ('pending', 'needs_review', 'pending_verification')`;
  } else if (tab === "approved") {
    sql += ` AND a.validation_status = 'validated'`;
  } else if (tab === "rejected") {
    sql += ` AND a.validation_status = 'rejected'`;
  } else if (tab === "incomplete") {
    sql += ` AND a.type = 'check_in' AND a.check_out_id IS NULL`;
  }
  if (clientId) {
    sql += ` AND s.client_id = ?`;
    params.push(clientId);
  }
  if (siteId) {
    sql += ` AND a.site_id = ?`;
    params.push(siteId);
  }
  if (supervisorId) {
    sql += ` AND COALESCE(a.supervisor_id, sh.supervisor_id, d.supervisor_id) = ?`;
    params.push(supervisorId);
  }
  if (employeeId) {
    sql += ` AND a.employee_id = ?`;
    params.push(employeeId);
  }
  if (shiftId) {
    sql += ` AND a.shift_id = ?`;
    params.push(shiftId);
  }
  if (status && status !== "all") {
    sql += ` AND a.validation_status = ?`;
    params.push(status);
  }

  sql += ` ORDER BY a.recorded_at DESC LIMIT 300`;
  const rows = (await db.prepare(sql).all(...params)) as Array<Record<string, any>>;

  const sessions = rows.map((r) => {
    const isCheckOut = r.type === "check_out";
    return {
      ...r,
      check_in_id: isCheckOut ? r.check_in_id : r.id,
      check_in_at: isCheckOut ? r.paired_check_in_at : r.recorded_at,
      check_in_lat: isCheckOut ? r.check_in_lat : r.latitude,
      check_in_lng: isCheckOut ? r.check_in_lng : r.longitude,
      check_in_accuracy: isCheckOut ? r.check_in_accuracy : r.accuracy_meters,
      check_out_id: isCheckOut ? r.id : null,
      check_out_at: isCheckOut ? r.recorded_at : null,
      check_out_lat: isCheckOut ? r.latitude : null,
      check_out_lng: isCheckOut ? r.longitude : null,
      check_out_accuracy: isCheckOut ? r.accuracy_meters : null,
      is_incomplete: !isCheckOut && !r.check_out_id,
    };
  });

  return c.json({ sessions, today });
});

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
