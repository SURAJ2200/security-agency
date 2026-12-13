import { getSoonestAnnouncementBoundary, isAnnouncementLiveAt } from "@sentricore/shared";
import { Hono } from "hono";
import { z } from "zod";
import { db, id, nowIso } from "../db/index.js";
import { haversineMeters } from "../lib/geo.js";
import { requireAuth } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";

export const employeeSelfServiceRoutes = new Hono();

employeeSelfServiceRoutes.use("*", requireAuth);

function requireEmployeeIdentity(c: any): string | null {
  const user = c.get("user");
  return user?.employee_id || null;
}

// ─── Home, Preferences & Profile ────────────────────────────────────

employeeSelfServiceRoutes.get("/home", async (c) => {
  const user = c.get("user");
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

  const homeData = await db.prepare(`
SELECT
    (SELECT row_to_json(q) FROM (SELECT e.id, e.employee_code, e.full_name, e.designation, e.photo_url, e.phone, e.status,
              b.name as branch_name, b.phone as branch_phone
       FROM employees e
       LEFT JOIN branches b ON b.id = e.branch_id
       WHERE e.id = ?) q) AS "employee",
    (SELECT row_to_json(q) FROM (SELECT sh.id, sh.shift_date, sh.start_time, sh.end_time, sh.status,
              s.id as site_id, s.name as site_name, s.address as site_address, s.city as site_city,
              s.latitude, s.longitude, s.geofence_radius_m, s.security_instructions,
              sup.full_name as supervisor_name, sup.phone as supervisor_phone
       FROM shifts sh
       JOIN client_sites s ON s.id = sh.site_id
       LEFT JOIN deployments d ON d.id = sh.deployment_id
       LEFT JOIN employees sup ON sup.id = d.supervisor_id
       WHERE sh.employee_id = ? AND sh.shift_date = ? AND sh.status != 'draft'
       ORDER BY sh.start_time ASC LIMIT 1) q) AS "todayShift",
    (SELECT row_to_json(q) FROM (SELECT id FROM leave_requests WHERE employee_id = ? AND status = 'approved' AND start_date <= ? AND end_date >= ? LIMIT 1) q) AS "approvedLeaveToday",
    (SELECT row_to_json(q) FROM (SELECT id, site_id, recorded_at, validation_status
       FROM attendance
       WHERE employee_id = ? AND type = 'check_in' AND NULLIF(recorded_at, '')::timestamptz >= CURRENT_TIMESTAMP - interval '20 hours'
           AND NULLIF(recorded_at, '')::timestamptz <= CURRENT_TIMESTAMP
       ORDER BY recorded_at DESC LIMIT 1) q) AS "recentCheckIn",
    (SELECT COALESCE(json_agg(q), '[]'::json) FROM (SELECT id, title, body, category, read_at, acknowledged_at, created_at
       FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 5) q) AS "messages",
    (SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND read_at IS NULL) AS "unreadCount",
    (SELECT COUNT(*) as c FROM employee_tasks WHERE employee_id = ? AND status != 'completed') AS "tasksCount"
  `).get(empId, empId, today, empId, today, today, empId, user.id, user.id, empId);

  if (!homeData) throw new Error("Employee home unavailable");

  const employee = homeData.employee ?? undefined;
  const todayShift = homeData.todayShift ?? undefined;
  const approvedLeaveToday = homeData.approvedLeaveToday ?? undefined;
  const recentCheckIn = homeData.recentCheckIn ?? undefined;
  const messages = homeData.messages ?? [];
  const unreadCount = Number(homeData.unreadCount ?? 0);
  const tasksCount = Number(homeData.tasksCount ?? 0);

  if (!employee) return c.json({ error: "Employee record not found" }, 404);

  // Active shift today or active deployment

  const activeDeployment =
    todayShift ||
    (await db
      .prepare(
        `SELECT d.id as deployment_id, d.shift_start as start_time, d.shift_end as end_time,
                s.id as site_id, s.name as site_name, s.address as site_address, s.city as site_city,
                s.latitude, s.longitude, s.geofence_radius_m, s.security_instructions,
                sup.full_name as supervisor_name, sup.phone as supervisor_phone
         FROM deployments d
         JOIN client_sites s ON s.id = d.site_id
         LEFT JOIN employees sup ON sup.id = d.supervisor_id
         JOIN contracts ct ON ct.id = d.contract_id
         WHERE d.employee_id = ? AND d.status = 'active' AND ct.status = 'active'
           AND d.start_date <= ? AND (d.end_date IS NULL OR d.end_date >= ?)
           AND ct.start_date <= ? AND ct.end_date >= ?
         ORDER BY d.created_at DESC LIMIT 1`,
      )
      .get(empId, today, today, today, today) as any);

  // Latest check-in / check-out within last 24h (supports overnight shifts)

  const matchingCheckOut = recentCheckIn
    ? (await db
        .prepare(
          `SELECT id, recorded_at, validation_status
           FROM attendance
           WHERE employee_id = ? AND site_id = ? AND type = 'check_out' AND NULLIF(recorded_at, '')::timestamptz >= NULLIF(?, '')::timestamptz
           ORDER BY recorded_at DESC LIMIT 1`,
        )
        .get(empId, recentCheckIn.site_id, recentCheckIn.recorded_at) as any)
    : undefined;

  let dutyState: "not_started" | "checked_in" | "completed" | "pending_verification" | "no_duty" | "on_leave" =
    "no_duty";
  if (approvedLeaveToday) {
    dutyState = "on_leave";
  } else if (!activeDeployment) {
    dutyState = "no_duty";
  } else if (recentCheckIn && !matchingCheckOut) {
    dutyState = "checked_in";
  } else if (recentCheckIn && matchingCheckOut) {
    dutyState = "completed";
  } else {
    dutyState = "not_started";
  }

  const patrolCount = activeDeployment?.site_id
    ? (
        await db.prepare(`SELECT COUNT(*) as c FROM patrol_checkpoints WHERE site_id = ?`).get(activeDeployment.site_id) as {
          c: number;
        }
      ).c
    : 0;

  return c.json({
    today,
    locale: user.locale || "hi",
    audioAssist: (user as any).audio_assist !== 0,
    employee,
    duty: activeDeployment || null,
    dutyState,
    recentCheckIn: recentCheckIn || null,
    recentCheckOut: matchingCheckOut || null,
    hasAssignedTasks: tasksCount > 0 || patrolCount > 0,
    unreadCount,
    importantMessages: messages,
  });
});

employeeSelfServiceRoutes.patch("/preferences", async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as { locale?: "hi" | "en"; audioAssist?: boolean };
  if (body.locale && !["hi", "en"].includes(body.locale)) {
    return c.json({ error: "Invalid locale" }, 400);
  }
  await db.prepare(
    `UPDATE users SET locale = COALESCE(?, locale), audio_assist = COALESCE(?, audio_assist) WHERE id = ?`,
  ).run(
    body.locale || null,
    typeof body.audioAssist === "boolean" ? (body.audioAssist ? 1 : 0) : null,
    user.id,
  );
  return c.json({ ok: true });
});

employeeSelfServiceRoutes.get("/profile", async (c) => {
  const user = c.get("user");
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const employee = await db
    .prepare(
      `SELECT e.id, e.employee_code, e.full_name, e.designation, e.gender, e.phone, e.status,
              e.photo_url, e.training_status, e.verification_status, e.hire_date,
              b.name as branch_name, b.city as branch_city, b.phone as branch_phone
       FROM employees e
       LEFT JOIN branches b ON b.id = COALESCE(e.branch_id, ?)
       WHERE e.id = ?`,
    )
    .get(user.branch_id || null, empId) as any;

  const documents = await db
    .prepare(
      `SELECT id, doc_type, file_path, CASE WHEN expires_at IS NOT NULL THEN 'valid' ELSE 'uploaded' END as status, expires_at, created_at
       FROM employee_documents
       WHERE employee_id = ?`,
    )
    .all(empId);

  const trainings = await db
    .prepare(`SELECT id, title, completed_at, status FROM training_records WHERE employee_id = ?`)
    .all(empId);

  const equipment = await db
    .prepare(
      `SELECT ea.id, ii.name, ii.category, 1 as quantity, ea.status, ea.assigned_at, ea.returned_at
       FROM equipment_assignments ea
       JOIN inventory_items ii ON ii.id = ea.inventory_item_id
       WHERE ea.employee_id = ?`,
    )
    .all(empId);

  const changeRequests = await db
    .prepare(`SELECT * FROM employee_profile_change_requests WHERE employee_id = ? ORDER BY created_at DESC LIMIT 10`)
    .all(empId);

  return c.json({
    employee: employee
      ? {
          ...employee,
          full_name: employee.full_name || user.full_name,
          phone: employee.phone || user.phone || null,
          email: user.email,
        }
      : {
          id: empId,
          full_name: user.full_name,
          phone: user.phone || null,
          email: user.email,
        },
    email: user.email,
    locale: user.locale || "hi",
    audioAssist: (user as any).audio_assist !== 0,
    documents,
    trainings,
    equipment,
    changeRequests,
  });
});

employeeSelfServiceRoutes.post("/profile/change-requests", async (c) => {
  const user = c.get("user");
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const body = (await c.req.json().catch(() => ({}))) as {
    phone?: string;
    email?: string;
    address?: string;
    emergencyContact?: string;
    reason?: string;
  };
  const reqId = id("epcr_");
  await db.prepare(
    `INSERT INTO employee_profile_change_requests (id, employee_id, user_id, requested_fields_json, reason, status)
     VALUES (?, ?, ?, ?, ?, 'pending')`,
  ).run(reqId, empId, user.id, JSON.stringify(body), body.reason || "Employee profile update request");

  return c.json({ id: reqId, status: "pending" }, 201);
});

// ─── Duty & Attendance ──────────────────────────────────────────────

employeeSelfServiceRoutes.get("/duty", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const today = new Date().toISOString().slice(0, 10);

  const shifts = await db
    .prepare(
      `SELECT sh.id, sh.shift_date, sh.start_time, sh.end_time, sh.status,
              s.id as site_id, s.name as site_name, s.address as site_address, s.city as site_city,
              s.latitude, s.longitude, s.security_instructions,
              d.designation, sup.full_name as supervisor_name, sup.phone as supervisor_phone
       FROM shifts sh
       JOIN client_sites s ON s.id = sh.site_id
       LEFT JOIN deployments d ON d.id = sh.deployment_id
       LEFT JOIN employees sup ON sup.id = d.supervisor_id
       WHERE sh.employee_id = ? AND sh.shift_date >= ? AND sh.status != 'draft'
       ORDER BY sh.shift_date ASC, sh.start_time ASC
       LIMIT 30`,
    )
    .all(empId, today) as any[];

  const deployment = await db
    .prepare(
      `SELECT d.id, d.designation, d.shift_start, d.shift_end, d.start_date,
              s.id as site_id, s.name as site_name, s.address as site_address, s.city as site_city,
              s.latitude, s.longitude, s.security_instructions,
              sup.full_name as supervisor_name, sup.phone as supervisor_phone
       FROM deployments d
       JOIN client_sites s ON s.id = d.site_id
       LEFT JOIN employees sup ON sup.id = d.supervisor_id
       WHERE d.employee_id = ? AND d.status = 'active'
       ORDER BY d.created_at DESC LIMIT 1`,
    )
    .get(empId);

  const tasks = await db
    .prepare(
      `SELECT id, site_id, shift_id, title, instructions, due_time, priority, required_evidence, status, completed_at, created_at
       FROM employee_tasks
       WHERE employee_id = ?
       ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END, created_at DESC
       LIMIT 30`,
    )
    .all(empId);

  return c.json({ today, shifts, activeDeployment: deployment || null, tasks });
});

employeeSelfServiceRoutes.post("/duty/issues", async (c) => {
  const user = c.get("user");
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const body = (await c.req.json().catch(() => ({}))) as { issueType?: string; description?: string; siteId?: string };
  if (!body.description || body.description.trim().length < 3) {
    return c.json({ error: "Please describe the duty issue" }, 400);
  }
  const gid = id("grv_");
  const gCode = `GRV-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  await db.prepare(
    `INSERT INTO grievances (id, grievance_code, employee_id, category, description, status, is_sensitive)
     VALUES (?, ?, ?, ?, ?, 'open', 0)`,
  ).run(gid, gCode, empId, `duty:${body.issueType || "other"}`, body.description.trim());

  await auditExtended({
    actorUserId: user.id,
    action: "employee_duty_issue_reported",
    entityType: "grievance",
    entityId: gid,
    newValue: { issueType: body.issueType, siteId: body.siteId },
  });

  return c.json({ id: gid, status: "open" }, 201);
});

export const attendanceActionSchema = z.object({
  siteId: z.string().min(1),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  accuracyMeters: z.number().nonnegative().optional(),
  qrToken: z.string().optional(),
});

export async function performAttendanceCheck(userId: string, empId: string, type: "check_in" | "check_out", data: z.infer<typeof attendanceActionSchema>) {
  await db.prepare(`SELECT id FROM employees WHERE id = ? FOR UPDATE`).get(empId);
  const dutyDate = new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Kolkata"
  });

  const period = await db.prepare(`
    SELECT status FROM attendance_periods
    WHERE period_month = ?
  `).get(dutyDate.slice(0, 7)) as any;

  if (period?.status === "finalized") {
    return { status: 409 as const, body: { error: "Attendance period is finalized" } };
  }

  const site = await db.prepare(`
    SELECT s.*,
      EXISTS (
        SELECT 1 FROM deployments d
        JOIN contracts ct ON ct.id = d.contract_id
        JOIN employees e ON e.id = d.employee_id
        JOIN clients cl ON cl.id = s.client_id
        WHERE d.employee_id = ?
          AND d.site_id = s.id
          AND d.status = 'active'
          AND e.status = 'active'
          AND e.organization_id = cl.organization_id
          AND ct.client_id = s.client_id
          AND ct.status = 'active'
          AND d.start_date <= ?
          AND ct.start_date <= ?
          AND ct.end_date >= ?
      ) AS has_assignment
    FROM client_sites s
    WHERE s.id = ?
  `).get(empId, dutyDate, dutyDate, dutyDate, data.siteId) as any;

  if (!site) return { status: 404 as const, body: { error: "Duty location not found" } };

  if (!site.has_assignment) return { status: 403 as const, body: { error: "You are not assigned to this duty location" } };

  const openCheckIn = await db.prepare(`
    SELECT a.id, a.recorded_at
    FROM attendance a
    WHERE a.employee_id = ?
      AND a.site_id = ?
      AND a.type = 'check_in'
      AND NULLIF(a.recorded_at, '')::timestamptz
          BETWEEN statement_timestamp() - interval '24 hours'
          AND statement_timestamp()
      AND NOT EXISTS (
        SELECT 1 FROM attendance co
        WHERE co.employee_id = a.employee_id
          AND co.site_id = a.site_id
          AND co.type = 'check_out'
          AND NULLIF(co.recorded_at, '')::timestamptz
              >= NULLIF(a.recorded_at, '')::timestamptz
          AND NULLIF(co.recorded_at, '')::timestamptz
              <= statement_timestamp()
      )
    ORDER BY a.recorded_at DESC
    LIMIT 1
  `).get(empId, site.id) as { id: string; recorded_at: string } | undefined;

  if (type === "check_in" && openCheckIn) {
    return {
      status: 409 as const,
      body: { error: "Already checked in for this duty" }
    };
  }

  if (type === "check_out" && !openCheckIn) {
    return {
      status: 400 as const,
      body: { error: "No active check-in found to end duty" }
    };
  }

  let validationStatus = "validated";
  const notes: string[] = [];
  let qrVerified = 0;

  if (data.qrToken) {
    if (data.qrToken !== site.qr_token) {
      return { status: 400 as const, body: { error: "Invalid site QR code" } };
    }
    qrVerified = 1;
  }

  if (site.latitude != null && site.longitude != null && data.latitude != null && data.longitude != null) {
    const distance = haversineMeters(site.latitude, site.longitude, data.latitude, data.longitude);
    if (distance > (site.geofence_radius_m || 150)) {
      validationStatus = "rejected";
      notes.push(`Outside duty geofence (${Math.round(distance)}m)`);
    } else if (data.accuracyMeters != null && data.accuracyMeters > 120) {
      validationStatus = "needs_review";
      notes.push("Weak GPS signal");
    }
  } else if (!data.qrToken) {
    validationStatus = "needs_review";
    notes.push("Pending verification (no GPS/QR)");
  }

  if (validationStatus === "rejected") {
    return { status: 422 as const, body: { error: "You are not at the duty location", validationStatus } };
  }

  const recordedAt = nowIso();
  const attId = id("att_");
  await db.prepare(
    `INSERT INTO attendance (
       id, employee_id, site_id, type, recorded_at, server_validated, validation_status,
       latitude, longitude, accuracy_meters, qr_verified, notes, check_in_id
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    attId,
    empId,
    site.id,
    type,
    recordedAt,
    validationStatus === "validated" ? 1 : 0,
    validationStatus,
    data.latitude ?? null,
    data.longitude ?? null,
    data.accuracyMeters ?? null,
    qrVerified,
    notes.join("; ") || null,
    type === "check_out" ? openCheckIn?.id ?? null : null,
  );

  await auditExtended({
    actorUserId: userId,
    action: `employee_attendance_${type}`,
    entityType: "attendance",
    entityId: attId,
    newValue: { siteId: site.id, validationStatus, recordedAt },
  });

  return {
    status: 201 as const,
    body: { id: attId, type, recordedAt, validationStatus, siteName: site.name },
  };
}

employeeSelfServiceRoutes.post("/attendance/check-in", async (c) => {
  const user = c.get("user");
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const parsed = attendanceActionSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const res = await db.transaction(async () =>
    performAttendanceCheck(user.id, empId, "check_in", parsed.data),
  )();
  return c.json(res.body, res.status);
});

employeeSelfServiceRoutes.post("/attendance/check-out", async (c) => {
  const user = c.get("user");
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const parsed = attendanceActionSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const res = await db.transaction(async () =>
    performAttendanceCheck(user.id, empId, "check_out", parsed.data),
  )();
  return c.json(res.body, res.status);
});

const syncSchema = z.object({
  clientSyncId: z.string().min(4).max(120),
  siteId: z.string().min(1),
  type: z.enum(["check_in", "check_out"]),
  offlineRecordedAt: z.string().datetime({ offset: true }),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  accuracyMeters: z.number().nonnegative().optional(),
});

employeeSelfServiceRoutes.post("/attendance/sync", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const parsed = syncSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;
  const recordedTime = new Date(d.offlineRecordedAt);
  if (!Number.isFinite(recordedTime.getTime()) ||
      recordedTime.getTime() > Date.now()) {
    return c.json({ error: "Invalid offline attendance timestamp" }, 400);
  }
  const recordedAt = recordedTime.toISOString();

  return db.transaction(async () => {
    await db.prepare(`SELECT id FROM employees WHERE id = ? FOR UPDATE`).get(empId);

    const existing = await db
      .prepare(`SELECT id, status, attendance_id FROM employee_attendance_sync WHERE client_sync_id = ? AND employee_id = ?`)
      .get(d.clientSyncId, empId) as { id: string; status: string; attendance_id: string } | undefined;
    if (existing) {
      return c.json({ id: existing.id, attendanceId: existing.attendance_id, status: existing.status, duplicate: true }, 200);
    }

    const dutyDate = recordedTime.toLocaleDateString("en-CA", {
      timeZone: "Asia/Kolkata"
    });

    const period = await db.prepare(`
      SELECT status FROM attendance_periods
      WHERE period_month = ?
    `).get(dutyDate.slice(0, 7)) as any;

    if (period?.status === "finalized") {
      return c.json({ error: "Attendance period is finalized" }, 409);
    }

    const deployment = await db.prepare(`
      SELECT d.id
      FROM deployments d
      JOIN contracts ct ON ct.id = d.contract_id
      JOIN employees e ON e.id = d.employee_id
      JOIN client_sites s ON s.id = d.site_id
      JOIN clients cl ON cl.id = s.client_id
      WHERE d.employee_id = ?
        AND d.site_id = ?
        AND d.status = 'active'
        AND e.status = 'active'
        AND e.organization_id = cl.organization_id
        AND ct.client_id = s.client_id
        AND ct.status = 'active'
        AND d.start_date <= ?
        AND ct.start_date <= ?
        AND ct.end_date >= ?
      LIMIT 1
    `).get(empId, d.siteId, dutyDate, dutyDate, dutyDate);
    if (!deployment) return c.json({ error: "You are not assigned to this duty location" }, 403);

    const latest = await db.prepare(`
      SELECT id, type, recorded_at
      FROM attendance
      WHERE employee_id = ?
        AND site_id = ?
      ORDER BY NULLIF(recorded_at, '')::timestamptz DESC
        NULLS LAST
      LIMIT 1
    `).get(empId, d.siteId) as {
      id: string;
      type: string;
      recorded_at: string;
    } | undefined;

    if (latest &&
        new Date(latest.recorded_at).getTime() >= recordedTime.getTime()) {
      return c.json({
        error: "Offline attendance conflicts with an existing attendance timestamp"
      }, 409);
    }

    if (d.type === "check_in" && latest?.type === "check_in") {
      return c.json({
        error: "Already checked in for this duty"
      }, 409);
    }

    if (d.type === "check_out" && latest?.type !== "check_in") {
      return c.json({
        error: "No active check-in found to end duty"
      }, 400);
    }

    if (d.type === "check_out" && latest &&
        recordedTime.getTime() - new Date(latest.recorded_at).getTime() > 86400000) {
      return c.json({ error: "Duty exceeds 24 hours; correction required" }, 409);
    }

    const attId = id("att_");
    await db.prepare(
      `INSERT INTO attendance (
         id, employee_id, site_id, type, recorded_at, server_validated, validation_status,
         latitude, longitude, accuracy_meters, source, notes, check_in_id
       ) VALUES (?, ?, ?, ?, ?, 0, 'needs_review', ?, ?, ?, 'offline_sync', ?, ?)`,
    ).run(attId, empId, d.siteId, d.type, recordedAt, d.latitude ?? null, d.longitude ?? null, d.accuracyMeters ?? null,
      `Offline attempt at ${d.offlineRecordedAt} — pending verification`,
      d.type === "check_out" ? latest?.id ?? null : null);

    const syncId = id("eas_");
    await db.prepare(
      `INSERT INTO employee_attendance_sync (id, client_sync_id, employee_id, site_id, type, offline_recorded_at, status, attendance_id)
       VALUES (?, ?, ?, ?, ?, ?, 'needs_review', ?)`,
    ).run(syncId, d.clientSyncId, empId, d.siteId, d.type, d.offlineRecordedAt, attId);

    return c.json({ id: syncId, attendanceId: attId, status: "needs_review" }, 201);
  })();
});

employeeSelfServiceRoutes.get("/attendance/history", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const history = await db.prepare(`
    SELECT
      (
        SELECT COALESCE(json_agg(q ORDER BY q.recorded_at DESC), '[]'::json)
        FROM (
          SELECT a.id, a.type, a.recorded_at, a.validation_status,
                 a.late_minutes, a.overtime_minutes, a.notes,
                 s.name as site_name
          FROM attendance a
          JOIN client_sites s ON s.id = a.site_id
          WHERE a.employee_id = ?
          ORDER BY a.recorded_at DESC
          LIMIT 60
        ) q
      ) AS records,
      (
        SELECT COALESCE(json_agg(q ORDER BY q.created_at DESC), '[]'::json)
        FROM (
          SELECT id, shift_date, proposed_status, reason,
                 status, requested_at as created_at
          FROM attendance_corrections
          WHERE employee_id = ?
          ORDER BY requested_at DESC
          LIMIT 20
        ) q
      ) AS corrections
  `).get(empId, empId);

  if (!history) throw new Error("Attendance history unavailable");

  const records = history.records ?? [];
  const corrections = history.corrections ?? [];

  return c.json({ records, corrections });
});

employeeSelfServiceRoutes.post("/attendance/corrections", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as { shiftDate?: string; reason?: string; proposedStatus?: string };
  if (!body.shiftDate || !body.reason) return c.json({ error: "shiftDate and reason required" }, 400);

  const corrId = id("ac_");
  await db.prepare(
    `INSERT INTO attendance_corrections (id, employee_id, shift_date, proposed_status, reason, status)
     VALUES (?, ?, ?, ?, ?, 'pending')`,
  ).run(corrId, empId, body.shiftDate, body.proposedStatus || "present", body.reason.trim());

  return c.json({ id: corrId, status: "pending" }, 201);
});

// ─── Leave, Salary & Digital ID Card ────────────────────────────────

employeeSelfServiceRoutes.get("/leave", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const balances = await db
    .prepare(
      `SELECT lt.id as leave_type_id, lt.name, lt.annual_allowance as annual_quota,
              GREATEST(0, lt.annual_allowance - COALESCE(lb.balance_days, lt.annual_allowance)) as used_days,
              COALESCE(lb.balance_days, lt.annual_allowance) as balance_days
       FROM leave_types lt
       LEFT JOIN leave_balances lb ON lb.leave_type_id = lt.id AND lb.employee_id = ?
       WHERE lt.organization_id = (
         SELECT organization_id FROM employees WHERE id = ?
       )`,
    )
    .all(empId, empId);

  const requests = await db
    .prepare(
      `SELECT lr.id, lr.start_date, lr.end_date, lr.reason, lr.status, lr.review_notes, lr.created_at,
              lt.name as leave_type_name
       FROM leave_requests lr
       LEFT JOIN leave_types lt ON lt.id = lr.leave_type_id
       WHERE lr.employee_id = ?
       ORDER BY lr.created_at DESC LIMIT 30`,
    )
    .all(empId);

  return c.json({ balances, requests });
});

const empLeaveSchema = z.object({
  startDate: z.string().min(8),
  endDate: z.string().min(8),
  reasonCategory: z.enum(["sick", "family", "personal", "other"]).default("personal"),
  notes: z.string().max(500).optional(),
});

employeeSelfServiceRoutes.post("/leave", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const parsed = empLeaveSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;
  if (d.endDate < d.startDate) return c.json({ error: "End date must be on or after start date" }, 400);

  const overlap = await db
    .prepare(
      `SELECT id FROM leave_requests
       WHERE employee_id = ? AND status IN ('pending', 'approved')
         AND NOT (end_date < ? OR start_date > ?)`,
    )
    .get(empId, d.startDate, d.endDate);
  if (overlap) return c.json({ error: "Overlapping leave request already exists" }, 409);

  let lt = await db.prepare(`SELECT id FROM leave_types LIMIT 1`).get() as { id: string } | undefined;
  if (!lt) {
    const org = await db.prepare(`SELECT id FROM organizations LIMIT 1`).get() as { id: string };
    const ltId = id("lt_");
    await db.prepare(`INSERT INTO leave_types (id, organization_id, name, code, annual_allowance) VALUES (?, ?, 'General Leave', 'GL', 12)`).run(ltId, org.id);
    lt = { id: ltId };
  }

  const lrId = id("lr_");
  await db.prepare(
    `INSERT INTO leave_requests (id, employee_id, leave_type_id, start_date, end_date, reason, status)
     VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
  ).run(lrId, empId, lt.id, d.startDate, d.endDate, `${d.reasonCategory}: ${d.notes || d.reasonCategory}`);

  return c.json({ id: lrId, status: "pending" }, 201);
});

employeeSelfServiceRoutes.post("/leave/:id/withdraw", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const lid = c.req.param("id") ?? "";
  const req = await db.prepare(`SELECT id, status FROM leave_requests WHERE id = ? AND employee_id = ?`).get(lid, empId) as
    | { id: string; status: string }
    | undefined;
  if (!req) return c.json({ error: "Leave request not found" }, 404);
  if (req.status !== "pending") return c.json({ error: "Only pending leave requests can be withdrawn" }, 400);

  await db.prepare(`UPDATE leave_requests SET status = 'cancelled' WHERE id = ?`).run(lid);
  return c.json({ ok: true, status: "cancelled" });
});

employeeSelfServiceRoutes.get("/salary", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  // Only show released / approved payroll runs
  const payslips = await db
    .prepare(
      `SELECT p.id, p.payroll_run_id, pr.period_month, pr.status as payroll_status,
              p.gross, p.deductions, p.net, p.epf, p.esi, p.details, p.created_at,
              sp.status as payment_status, sp.payment_date as paid_at, sp.amount as paid_amount
       FROM payslips p
       JOIN payroll_runs pr ON pr.id = p.payroll_run_id
       LEFT JOIN salary_payments sp ON sp.payslip_id = p.id
       WHERE p.employee_id = ? AND pr.status IN ('approved', 'released', 'paid')
       ORDER BY pr.period_month DESC`,
    )
    .all(empId);

  return c.json({ payslips });
});

employeeSelfServiceRoutes.post("/salary/complaint", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as { month?: string; reason?: string; notes?: string };
  if (!body.reason) return c.json({ error: "Reason is required" }, 400);

  const gid = id("grv_");
  const gCode = `GRV-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  await db.prepare(
    `INSERT INTO grievances (id, grievance_code, employee_id, category, description, status, is_sensitive)
     VALUES (?, ?, ?, 'salary', ?, 'open', 0)`,
  ).run(gid, gCode, empId, `${body.month || ""} — ${body.reason}${body.notes ? `: ${body.notes}` : ""}`.trim());

  return c.json({ id: gid, status: "open" }, 201);
});

employeeSelfServiceRoutes.get("/id-card", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const emp = await db
    .prepare(
      `SELECT e.id, e.employee_code, e.full_name, e.designation, e.photo_url, e.status, e.hire_date,
              b.name as branch_name
       FROM employees e
       LEFT JOIN branches b ON b.id = e.branch_id
       WHERE e.id = ?`,
    )
    .get(empId) as any;
  if (!emp) return c.json({ error: "Employee not found" }, 404);

  let card = await db
    .prepare(
      `SELECT id, card_number, issued_at, expires_at, verification_ref, status FROM employee_id_cards WHERE employee_id = ? ORDER BY created_at DESC LIMIT 1`,
    )
    .get(empId) as any;

  if (!card) {
    const cid = id("idc_");
    const cardNum = `SC-${emp.employee_code}-${cid.slice(-4).toUpperCase()}`;
    const vRef = `SENTRICORE-ID:${cardNum}:${cid.slice(0, 10)}`;
    await db.prepare(
      `INSERT INTO employee_id_cards (id, employee_id, card_number, issued_at, expires_at, verification_ref, status)
       VALUES (?, ?, ?, date('now'), date('now', '+2 years'), ?, ?)`,
    ).run(cid, empId, cardNum, vRef, emp.status === "active" ? "active" : "revoked");
    card = await db
      .prepare(`SELECT id, card_number, issued_at, expires_at, verification_ref, status FROM employee_id_cards WHERE id = ?`)
      .get(cid);
  }

  return c.json({
    employee: emp,
    card,
    qrReference: card.verification_ref || `SENTRICORE-ID:${card.card_number}:${card.id.slice(0, 10)}`,
  });
});

// ─── Tasks, Patrols, Messages, Help, Grievances & Emergency ─────────

employeeSelfServiceRoutes.get("/tasks", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const tasks = await db
    .prepare(
      `SELECT t.*, s.name as site_name
       FROM employee_tasks t
       LEFT JOIN client_sites s ON s.id = t.site_id
       WHERE t.employee_id = ?
       ORDER BY t.status ASC, t.created_at DESC`,
    )
    .all(empId);

  const dep = await db
    .prepare(`SELECT site_id FROM deployments WHERE employee_id = ? AND status = 'active' LIMIT 1`)
    .get(empId) as { site_id: string } | undefined;

  const checkpoints = dep
    ? await db
        .prepare(`SELECT id, site_id, name, sequence_no FROM patrol_checkpoints WHERE site_id = ? ORDER BY sequence_no ASC`)
        .all(dep.site_id)
    : [];

  const today = new Date().toISOString().slice(0, 10);
  const patrolLogs = await db
    .prepare(
      `SELECT pl.id, pl.checkpoint_id, pc.name as checkpoint_name, pl.scanned_at
       FROM patrol_logs pl
       JOIN patrol_checkpoints pc ON pc.id = pl.checkpoint_id
       WHERE pl.employee_id = ? AND substr(pl.scanned_at, 1, 10) = ?
       ORDER BY pl.scanned_at DESC`,
    )
    .all(empId, today);

  return c.json({ tasks, checkpoints, patrolLogs });
});

employeeSelfServiceRoutes.post("/tasks/:id/complete", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const tid = c.req.param("id") ?? "";
  const task = await db.prepare(`SELECT id, status FROM employee_tasks WHERE id = ? AND employee_id = ?`).get(tid, empId) as
    | { id: string; status: string }
    | undefined;
  if (!task) return c.json({ error: "Task not found" }, 404);
  if (task.status === "completed") return c.json({ error: "Task already completed" }, 409);

  const body = (await c.req.json().catch(() => ({}))) as { notes?: string };
  await db.prepare(`UPDATE employee_tasks SET status = 'completed', completed_at = ?, evidence_notes = ? WHERE id = ?`).run(
    nowIso(),
    body.notes || null,
    tid,
  );
  return c.json({ ok: true, status: "completed" });
});

employeeSelfServiceRoutes.post("/patrols/checkpoint", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as { checkpointId?: string; qrToken?: string; notes?: string };
  if (!body.checkpointId) return c.json({ error: "checkpointId required" }, 400);

  const cp = await db.prepare(`SELECT * FROM patrol_checkpoints WHERE id = ?`).get(body.checkpointId) as any;
  if (!cp) return c.json({ error: "Checkpoint not found" }, 404);

  const assigned = await db
    .prepare(`SELECT id FROM deployments WHERE employee_id = ? AND site_id = ? AND status = 'active'`)
    .get(empId, cp.site_id);
  if (!assigned) return c.json({ error: "Not assigned to this patrol site" }, 403);

  if (body.qrToken && body.qrToken !== cp.qr_token) {
    return c.json({ error: "Invalid patrol checkpoint QR" }, 400);
  }

  const logId = id("pl_");
  await db.prepare(`INSERT INTO patrol_logs (id, checkpoint_id, employee_id, notes) VALUES (?, ?, ?, ?)`).run(
    logId,
    cp.id,
    empId,
    body.notes || null,
  );
  return c.json({ id: logId, checkpointName: cp.name }, 201);
});

employeeSelfServiceRoutes.get("/messages", async (c) => {
  const user = c.get("user");
  const notifications = await db
    .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`)
    .all(user.id);

  const allPublished = (await db
    .prepare(
      `SELECT id, title, message, announcement_type, audience_role, target_location,
              priority, cta_label, cta_url, image_url, starts_at, ends_at, expires_at,
              status, is_enabled, published_at, created_at
       FROM announcements
       WHERE status = 'published'
         AND COALESCE(is_enabled, 1) = 1
         AND audience_role IN ('all', 'security_guard', 'workforce_employee')
         AND COALESCE(target_location, 'all') IN ('all', 'employee_portal')
       ORDER BY COALESCE(starts_at, published_at, created_at) DESC LIMIT 40`,
    )
    .all()) as Array<Record<string, any>>;

  const nowMs = Date.now();
  const announcements = allPublished.filter((a) => isAnnouncementLiveAt(a, nowMs)).slice(0, 20);
  const nextBoundaryAt = getSoonestAnnouncementBoundary(allPublished, nowMs);

  c.header("Cache-Control", "no-store, max-age=0");
  return c.json({ notifications, announcements, nextBoundaryAt });
});

employeeSelfServiceRoutes.post("/messages/:id/read", async (c) => {
  const user = c.get("user");
  const nid = c.req.param("id") ?? "";
  await db.prepare(`UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ?`).run(
    nowIso(),
    nid,
    user.id,
  );
  return c.json({ ok: true });
});

employeeSelfServiceRoutes.post("/messages/:id/acknowledge", async (c) => {
  const user = c.get("user");
  const nid = c.req.param("id") ?? "";
  await db.prepare(
    `UPDATE notifications SET read_at = COALESCE(read_at, ?), acknowledged_at = COALESCE(acknowledged_at, ?) WHERE id = ? AND user_id = ?`,
  ).run(nowIso(), nowIso(), nid, user.id);
  return c.json({ ok: true });
});

employeeSelfServiceRoutes.get("/help/contacts", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const info = await db
    .prepare(
      `SELECT sup.full_name as supervisor_name, sup.phone as supervisor_phone,
              b.name as branch_name, b.phone as branch_phone, b.email as branch_email
       FROM employees e
       LEFT JOIN deployments d ON d.employee_id = e.id AND d.status = 'active'
       LEFT JOIN employees sup ON sup.id = d.supervisor_id
       LEFT JOIN branches b ON b.id = e.branch_id
       WHERE e.id = ? LIMIT 1`,
    )
    .get(empId) as any;

  return c.json({
    supervisor: info?.supervisor_name ? { name: info.supervisor_name, phone: info.supervisor_phone } : null,
    branch: info?.branch_name ? { name: info.branch_name, phone: info.branch_phone, email: info.branch_email } : null,
    emergencyIndiaNumber: "112",
  });
});

employeeSelfServiceRoutes.get("/grievances", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const grievances = await db
    .prepare(
      `SELECT id, grievance_code, category, description, status, resolution as resolution_notes, is_sensitive, created_at
       FROM grievances WHERE employee_id = ? ORDER BY created_at DESC LIMIT 30`,
    )
    .all(empId);
  return c.json({ grievances });
});

employeeSelfServiceRoutes.post("/grievances", async (c) => {
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as { category?: string; description?: string };
  if (!body.category || !body.description || body.description.trim().length < 4) {
    return c.json({ error: "Category and description are required" }, 400);
  }
  const isSensitive = ["harassment", "safety", "workplace_behaviour"].includes(body.category) ? 1 : 0;
  const gid = id("grv_");
  const gCode = `GRV-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  await db.prepare(
    `INSERT INTO grievances (id, grievance_code, employee_id, category, description, status, is_sensitive)
     VALUES (?, ?, ?, ?, ?, 'open', ?)`,
  ).run(gid, gCode, empId, body.category, body.description.trim(), isSensitive);

  return c.json({ id: gid, status: "open", isSensitive: Boolean(isSensitive) }, 201);
});

employeeSelfServiceRoutes.post("/emergencies", async (c) => {
  const user = c.get("user");
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const body = (await c.req.json().catch(() => ({}))) as {
    category?: string;
    description?: string;
    siteId?: string;
  };

  let siteId = body.siteId;
  if (!siteId) {
    const dep = await db
      .prepare(`SELECT site_id FROM deployments WHERE employee_id = ? AND status = 'active' LIMIT 1`)
      .get(empId) as { site_id: string } | undefined;
    siteId = dep?.site_id;
  }
  if (!siteId) {
    const anySite = await db.prepare(`SELECT id FROM client_sites LIMIT 1`).get() as { id: string } | undefined;
    siteId = anySite?.id;
  }
  if (!siteId) return c.json({ error: "No site reference available for emergency alert" }, 400);

  const incId = id("inc_");
  const incCode = `EMG-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  await db.prepare(
    `INSERT INTO incidents (
       id, incident_code, site_id, reporter_user_id, category, severity, description,
       status, is_emergency, delivery_status, client_visible
     ) VALUES (?, ?, ?, ?, ?, 'critical', ?, 'reported', 1, 'queued', 1)`,
  ).run(incId, incCode, siteId, user.id, body.category || "Emergency Help", body.description || "Employee SOS alert");

  await auditExtended({
    actorUserId: user.id,
    action: "employee_emergency_alert",
    entityType: "incident",
    entityId: incId,
    newValue: { incident_code: incCode, siteId },
  });

  return c.json({ id: incId, incident_code: incCode, delivery_status: "queued" }, 201);
});

employeeSelfServiceRoutes.get("/incidents", async (c) => {
  const user = c.get("user");
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const incidents = await db
    .prepare(
      `SELECT i.* FROM incidents i
       WHERE i.reporter_user_id = ?
       ORDER BY i.created_at DESC LIMIT 100`,
    )
    .all(user.id) as any[];

  return c.json({ incidents });
});

employeeSelfServiceRoutes.post("/incidents", async (c) => {
  const user = c.get("user");
  const empId = requireEmployeeIdentity(c);
  if (!empId) return c.json({ error: "Employee account not linked" }, 403);

  const body = await c.req.json().catch(() => ({})) as {
    category?: string;
    severity?: string;
    description?: string;
    occurredAt?: string;
  };

  const category = body.category?.trim();
  const description = body.description?.trim();
  const severity = ["normal", "high", "critical"].includes(body.severity || "") ? body.severity! : "normal";
  if (!category || !description || description.length < 5) {
    return c.json({ error: "Category and incident description are required" }, 400);
  }

  const deployment = await db.prepare(
    `SELECT site_id FROM deployments WHERE employee_id = ? AND status = 'active' LIMIT 1`,
  ).get(empId) as { site_id: string } | undefined;
  const site = deployment || await db.prepare(`SELECT id as site_id FROM client_sites LIMIT 1`).get() as { site_id: string } | undefined;
  if (!site) return c.json({ error: "No assigned site is available for this report" }, 400);

  const incidentId = id("inc_");
  const incidentCode = `INC-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  const occurredNote = body.occurredAt ? `\nOccurrence: ${body.occurredAt}` : "";
  await db.prepare(
    `INSERT INTO incidents (
       id, incident_code, site_id, reporter_user_id, category, severity, description,
       status, is_emergency, delivery_status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, 'reported', 0, 'queued')`,
  ).run(incidentId, incidentCode, site.site_id, user.id, category, severity, `${description}${occurredNote}`);

  await auditExtended({
    actorUserId: user.id,
    action: "employee_incident_report",
    entityType: "incident",
    entityId: incidentId,
    newValue: { incidentCode, category, severity },
  });

  return c.json({ id: incidentId, incident_code: incidentCode, status: "reported", delivery_status: "queued" }, 201);
});
