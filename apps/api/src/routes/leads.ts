import { Hono } from "hono";
import { contactLeadSchema } from "@sentricore/shared";
import { z } from "zod";
import { db, id, nowIso } from "../db/index.js";
import { requireAuth, requirePermission, requireRoles } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";
import { notify, notifyRole } from "../services/notifications.js";

export const leadRoutes = new Hono();

const LEAD_TRANSITIONS: Record<string, string[]> = {
  new: ["assigned", "contacted", "qualified", "lost"],
  assigned: ["contacted", "qualified", "follow_up", "lost"],
  contacted: ["qualified", "quotation_sent", "follow_up", "lost"],
  qualified: ["quotation_sent", "negotiation", "follow_up", "won", "lost"],
  proposal: ["negotiation", "follow_up", "won", "lost"],
  quotation_sent: ["negotiation", "follow_up", "won", "lost"],
  negotiation: ["quotation_sent", "follow_up", "won", "lost"],
  follow_up: ["contacted", "qualified", "quotation_sent", "negotiation", "won", "lost"],
  won: [],
  lost: ["assigned", "contacted", "follow_up"],
};

const adminLeadSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(6),
  organization: z.string().optional().nullable(),
  industry: z.string().optional().nullable(),
  service_requirement: z.string().optional().nullable(),
  estimated_manpower: z.number().int().min(0).default(0),
  location: z.string().optional().nullable(),
  priority: z.enum(["low", "medium", "high"]).default("medium"),
  source: z.string().default("direct"),
  message: z.string().optional().nullable(),
  next_follow_up: z.string().optional().nullable(),
  assigned_to: z.string().optional().nullable(),
});

// Public intake
leadRoutes.post("/", async (c) => {
  const parsed = contactLeadSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const leadId = id("lead_");
  const leadCode = `LD-${id("").slice(0, 6).toUpperCase()}`;
  db.prepare(
    `INSERT INTO leads (id, lead_code, name, email, phone, organization, message, source, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?)`,
  ).run(
    leadId,
    leadCode,
    parsed.data.name,
    parsed.data.email,
    parsed.data.phone,
    parsed.data.organization || null,
    parsed.data.message,
    parsed.data.source,
    nowIso(),
    nowIso(),
  );
  notifyRole("sales_manager", {
    title: "New lead received",
    body: `${parsed.data.name} submitted a ${parsed.data.source} inquiry.`,
    category: "lead",
    meta: { leadId },
  });
  return c.json({ id: leadId, leadCode, status: "new" }, 201);
});

leadRoutes.get(
  "/executives",
  requireAuth,
  requireRoles("super_admin", "branch_admin", "sales_manager", "operations_manager"),
  (c) => {
    const executives = db
      .prepare(
        `SELECT id, full_name, email, role
         FROM users
         WHERE is_active = 1
           AND role IN ('super_admin', 'branch_admin', 'sales_manager', 'operations_manager')
         ORDER BY full_name ASC`,
      )
      .all();
    return c.json({ executives });
  },
);

leadRoutes.get(
  "/",
  requireAuth,
  requireRoles("super_admin", "branch_admin", "sales_manager", "operations_manager"),
  (c) => {
    const status = c.req.query("status");
    let sql = `
      SELECT l.*, u.full_name as assigned_name
      FROM leads l
      LEFT JOIN users u ON u.id = l.assigned_to
      WHERE 1=1
    `;
    const params: unknown[] = [];
    if (status && status !== "all") {
      sql += ` AND l.status = ?`;
      params.push(status);
    }
    sql += ` ORDER BY l.created_at DESC`;
    const leads = db.prepare(sql).all(...params);
    return c.json({ leads });
  },
);

leadRoutes.post("/admin", requireAuth, requirePermission("crm", "create"), async (c) => {
  const actor = c.get("user");
  const parsed = adminLeadSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;
  const leadId = id("lead_");
  const leadCode = `LD-${id("").slice(0, 6).toUpperCase()}`;
  const assignedTo = d.assigned_to?.trim() || null;
  const initialStatus = assignedTo ? "assigned" : "new";
  db.prepare(
    `INSERT INTO leads (
       id, lead_code, name, email, phone, organization, industry, service_requirement,
       estimated_manpower, location, priority, source, message, next_follow_up, assigned_to, status, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    leadId,
    leadCode,
    d.name,
    d.email,
    d.phone,
    d.organization ?? null,
    d.industry ?? null,
    d.service_requirement ?? null,
    d.estimated_manpower,
    d.location ?? null,
    d.priority,
    d.source,
    d.message ?? "",
    d.next_follow_up ?? null,
    assignedTo,
    initialStatus,
    nowIso(),
    nowIso(),
  );

  auditExtended({
    actorUserId: actor.id,
    action: "lead_created",
    entityType: "lead",
    entityId: leadId,
    organizationId: actor.organization_id,
    newValue: { leadCode, status: initialStatus, ...d },
  });
  return c.json({ id: leadId, leadCode, status: initialStatus }, 201);
});

leadRoutes.post("/:id/assign", requireAuth, requirePermission("crm", "edit"), async (c) => {
  const actor = c.get("user");
  const leadId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as { assignedTo?: string };
  const assignedTo = body.assignedTo?.trim();
  if (!assignedTo) return c.json({ error: "Sales executive is required" }, 400);

  const lead = db.prepare(`SELECT * FROM leads WHERE id = ?`).get(leadId) as
    | { id: string; lead_code: string | null; name: string; status: string; assigned_to: string | null }
    | undefined;
  if (!lead) return c.json({ error: "Lead not found" }, 404);

  const exec = db
    .prepare(`SELECT id, full_name FROM users WHERE id = ? AND is_active = 1`)
    .get(assignedTo) as { id: string; full_name: string } | undefined;
  if (!exec) return c.json({ error: "Sales executive not found" }, 404);

  const nextStatus = lead.status === "new" || lead.status === "lost" ? "assigned" : lead.status;
  db.prepare(`UPDATE leads SET assigned_to = ?, status = ?, updated_at = ? WHERE id = ?`).run(
    exec.id,
    nextStatus,
    nowIso(),
    leadId,
  );

  notify({
    userId: exec.id,
    title: "Lead assigned",
    body: `${lead.lead_code || lead.name} has been assigned to you.`,
    category: "lead",
    meta: { leadId },
  });
  auditExtended({
    actorUserId: actor.id,
    action: "lead_assigned",
    entityType: "lead",
    entityId: leadId,
    organizationId: actor.organization_id,
    previousValue: { assigned_to: lead.assigned_to, status: lead.status },
    newValue: { assigned_to: exec.id, assigned_name: exec.full_name, status: nextStatus },
  });

  return c.json({ ok: true, status: nextStatus, assignedTo: exec.id, assignedName: exec.full_name });
});

leadRoutes.post("/:id/status", requireAuth, requirePermission("crm", "edit"), async (c) => {
  const actor = c.get("user");
  const leadId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as { status?: string; lostReason?: string };
  const lead = db.prepare(`SELECT * FROM leads WHERE id = ?`).get(leadId) as
    | { id: string; status: string }
    | undefined;
  if (!lead) return c.json({ error: "Lead not found" }, 404);

  const nextStatus = body.status || "";
  const allowed = LEAD_TRANSITIONS[lead.status] ?? [];
  if (!allowed.includes(nextStatus)) {
    return c.json({ error: `Invalid lead transition from ${lead.status} to ${nextStatus}` }, 400);
  }
  if (nextStatus === "lost" && !body.lostReason?.trim()) {
    return c.json({ error: "Lost reason is required when marking a lead as lost" }, 400);
  }

  db.prepare(`UPDATE leads SET status = ?, lost_reason = ?, updated_at = ? WHERE id = ?`).run(
    nextStatus,
    body.lostReason ?? null,
    nowIso(),
    leadId,
  );
  auditExtended({
    actorUserId: actor.id,
    action: "lead_status_changed",
    entityType: "lead",
    entityId: leadId,
    organizationId: actor.organization_id,
    previousValue: { status: lead.status },
    newValue: { status: nextStatus, lostReason: body.lostReason ?? null },
  });
  return c.json({ ok: true, status: nextStatus });
});

leadRoutes.post("/:id/convert", requireAuth, requirePermission("crm", "create"), async (c) => {
  const actor = c.get("user");
  const leadId = c.req.param("id");
  const lead = db.prepare(`SELECT * FROM leads WHERE id = ?`).get(leadId) as
    | {
        id: string;
        name: string;
        email: string;
        phone: string | null;
        organization: string | null;
        industry: string | null;
        location: string | null;
        estimated_manpower: number | null;
        converted_request_id: string | null;
        status: string;
      }
    | undefined;
  if (!lead) return c.json({ error: "Lead not found" }, 404);
  if (lead.converted_request_id) {
    return c.json({ error: "Lead has already been converted to a deployment request" }, 409);
  }

  const reqId = id("dr_");
  const requestCode = `DR-${id("").slice(0, 6).toUpperCase()}`;
  const startDate = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);

  db.transaction(() => {
    db.prepare(
      `INSERT INTO deployment_requests (
         id, request_code, status, industry_type, organization_name, contact_name, contact_email, contact_phone,
         location_address, city, state, pincode, guards_required, supervisors_required,
         shift_duration_hours, shift_type, start_date, contract_months, created_by, assigned_to, created_at, updated_at
       ) VALUES (?, ?, 'submitted', ?, ?, ?, ?, ?, ?, ?, 'Delhi NCR', '110001', ?, 1, 8, 'rotational', ?, 12, ?, ?, ?, ?)`,
    ).run(
      reqId,
      requestCode,
      lead.industry || "Corporate",
      lead.organization || `${lead.name} Enterprise`,
      lead.name,
      lead.email,
      lead.phone || "+91-9000000000",
      lead.location || "To be surveyed",
      lead.location || "New Delhi",
      lead.estimated_manpower || 4,
      startDate,
      actor.id,
      actor.id,
      nowIso(),
      nowIso(),
    );
    db.prepare(`UPDATE leads SET status = 'qualified', converted_request_id = ?, updated_at = ? WHERE id = ?`).run(
      reqId,
      nowIso(),
      leadId,
    );
  })();

  auditExtended({
    actorUserId: actor.id,
    action: "lead_converted",
    entityType: "lead",
    entityId: leadId,
    organizationId: actor.organization_id,
    newValue: { deploymentRequestId: reqId, requestCode },
  });

  return c.json({ deploymentRequestId: reqId, requestCode }, 201);
});

leadRoutes.get(
  "/executives",
  requireAuth,
  requireRoles("super_admin", "branch_admin", "sales_manager", "operations_manager"),
  (c) => {
    const executives = db
      .prepare(
        `SELECT id, full_name, email, role
         FROM users
         WHERE is_active = 1
           AND role IN ('super_admin', 'branch_admin', 'sales_manager', 'operations_manager')
         ORDER BY full_name ASC`,
      )
      .all();
    return c.json({ executives });
  },
);

leadRoutes.get("/:id/notes", requireAuth, requirePermission("crm", "view"), (c) => {
  const notes = db
    .prepare(
      `SELECT n.*, u.full_name as author_name
       FROM lead_notes n
       LEFT JOIN users u ON u.id = n.author_id
       WHERE n.lead_id = ?
       ORDER BY n.created_at DESC`,
    )
    .all(c.req.param("id"));
  return c.json({ notes });
});

leadRoutes.post("/:id/notes", requireAuth, requirePermission("crm", "edit"), async (c) => {
  const actor = c.get("user");
  const { note } = (await c.req.json().catch(() => ({}))) as { note?: string };
  if (!note?.trim()) return c.json({ error: "Note is required" }, 400);
  const noteId = id("ln_");
  db.prepare(`INSERT INTO lead_notes (id, lead_id, author_id, note) VALUES (?, ?, ?, ?)`).run(
    noteId,
    c.req.param("id"),
    actor.id,
    note.trim(),
  );
  return c.json({ id: noteId }, 201);
});

leadRoutes.get(
  "/executives",
  requireAuth,
  requireRoles("super_admin", "branch_admin", "sales_manager", "operations_manager"),
  (c) => {
    const executives = db
      .prepare(
        `SELECT id, full_name, email, role
         FROM users
         WHERE is_active = 1
           AND role IN ('super_admin', 'branch_admin', 'sales_manager', 'operations_manager')
         ORDER BY full_name ASC`,
      )
      .all();
    return c.json({ executives });
  },
);

leadRoutes.get("/followups", requireAuth, requirePermission("crm", "view"), (c) => {
  const rows = db
    .prepare(
      `SELECT f.*, l.name as lead_name, l.organization as lead_org, u.full_name as assigned_name
       FROM lead_followups f
       LEFT JOIN leads l ON l.id = f.lead_id
       LEFT JOIN users u ON u.id = f.assigned_to
       ORDER BY f.scheduled_at ASC`,
    )
    .all();
  return c.json({ followups: rows });
});

leadRoutes.post("/followups", requireAuth, requirePermission("crm", "create"), async (c) => {
  const actor = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    leadId?: string;
    deploymentRequestId?: string;
    followupType?: string;
    scheduledAt?: string;
    priority?: string;
    notes?: string;
  };
  if (!body.scheduledAt) return c.json({ error: "scheduledAt is required" }, 400);
  const fId = id("fu_");
  db.prepare(
    `INSERT INTO lead_followups (id, lead_id, deployment_request_id, assigned_to, followup_type, scheduled_at, priority, notes, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'scheduled')`,
  ).run(
    fId,
    body.leadId ?? null,
    body.deploymentRequestId ?? null,
    actor.id,
    body.followupType || "call",
    body.scheduledAt,
    body.priority || "medium",
    body.notes ?? null,
  );
  return c.json({ id: fId }, 201);
});

leadRoutes.post("/followups/:id/complete", requireAuth, requirePermission("crm", "edit"), async (c) => {
  const { outcome } = (await c.req.json().catch(() => ({}))) as { outcome?: string };
  db.prepare(`UPDATE lead_followups SET status = 'completed', outcome = ?, completed_at = ? WHERE id = ?`).run(
    outcome ?? "Completed",
    nowIso(),
    c.req.param("id"),
  );
  return c.json({ ok: true });
});
