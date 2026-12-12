import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { notify, notifyRole } from "../services/notifications.js";

export const replacementRoutes = new Hono();

replacementRoutes.get(
  "/",
  requireAuth,
  requireRoles("super_admin", "operations_manager", "field_supervisor", "branch_admin"),
  async (c) => {
    const rows = await db
      .prepare(
        `SELECT rr.*, s.name as site_name, e.full_name as suggested_name
         FROM replacement_requests rr
         JOIN client_sites s ON s.id = rr.site_id
         LEFT JOIN employees e ON e.id = rr.suggested_employee_id
         ORDER BY rr.created_at DESC`,
      )
      .all();
    return c.json({ replacements: rows });
  },
);

replacementRoutes.post(
  "/from-missed",
  requireAuth,
  requireRoles("field_supervisor", "operations_manager", "super_admin"),
  async (c) => {
    const body = await c.req.json();
    const replacementId = id("rep_");
    await db.prepare(
      `INSERT INTO replacement_requests (id, site_id, shift_id, reason, status, created_at)
       VALUES (?, ?, ?, ?, 'open', ?)`,
    ).run(
      replacementId,
      body.siteId,
      body.shiftId || null,
      body.reason || "Missed shift",
      nowIso(),
    );
    await notifyRole("operations_manager", {
      title: "Replacement request created",
      body: body.reason || "Missed shift coverage needed",
      category: "replacement",
      meta: { replacementId },
    }, c.get("user").organization_id);
    return c.json({ id: replacementId }, 201);
  },
);

replacementRoutes.get(
  "/:id/suggestions",
  requireAuth,
  requireRoles("operations_manager", "super_admin", "field_supervisor"),
  async (c) => {
    const replacement = await db
      .prepare(`SELECT * FROM replacement_requests WHERE id = ?`)
      .get(c.req.param("id")) as { site_id: string } | undefined;
    if (!replacement) return c.json({ error: "Not found" }, 404);
    const today = new Date().toISOString().slice(0, 10);
    const suggestions = await db
      .prepare(
        `SELECT e.id, e.full_name, e.employee_code, e.designation, e.training_status, e.verification_status
         FROM employees e
         WHERE e.status = 'active'
           AND e.verification_status = 'verified'
           AND e.id NOT IN (
             SELECT employee_id FROM deployments WHERE status = 'active' AND site_id = ?
           )
           AND e.id NOT IN (
             SELECT employee_id FROM leave_requests
             WHERE status = 'approved' AND start_date <= ? AND end_date >= ?
           )
         ORDER BY e.full_name LIMIT 10`,
      )
      .all(replacement.site_id, today, today);
    return c.json({ suggestions });
  },
);

replacementRoutes.post(
  "/:id/assign",
  requireAuth,
  requireRoles("operations_manager", "super_admin", "branch_admin"),
  async (c) => {
    const body = await c.req.json();
    const replacement = await db
      .prepare(`SELECT * FROM replacement_requests WHERE id = ?`)
      .get(c.req.param("id")) as
      | { id: string; site_id: string; shift_id: string | null; shift_date?: string | null; status: string }
      | undefined;
    if (!replacement) return c.json({ error: "Not found" }, 404);
    if (!["open", "submitted", "under_review", "candidate_identified", "approved"].includes(replacement.status)) {
      return c.json({ error: "Already handled" }, 409);
    }

    const employee = await db
      .prepare(`SELECT * FROM employees WHERE id = ?`)
      .get(body.employeeId) as { id: string; designation: string; status: string; user_id: string | null } | undefined;
    if (!employee || employee.status !== "active") return c.json({ error: "Active employee required" }, 404);

    const checkDate = replacement.shift_date || new Date().toISOString().slice(0, 10);
    const leaveConflict = await db
      .prepare(`SELECT id FROM leave_requests WHERE employee_id = ? AND status = 'approved' AND start_date <= ? AND end_date >= ?`)
      .get(employee.id, checkDate, checkDate);
    if (leaveConflict) {
      return c.json({ error: "Employee is on approved leave on target replacement date" }, 409);
    }

    const site = await db
      .prepare(`SELECT client_id FROM client_sites WHERE id = ?`)
      .get(replacement.site_id) as { client_id: string };

    const deploymentId = id("dep_");
    await db.transaction(async () => {
      await db.prepare(
        `INSERT INTO deployments (id, client_id, site_id, employee_id, designation, shift_start, shift_end, start_date, status)
         VALUES (?, ?, ?, ?, ?, '08:00', '20:00', ?, 'active')`,
      ).run(
        deploymentId,
        site.client_id,
        replacement.site_id,
        employee.id,
        employee.designation,
        checkDate,
      );

      await db.prepare(
        `UPDATE replacement_requests SET status = 'assigned', assigned_employee_id = ?, approved_by = ?, suggested_employee_id = COALESCE(suggested_employee_id, ?) WHERE id = ?`,
      ).run(employee.id, c.get("user").id, employee.id, replacement.id);

      if (replacement.shift_id) {
        await db.prepare(
          `UPDATE shifts SET uncovered = 0, status = 'scheduled', employee_id = ? WHERE id = ?`,
        ).run(employee.id, replacement.shift_id);
      } else {
        await db.prepare(
          `UPDATE shifts SET uncovered = 0, status = 'scheduled', employee_id = ? WHERE site_id = ? AND uncovered = 1`,
        ).run(employee.id, replacement.site_id);
      }
    })();

    if (employee.user_id) {
      await notify({
        userId: employee.user_id,
        title: "Replacement assignment",
        body: "You have been assigned as replacement coverage.",
        category: "replacement",
        meta: { deploymentId },
      });
    }
    const clients = await db
      .prepare(`SELECT id FROM users WHERE client_id = ?`)
      .all(site.client_id) as Array<{ id: string }>;
    for (const u of clients) {
      await notify({
        userId: u.id,
        title: "Coverage updated",
        body: "A replacement has been assigned to your site.",
        category: "replacement",
        meta: { replacementId: replacement.id },
      });
    }
    await audit(c.get("user").id, "assign", "replacement", replacement.id);
    return c.json({ ok: true, deploymentId });
  },
);
