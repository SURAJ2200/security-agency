import { Hono } from "hono";
import { attendanceCheckSchema } from "@sentricore/shared";
import { db, id, nowIso } from "../db/index.js";
import { haversineMeters } from "../lib/geo.js";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { notify, notifyRole } from "../services/notifications.js";
import { attendanceAdminRoutes } from "./attendance-admin.js";

export const attendanceRoutes = new Hono();
attendanceRoutes.route("/admin", attendanceAdminRoutes);

attendanceRoutes.post("/check", requireAuth, async (c) => {
  const user = c.get("user");
  if (!user.employee_id) return c.json({ error: "Employee account required" }, 403);
  const parsed = attendanceCheckSchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);

  const site = await db
    .prepare(`SELECT * FROM client_sites WHERE id = ?`)
    .get(parsed.data.siteId) as
    | {
        id: string;
        latitude: number | null;
        longitude: number | null;
        geofence_radius_m: number;
        qr_token: string;
        client_id: string;
      }
    | undefined;
  if (!site) return c.json({ error: "Site not found" }, 404);

  const deployment = await db
    .prepare(
      `SELECT * FROM deployments WHERE employee_id = ? AND site_id = ? AND status = 'active'`,
    )
    .get(user.employee_id, site.id);
  if (!deployment) return c.json({ error: "Not assigned to this site" }, 403);

  const today = new Date().toISOString().slice(0, 10);
  const duplicate = await db
    .prepare(
      `SELECT id FROM attendance WHERE employee_id = ? AND site_id = ? AND type = ? AND substr(recorded_at, 1, 10) = ?`,
    )
    .get(user.employee_id, site.id, parsed.data.type, today);
  if (duplicate) {
    return c.json({ error: "Duplicate attendance prevented for this type today" }, 409);
  }

  let validationStatus = "validated";
  const notes: string[] = [];
  let qrVerified = 0;

  if (parsed.data.qrToken) {
    if (parsed.data.qrToken !== site.qr_token) {
      validationStatus = "rejected";
      notes.push("QR token mismatch");
    } else {
      qrVerified = 1;
    }
  }

  if (
    site.latitude != null &&
    site.longitude != null &&
    parsed.data.latitude != null &&
    parsed.data.longitude != null
  ) {
    const distance = haversineMeters(
      site.latitude,
      site.longitude,
      parsed.data.latitude,
      parsed.data.longitude,
    );
    if (distance > site.geofence_radius_m) {
      validationStatus = "rejected";
      notes.push(`Outside geofence (${Math.round(distance)}m)`);
    }
    if (parsed.data.accuracyMeters != null && parsed.data.accuracyMeters > 100) {
      validationStatus = validationStatus === "rejected" ? "rejected" : "needs_review";
      notes.push("GPS accuracy poor");
    }
  } else if (!parsed.data.qrToken) {
    validationStatus = "needs_review";
    notes.push("Missing GPS and QR — manual review required");
  }

  const recordedAt = nowIso();
  let lateMinutes = 0;
  const shift = await db
    .prepare(`SELECT * FROM shifts WHERE employee_id = ? AND shift_date = ? LIMIT 1`)
    .get(user.employee_id, today) as { id: string; start_time: string } | undefined;
  if (parsed.data.type === "check_in" && shift) {
    const [h, m] = shift.start_time.split(":").map(Number);
    const shiftStart = new Date();
    shiftStart.setHours(h, m, 0, 0);
    const diff = Math.floor((Date.now() - shiftStart.getTime()) / 60000);
    if (diff > 5) lateMinutes = diff;
  }

  const attendanceId = id("att_");
  await db.prepare(
    `INSERT INTO attendance (
      id, employee_id, site_id, shift_id, type, recorded_at, server_validated, validation_status,
      latitude, longitude, accuracy_meters, qr_verified, late_minutes, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    attendanceId,
    user.employee_id,
    site.id,
    shift?.id || null,
    parsed.data.type,
    recordedAt,
    validationStatus,
    parsed.data.latitude ?? null,
    parsed.data.longitude ?? null,
    parsed.data.accuracyMeters ?? null,
    qrVerified,
    lateMinutes,
    notes.join("; ") || null,
    recordedAt,
  );

  if (validationStatus === "validated") {
    await notifyRole("field_supervisor", {
      title: `Attendance ${parsed.data.type.replace("_", " ")}`,
      body: `${user.full_name} ${parsed.data.type} validated`,
      category: "attendance",
      meta: { attendanceId, siteId: site.id },
    });
    if (lateMinutes > 0) {
      await notifyRole("operations_manager", {
        title: "Late attendance",
        body: `${user.full_name} checked in ${lateMinutes} minutes late`,
        category: "attendance",
        meta: { attendanceId },
      });
    }
  }

  await audit(user.id, parsed.data.type, "attendance", attendanceId, { validationStatus });
  return c.json({
    id: attendanceId,
    validationStatus,
    recordedAt,
    lateMinutes,
    notes,
    unverifiedUntilServerOk: false,
  });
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
    const body = await c.req.json();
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
    });
    return c.json({ id: correctionId }, 201);
  },
);

attendanceRoutes.post(
  "/corrections/:id/review",
  requireAuth,
  requireRoles("field_supervisor", "operations_manager", "hr_manager", "super_admin"),
  async (c) => {
    const body = await c.req.json();
    const status = body.status === "approved" ? "approved" : "rejected";
    await db.prepare(
      `UPDATE attendance_corrections SET status = ?, reviewed_by = ? WHERE id = ?`,
    ).run(status, c.get("user").id, c.req.param("id"));
    return c.json({ ok: true, status });
  },
);

attendanceRoutes.get(
  "/missed",
  requireAuth,
  requireRoles("field_supervisor", "operations_manager", "super_admin"),
  async (c) => {
    const today = new Date().toISOString().slice(0, 10);
    const missed = await db
      .prepare(
        `SELECT sh.*, e.full_name, e.id as employee_id, s.name as site_name
         FROM shifts sh
         JOIN employees e ON e.id = sh.employee_id
         JOIN client_sites s ON s.id = sh.site_id
         WHERE sh.shift_date = ? AND sh.status = 'scheduled'
         AND NOT EXISTS (
           SELECT 1 FROM attendance a
           WHERE a.employee_id = sh.employee_id AND a.site_id = sh.site_id
             AND substr(a.recorded_at, 1, 10) = sh.shift_date AND a.type = 'check_in'
             AND a.validation_status = 'validated'
         )`,
      )
      .all(today);
    return c.json({ missed });
  },
);
