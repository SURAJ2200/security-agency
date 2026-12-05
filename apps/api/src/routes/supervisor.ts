import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAuth, requireRoles } from "../middleware/auth.js";

export const supervisorRoutes = new Hono();

supervisorRoutes.use(
  "*",
  requireAuth,
  requireRoles("field_supervisor", "operations_manager", "super_admin", "branch_admin"),
);

supervisorRoutes.get("/dashboard", (c) => {
  const user = c.get("user");
  const supervisorEmployeeId = user.employee_id;
  const sites = supervisorEmployeeId
    ? db
        .prepare(
          `SELECT DISTINCT s.* FROM client_sites s
           JOIN deployments d ON d.site_id = s.id
           WHERE d.supervisor_id = ? AND d.status = 'active'`,
        )
        .all(supervisorEmployeeId)
    : db.prepare(`SELECT * FROM client_sites`).all();

  const today = new Date().toISOString().slice(0, 10);
  const onDuty = db
    .prepare(
      `SELECT COUNT(DISTINCT employee_id) as c FROM attendance
       WHERE date(recorded_at) = ? AND type = 'check_in' AND validation_status = 'validated'`,
    )
    .get(today) as { c: number };
  const uncovered = db
    .prepare(`SELECT COUNT(*) as c FROM shifts WHERE shift_date = ? AND uncovered = 1`)
    .get(today) as { c: number };
  const pendingLeave = db
    .prepare(`SELECT COUNT(*) as c FROM leave_requests WHERE status = 'pending'`)
    .get() as { c: number };
  const openIncidents = db
    .prepare(`SELECT COUNT(*) as c FROM incidents WHERE status NOT IN ('resolved','closed')`)
    .get() as { c: number };

  return c.json({
    sites,
    metrics: {
      onDuty: onDuty.c,
      uncoveredShifts: uncovered.c,
      pendingLeave: pendingLeave.c,
      openIncidents: openIncidents.c,
    },
  });
});

supervisorRoutes.get("/workers", (c) => {
  const siteId = c.req.query("siteId");
  const rows = siteId
    ? db
        .prepare(
          `SELECT e.id, e.full_name, e.employee_code, e.designation, d.shift_start, d.shift_end, d.site_id
           FROM deployments d JOIN employees e ON e.id = d.employee_id
           WHERE d.site_id = ? AND d.status = 'active'`,
        )
        .all(siteId)
    : db
        .prepare(
          `SELECT e.id, e.full_name, e.employee_code, e.designation, d.shift_start, d.shift_end, d.site_id
           FROM deployments d JOIN employees e ON e.id = d.employee_id
           WHERE d.status = 'active'`,
        )
        .all();
  return c.json({ workers: rows });
});

supervisorRoutes.post("/inspections", async (c) => {
  const user = c.get("user");
  if (!user.employee_id) return c.json({ error: "Supervisor employee profile required" }, 400);
  const body = await c.req.json();
  const inspectionId = id("insp_");
  db.prepare(
    `INSERT INTO site_inspections (id, site_id, supervisor_id, findings, uniform_compliant, equipment_compliant, photo_paths, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    inspectionId,
    body.siteId,
    user.employee_id,
    body.findings,
    body.uniformCompliant === false ? 0 : 1,
    body.equipmentCompliant === false ? 0 : 1,
    JSON.stringify(body.photoPaths || []),
    nowIso(),
  );
  return c.json({ id: inspectionId }, 201);
});

supervisorRoutes.post("/patrols", async (c) => {
  const user = c.get("user");
  if (!user.employee_id) return c.json({ error: "Employee profile required" }, 400);
  const body = await c.req.json();
  const checkpoint = db
    .prepare(`SELECT * FROM patrol_checkpoints WHERE qr_token = ? OR id = ?`)
    .get(body.qrToken || body.checkpointId, body.checkpointId) as { id: string } | undefined;
  if (!checkpoint) return c.json({ error: "Checkpoint not found" }, 404);
  const logId = id("plog_");
  db.prepare(
    `INSERT INTO patrol_logs (id, checkpoint_id, employee_id, scanned_at, notes) VALUES (?, ?, ?, ?, ?)`,
  ).run(logId, checkpoint.id, user.employee_id, nowIso(), body.notes || null);
  return c.json({ id: logId }, 201);
});

supervisorRoutes.get("/patrols", (c) => {
  const siteId = c.req.query("siteId");
  const checkpoints = siteId
    ? db.prepare(`SELECT * FROM patrol_checkpoints WHERE site_id = ? ORDER BY sequence_no`).all(siteId)
    : db.prepare(`SELECT * FROM patrol_checkpoints ORDER BY sequence_no`).all();
  const logs = db
    .prepare(
      `SELECT pl.*, pc.name as checkpoint_name FROM patrol_logs pl
       JOIN patrol_checkpoints pc ON pc.id = pl.checkpoint_id
       ORDER BY pl.scanned_at DESC LIMIT 50`,
    )
    .all();
  return c.json({ checkpoints, logs });
});
