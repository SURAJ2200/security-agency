import { Hono } from "hono";
import { deploymentRequestSchema, deploymentStatusSchema } from "@sentricore/shared";
import { db, id, nowIso } from "../db/index.js";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import { audit } from "../services/audit.js";
import { notify, notifyRole } from "../services/notifications.js";

export const deploymentRequestRoutes = new Hono();

function requestCode() {
  return `DR-${new Date().getFullYear()}-${id("").slice(0, 6).toUpperCase()}`;
}

deploymentRequestRoutes.post("/", requireAuth, async (c) => {
  const user = c.get("user");
  const parsed = deploymentRequestSchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;
  const rowId = id("dr_");
  const code = requestCode();
  await db.prepare(
    `INSERT INTO deployment_requests (
      id, request_code, status, industry_type, organization_name, contact_name, contact_email, contact_phone,
      location_address, city, state, pincode, guards_required, supervisors_required, gender_preference,
      shift_duration_hours, shift_type, coverage_notes, start_date, contract_months, training_requirements,
      additional_services, site_requirements, access_instructions, created_by, client_id, created_at, updated_at
    ) VALUES (?, ?, 'submitted', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    rowId,
    code,
    d.industryType,
    d.organizationName,
    d.contactName,
    d.contactEmail,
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
    user.id,
    user.client_id,
    nowIso(),
    nowIso(),
  );
  await audit(user.id, "create", "deployment_request", rowId, { code });

  await notifyRole("sales_manager", {
    title: "New deployment request",
    body: `${code} from ${d.organizationName}`,
    category: "deployment_request",
    meta: { id: rowId, code },
  }, c.get("user").organization_id);
  await notifyRole("operations_manager", {
    title: "Deployment request submitted",
    body: `${code} awaiting review`,
    category: "deployment_request",
    meta: { id: rowId, code },
  }, c.get("user").organization_id);

  return c.json({ id: rowId, requestCode: code, status: "submitted" }, 201);
});

deploymentRequestRoutes.get("/", requireAuth, async (c) => {
  const user = c.get("user");
  let rows;
  if (user.role === "client_org_admin" || user.role === "client_site_manager") {
    rows = await db
      .prepare(
        `SELECT * FROM deployment_requests WHERE contact_email = ? OR client_id = ? ORDER BY created_at DESC`,
      )
      .all(user.email, user.client_id);
  } else {
    rows = await db.prepare(`SELECT * FROM deployment_requests ORDER BY created_at DESC`).all();
  }
  return c.json({
    requests: (rows as Array<Record<string, unknown>>).map((r) => ({
      ...r,
      additional_services: JSON.parse(String(r.additional_services || "[]")),
    })),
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
