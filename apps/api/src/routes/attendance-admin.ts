import { applyManualAttendanceEntry, isAttendancePeriodFinalizedForScope } from "../services/attendance-integrity.js";
import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAdmin, requirePermission, isOrgWideUser, assertBranchAccess } from "../middleware/auth.js";
import { aggregateMonthlyAttendance, enqueueTimesheetRecalculation, syncDailyTimesheetsForScope } from "../services/attendance-timesheet-engine.js";
import { auditExtended } from "../services/audit.js";
import { resolveDataScope } from "../services/data-isolation.js";
import { dispatchNotifications, type NotifyInput } from "../services/notifications.js";
import { finalizeAttendancePeriodForScope } from "../services/payroll-engine.js";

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
        SELECT a.*, e.branch_id, e.data_scope, e.user_id as employee_user_id, e.full_name as employee_name, s.name as site_name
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
      const empScope = resolveDataScope(att.data_scope);

      const periodLock = await isAttendancePeriodFinalizedForScope({
        organizationId: user.organization_id!,
        branchId: att.branch_id ?? null,
        dataScope: empScope,
        periodMonth: date.slice(0, 7),
      });

      if (periodLock.finalized) {
        return { statusCode: 409 as const, error: "Attendance period is finalized" };
      }

      if (decision === "approved") {
        const eligible = await db.prepare(`
          SELECT d.id
          FROM deployments d
          JOIN contracts ct ON ct.id = d.contract_id
          WHERE d.employee_id = ?
            AND d.site_id = ?
            AND COALESCE(d.data_scope, 'production') = ?
            AND ct.status IN ('active', 'approved', 'expired', 'completed')
            AND ct.approval_status = 'approved'
            AND d.start_date <= ?
            AND (d.end_date IS NULL OR d.end_date >= ?)
            AND ct.start_date <= ?
            AND ct.end_date >= ?
          LIMIT 1
        `).get(att.employee_id, att.site_id, empScope, date, date, date, date);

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

      await enqueueTimesheetRecalculation({
        organizationId: user.organization_id!,
        branchId: att.branch_id ?? null,
        dataScope: empScope,
        employeeId: att.employee_id,
        shiftId: att.shift_id ?? null,
        dutyDate: date,
        sourceEvent: `admin_review_${decision}`,
        sourceEntityId: attId,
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
    const scopeRes = await db.prepare(`SELECT e.data_scope, COALESCE(a.duty_date, substr(a.recorded_at, 1, 10)) as d FROM attendance a JOIN employees e ON e.id = a.employee_id WHERE a.id = ?`).get(attId) as { data_scope?: string; d?: string } | undefined;
    if (scopeRes?.d && user.organization_id) {
      await syncDailyTimesheetsForScope({
        organizationId: user.organization_id,
        dataScope: resolveDataScope(scopeRes.data_scope),
        fromDate: String(scopeRes.d).slice(0, 10),
        toDate: String(scopeRes.d).slice(0, 10),
      }).catch(() => {});
    }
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
            `SELECT a.*, e.branch_id, e.data_scope, e.user_id as employee_user_id, s.name as site_name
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
        const empScope = resolveDataScope(att.data_scope);
        const periodLock = await isAttendancePeriodFinalizedForScope({
          organizationId: user.organization_id!,
          branchId: att.branch_id ?? null,
          dataScope: empScope,
          periodMonth: date.slice(0, 7),
        });
        if (periodLock.finalized) {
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
          await enqueueTimesheetRecalculation({
            organizationId: user.organization_id!,
            branchId: att.branch_id ?? null,
            dataScope: empScope,
            employeeId: att.employee_id,
            shiftId: att.shift_id ?? null,
            dutyDate: date,
            sourceEvent: `admin_bulk_${decision}`,
            sourceEntityId: attId,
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
    shiftId?: string | null;
    dutyDate?: string | null;
    checkInId?: string | null;
    type: "check_in" | "check_out" | "both";
    date: string;
    time: string;
    checkOutDate?: string;
    checkOutTime?: string;
    reason: string;
    notes?: string;
  };
  if (!body.employeeId || !body.siteId || !body.type || !body.date || !body.time || !body.reason?.trim()) {
    return c.json({ error: "employeeId, siteId, type, date, time, and reason are required" }, 400);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.time)) {
    return c.json({ error: "Invalid date or time" }, 400);
  }
  const timestamp = new Date(`${body.date}T${body.time}:00+05:30`);
  if (!Number.isFinite(timestamp.getTime()) || timestamp.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) !== body.date) {
    return c.json({ error: "Invalid attendance date" }, 400);
  }
  const recordedAt = timestamp.toISOString();

  let checkOutIso: string | null = null;
  if (body.type === "both") {
    const coDate = body.checkOutDate || body.date;
    if (!body.checkOutTime || !/^\d{4}-\d{2}-\d{2}$/.test(coDate) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.checkOutTime)) {
      return c.json({ error: "Valid checkOutDate and checkOutTime are required when recording both punches" }, 400);
    }
    const coTs = new Date(`${coDate}T${body.checkOutTime}:00+05:30`);
    if (!Number.isFinite(coTs.getTime())) return c.json({ error: "Invalid check-out timestamp" }, 400);
    checkOutIso = coTs.toISOString();
  }

  const result = await db.transaction(async () => {
    const employee = (await db
      .prepare(`SELECT branch_id FROM employees WHERE id = ? AND organization_id = ?`)
      .get(body.employeeId, user.organization_id)) as { branch_id?: string | null } | undefined;

    if (!employee || !(await assertBranchAccess(user, employee.branch_id ?? null))) {
      return { ok: false as const, statusCode: 403 as const, error: "Employee outside authorized scope" };
    }

    return await applyManualAttendanceEntry({
      organizationId: user.organization_id!,
      actorUserId: user.id,
      requestedByUserId: user.id,
      employeeId: body.employeeId,
      siteId: body.siteId,
      type: body.type,
      recordedAt,
      checkOutAt: checkOutIso,
      shiftId: body.shiftId ?? null,
      dutyDate: body.dutyDate || body.date,
      checkInId: body.checkInId ?? null,
      branchId: employee.branch_id ?? null,
      source: "admin_manual",
      reason: body.reason.trim(),
      notes: body.notes?.trim() || body.reason.trim(),
    });
  })();

  if (!result.ok) {
    return c.json({ error: result.error }, result.statusCode);
  }

  await syncDailyTimesheetsForScope({
    organizationId: user.organization_id!,
    dataScope: result.dataScope,
    fromDate: result.dutyDate,
    toDate: result.dutyDate,
    employeeIds: [body.employeeId],
  }).catch(() => {});
  await aggregateMonthlyAttendance({
    organizationId: user.organization_id!,
    dataScope: result.dataScope,
    periodMonth: result.dutyDate.slice(0, 7),
  }).catch(() => {});

  return c.json(
    {
      id: result.attendanceId,
      checkInId: result.checkInId,
      checkOutId: result.checkOutId,
      dutyDate: result.dutyDate,
      actualWorkMinutes: result.actualWorkMinutes,
      shortMinutes: result.shortMinutes,
      potentialOvertimeMinutes: result.potentialOvertimeMinutes,
      source: "admin_manual",
    },
    201,
  );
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
  const user = c.get("user");
  const scopeParam = c.req.query("scope");
  const orgWide = await isOrgWideUser(user);
  let sql = `
    SELECT ac.*, e.full_name, e.employee_code, e.data_scope, e.branch_id,
           sh.name as shift_name, sh.start_time, sh.end_time
    FROM attendance_corrections ac
    JOIN employees e ON e.id = ac.employee_id
    LEFT JOIN shifts sh ON sh.id = ac.shift_id
    WHERE e.organization_id = ?
  `;
  const params: unknown[] = [user.organization_id];
  if (!orgWide) {
    sql += ` AND e.branch_id = ?`;
    params.push(user.branch_id ?? null);
  }
  if (scopeParam) {
    sql += ` AND e.data_scope = ?`;
    params.push(resolveDataScope(scopeParam));
  }
  sql += ` ORDER BY COALESCE(ac.created_at, ac.requested_at) DESC LIMIT 200`;
  const rows = await db.prepare(sql).all(...params);
  return c.json({ corrections: rows });
});

attendanceAdminRoutes.post("/corrections", requirePermission("attendance", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    employeeId: string;
    shiftDate: string;
    shiftId?: string | null;
    attendanceId?: string | null;
    originalStatus?: string;
    proposedStatus: string;
    proposedCheckInAt?: string | null;
    proposedCheckOutAt?: string | null;
    evidenceNotes?: string | null;
    reason: string;
  };
  if (!body.employeeId || !body.shiftDate || !body.proposedStatus || !body.reason) {
    return c.json({ error: "employeeId, shiftDate, proposedStatus, and reason are required" }, 400);
  }
  const emp = (await db
    .prepare(`SELECT id, branch_id FROM employees WHERE id = ? AND organization_id = ?`)
    .get(body.employeeId, user.organization_id)) as { id: string; branch_id?: string | null } | undefined;
  if (!emp || !(await assertBranchAccess(user, emp.branch_id ?? null))) {
    return c.json({ error: "Employee outside authorized scope" }, 403);
  }
  const cId = id("ac_");
  await db.prepare(
    `INSERT INTO attendance_corrections (
       id, attendance_id, employee_id, shift_id, shift_date, original_status, proposed_status,
       proposed_check_in_at, proposed_check_out_at, evidence_notes, reason, status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
  ).run(
    cId,
    body.attendanceId ?? null,
    body.employeeId,
    body.shiftId ?? null,
    body.shiftDate,
    body.originalStatus ?? "absent",
    body.proposedStatus,
    body.proposedCheckInAt ?? null,
    body.proposedCheckOutAt ?? null,
    body.evidenceNotes ?? null,
    body.reason,
  );
  return c.json({ id: cId }, 201);
});

attendanceAdminRoutes.post("/corrections/:id/review", requirePermission("attendance", "approve"), async (c) => {
  const user = c.get("user");
  const cId = c.req.param("id");
  const { status, proposedCheckInAt, proposedCheckOutAt, evidenceNotes } = (await c.req.json().catch(() => ({}))) as {
    status?: string;
    proposedCheckInAt?: string;
    proposedCheckOutAt?: string;
    evidenceNotes?: string;
  };

  if (!["approved", "rejected"].includes(status || "")) {
    return c.json({ error: "Invalid review status" }, 400);
  }

  const result = await db.transaction(async () => {
    const corr = await db.prepare(`
      SELECT ac.*, e.branch_id, e.data_scope, a.recorded_at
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
    const empScope = resolveDataScope(corr.data_scope);

    const periodLock = await isAttendancePeriodFinalizedForScope({
      organizationId: user.organization_id!,
      branchId: corr.branch_id ?? null,
      dataScope: empScope,
      periodMonth: date.slice(0, 7),
    });

    if (periodLock.finalized) {
      return { error: "Attendance period is finalized; submit a supplementary adjustment instead" };
    }

    const updated = await db.prepare(`
      UPDATE attendance_corrections
      SET status = ?,
          reviewer_id = ?,
          reviewed_at = ?,
          proposed_check_in_at = COALESCE(?, proposed_check_in_at),
          proposed_check_out_at = COALESCE(?, proposed_check_out_at),
          evidence_notes = COALESCE(?, evidence_notes)
      WHERE id = ? AND status = 'pending'
    `).run(status, user.id, nowIso(), proposedCheckInAt ?? null, proposedCheckOutAt ?? null, evidenceNotes ?? null, cId);

    if (updated.changes !== 1) {
      return { error: "Correction already reviewed" };
    }

    const resolvedProposedOut = proposedCheckOutAt || corr.proposed_check_out_at || null;
    if (status === "approved" && corr.attendance_id && (resolvedProposedOut || corr.proposed_status === "present")) {
      await db.prepare(
        `UPDATE attendance
         SET validation_status = CASE WHEN type = 'check_in' AND (check_out_id IS NOT NULL OR CAST(? AS INTEGER) = 1) THEN 'validated' ELSE validation_status END,
             verification_remarks = COALESCE(verification_remarks || '; ', '') || 'Approved via correction'
         WHERE id = ?`,
      ).run(resolvedProposedOut ? 1 : 0, corr.attendance_id);
    }

    await enqueueTimesheetRecalculation({
      organizationId: user.organization_id!,
      branchId: corr.branch_id ?? null,
      dataScope: empScope,
      employeeId: corr.employee_id,
      shiftId: corr.shift_id ?? null,
      dutyDate: String(date).slice(0, 10),
      sourceEvent: `correction_${status}`,
      sourceEntityId: cId,
    });

    await auditExtended({
      actorUserId: user.id,
      organizationId: user.organization_id,
      action: `attendance_correction_${status}`,
      entityType: "attendance_correction",
      entityId: cId,
      newValue: { status, proposedCheckInAt, proposedCheckOutAt, evidenceNotes },
    });

    return { ok: true };
  })();

    if ("error" in result) return c.json(result, 409);
    const corrRow = await db.prepare(`SELECT COALESCE(ac.shift_date, substr(a.recorded_at, 1, 10)) as d, e.data_scope FROM attendance_corrections ac JOIN employees e ON e.id = ac.employee_id LEFT JOIN attendance a ON a.id = ac.attendance_id WHERE ac.id = ?`).get(cId) as { d?: string; data_scope?: string } | undefined;
    if (corrRow?.d && user.organization_id) {
      await syncDailyTimesheetsForScope({
        organizationId: user.organization_id,
        dataScope: resolveDataScope(corrRow.data_scope),
        fromDate: String(corrRow.d).slice(0, 10),
        toDate: String(corrRow.d).slice(0, 10),
      }).catch(() => {});
    }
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
  const otId = c.req.param("id");
  const { status, approvedHours } = (await c.req.json().catch(() => ({}))) as {
    status: "approved" | "rejected";
    approvedHours?: number;
  };
  const row = await db.prepare(
    `SELECT o.employee_id, o.requested_hours, o.shift_date, e.data_scope, e.organization_id, e.branch_id
     FROM overtime_requests o JOIN employees e ON e.id = o.employee_id WHERE o.id = ?`,
  ).get(otId) as
    | { employee_id: string; requested_hours: number; shift_date: string; data_scope: string; organization_id: string; branch_id?: string | null }
    | undefined;
  if (!row) return c.json({ error: "Overtime request not found" }, 404);
  if (row.organization_id !== user.organization_id) return c.json({ error: "Forbidden" }, 403);
  await db.transaction(async () => {
    await db.prepare(`UPDATE overtime_requests SET status = ?, approved_hours = ?, approved_by = ? WHERE id = ?`).run(
      status,
      status === "approved" ? (approvedHours ?? row.requested_hours) : 0,
      user.id,
      otId,
    );
    if (row.shift_date) {
      await enqueueTimesheetRecalculation({
        organizationId: user.organization_id!,
        branchId: row.branch_id ?? null,
        dataScope: resolveDataScope(row.data_scope),
        employeeId: row.employee_id,
        dutyDate: String(row.shift_date).slice(0, 10),
        sourceEvent: `overtime_${status}`,
        sourceEntityId: otId,
      });
    }
  })();
  if (row.shift_date) {
    await syncDailyTimesheetsForScope({
      organizationId: user.organization_id!,
      dataScope: resolveDataScope(row.data_scope),
      fromDate: String(row.shift_date).slice(0, 10),
      toDate: String(row.shift_date).slice(0, 10),
      employeeIds: [row.employee_id],
    }).catch(() => {});
  }
  return c.json({ ok: true });
});

// Automatic Shift-Wise Daily Timesheets & Monthly Summaries
attendanceAdminRoutes.get("/timesheets", requirePermission("attendance", "view"), async (c) => {
  const user = c.get("user");
  const dataScope = resolveDataScope(c.req.query("scope"));
  const month = c.req.query("month") || new Date().toISOString().slice(0, 7);
  const date = c.req.query("date");
  const clientId = c.req.query("clientId");
  const siteId = c.req.query("siteId");
  const supervisorId = c.req.query("supervisorId");
  const employeeId = c.req.query("employeeId");
  const status = c.req.query("status");
  const payrollEligibleOnly = c.req.query("eligible") === "1";

  const orgWide = await isOrgWideUser(user);
  let sql = `
    SELECT dt.*,
           e.employee_code, e.full_name, e.designation,
           cl.name as client_name, s.name as site_name,
           sup.full_name as supervisor_name, sh.name as shift_name, sh.start_time, sh.end_time
    FROM daily_timesheets dt
    JOIN employees e ON e.id = dt.employee_id
    LEFT JOIN clients cl ON cl.id = dt.client_id
    LEFT JOIN client_sites s ON s.id = dt.site_id
    LEFT JOIN employees sup ON sup.id = dt.supervisor_id
    LEFT JOIN shifts sh ON sh.id = dt.shift_id
    WHERE dt.organization_id = ?
      AND dt.data_scope = ?
  `;
  const params: unknown[] = [user.organization_id, dataScope];
  if (!orgWide) {
    sql += ` AND dt.branch_id = ?`;
    params.push(user.branch_id ?? null);
  }
  if (date) {
    sql += ` AND dt.duty_date = ?`;
    params.push(date);
  } else {
    sql += ` AND substr(dt.duty_date, 1, 7) = ?`;
    params.push(month);
  }
  if (clientId) {
    sql += ` AND dt.client_id = ?`;
    params.push(clientId);
  }
  if (siteId) {
    sql += ` AND dt.site_id = ?`;
    params.push(siteId);
  }
  if (supervisorId) {
    sql += ` AND dt.supervisor_id = ?`;
    params.push(supervisorId);
  }
  if (employeeId) {
    sql += ` AND dt.employee_id = ?`;
    params.push(employeeId);
  }
  if (status && status !== "all") {
    sql += ` AND dt.attendance_status = ?`;
    params.push(status);
  }
  if (payrollEligibleOnly) {
    sql += ` AND dt.payroll_eligible = 1`;
  }
  sql += ` ORDER BY dt.duty_date DESC, e.full_name ASC LIMIT 500`;

  const timesheets = (await db.prepare(sql).all(...params)) as Array<any>;
  const totals = timesheets.reduce(
    (acc, t) => {
      acc.scheduledPayableMinutes += Number(t.scheduled_payable_minutes || 0);
      acc.actualWorkingMinutes += Number(t.actual_working_minutes || 0);
      acc.shortMinutes += Number(t.short_minutes || 0);
      acc.approvedOvertimeMinutes += Number(t.approved_overtime_minutes || 0);
      if (t.payroll_eligible === 1) {
        acc.payrollEligibleMinutes += Number(t.regular_payable_minutes || 0);
      } else {
        acc.provisionalMinutes += Number(t.actual_working_minutes || 0);
      }
      if (t.exception_code && t.payroll_eligible !== 1) acc.exceptionCount += 1;
      return acc;
    },
    {
      scheduledPayableMinutes: 0,
      actualWorkingMinutes: 0,
      payrollEligibleMinutes: 0,
      provisionalMinutes: 0,
      shortMinutes: 0,
      approvedOvertimeMinutes: 0,
      exceptionCount: 0,
    },
  );

  return c.json({ timesheets, totals, dataScope, month });
});

attendanceAdminRoutes.post("/timesheets/recalculate", requirePermission("attendance", "edit"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as { periodMonth?: string; scope?: string };
  const periodMonth = body.periodMonth || new Date().toISOString().slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodMonth)) {
    return c.json({ error: "Invalid periodMonth (YYYY-MM)" }, 400);
  }
  const dataScope = resolveDataScope(body.scope);
  const totalDays = new Date(Date.UTC(Number(periodMonth.slice(0, 4)), Number(periodMonth.slice(5, 7)), 0)).getUTCDate();
  const syncRes = await syncDailyTimesheetsForScope({
    organizationId: user.organization_id!,
    branchId: (await isOrgWideUser(user)) ? null : user.branch_id ?? null,
    dataScope,
    fromDate: `${periodMonth}-01`,
    toDate: `${periodMonth}-${String(totalDays).padStart(2, "0")}`,
  });
  const readiness = await aggregateMonthlyAttendance({
    organizationId: user.organization_id!,
    branchId: (await isOrgWideUser(user)) ? null : user.branch_id ?? null,
    dataScope,
    periodMonth,
  });
  return c.json({ ok: true, syncRes, readiness });
});

attendanceAdminRoutes.get("/monthly-summaries", requirePermission("attendance", "view"), async (c) => {
  const user = c.get("user");
  const dataScope = resolveDataScope(c.req.query("scope"));
  const month = c.req.query("month") || new Date().toISOString().slice(0, 7);
  const orgWide = await isOrgWideUser(user);

  const summaries = await db
    .prepare(
      `SELECT mas.*, e.employee_code, e.full_name, e.designation, e.hire_date, e.exit_date
       FROM monthly_attendance_summaries mas
       JOIN employees e ON e.id = mas.employee_id
       WHERE mas.organization_id = ?
         AND mas.data_scope = ?
         AND mas.period_month = ?
         ${orgWide ? "" : "AND mas.branch_id = ?"}
       ORDER BY e.full_name ASC`,
    )
    .all(user.organization_id, dataScope, month, ...(orgWide ? [] : [user.branch_id ?? null]));

  return c.json({ month, dataScope, summaries });
});

attendanceAdminRoutes.get("/periods/readiness", requirePermission("attendance", "view"), async (c) => {
  const user = c.get("user");
  const dataScope = resolveDataScope(c.req.query("scope"));
  const periodMonth = c.req.query("month") || new Date().toISOString().slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodMonth)) {
    return c.json({ error: "Invalid month (YYYY-MM)" }, 400);
  }
  const orgWide = await isOrgWideUser(user);
  const readiness = await aggregateMonthlyAttendance({
    organizationId: user.organization_id!,
    branchId: orgWide ? null : user.branch_id ?? null,
    dataScope,
    periodMonth,
  });
  return c.json({ readiness, provisional: true });
});

// Period Finalization
attendanceAdminRoutes.get("/periods", requirePermission("attendance", "view"), async (c) => {
  const user = c.get("user");
  const dataScope = c.req.query("scope");
  const scopeFilter = dataScope ? " AND ap.data_scope = ?" : "";
  const periods = await db
    .prepare(
      `SELECT ap.*, u.full_name as finalized_by_name
       FROM attendance_periods ap
       LEFT JOIN users u ON u.id = ap.finalized_by
       WHERE (ap.organization_id IS NULL OR ap.organization_id = ?)${scopeFilter}
       ORDER BY ap.period_month DESC, ap.data_scope ASC`,
    )
    .all(user.organization_id, ...(dataScope ? [resolveDataScope(dataScope)] : []));
  return c.json({ periods });
});

attendanceAdminRoutes.post("/periods/finalize", requirePermission("attendance", "finalize"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as { periodMonth?: string; scope?: string; branchId?: string };
  const periodMonth = body.periodMonth;
  if (!periodMonth || !/^\d{4}-(0[1-9]|1[0-2])$/.test(periodMonth)) {
    return c.json({ error: "periodMonth (YYYY-MM) is required" }, 400);
  }
  const orgWide = await isOrgWideUser(user);
  const res = await finalizeAttendancePeriodForScope({
    organizationId: user.organization_id!,
    branchId: body.branchId ?? (orgWide ? null : user.branch_id ?? null),
    dataScope: resolveDataScope(body.scope),
    periodMonth,
    actorUserId: user.id,
  });
  if (!res.ok) {
    return c.json({ error: res.error, readiness: res.readiness }, res.statusCode as any);
  }
  return c.json({ ok: true, periodMonth, status: "finalized", attendancePeriodId: res.attendancePeriodId, readiness: res.readiness });
});

attendanceAdminRoutes.post("/periods/reopen", requirePermission("attendance", "reopen"), async (c) => {
  const user = c.get("user");
  const { periodMonth, reason, scope, branchId } = (await c.req.json().catch(() => ({}))) as {
    periodMonth?: string;
    reason?: string;
    scope?: string;
    branchId?: string | null;
  };
  if (!periodMonth || !reason?.trim()) {
    return c.json({ error: "periodMonth and reason are required" }, 400);
  }
  const dataScope = resolveDataScope(scope);
  const orgWide = await isOrgWideUser(user);
  const resolvedBranch = branchId ?? (orgWide ? null : user.branch_id ?? null);

  const paidOrClosedRun = await db
    .prepare(
      `SELECT id, status FROM payroll_runs
       WHERE organization_id = ? AND COALESCE(branch_id, '') = ? AND data_scope = ?
         AND period_month = ? AND status IN ('approved', 'payment_pending', 'partially_paid', 'paid', 'closed', 'finalized')
       LIMIT 1`,
    )
    .get(user.organization_id, resolvedBranch ?? "", dataScope, periodMonth) as { id: string; status: string } | undefined;

  if (paidOrClosedRun) {
    return c.json(
      { error: `Cannot reopen attendance period ${periodMonth}: payroll run ${paidOrClosedRun.id} is already ${paidOrClosedRun.status}` },
      409,
    );
  }

  const totalDays = new Date(Date.UTC(Number(periodMonth.slice(0, 4)), Number(periodMonth.slice(5, 7)), 0)).getUTCDate();
  await db
    .prepare(
      `UPDATE attendance_periods SET status = 'reopened', reopen_reason = ?
       WHERE organization_id = ? AND COALESCE(branch_id, '') = ? AND data_scope = ? AND period_month = ?`,
    )
    .run(reason.trim(), user.organization_id, resolvedBranch ?? "", dataScope, periodMonth);

  await db
    .prepare(
      `UPDATE daily_timesheets SET is_finalized = 0 WHERE organization_id = ? AND data_scope = ? AND duty_date >= ? AND duty_date <= ?`,
    )
    .run(user.organization_id, dataScope, `${periodMonth}-01`, `${periodMonth}-${String(totalDays).padStart(2, "0")}`);

  await db
    .prepare(
      `UPDATE monthly_attendance_summaries SET is_finalized = 0 WHERE organization_id = ? AND data_scope = ? AND period_month = ?`,
    )
    .run(user.organization_id, dataScope, periodMonth);

  await auditExtended({
    actorUserId: user.id,
    action: "attendance_period_reopened",
    entityType: "attendance_period",
    entityId: `${periodMonth}:${dataScope}`,
    organizationId: user.organization_id,
    reason: reason.trim(),
  });
  return c.json({ ok: true, periodMonth, dataScope, status: "reopened" });
});
