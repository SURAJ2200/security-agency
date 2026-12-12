import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAdmin, requireAuth, requirePermission } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";
import { notify } from "../services/notifications.js";

export const deploymentRoutes = new Hono();
export const rosterRoutes = new Hono();

deploymentRoutes.use("*", requireAuth, requireAdmin);
rosterRoutes.use("*", requireAuth, requireAdmin);

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function intervalsOverlap(s1: string, e1: string, s2: string, e2: string): boolean {
  const start1 = toMinutes(s1);
  let end1 = toMinutes(e1);
  if (end1 <= start1) end1 += 1440; // overnight
  const start2 = toMinutes(s2);
  let end2 = toMinutes(e2);
  if (end2 <= start2) end2 += 1440;
  return start1 < end2 && start2 < end1;
}

// --- Deployment Plans ---
deploymentRoutes.get("/plans", requirePermission("deployments", "view"), async (c) => {
  const plans = await db
    .prepare(
      `SELECT dp.*, cl.name as client_name, s.name as site_name, ctr.contract_code,
         sup.full_name as supervisor_name,
         (SELECT COUNT(*) FROM deployments d WHERE d.contract_id = dp.contract_id AND d.site_id = dp.site_id AND d.status = 'active') as assigned_count
       FROM deployment_plans dp
       JOIN clients cl ON cl.id = dp.client_id
       JOIN client_sites s ON s.id = dp.site_id
       JOIN contracts ctr ON ctr.id = dp.contract_id
       LEFT JOIN employees sup ON sup.id = dp.supervisor_id
       ORDER BY dp.created_at DESC`,
    )
    .all() as Array<any>;

  return c.json({
    plans: plans.map((p) => ({
      ...p,
      vacancies: Math.max(0, (p.required_guards || 0) - (p.assigned_count || 0)),
    })),
  });
});

deploymentRoutes.post("/plans", requirePermission("deployments", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    contractId: string;
    siteId: string;
    requiredGuards: number;
    requiredSupervisors?: number;
    supervisorId?: string;
    startDate: string;
    endDate?: string;
  };
  if (!body.contractId || !body.siteId || !body.startDate) {
    return c.json({ error: "contractId, siteId, and startDate are required" }, 400);
  }
  const ctr = await db.prepare(`SELECT * FROM contracts WHERE id = ?`).get(body.contractId) as
    | { id: string; client_id: string; status: string; end_date: string }
    | undefined;
  if (!ctr) return c.json({ error: "Contract not found" }, 404);
  if (!["approved", "active"].includes(ctr.status) || ctr.end_date < new Date().toISOString().slice(0, 10)) {
    return c.json({ error: "Contract is not active or has expired" }, 400);
  }

  const planId = id("dp_");
  const planCode = `DEP-${id("").slice(0, 6).toUpperCase()}`;
  await db.prepare(
    `INSERT INTO deployment_plans (id, plan_code, contract_id, client_id, site_id, required_guards, required_supervisors, supervisor_id, start_date, end_date, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'partial_staffing')`,
  ).run(
    planId,
    planCode,
    ctr.id,
    ctr.client_id,
    body.siteId,
    body.requiredGuards ?? 1,
    body.requiredSupervisors ?? 0,
    body.supervisorId ?? null,
    body.startDate,
    body.endDate ?? ctr.end_date,
  );
  await auditExtended({
    actorUserId: user.id,
    action: "deployment_plan_created",
    entityType: "deployment_plan",
    entityId: planId,
    organizationId: user.organization_id,
    newValue: { planCode, siteId: body.siteId, requiredGuards: body.requiredGuards },
  });
  return c.json({ id: planId, planCode }, 201);
});

// --- Site Assignments ---
deploymentRoutes.get("/assignments", requirePermission("deployments", "view"), async (c) => {
  const assignments = await db
    .prepare(
      `SELECT d.*, e.full_name, e.employee_code, s.name as site_name, cl.name as client_name, ctr.contract_code
       FROM deployments d
       JOIN employees e ON e.id = d.employee_id
       JOIN client_sites s ON s.id = d.site_id
       JOIN clients cl ON cl.id = d.client_id
       LEFT JOIN contracts ctr ON ctr.id = d.contract_id
       ORDER BY d.created_at DESC`,
    )
    .all();
  return c.json({ assignments });
});

deploymentRoutes.post("/assignments", requirePermission("deployments", "assign"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    contractId: string;
    siteId: string;
    employeeId: string;
    supervisorId?: string;
    shiftStart?: string;
    shiftEnd?: string;
    startDate?: string;
  };
  if (!body.contractId || !body.siteId || !body.employeeId) {
    return c.json({ error: "contractId, siteId, and employeeId are required" }, 400);
  }
  const ctr = await db.prepare(`SELECT * FROM contracts WHERE id = ?`).get(body.contractId) as
    | { id: string; client_id: string; status: string; end_date: string; start_date: string }
    | undefined;
  if (!ctr || !["approved", "active"].includes(ctr.status) || ctr.end_date < new Date().toISOString().slice(0, 10)) {
    return c.json({ error: "Cannot assign to an inactive or expired contract" }, 400);
  }

  const emp = await db.prepare(`SELECT * FROM employees WHERE id = ?`).get(body.employeeId) as
    | { id: string; status: string; designation: string; user_id: string | null }
    | undefined;
  if (!emp) return c.json({ error: "Employee not found" }, 404);
  if (emp.status !== "active") {
    return c.json({ error: "Inactive or draft employees cannot be deployed" }, 400);
  }

  const dup = await db
    .prepare(`SELECT id FROM deployments WHERE employee_id = ? AND site_id = ? AND status = 'active'`)
    .get(emp.id, body.siteId);
  if (dup) return c.json({ error: "Employee already has an active assignment at this site" }, 409);

  const assignmentStart = body.startDate ||
    [ctr.start_date, new Date().toISOString().slice(0, 10)]
      .map(value => String(value).slice(0, 10))
      .sort()[1];

  if (!/^\d{4}-\d{2}-\d{2}$/.test(assignmentStart) ||
      assignmentStart < String(ctr.start_date).slice(0, 10) ||
      assignmentStart > String(ctr.end_date).slice(0, 10)) {
    return c.json({
      error: "Assignment date must be within the contract period"
    }, 400);
  }

  const depId = id("dep_");
  await db.prepare(
    `INSERT INTO deployments (id, contract_id, client_id, site_id, employee_id, supervisor_id, designation, shift_start, shift_end, start_date, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
  ).run(
    depId,
    ctr.id,
    ctr.client_id,
    body.siteId,
    emp.id,
    body.supervisorId ?? null,
    emp.designation,
    body.shiftStart || "08:00",
    body.shiftEnd || "20:00",
    assignmentStart,
  );

  // Update deployment plan status if fully staffed
  const plan = await db
    .prepare(`SELECT id, required_guards FROM deployment_plans WHERE contract_id = ? AND site_id = ?`)
    .get(ctr.id, body.siteId) as { id: string; required_guards: number } | undefined;
  if (plan) {
    const count = (
      await db
        .prepare(`SELECT COUNT(*) as c FROM deployments WHERE contract_id = ? AND site_id = ? AND status = 'active'`)
        .get(ctr.id, body.siteId) as { c: number }
    ).c;
    await db.prepare(`UPDATE deployment_plans SET status = ? WHERE id = ?`).run(
      count >= plan.required_guards ? "active" : "partial_staffing",
      plan.id,
    );
  }

  if (emp.user_id) {
    await notify({
      userId: emp.user_id,
      title: "Deployment assigned",
      body: "You have been assigned to a client site.",
      category: "deployment",
      meta: { depId, siteId: body.siteId },
    });
  }
  await auditExtended({
    actorUserId: user.id,
    action: "workforce_assigned",
    entityType: "deployment",
    entityId: depId,
    organizationId: user.organization_id,
    newValue: { employeeId: emp.id, siteId: body.siteId },
  });
  return c.json({ id: depId }, 201);
});

deploymentRoutes.post("/assignments/:id/release", requirePermission("deployments", "edit"), async (c) => {
  const depId = c.req.param("id");
  await db.prepare(`UPDATE deployments SET status = 'released', end_date = ? WHERE id = ?`).run(
    new Date().toISOString().slice(0, 10),
    depId,
  );
  return c.json({ ok: true });
});

deploymentRoutes.get("/availability", requirePermission("deployments", "view"), async (c) => {
  const today = new Date().toISOString().slice(0, 10);
  const employees = await db
    .prepare(
      `SELECT e.id, e.employee_code, e.full_name, e.designation, e.status, e.verification_status, e.training_status,
         b.name as branch_name,
         (SELECT COUNT(*) FROM deployments d WHERE d.employee_id = e.id AND d.status = 'active') as active_assignments,
         (SELECT COUNT(*) FROM leave_requests lr WHERE lr.employee_id = e.id AND lr.status = 'approved' AND lr.start_date <= ? AND lr.end_date >= ?) as on_leave_today
       FROM employees e
       LEFT JOIN branches b ON b.id = e.branch_id
       WHERE e.status = 'active'
       ORDER BY active_assignments ASC, e.full_name ASC`,
    )
    .all(today, today);
  return c.json({ workforce: employees });
});

deploymentRoutes.get("/changes", requirePermission("deployments", "view"), async (c) => {
  const changes = await db.prepare(`SELECT * FROM deployment_change_requests ORDER BY created_at DESC`).all();
  return c.json({ changes });
});

// --- Shift Templates & Duty Roster ---
rosterRoutes.get("/templates", requirePermission("rosters", "view"), async (c) => {
  const templates = await db
    .prepare(
      `SELECT t.*, s.name as site_name FROM shift_templates t LEFT JOIN client_sites s ON s.id = t.site_id ORDER BY t.name`,
    )
    .all();
  return c.json({ templates });
});

rosterRoutes.post("/templates", requirePermission("rosters", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    code: string;
    name: string;
    siteId?: string;
    startTime: string;
    endTime: string;
    breakMinutes?: number;
    graceMinutes?: number;
  };
  if (!body.code || !body.name || !body.startTime || !body.endTime) {
    return c.json({ error: "code, name, startTime, and endTime are required" }, 400);
  }
  const tplId = id("stpl_");
  const isOvernight = toMinutes(body.endTime) <= toMinutes(body.startTime) ? 1 : 0;
  await db.prepare(
    `INSERT INTO shift_templates (id, site_id, code, name, start_time, end_time, is_overnight, break_minutes, grace_minutes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    tplId,
    body.siteId ?? null,
    body.code.toUpperCase(),
    body.name,
    body.startTime,
    body.endTime,
    isOvernight,
    body.breakMinutes ?? 30,
    body.graceMinutes ?? 15,
  );
  return c.json({ id: tplId, isOvernight: isOvernight === 1 }, 201);
});

rosterRoutes.get("/shifts", requirePermission("rosters", "view"), async (c) => {
  const date = c.req.query("date");
  let sql = `
    SELECT sh.*, e.full_name as employee_name, e.employee_code, s.name as site_name
    FROM shifts sh
    LEFT JOIN employees e ON e.id = sh.employee_id
    JOIN client_sites s ON s.id = sh.site_id
    WHERE 1=1
  `;
  const params: unknown[] = [];
  if (date) {
    sql += ` AND sh.shift_date = ?`;
    params.push(date);
  }
  sql += ` ORDER BY sh.shift_date DESC, sh.start_time ASC LIMIT 200`;
  return c.json({ shifts: await db.prepare(sql).all(...params) });
});

rosterRoutes.post("/shifts", requirePermission("rosters", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    deploymentId: string;
    siteId: string;
    employeeId?: string | null;
    shiftDate: string;
    startTime: string;
    endTime: string;
  };
  if (!body.deploymentId || !body.siteId || !body.shiftDate || !body.startTime || !body.endTime) {
    return c.json({ error: "deploymentId, siteId, shiftDate, startTime, and endTime are required" }, 400);
  }

  if (body.employeeId) {
    const emp = await db.prepare(`SELECT status FROM employees WHERE id = ?`).get(body.employeeId) as
      | { status: string }
      | undefined;
    if (!emp || emp.status !== "active") {
      return c.json({ error: "Cannot schedule inactive employee" }, 400);
    }

    const leaveConflict = await db
      .prepare(
        `SELECT id FROM leave_requests WHERE employee_id = ? AND status = 'approved' AND start_date <= ? AND end_date >= ?`,
      )
      .get(body.employeeId, body.shiftDate, body.shiftDate);
    if (leaveConflict) {
      return c.json({ error: "Employee is on approved leave on this date" }, 409);
    }

    const existingShifts = await db
      .prepare(`SELECT start_time, end_time FROM shifts WHERE employee_id = ? AND shift_date = ? AND status != 'cancelled'`)
      .all(body.employeeId, body.shiftDate) as Array<{ start_time: string; end_time: string }>;

    for (const s of existingShifts) {
      if (intervalsOverlap(body.startTime, body.endTime, s.start_time, s.end_time)) {
        return c.json({ error: "Overlapping shift conflict detected for employee" }, 409);
      }
    }
  }

  const shiftId = id("sh_");
  const uncovered = body.employeeId ? 0 : 1;
  await db.prepare(
    `INSERT INTO shifts (id, deployment_id, site_id, employee_id, shift_date, start_time, end_time, status, uncovered)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled', ?)`,
  ).run(
    shiftId,
    body.deploymentId,
    body.siteId,
    body.employeeId ?? null,
    body.shiftDate,
    body.startTime,
    body.endTime,
    uncovered,
  );
  return c.json({ id: shiftId, uncovered: uncovered === 1 }, 201);
});

rosterRoutes.get("/uncovered", requirePermission("rosters", "view"), async (c) => {
  const shifts = await db
    .prepare(
      `SELECT sh.*, s.name as site_name, cl.name as client_name
       FROM shifts sh
       JOIN client_sites s ON s.id = sh.site_id
       JOIN clients cl ON cl.id = s.client_id
       WHERE sh.uncovered = 1
       ORDER BY sh.shift_date ASC`,
    )
    .all();
  return c.json({ uncoveredShifts: shifts });
});

rosterRoutes.get("/changes", requirePermission("rosters", "view"), async (c) => {
  const changes = await db
    .prepare(
      `SELECT scr.*, sh.shift_date, sh.start_time, sh.end_time
       FROM shift_change_requests scr
       JOIN shifts sh ON sh.id = scr.shift_id
       ORDER BY scr.created_at DESC`,
    )
    .all();
  return c.json({ changes });
});
