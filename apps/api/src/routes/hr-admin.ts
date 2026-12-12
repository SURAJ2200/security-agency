import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAdmin, requireAuth, requirePermission } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";

export const hrAdminRoutes = new Hono();

hrAdminRoutes.use("*", requireAuth, requireAdmin);

hrAdminRoutes.get("/leave-requests", requirePermission("hr", "view"), async (c) => {
  const rows = await db
    .prepare(
      `SELECT lr.*, e.full_name, e.employee_code, lt.name as leave_type
       FROM leave_requests lr
       JOIN employees e ON e.id = lr.employee_id
       JOIN leave_types lt ON lt.id = lr.leave_type_id
       ORDER BY lr.created_at DESC`,
    )
    .all();
  return c.json({ requests: rows });
});

hrAdminRoutes.post("/leave-requests", requirePermission("hr", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    employeeId: string;
    leaveTypeId: string;
    startDate: string;
    endDate: string;
    reason: string;
  };
  if (!body.employeeId || !body.leaveTypeId || !body.startDate || !body.endDate || !body.reason) {
    return c.json({ error: "All fields are required" }, 400);
  }
  if (body.endDate < body.startDate) {
    return c.json({ error: "End date must be on or after start date" }, 400);
  }
  const days = Math.max(
    1,
    Math.round((new Date(body.endDate).getTime() - new Date(body.startDate).getTime()) / 86400_000) + 1,
  );
  const bal = await db
    .prepare(`SELECT balance_days FROM leave_balances WHERE employee_id = ? AND leave_type_id = ?`)
    .get(body.employeeId, body.leaveTypeId) as { balance_days: number } | undefined;
  if (bal && bal.balance_days < days) {
    return c.json({ error: `Insufficient leave balance (${bal.balance_days} days available)` }, 400);
  }

  const leaveId = id("lv_");
  await db.prepare(
    `INSERT INTO leave_requests (id, employee_id, leave_type_id, start_date, end_date, reason, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`,
  ).run(leaveId, body.employeeId, body.leaveTypeId, body.startDate, body.endDate, body.reason, nowIso());
  await auditExtended({
    actorUserId: user.id,
    action: "leave_request_created_by_admin",
    entityType: "leave_request",
    entityId: leaveId,
    organizationId: user.organization_id,
  });
  return c.json({ id: leaveId }, 201);
});

hrAdminRoutes.get("/leave-balances", requirePermission("hr", "view"), async (c) => {
  const rows = await db
    .prepare(
      `SELECT lb.*, e.full_name, e.employee_code, lt.name as leave_type, lt.code as leave_code
       FROM leave_balances lb
       JOIN employees e ON e.id = lb.employee_id
       JOIN leave_types lt ON lt.id = lb.leave_type_id
       ORDER BY e.full_name`,
    )
    .all();
  return c.json({ balances: rows });
});

hrAdminRoutes.get("/leave-policies", requirePermission("hr", "view"), async (c) => {
  const types = await db.prepare(`SELECT * FROM leave_types ORDER BY name`).all();
  return c.json({ policies: types });
});

hrAdminRoutes.post("/leave-policies", requirePermission("hr", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    code: string;
    name: string;
    annualQuota: number;
  };
  if (!body.code || !body.name) return c.json({ error: "code and name required" }, 400);
  const ltId = id("lt_");
  await db.prepare(`INSERT INTO leave_types (id, code, name, annual_quota) VALUES (?, ?, ?, ?)`).run(
    ltId,
    body.code.toUpperCase(),
    body.name,
    body.annualQuota ?? 12,
  );
  return c.json({ id: ltId }, 201);
});

hrAdminRoutes.get("/holidays", requirePermission("hr", "view"), async (c) => {
  const user = c.get("user");
  const holidays = await db
    .prepare(`SELECT * FROM holidays WHERE organization_id = ? ORDER BY holiday_date ASC`)
    .all(user.organization_id);
  return c.json({ holidays });
});

hrAdminRoutes.post("/holidays", requirePermission("hr", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    name: string;
    holidayDate: string;
    holidayType?: string;
  };
  if (!body.name || !body.holidayDate) return c.json({ error: "name and holidayDate required" }, 400);
  const hId = id("hol_");
  await db.prepare(
    `INSERT INTO holidays (id, organization_id, branch_id, name, holiday_date, holiday_type)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(hId, user.organization_id, user.branch_id ?? null, body.name, body.holidayDate, body.holidayType ?? "national");
  return c.json({ id: hId }, 201);
});

// Grievances (Confidential — restricted to manage_confidential)
hrAdminRoutes.get("/grievances", requirePermission("hr", "manage_confidential"), async (c) => {
  const rows = await db
    .prepare(
      `SELECT g.*, e.full_name, e.employee_code
       FROM grievances g
       JOIN employees e ON e.id = g.employee_id
       ORDER BY g.created_at DESC`,
    )
    .all();
  return c.json({ grievances: rows });
});

hrAdminRoutes.post("/grievances", requirePermission("hr", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    employeeId: string;
    category: string;
    description: string;
    priority?: string;
  };
  if (!body.employeeId || !body.category || !body.description) {
    return c.json({ error: "employeeId, category, and description are required" }, 400);
  }
  const gId = id("grv_");
  const code = `GRV-${id("").slice(0, 6).toUpperCase()}`;
  await db.prepare(
    `INSERT INTO grievances (id, grievance_code, employee_id, category, description, priority, status)
     VALUES (?, ?, ?, ?, ?, ?, 'open')`,
  ).run(gId, code, body.employeeId, body.category, body.description, body.priority ?? "medium");
  return c.json({ id: gId, grievanceCode: code }, 201);
});

hrAdminRoutes.post("/grievances/:id/resolve", requirePermission("hr", "manage_confidential"), async (c) => {
  const { resolution } = (await c.req.json().catch(() => ({}))) as { resolution?: string };
  await db.prepare(`UPDATE grievances SET status = 'resolved', resolution = ? WHERE id = ?`).run(
    resolution ?? "Resolved by HR",
    c.req.param("id"),
  );
  return c.json({ ok: true });
});
