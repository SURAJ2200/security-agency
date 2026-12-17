import { Hono } from "hono";
import { leaveRequestSchema } from "@sentricore/shared";
import { db, id, nowIso } from "../db/index.js";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { enqueueTimesheetRecalculation } from "../services/attendance-timesheet-engine.js";
import { resolveDataScope } from "../services/data-isolation.js";
import { notify, notifyRole } from "../services/notifications.js";

export const leaveRoutes = new Hono();

leaveRoutes.get("/types", requireAuth, async (c) => {
  const types = await db.prepare(`SELECT * FROM leave_types`).all();
  return c.json({ types });
});

leaveRoutes.post("/", requireAuth, async (c) => {
  const user = c.get("user");
  if (!user.employee_id) return c.json({ error: "Employee required" }, 403);
  const parsed = leaveRequestSchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  if (parsed.data.endDate < parsed.data.startDate) {
    return c.json({ error: "Invalid date range" }, 400);
  }
  const leaveId = id("lv_");
  await db.prepare(
    `INSERT INTO leave_requests (id, employee_id, leave_type_id, start_date, end_date, reason, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
  ).run(
    leaveId,
    user.employee_id,
    parsed.data.leaveTypeId,
    parsed.data.startDate,
    parsed.data.endDate,
    parsed.data.reason,
    nowIso(),
  );
  await notifyRole("field_supervisor", {
    title: "Leave request pending",
    body: `${user.full_name} requested leave`,
    category: "leave",
    meta: { leaveId },
  }, c.get("user").organization_id);
  return c.json({ id: leaveId, status: "pending" }, 201);
});

leaveRoutes.get("/mine", requireAuth, async (c) => {
  const user = c.get("user");
  const rows = await db
    .prepare(
      `SELECT lr.*, lt.name as leave_type FROM leave_requests lr
       JOIN leave_types lt ON lt.id = lr.leave_type_id
       WHERE lr.employee_id = ? ORDER BY lr.created_at DESC`,
    )
    .all(user.employee_id);
  return c.json({ requests: rows });
});

leaveRoutes.get(
  "/pending",
  requireAuth,
  requireRoles("field_supervisor", "hr_manager", "operations_manager", "super_admin"),
  async (c) => {
    const user = c.get("user");
    if (user.role === "field_supervisor") {
      const empId = user.employee_id || "__none__";
      const rows = await db
        .prepare(
          `SELECT DISTINCT lr.*, lt.name as leave_type, e.full_name
           FROM leave_requests lr
           JOIN leave_types lt ON lt.id = lr.leave_type_id
           JOIN employees e ON e.id = lr.employee_id
           JOIN deployments d ON d.employee_id = e.id AND d.status = 'active'
           LEFT JOIN supervisor_site_assignments ssa ON ssa.supervisor_employee_id = ? AND ssa.site_id = d.site_id
           WHERE lr.status = 'pending'
             AND (d.supervisor_id = ? OR ssa.status = 'active')
           ORDER BY lr.created_at ASC`,
        )
        .all(empId, empId);
      return c.json({ requests: rows });
    }
    const rows = await db
      .prepare(
        `SELECT lr.*, lt.name as leave_type, e.full_name
         FROM leave_requests lr
         JOIN leave_types lt ON lt.id = lr.leave_type_id
         JOIN employees e ON e.id = lr.employee_id
         WHERE lr.status = 'pending'
         ORDER BY lr.created_at ASC`,
      )
      .all();
    return c.json({ requests: rows });
  },
);

leaveRoutes.post(
  "/:id/review",
  requireAuth,
  requireRoles("hr_manager", "operations_manager", "super_admin", "branch_admin"),
  async (c) => {
    const body = await c.req.json();
    const status = body.status === "approved" ? "approved" : "rejected";
    const leave = await db
      .prepare(`SELECT * FROM leave_requests WHERE id = ?`)
      .get(c.req.param("id")) as
      | {
          id: string;
          employee_id: string;
          leave_type_id: string;
          start_date: string;
          end_date: string;
          status: string;
        }
      | undefined;
    if (!leave) return c.json({ error: "Not found" }, 404);
    if (leave.status !== "pending") return c.json({ error: "Already reviewed" }, 409);

    await db.prepare(
      `UPDATE leave_requests SET status = ?, reviewed_by = ?, review_notes = ? WHERE id = ?`,
    ).run(status, c.get("user").id, body.notes || null, leave.id);

    if (status === "approved") {
      const start = new Date(leave.start_date);
      const end = new Date(leave.end_date);
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const day = d.toISOString().slice(0, 10);
        await db.prepare(
          `UPDATE shifts SET uncovered = 1, status = 'uncovered' WHERE employee_id = ? AND shift_date = ?`,
        ).run(leave.employee_id, day);
      }
      await db.prepare(
        `UPDATE leave_balances SET balance_days = balance_days - 1 WHERE employee_id = ? AND leave_type_id = ? AND balance_days > 0`,
      ).run(leave.employee_id, leave.leave_type_id);

      const site = await db
        .prepare(
          `SELECT site_id FROM deployments WHERE employee_id = ? AND status = 'active' LIMIT 1`,
        )
        .get(leave.employee_id) as { site_id: string } | undefined;
      if (site) {
        const replacementId = id("rep_");
        await db.prepare(
          `INSERT INTO replacement_requests (id, site_id, leave_request_id, reason, status, created_at)
           VALUES (?, ?, ?, ?, 'open', ?)`,
        ).run(
          replacementId,
          site.site_id,
          leave.id,
          "Approved leave created uncovered shift",
          nowIso(),
        );
        await notifyRole("operations_manager", {
          title: "Replacement required",
          body: "Approved leave flagged uncovered shifts",
          category: "replacement",
          meta: { replacementId },
        }, c.get("user").organization_id);
      }
    }

    const emp = await db
      .prepare(`SELECT user_id, full_name, organization_id, branch_id, data_scope FROM employees WHERE id = ?`)
      .get(leave.employee_id) as { user_id: string | null; full_name: string; organization_id: string; branch_id?: string | null; data_scope?: string };
    if (status === "approved" && emp?.organization_id) {
      const start = new Date(leave.start_date);
      const end = new Date(leave.end_date);
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        await enqueueTimesheetRecalculation({
          organizationId: emp.organization_id,
          branchId: emp.branch_id ?? null,
          dataScope: resolveDataScope(emp.data_scope),
          employeeId: leave.employee_id,
          dutyDate: d.toISOString().slice(0, 10),
          sourceEvent: "leave_approved",
          sourceEntityId: leave.id,
        });
      }
    }
    if (emp.user_id) {
      await notify({
        userId: emp.user_id,
        title: `Leave ${status}`,
        body: `Your leave request was ${status}`,
        category: "leave",
        meta: { leaveId: leave.id },
      });
    }
    await audit(c.get("user").id, status, "leave_request", leave.id);
    return c.json({ ok: true, status });
  },
);

leaveRoutes.post("/:id/cancel", requireAuth, async (c) => {
  const user = c.get("user");
  const leave = await db
    .prepare(`SELECT * FROM leave_requests WHERE id = ?`)
    .get(c.req.param("id")) as { id: string; employee_id: string; status: string } | undefined;
  if (!leave || leave.employee_id !== user.employee_id) return c.json({ error: "Not found" }, 404);
  if (leave.status !== "pending") return c.json({ error: "Only pending leave can be cancelled" }, 409);
  await db.prepare(`UPDATE leave_requests SET status = 'cancelled' WHERE id = ?`).run(leave.id);
  return c.json({ ok: true });
});
