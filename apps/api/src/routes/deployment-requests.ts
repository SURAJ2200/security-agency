import { randomBytes, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { deploymentRequestSchema, deploymentStatusSchema } from "@sentricore/shared";
import { db, hashToken, id, nowIso } from "../db/index.js";
import { getBearer, loadUserByToken, requireAuth, requireRoles, type AppUser } from "../middleware/auth.js";
import { audit, auditExtended } from "../services/audit.js";
import { notify, notifyRole } from "../services/notifications.js";

export const deploymentRequestRoutes = new Hono();

function requestCode() {
  return `DR-${new Date().getFullYear()}-${id("").slice(0, 6).toUpperCase()}`;
}

async function resolveOptionalUser(c: Parameters<typeof getBearer>[0]): Promise<AppUser | null> {
  const token = getBearer(c);
  if (!token) return null;
  try {
    return await loadUserByToken(token);
  } catch {
    return null;
  }
}

async function resolvePublicOrgId(): Promise<string | null> {
  const configuredOrg = process.env.SENTRICORE_PUBLIC_ORGANIZATION_ID;
  const rows = configuredOrg
    ? ((await db.prepare("SELECT id FROM organizations WHERE id = ?").all(configuredOrg)) as Array<{ id: string }>)
    : ((await db.prepare("SELECT id FROM organizations LIMIT 2").all()) as Array<{ id: string }>);
  if (rows.length !== 1) return null;
  return rows[0].id;
}

function hashesEqual(storedHash: string | null | undefined, rawToken: string): boolean {
  if (!storedHash || !rawToken) return false;
  const candidate = hashToken(rawToken);
  const a = Buffer.from(storedHash, "hex");
  const b = Buffer.from(candidate, "hex");
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

deploymentRequestRoutes.post("/", async (c) => {
  const parsed = deploymentRequestSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  const user = await resolveOptionalUser(c);
  const targetOrgId = user?.organization_id || (await resolvePublicOrgId());
  if (!targetOrgId) {
    return c.json({ error: "Public inquiry routing is not configured" }, 503);
  }

  const rowId = id("dr_");
  const code = requestCode();
  const leadId = id("lead_");
  const leadCode = `LD-${id("").slice(0, 6).toUpperCase()}`;
  const trackingToken = randomBytes(24).toString("hex");
  const trackingTokenHash = hashToken(trackingToken);
  const ts = nowIso();
  const manpowerTotal = Math.max(1, d.guardsRequired + d.supervisorsRequired);
  const locationSummary = [d.locationAddress, d.city, d.state, d.pincode].filter(Boolean).join(", ");
  const requirementSummary = `${d.industryType} (${d.guardsRequired} Guards, ${d.supervisorsRequired} Supervisors · ${d.shiftType})`;
  const leadMessage = [
    `Quote Request ${code} · ${d.organizationName}`,
    `Service/Industry: ${d.industryType}`,
    `Location: ${locationSummary}`,
    `Staffing: ${d.guardsRequired} guards, ${d.supervisorsRequired} supervisors (${d.genderPreference}, ${d.shiftType}, ${d.shiftDurationHours}h)`,
    `Start Date: ${d.startDate || "Flexible"} · Duration: ${d.contractMonths} months`,
    d.coverageNotes ? `Coverage: ${d.coverageNotes}` : null,
    d.siteRequirements ? `Site notes: ${d.siteRequirements}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  await db.transaction(async () => {
    await db.prepare(
      `INSERT INTO deployment_requests (
        id, request_code, status, customer_status, is_promoted, service_type, priority,
        industry_type, organization_name, contact_name, contact_email, contact_phone,
        location_address, city, state, pincode, guards_required, supervisors_required, gender_preference,
        shift_duration_hours, shift_type, coverage_notes, start_date, contract_months, training_requirements,
        additional_services, site_requirements, access_instructions, created_by, client_id,
        lead_id, tracking_token_hash, created_at, updated_at
      ) VALUES (?, ?, 'submitted', 'submitted', 1, ?, 'medium', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      rowId,
      code,
      d.industryType,
      d.industryType,
      d.organizationName,
      d.contactName,
      d.contactEmail.toLowerCase(),
      d.contactPhone,
      d.locationAddress,
      d.city,
      d.state,
      d.pincode,
      d.guardsRequired,
      d.supervisorsRequired,
      d.genderPreference,
      d.shiftDurationHours,
      d.shiftType,
      d.coverageNotes || null,
      d.startDate,
      d.contractMonths,
      d.trainingRequirements || null,
      JSON.stringify(d.additionalServices),
      d.siteRequirements || null,
      d.accessInstructions || null,
      user?.id || null,
      user?.client_id || null,
      leadId,
      trackingTokenHash,
      ts,
      ts,
    );

    await db.prepare(
      `INSERT INTO leads (
        id, lead_code, name, email, phone, organization, industry, service_requirement,
        estimated_manpower, location, priority, source, status, message, notes,
        deployment_request_id, customer_user_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'medium', 'Website – Request a Quote', 'new', ?, ?, ?, ?, ?, ?)`,
    ).run(
      leadId,
      leadCode,
      d.contactName,
      d.contactEmail.toLowerCase(),
      d.contactPhone,
      d.organizationName,
      d.industryType,
      requirementSummary,
      manpowerTotal,
      locationSummary,
      leadMessage,
      d.siteRequirements || d.coverageNotes || null,
      rowId,
      user?.id || null,
      ts,
      ts,
    );

    await db.prepare(
      `INSERT INTO lead_messages (id, lead_id, sender_user_id, sender_type, message, created_at)
       VALUES (?, ?, ?, 'customer', ?, ?)`,
    ).run(id("lm_"), leadId, user?.id || null, leadMessage, ts);
  })();

  try {
    await auditExtended({
      actorUserId: user?.id || null,
      action: "quote_request_created",
      entityType: "deployment_request",
      entityId: rowId,
      organizationId: targetOrgId,
      newValue: { code, leadId, leadCode, source: "Website – Request a Quote" },
    });

    await Promise.all(
      ["super_admin", "branch_admin", "sales_manager", "operations_manager"].map((role) =>
        notifyRole(
          role,
          {
            title: "New quote request received",
            body: `${code} from ${d.organizationName} (${d.city}, ${d.state}) — Lead ${leadCode}`,
            category: "lead",
            meta: { id: rowId, code, leadId, leadCode, source: "Website – Request a Quote" },
          },
          targetOrgId,
        ),
      ),
    );
  } catch (err) {
    console.error("[deployment-requests] post-commit audit/notify failed:", err);
  }

  return c.json(
    {
      id: rowId,
      requestCode: code,
      leadId,
      leadCode,
      trackingToken,
      status: "submitted",
      customerStatus: "submitted",
      createdAt: ts,
    },
    201,
  );
});

deploymentRequestRoutes.get("/track", async (c) => {
  const code = (c.req.query("code") || "").trim();
  const token = (c.req.query("token") || "").trim();
  if (!code || !token) return c.json({ error: "Reference code and token are required" }, 400);

  const row = (await db
    .prepare(
      `SELECT dr.id, dr.request_code, dr.status, dr.customer_status, dr.industry_type,
              dr.organization_name, dr.city, dr.state, dr.guards_required, dr.supervisors_required,
              dr.shift_type, dr.start_date, dr.contract_months, dr.tracking_token_hash,
              dr.created_at, dr.updated_at, l.lead_code, l.status as lead_status
       FROM deployment_requests dr
       LEFT JOIN leads l ON l.id = dr.lead_id
       WHERE UPPER(dr.request_code) = UPPER(?)
       LIMIT 1`,
    )
    .get(code)) as Record<string, any> | undefined;

  if (!row || !hashesEqual(row.tracking_token_hash, token)) {
    return c.json({ error: "Quote request not found" }, 404);
  }

  return c.json({
    request: {
      id: row.id,
      requestCode: row.request_code,
      leadCode: row.lead_code || null,
      status: row.status,
      customerStatus: row.customer_status || row.status,
      leadStatus: row.lead_status || "new",
      industryType: row.industry_type,
      organizationName: row.organization_name,
      city: row.city,
      state: row.state,
      guardsRequired: row.guards_required,
      supervisorsRequired: row.supervisors_required,
      shiftType: row.shift_type,
      startDate: row.start_date,
      contractMonths: row.contract_months,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
  });
});

deploymentRequestRoutes.get("/", requireAuth, async (c) => {
  const user = c.get("user");
  let rows;
  if (user.role === "client_org_admin" || user.role === "client_site_manager") {
    rows = await db
      .prepare(
        `SELECT * FROM deployment_requests
         WHERE created_by = ? OR (client_id IS NOT NULL AND client_id = ?)
         ORDER BY created_at DESC`,
      )
      .all(user.id, user.client_id);
  } else {
    rows = await db.prepare(`SELECT * FROM deployment_requests ORDER BY created_at DESC`).all();
  }
  return c.json({
    requests: (rows as Array<Record<string, unknown>>).map((r) => {
      const { tracking_token_hash: _hidden, ...safeRow } = r;
      return {
        ...safeRow,
        additional_services: JSON.parse(String(r.additional_services || "[]")),
      };
    }),
  });
});

deploymentRequestRoutes.get("/:id", requireAuth, async (c) => {
  const row = await db
    .prepare(`SELECT * FROM deployment_requests WHERE id = ? OR request_code = ?`)
    .get(c.req.param("id"), c.req.param("id")) as Record<string, unknown> | undefined;
  if (!row) return c.json({ error: "Not found" }, 404);
  return c.json({
    request: {
      ...row,
      additional_services: JSON.parse(String(row.additional_services || "[]")),
    },
  });
});

deploymentRequestRoutes.patch(
  "/:id/status",
  requireAuth,
  requireRoles("super_admin", "sales_manager", "operations_manager", "branch_admin"),
  async (c) => {
    const body = await c.req.json();
    const status = deploymentStatusSchema.safeParse(body.status);
    if (!status.success) return c.json({ error: "Invalid status" }, 400);
    const existing = await db
      .prepare(`SELECT * FROM deployment_requests WHERE id = ?`)
      .get(c.req.param("id")) as { id: string; request_code: string; contact_email: string } | undefined;
    if (!existing) return c.json({ error: "Not found" }, 404);

    await db.prepare(`UPDATE deployment_requests SET status = ?, updated_at = ? WHERE id = ?`).run(
      status.data,
      nowIso(),
      existing.id,
    );
    await audit(c.get("user").id, "status_change", "deployment_request", existing.id, {
      status: status.data,
    });

    const clientUser = await db
      .prepare(`SELECT id FROM users WHERE email = ?`)
      .get(existing.contact_email) as { id: string } | undefined;
    if (clientUser) {
      await notify({
        userId: clientUser.id,
        title: "Deployment request updated",
        body: `${existing.request_code} is now ${status.data.replaceAll("_", " ")}`,
        category: "deployment_request",
        meta: { id: existing.id, status: status.data },
      });
    }
    return c.json({ ok: true, status: status.data });
  },
);
