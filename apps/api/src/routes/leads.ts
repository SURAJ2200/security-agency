import { Hono } from "hono";
import { contactLeadSchema } from "@sentricore/shared";
import { z } from "zod";
import { db, id, nowIso } from "../db/index.js";
import { requireAuth, requirePermission, requireRoles } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";
import { notify, notifyRole } from "../services/notifications.js";

export const leadRoutes = new Hono();

const LEAD_STATUSES = [
  "new",
  "assigned",
  "contacted",
  "qualified",
  "survey_scheduled",
  "survey_completed",
  "proposal",
  "quotation_sent",
  "negotiation",
  "follow_up",
  "on_hold",
  "won",
  "lost",
] as const;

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

  const configuredOrg = process.env.SENTRICORE_PUBLIC_ORGANIZATION_ID;

  const publicOrgs = configuredOrg
    ? await db.prepare(
        "SELECT id FROM organizations WHERE id = ?"
      ).all(configuredOrg)
    : await db.prepare(
        "SELECT id FROM organizations LIMIT 2"
      ).all();

  if (publicOrgs.length !== 1) {
    return c.json({
      error: "Public inquiry routing is not configured"
    }, 503);
  }

  const publicNotificationOrg =
    (publicOrgs[0] as {id: string}).id;

  const leadId = id("lead_");
  const leadCode = `LD-${id("").slice(0, 6).toUpperCase()}`;
  const now = nowIso();
  const verifiedCustomer = await db.prepare(
    `SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND is_active = 1 LIMIT 1`,
  ).get(parsed.data.email) as { id: string } | undefined;

  await db.prepare(
    `INSERT INTO leads (id, lead_code, name, email, phone, organization, message, source, status, customer_user_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, ?)`,
  ).run(
    leadId,
    leadCode,
    parsed.data.name,
    parsed.data.email,
    parsed.data.phone,
    parsed.data.organization || null,
    parsed.data.message,
    parsed.data.source,
    verifiedCustomer?.id || null,
    now,
    now,
  );

  if (parsed.data.message?.trim()) {
    await db.prepare(
      `INSERT INTO lead_messages (id, lead_id, sender_user_id, sender_type, message, created_at)
       VALUES (?, ?, ?, 'customer', ?, ?)`,
    ).run(id("lm_"), leadId, verifiedCustomer?.id || null, parsed.data.message.trim(), now);
  }
  const isContact = parsed.data.source === "contact";
  await Promise.all(
    ["super_admin", "branch_admin", "sales_manager", "operations_manager"].map((role) =>
      notifyRole(
        role,
        {
          title: isContact ? "New contact enquiry received" : "New lead received",
          body: `${parsed.data.name} submitted a ${parsed.data.source} inquiry.`,
          category: "lead",
          meta: { leadId, source: parsed.data.source },
        },
        publicNotificationOrg,
      ),
    ),
  );
  return c.json({ id: leadId, leadCode, status: "new" }, 201);
});

leadRoutes.get(
  "/executives",
  requireAuth,
  requireRoles("super_admin", "branch_admin", "sales_manager", "operations_manager"),
  async (c) => {
    const executives = await db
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
  async (c) => {
    const status = c.req.query("status");
    const source = c.req.query("source");
    let sql = `
      SELECT l.*, u.full_name as assigned_name,
             COALESCE(sr.request_code, dr.request_code) as service_request_code
      FROM leads l
      LEFT JOIN users u ON u.id = l.assigned_to
      LEFT JOIN service_requests sr ON sr.id = l.service_request_id
      LEFT JOIN deployment_requests dr ON dr.id = l.deployment_request_id
      WHERE 1=1
    `;
    const params: unknown[] = [];
    if (status && status !== "all") {
      sql += ` AND l.status = ?`;
      params.push(status);
    }
    if (source && source !== "all") {
      sql += ` AND l.source = ?`;
      params.push(source);
    }
    sql += ` ORDER BY l.created_at DESC`;
    const leads = await db.prepare(sql).all(...params);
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
  await db.prepare(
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

  await auditExtended({
    actorUserId: actor.id,
    action: "lead_created",
    entityType: "lead",
    entityId: leadId,
    organizationId: actor.organization_id,
    newValue: { leadCode, status: initialStatus, ...d },
  });
  await Promise.all(
    ["super_admin", "branch_admin", "sales_manager", "operations_manager"].map((role) =>
      notifyRole(
        role,
        {
          title: d.source === "contact" ? "New contact enquiry received" : "New lead created",
          body: `${d.name} (${d.source}) enquiry recorded.`,
          category: "lead",
          meta: { leadId, source: d.source },
        },
        actor.organization_id,
      ),
    ),
  );

  // Notify the registered customer associated with this contact enquiry.
  if (d.source === "contact" && actor.organization_id) {
    const customers = await db.prepare(`
      SELECT id FROM users
      WHERE LOWER(email) = LOWER(?)
        AND organization_id = ?
        AND is_active = 1
        AND role = 'client_org_admin'
      LIMIT 2
    `).all(d.email.trim(), actor.organization_id) as Array<{ id: string }>;

    if (customers.length === 1) {
      const customer = customers[0];

      await db.prepare(`
        UPDATE leads SET customer_user_id = ?
        WHERE id = ? AND customer_user_id IS NULL
      `).run(customer.id, leadId);

      await notify({
        userId: customer.id,
        title: "Contact enquiry received",
        body: "Your contact enquiry has been recorded. Our team will contact you shortly.",
        category: "lead",
        meta: { leadId, source: "contact" },
        channels: ["in_app"],
        dedupeKey: `contact-enquiry:${leadId}:${customer.id}`,
      });
    }
  }

  return c.json({ id: leadId, leadCode, status: initialStatus }, 201);
});

leadRoutes.post("/:id/assign", requireAuth, requirePermission("crm", "edit"), async (c) => {
  const actor = c.get("user");
  const leadId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as { assignedTo?: string };
  const assignedTo = body.assignedTo?.trim();
  if (!assignedTo) return c.json({ error: "Sales executive is required" }, 400);

  const lead = await db.prepare(`SELECT * FROM leads WHERE id = ?`).get(leadId) as
    | { id: string; lead_code: string | null; name: string; status: string; assigned_to: string | null }
    | undefined;
  if (!lead) return c.json({ error: "Lead not found" }, 404);

  const exec = await db
    .prepare(`SELECT id, full_name FROM users WHERE id = ? AND is_active = 1`)
    .get(assignedTo) as { id: string; full_name: string } | undefined;
  if (!exec) return c.json({ error: "Sales executive not found" }, 404);

  const nextStatus = lead.status === "new" || lead.status === "lost" ? "assigned" : lead.status;
  await db.prepare(`UPDATE leads SET assigned_to = ?, status = ?, updated_at = ? WHERE id = ?`).run(
    exec.id,
    nextStatus,
    nowIso(),
    leadId,
  );

  await notify({
    userId: exec.id,
    title: "Lead assigned",
    body: `${lead.lead_code || lead.name} has been assigned to you.`,
    category: "lead",
    meta: { leadId },
  });
  await auditExtended({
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
  const lead = await db.prepare(`SELECT * FROM leads WHERE id = ?`).get(leadId) as
    | { id: string; status: string }
    | undefined;
  if (!lead) return c.json({ error: "Lead not found" }, 404);

  const nextStatus = body.status || "";
  if (!LEAD_STATUSES.includes(nextStatus as (typeof LEAD_STATUSES)[number])) {
    return c.json({ error: `Invalid lead status: ${nextStatus}` }, 400);
  }
  if (nextStatus === "lost" && !body.lostReason?.trim()) {
    return c.json({ error: "Lost reason is required when marking a lead as lost" }, 400);
  }

  if (nextStatus === "qualified") {
    const assignedLead = await db.prepare(
      `SELECT assigned_to FROM leads WHERE id = ?`
    ).get(leadId) as { assigned_to: string | null } | undefined;

    if (!assignedLead?.assigned_to) {
      return c.json({
        error: "Assign a sales executive before qualification."
      }, 409);
    }

    if (!["contacted", "follow_up", "qualified"].includes(lead.status)) {
      return c.json({
        error: "Customer contact and follow-up are required before qualification."
      }, 409);
    }

    const completedFollowup = await db.prepare(
      `SELECT id FROM lead_followups
       WHERE lead_id = ?
         AND status = 'completed'
         AND TRIM(COALESCE(conversation_notes, '')) <> ''
         AND TRIM(COALESCE(outcome, '')) <> ''
         AND TRIM(COALESCE(next_action, '')) <> ''
       LIMIT 1`
    ).get(leadId);

    if (!completedFollowup) {
      return c.json({
        error: "Complete customer follow-up before qualification."
      }, 409);
    }
  }

  await db.prepare(`UPDATE leads SET status = ?, lost_reason = ?, updated_at = ? WHERE id = ?`).run(
    nextStatus,
    body.lostReason ?? null,
    nowIso(),
    leadId,
  );
  await auditExtended({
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
  const lead = await db.prepare(`SELECT * FROM leads WHERE id = ?`).get(leadId) as
    | {
        id: string;
        name: string;
        email: string;
        phone: string | null;
        organization: string | null;
        industry: string | null;
        service_requirement: string | null;
        location: string | null;
        estimated_manpower: number | null;
        converted_request_id: string | null;
        deployment_request_id: string | null;
        service_request_id: string | null;
        assigned_to: string | null;
        status: string;
      }
    | undefined;
  if (!lead) return c.json({ error: "Lead not found" }, 404);
  if (lead.converted_request_id) {
    return c.json({ error: "Lead has already been converted to a deployment request" }, 409);
  }

  if (lead.status !== "qualified") {
    return c.json({ error: "Lead must be qualified before conversion." }, 409);
  }

  if (!lead.assigned_to) {
    return c.json({ error: "Assign a sales executive before conversion." }, 409);
  }

  const completedFollowup = await db.prepare(
    `SELECT id FROM lead_followups
     WHERE lead_id = ?
       AND status = 'completed'
       AND TRIM(COALESCE(conversation_notes, '')) <> ''
       AND TRIM(COALESCE(outcome, '')) <> ''
       AND TRIM(COALESCE(next_action, '')) <> ''
     LIMIT 1`
  ).get(leadId);

  if (!completedFollowup) {
    return c.json({
      error: "Complete customer follow-up with conversation details before conversion."
    }, 409);
  }

  let reqId = lead.deployment_request_id || id("dr_");
  let requestCode = `DR-${id("").slice(0, 6).toUpperCase()}`;
  const startDate = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);
  const linkedSr = lead.service_request_id
    ? ((await db.prepare(`SELECT * FROM service_requests WHERE id = ?`).get(lead.service_request_id)) as
        | Record<string, any>
        | undefined)
    : undefined;

  await db.transaction(async () => {
    if (lead.deployment_request_id) {
      const existing = (await db
        .prepare(`SELECT id, request_code FROM deployment_requests WHERE id = ?`)
        .get(lead.deployment_request_id)) as { id: string; request_code: string } | undefined;
      if (existing) {
        reqId = existing.id;
        requestCode = existing.request_code;
        await db.prepare(
          `UPDATE deployment_requests
           SET is_promoted = 1, status = 'submitted', customer_status = 'deployment_request_created',
               assigned_to = COALESCE(assigned_to, ?), updated_at = ?
           WHERE id = ?`,
        ).run(lead.assigned_to || actor.id, nowIso(), reqId);
      }
    } else {
      await db.prepare(
        `INSERT INTO deployment_requests (
           id, request_code, client_id, status, customer_status, service_type, industry_type,
           organization_name, contact_name, contact_email, contact_phone,
           location_address, city, state, pincode, guards_required, supervisors_required, guards_not_sure,
           shift_duration_hours, shift_type, start_date, contract_months, site_requirements,
           lead_id, created_by, assigned_to, created_at, updated_at
         ) VALUES (?, ?, ?, 'submitted', 'deployment_request_created', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 8, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        reqId,
        requestCode,
        linkedSr?.client_id || null,
        linkedSr?.service_type || lead.service_requirement || "Manned Guarding",
        linkedSr?.industry_type || lead.industry || "Corporate",
        linkedSr?.company_name || lead.organization || `${lead.name} Enterprise`,
        linkedSr?.contact_name || lead.name,
        linkedSr?.contact_email || lead.email,
        linkedSr?.contact_phone || lead.phone || "+91-9000000000",
        linkedSr?.service_location || lead.location || "To be surveyed",
        linkedSr?.city || lead.location || "New Delhi",
        linkedSr?.state || "Delhi NCR",
        linkedSr?.pincode || "110001",
        linkedSr?.guards_required ?? (lead.estimated_manpower || 4),
        linkedSr?.supervisors_required ?? 1,
        linkedSr?.guards_not_sure ? 1 : 0,
        linkedSr?.shift_requirements || "rotational",
        linkedSr?.expected_start_date || startDate,
        linkedSr?.expected_duration_months || 12,
        linkedSr?.description || null,
        leadId,
        linkedSr?.created_by || actor.id,
        lead.assigned_to || actor.id,
        nowIso(),
        nowIso(),
      );
    }
    await db.prepare(`UPDATE leads SET converted_request_id = ?, updated_at = ? WHERE id = ?`).run(
      reqId,
      nowIso(),
      leadId,
    );
    await db.prepare(
      `UPDATE service_requests SET deployment_request_id = ?, customer_status = 'deployment_request_created', updated_at = ? WHERE lead_id = ? OR id = (SELECT service_request_id FROM leads WHERE id = ?)`,
    ).run(reqId, nowIso(), leadId, leadId);
  })();

  await auditExtended({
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
  async (c) => {
    const executives = await db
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

leadRoutes.get("/:id/notes", requireAuth, requirePermission("crm", "view"), async (c) => {
  const notes = await db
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
  await db.prepare(`INSERT INTO lead_notes (id, lead_id, author_id, note) VALUES (?, ?, ?, ?)`).run(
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
  async (c) => {
    const executives = await db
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

leadRoutes.get("/followups", requireAuth, requirePermission("crm", "view"), async (c) => {
  const rows = await db
    .prepare(
      `SELECT f.*, l.lead_code, l.name as lead_name, l.organization as lead_org,
              l.phone as lead_phone, l.email as lead_email,
              u.full_name as assigned_name, cb.full_name as completed_by_name
       FROM lead_followups f
       LEFT JOIN leads l ON l.id = f.lead_id
       LEFT JOIN users u ON u.id = f.assigned_to
       LEFT JOIN users cb ON cb.id = f.completed_by
       ORDER BY f.scheduled_at ASC`,
    )
    .all();
  return c.json({ followups: rows });
});

const followupDetailsSchema = z.object({
  conversationNotes: z.string().max(4000).optional().nullable(),
  outcome: z.string().max(1000).optional().nullable(),
  nextAction: z.string().max(1000).optional().nullable(),
  interactionAt: z.string().max(100).optional().nullable(),
  callDurationMinutes: z.number().int().min(0).max(1440).optional().nullable(),
  mode: z.enum(["save_details", "save_and_complete"]),
});

leadRoutes.post("/followups", requireAuth, requirePermission("crm", "create"), async (c) => {
  const actor = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    leadId?: string;
    deploymentRequestId?: string;
    assignedTo?: string;
    followupType?: string;
    scheduledAt?: string;
    priority?: string;
    notes?: string;
  };
  if (!body.scheduledAt) return c.json({ error: "scheduledAt is required" }, 400);

  let assignedTo = body.assignedTo?.trim() || "";
  if (!assignedTo && body.leadId) {
    const lead = await db.prepare(`SELECT assigned_to FROM leads WHERE id = ?`).get(body.leadId) as
      | { assigned_to: string | null }
      | undefined;
    assignedTo = lead?.assigned_to || "";
  }
  if (!assignedTo) assignedTo = actor.id;

  const fId = id("fu_");
  await db.prepare(
    `INSERT INTO lead_followups (id, lead_id, deployment_request_id, assigned_to, followup_type, scheduled_at, priority, notes, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'scheduled')`,
  ).run(
    fId,
    body.leadId ?? null,
    body.deploymentRequestId ?? null,
    assignedTo,
    body.followupType || "call",
    body.scheduledAt,
    body.priority || "medium",
    body.notes ?? null,
  );
  if (body.leadId) {
    await db.prepare(`UPDATE leads SET next_follow_up = ?, updated_at = ? WHERE id = ?`).run(
      body.scheduledAt,
      nowIso(),
      body.leadId,
    );
  }
  return c.json({ id: fId }, 201);
});

leadRoutes.patch("/followups/:id", requireAuth, requirePermission("crm", "edit"), async (c) => {
  const actor = c.get("user");
  const followupId = c.req.param("id");
  const existing = await db.prepare(`SELECT * FROM lead_followups WHERE id = ?`).get(followupId) as
    | { id: string; lead_id: string | null; status: string }
    | undefined;
  if (!existing) return c.json({ error: "Follow-up not found" }, 404);
  if (existing.status === "completed") {
    return c.json({ error: "Completed follow-up cannot be modified" }, 400);
  }

  const parsed = followupDetailsSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  const conversationNotes = d.conversationNotes?.trim() || null;
  const outcome = d.outcome?.trim() || null;
  const nextAction = d.nextAction?.trim() || null;
  const interactionAt = d.interactionAt?.trim() || null;
  const callDurationMinutes = d.callDurationMinutes ?? null;

  if (d.mode === "save_and_complete") {
    if (!conversationNotes || !outcome || !nextAction) {
      return c.json(
        { error: "Conversation notes, customer response/outcome, and next action are required to complete a follow-up." },
        400,
      );
    }
  }

  const nextStatus = d.mode === "save_and_complete" ? "completed" : "in_progress";
  const now = nowIso();
  const completedBy = d.mode === "save_and_complete" ? actor.id : null;
  const completedAt = d.mode === "save_and_complete" ? now : null;

  await db.prepare(
    `UPDATE lead_followups
     SET conversation_notes = ?,
         outcome = ?,
         next_action = ?,
         interaction_at = ?,
         call_duration_minutes = ?,
         status = ?,
         completed_by = COALESCE(?, completed_by),
         completed_at = COALESCE(?, completed_at),
         updated_at = ?
     WHERE id = ?`,
  ).run(
    conversationNotes,
    outcome,
    nextAction,
    interactionAt,
    callDurationMinutes,
    nextStatus,
    completedBy,
    completedAt,
    now,
    followupId,
  );

  await auditExtended({
    actorUserId: actor.id,
    action: d.mode === "save_and_complete" ? "followup_completed" : "followup_updated",
    entityType: "lead_followup",
    entityId: followupId,
    organizationId: actor.organization_id,
    previousValue: { status: existing.status },
    newValue: {
      leadId: existing.lead_id,
      status: nextStatus,
      outcome,
      nextAction,
      interactionAt,
      callDurationMinutes,
    },
  });

  return c.json({ ok: true, status: nextStatus });
});

leadRoutes.post("/followups/:id/complete", requireAuth, requirePermission("crm", "edit"), async (c) => {
  const actor = c.get("user");
  const { outcome } = (await c.req.json().catch(() => ({}))) as { outcome?: string };

  const followup = await db.prepare(
    `SELECT conversation_notes, outcome, next_action, status
     FROM lead_followups WHERE id = ?`
  ).get(c.req.param("id")) as {
    conversation_notes: string | null;
    outcome: string | null;
    next_action: string | null;
    status: string;
  } | undefined;

  if (!followup) {
    return c.json({ error: "Follow-up not found" }, 404);
  }

  if (followup.status === "completed") {
    return c.json({ error: "Follow-up already completed" }, 409);
  }

  if (!followup.conversation_notes?.trim() ||
      !(outcome ?? followup.outcome)?.trim() ||
      !followup.next_action?.trim()) {
    return c.json({
      error: "Conversation notes, outcome and next action are required."
    }, 400);
  }

  const now = nowIso();
  await db.prepare(
    `UPDATE lead_followups SET status = 'completed', outcome = ?, completed_by = ?, completed_at = ?, updated_at = ? WHERE id = ?`,
  ).run(outcome ?? followup.outcome, actor.id, now, now, c.req.param("id"));
  return c.json({ ok: true });
});

// Authenticated customers can only list enquiries verified to their account,
// by customer_user_id or their verified login email for legacy records.
leadRoutes.get("/my", requireAuth, async (c) => {
  const user = c.get("user");
  const rows = await db.prepare(`
    SELECT l.*,
           (SELECT lm.message FROM lead_messages lm
            WHERE lm.lead_id = l.id AND lm.sender_type = 'admin'
            ORDER BY lm.created_at DESC LIMIT 1) AS latest_admin_response,
           (SELECT lm.created_at FROM lead_messages lm
            WHERE lm.lead_id = l.id AND lm.sender_type = 'admin'
            ORDER BY lm.created_at DESC LIMIT 1) AS latest_response_at
    FROM leads l
    WHERE l.customer_user_id = ? OR LOWER(l.email) = LOWER(?)
    ORDER BY l.created_at DESC
  `).all(user.id, user.email);
  return c.json({ enquiries: rows });
});

leadRoutes.get("/my/:id", requireAuth, async (c) => {
  const user = c.get("user");
  const leadId = c.req.param("id");
  const lead = await db.prepare(`
    SELECT * FROM leads
    WHERE id = ? AND (customer_user_id = ? OR LOWER(email) = LOWER(?))
  `).get(leadId, user.id, user.email) as Record<string, unknown> | undefined;
  if (!lead) return c.json({ error: "Enquiry not found or access denied" }, 404);

  const messages = await db.prepare(`
    SELECT id, lead_id, sender_user_id, sender_type, message, read_at, created_at
    FROM lead_messages
    WHERE lead_id = ?
    ORDER BY created_at ASC, id ASC
  `).all(leadId);
  return c.json({ enquiry: lead, messages });
});

leadRoutes.post("/my/:id/messages", requireAuth, async (c) => {
  const user = c.get("user");
  const leadId = c.req.param("id");
  const lead = await db.prepare(`
    SELECT id, lead_code, name, email, status, assigned_to
    FROM leads
    WHERE id = ? AND (customer_user_id = ? OR LOWER(email) = LOWER(?))
  `).get(leadId, user.id, user.email) as
    | { id: string; lead_code: string | null; name: string; email: string; status: string; assigned_to: string | null }
    | undefined;
  if (!lead) return c.json({ error: "Enquiry not found or access denied" }, 404);
  if (lead.status === "won" || lead.status === "lost") {
    return c.json({ error: "This enquiry is closed and no longer accepts replies" }, 409);
  }

  const body = (await c.req.json().catch(() => ({}))) as { message?: string };
  const message = body.message?.trim();
  if (!message) return c.json({ error: "Reply is required" }, 400);
  if (message.length > 4000) return c.json({ error: "Reply must be at most 4000 characters" }, 400);

  const idempotencyKey = c.req.header("idempotency-key")?.trim() || null;
  if (idempotencyKey) {
    const existing = await db.prepare(`
      SELECT id, created_at FROM lead_messages
      WHERE lead_id = ? AND sender_type = 'customer' AND idempotency_key = ?
    `).get(leadId, idempotencyKey) as { id: string; created_at: string } | undefined;
    if (existing) return c.json({ ok: true, id: existing.id, duplicatePrevented: true, createdAt: existing.created_at }, 200);
  }

  const now = nowIso();
  const messageId = id("lm_");
  await db.transaction(async () => {
    await db.prepare(`
      INSERT INTO lead_messages (id, lead_id, sender_user_id, sender_type, message, idempotency_key, created_at)
      VALUES (?, ?, ?, 'customer', ?, ?, ?)
    `).run(messageId, leadId, user.id, message, idempotencyKey, now);
    await db.prepare(`
      UPDATE leads SET status = CASE WHEN status IN ('new', 'assigned') THEN 'follow_up' ELSE status END,
                       admin_unread = COALESCE(admin_unread, 0) + 1,
                       updated_at = ? WHERE id = ?
    `).run(now, leadId);
  })();

  if (lead.assigned_to) {
    await notify({
      userId: lead.assigned_to,
      title: "Customer replied to an enquiry",
      body: `${lead.lead_code || lead.name} has a new customer reply.`,
      category: "enquiry_response",
      meta: { leadId },
    });
  } else {
    await notifyRole("sales_manager", {
      title: "Customer replied to an enquiry",
      body: `${lead.lead_code || lead.name} has a new customer reply.`,
      category: "enquiry_response",
      meta: { leadId },
    }, user.organization_id);
  }
  await auditExtended({ actorUserId: user.id, action: "enquiry_customer_reply", entityType: "lead", entityId: leadId, organizationId: user.organization_id, newValue: { messageId } });
  return c.json({ ok: true, id: messageId, createdAt: now }, 201);
});

leadRoutes.post("/my/:id/messages/read", requireAuth, async (c) => {
  const user = c.get("user");
  const leadId = c.req.param("id");
  const lead = await db.prepare(`SELECT id FROM leads WHERE id = ? AND (customer_user_id = ? OR LOWER(email) = LOWER(?))`).get(leadId, user.id, user.email);
  if (!lead) return c.json({ error: "Enquiry not found or access denied" }, 404);
  const now = nowIso();
  await db.transaction(async () => {
    await db.prepare(`UPDATE lead_messages SET read_at = COALESCE(read_at, ?) WHERE lead_id = ? AND sender_type = 'admin' AND read_at IS NULL`).run(now, leadId);
    await db.prepare(`UPDATE leads SET customer_unread = 0, updated_at = ? WHERE id = ?`).run(now, leadId);
  })();
  return c.json({ ok: true });
});

leadRoutes.get("/:id/messages", requireAuth, requirePermission("crm", "view"), async (c) => {
  const actor = c.get("user");
  const leadId = c.req.param("id");
  const lead = await db.prepare(`SELECT * FROM leads WHERE id = ?`).get(leadId) as Record<string, any> | undefined;
  if (!lead) return c.json({ error: "Enquiry not found" }, 404);
  const canOrgWide = ["super_admin", "branch_admin", "sales_manager", "operations_manager"].includes(actor.role);
  if (!canOrgWide && lead.assigned_to !== actor.id) {
    return c.json({ error: "Forbidden" }, 403);
  }
  const messages = await db.prepare(`
    SELECT lm.*, u.full_name as sender_name
    FROM lead_messages lm
    LEFT JOIN users u ON u.id = lm.sender_user_id
    WHERE lm.lead_id = ?
    ORDER BY lm.created_at ASC, lm.id ASC
  `).all(leadId);
  await db.prepare(`UPDATE leads SET admin_unread = 0, updated_at = ? WHERE id = ?`).run(nowIso(), leadId);
  await db.prepare(`UPDATE lead_messages SET read_at = COALESCE(read_at, ?) WHERE lead_id = ? AND sender_type = 'customer' AND read_at IS NULL`).run(nowIso(), leadId);
  return c.json({ lead, messages });
});

leadRoutes.post("/:id/messages", requireAuth, requirePermission("crm", "edit"), async (c) => {
  const actor = c.get("user");
  const leadId = c.req.param("id");
  const lead = await db.prepare(`SELECT * FROM leads WHERE id = ?`).get(leadId) as Record<string, any> | undefined;
  if (!lead) return c.json({ error: "Enquiry not found" }, 404);
  const canOrgWide = ["super_admin", "branch_admin", "sales_manager", "operations_manager"].includes(actor.role);
  if (!canOrgWide && lead.assigned_to !== actor.id) {
    return c.json({ error: "Forbidden" }, 403);
  }

  const body = (await c.req.json().catch(() => ({}))) as { message?: string };
  const message = body.message?.trim();
  if (!message) return c.json({ error: "Reply is required" }, 400);
  if (message.length > 4000) return c.json({ error: "Reply must be at most 4000 characters" }, 400);

  const idempotencyKey = c.req.header("idempotency-key")?.trim() || null;
  if (idempotencyKey) {
    const existing = await db.prepare(`
      SELECT id, created_at FROM lead_messages
      WHERE lead_id = ? AND sender_type = 'admin' AND idempotency_key = ?
    `).get(leadId, idempotencyKey) as { id: string; created_at: string } | undefined;
    if (existing) return c.json({ ok: true, id: existing.id, duplicatePrevented: true, createdAt: existing.created_at }, 200);
  }

  const now = nowIso();
  const messageId = id("lm_");
  await db.transaction(async () => {
    await db.prepare(`
      INSERT INTO lead_messages (id, lead_id, sender_user_id, sender_type, message, idempotency_key, created_at)
      VALUES (?, ?, ?, 'admin', ?, ?, ?)
    `).run(messageId, leadId, actor.id, message, idempotencyKey, now);
    await db.prepare(`
      UPDATE leads SET responded_at = ?, status = CASE
        WHEN status IN ('new', 'assigned') THEN 'contacted'
        WHEN status = 'follow_up' THEN 'follow_up'
        ELSE status
      END, customer_unread = COALESCE(customer_unread, 0) + 1, updated_at = ? WHERE id = ?
    `).run(now, now, leadId);
  })();

  // Resolve the recipient for linked and legacy contact enquiries.
  const recipients = await db.prepare(`
    SELECT id FROM users
    WHERE is_active = 1
      AND organization_id = ?
      AND role = 'client_org_admin'
      AND (
        id = ?
        OR (CAST(? AS TEXT) IS NULL AND LOWER(TRIM(email)) = LOWER(TRIM(?)))
      )
    LIMIT 2
  `).all(
    actor.organization_id,
    lead.customer_user_id ?? null,
    lead.customer_user_id ?? null,
    lead.email
  ) as Array<{ id: string }>;

  const customerUserId =
    recipients.length === 1 ? recipients[0].id : null;

  if (customerUserId) {
    await notify({
      userId: customerUserId,
      title: "Admin responded to your enquiry",
      body: "RajCommando Security Services has responded to your enquiry. View the conversation for more details.",
      category: "enquiry-response",
      meta: {
        leadId,
        leadCode: lead.lead_code,
        enquiryId: leadId,
        referenceNumber: lead.lead_code,
        customerAccountId: customerUserId,
        path: `/app/client/enquiries?lead=${encodeURIComponent(String(leadId))}`,
      },
      channels: ["in_app"],
      dedupeKey: `enquiry-reply:${messageId}:${customerUserId}`,
    });
  }

  await auditExtended({
    actorUserId: actor.id,
    action: "enquiry_customer_reply",
    entityType: "lead",
    entityId: leadId,
    organizationId: actor.organization_id,
    newValue: { messageId, customerNotified: Boolean(customerUserId) },
  });
  return c.json({
    ok: true,
    id: messageId,
    createdAt: now,
    delivery: customerUserId ? "customer_account_notification" : "guest_no_account",
  }, 201);
});
