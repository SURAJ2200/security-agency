import { Hono } from "hono";
import { db, nowIso } from "../db/index.js";
import { isOrgWideUser, requireAuth, requireRoles } from "../middleware/auth.js";
import { audit, auditExtended } from "../services/audit.js";
import { resolveDataScope } from "../services/data-isolation.js";
import { dispatchNotifications, notifyRole } from "../services/notifications.js";
import { generateDraftPayrollRunForScope } from "../services/payroll-engine.js";
import { payrollAdminRoutes } from "./payroll-admin.js";

export const payrollRoutes = new Hono();
payrollRoutes.route("/admin", payrollAdminRoutes);

payrollRoutes.post(
  "/run",
  requireAuth,
  requireRoles("hr_manager", "finance_manager", "super_admin"),
  async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      periodMonth?: string;
      scope?: string;
      branchId?: string | null;
    };
    const period = body.periodMonth || new Date().toISOString().slice(0, 7);
    const user = c.get("user");
    const dataScope = resolveDataScope(body.scope);

    if (!user.organization_id) {
      return c.json({ error: "Organization required" }, 403);
    }

    if (typeof period !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) {
      return c.json({ error: "Invalid payroll period" }, 400);
    }

    const orgWide = await isOrgWideUser(user);
    const branchId = body.branchId !== undefined ? body.branchId : orgWide ? null : user.branch_id ?? null;

    const gen = await generateDraftPayrollRunForScope({
      organizationId: user.organization_id,
      branchId,
      dataScope,
      periodMonth: period,
      actorUserId: user.id,
      generationSource: "manual",
    });

    if (!gen.ok) {
      return c.json({ error: gen.error }, gen.statusCode as any);
    }
    if (gen.alreadyExisted) {
      return c.json({ error: `Payroll run already exists for ${period} (${dataScope})`, runId: gen.runId }, 409);
    }

    if (dataScope === "production") {
      await notifyRole(
        "finance_manager",
        {
          title: "Payroll draft ready",
          body: `Payroll ${period} (${gen.employeeCount} employees) awaiting finance review`,
          category: "payroll",
          meta: { runId: gen.runId, path: "/app/admin/duty/payroll" },
          dedupeKey: `payroll_draft_notify:${gen.runId}`,
        },
        user.organization_id,
      );
    }

    await audit(user.id, "create_draft", "payroll_run", gen.runId);
    return c.json(
      {
        runId: gen.runId,
        period,
        dataScope,
        employeeCount: gen.employeeCount,
        gross: gen.gross,
        deductions: gen.deductions,
        total: gen.net,
        net: gen.net,
        status: "draft",
      },
      201,
    );
  },
);

payrollRoutes.post(
  "/:id/approve",
  requireAuth,
  requireRoles("finance_manager", "super_admin"),
  async (c) => {
    const user = c.get("user");
    const runId = c.req.param("id");
    if (!user.organization_id) return c.json({ error: "Organization required" }, 403);

    const outcome = await db.transaction(async () => {
      const run = (await db
        .prepare(`SELECT * FROM payroll_runs WHERE id = ? AND organization_id = ? FOR UPDATE`)
        .get(runId, user.organization_id)) as any;

      if (!run) return { statusCode: 404 as const, error: "Payroll run not found" };

      if (!["draft", "pending_approval"].includes(run.status)) {
        return { statusCode: 409 as const, error: `Invalid transition: payroll run is already ${run.status}` };
      }

      const policy = (await db
        .prepare(
          `SELECT maker_checker_required FROM payroll_policies WHERE organization_id = ? AND status = 'active' ORDER BY policy_version DESC LIMIT 1`,
        )
        .get(user.organization_id)) as { maker_checker_required?: number } | undefined;

      if (policy?.maker_checker_required === 1) {
        const finalizer = run.attendance_period_id
          ? ((await db
              .prepare(`SELECT finalized_by FROM attendance_periods WHERE id = ?`)
              .get(run.attendance_period_id)) as { finalized_by: string | null } | undefined)
          : undefined;
        if (finalizer?.finalized_by && finalizer.finalized_by === user.id) {
          return {
            statusCode: 403 as const,
            error: "Maker-checker separation: the actor who finalized attendance cannot approve the same payroll run",
          };
        }
      }

      const approvedAt = nowIso();
      await db
        .prepare(`UPDATE payroll_runs SET status = 'approved', reviewed_by = ?, approved_by = ?, approved_at = ? WHERE id = ?`)
        .run(user.id, user.id, approvedAt, runId);

      // Release approved payslips to employee view
      await db.prepare(`UPDATE payslips SET is_draft = 0 WHERE payroll_run_id = ?`).run(runId);

      await auditExtended({
        actorUserId: user.id,
        organizationId: user.organization_id,
        action: "approve",
        entityType: "payroll_run",
        entityId: runId,
        previousValue: { status: run.status },
        newValue: { status: "approved", approvedAt },
      });

      return { statusCode: 200 as const, periodMonth: run.period_month, dataScope: run.data_scope };
    })();

    if ("error" in outcome) {
      return c.json({ error: outcome.error }, outcome.statusCode);
    }

    if (outcome.dataScope === "production") {
      const empUsers = (await db
        .prepare(
          `SELECT DISTINCT e.user_id FROM payslips p JOIN employees e ON e.id = p.employee_id WHERE p.payroll_run_id = ? AND e.user_id IS NOT NULL`,
        )
        .all(runId)) as Array<{ user_id: string }>;
      await dispatchNotifications(
        empUsers.map((u) => ({
          userId: u.user_id,
          title: `Payslip available (${outcome.periodMonth})`,
          body: `Your salary statement for ${outcome.periodMonth} has been approved.`,
          category: "payroll",
          meta: { runId, periodMonth: outcome.periodMonth, path: "/app/employee/salary" },
          dedupeKey: `payslip_avail:${runId}:${u.user_id}`,
        })),
      );
    }

    return c.json({ ok: true, status: "approved" });
  },
);

payrollRoutes.get(
  "/",
  requireAuth,
  requireRoles("hr_manager", "finance_manager", "super_admin"),
  async (c) => {
    const user = c.get("user");
    const scopeParam = c.req.query("scope");
    const dataScope = scopeParam ? resolveDataScope(scopeParam) : null;
    const runs = await db
      .prepare(
        `SELECT pr.*, u1.full_name as reviewed_by_name, u2.full_name as approved_by_name
         FROM payroll_runs pr
         LEFT JOIN users u1 ON u1.id = pr.reviewed_by
         LEFT JOIN users u2 ON u2.id = pr.approved_by
         WHERE pr.organization_id = ?
           ${dataScope ? "AND pr.data_scope = ?" : ""}
         ORDER BY pr.period_month DESC, pr.created_at DESC`,
      )
      .all(user.organization_id, ...(dataScope ? [dataScope] : []));
    return c.json({ runs });
  },
);

payrollRoutes.get(
  "/:id/payslips",
  requireAuth,
  requireRoles("hr_manager", "finance_manager", "super_admin"),
  async (c) => {
    const user = c.get("user");
    const payslips = await db
      .prepare(
        `SELECT p.*, e.full_name, e.employee_code, e.designation, r.period_month, r.status as run_status
         FROM payslips p
         JOIN payroll_runs r ON r.id = p.payroll_run_id
         JOIN employees e ON e.id = p.employee_id
         WHERE p.payroll_run_id = ? AND r.organization_id = ?
         ORDER BY e.full_name ASC`,
      )
      .all(c.req.param("id"), user.organization_id);
    return c.json({ payslips });
  },
);
