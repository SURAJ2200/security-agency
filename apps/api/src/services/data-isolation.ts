import { db, nowIso } from "../db/index.js";
import { auditExtended } from "./audit.js";

export type DataScope = "production" | "test";

export const SYNTHETIC_E2E_EMPLOYEE_RE = /^emp_e2e_(guard|sup)_[0-9]+$/;
export const SYNTHETIC_E2E_CLIENT_RE = /^cli_e2e_[0-9]+$/;
export const SYNTHETIC_E2E_SITE_RE = /^site_e2e_[0-9]+$/;
export const SYNTHETIC_E2E_CONTRACT_RE = /^ctr_e2e_[0-9]+$/;

export function resolveDataScope(raw: unknown): DataScope {
  return String(raw || "").toLowerCase() === "test" ? "test" : "production";
}

export function isSyntheticId(entityId: string | null | undefined): boolean {
  const s = String(entityId || "");
  return (
    SYNTHETIC_E2E_EMPLOYEE_RE.test(s) ||
    SYNTHETIC_E2E_CLIENT_RE.test(s) ||
    SYNTHETIC_E2E_SITE_RE.test(s) ||
    SYNTHETIC_E2E_CONTRACT_RE.test(s)
  );
}

/**
 * Classifies only the confirmed seeded synthetic E2E master records into `data_scope = 'test'`
 * without altering any genuine production employees, clients, sites, or contracts.
 */
export async function classifyConfirmedSyntheticRecords(organizationId: string): Promise<{
  clientsUpdated: number;
  sitesUpdated: number;
  contractsUpdated: number;
  employeesUpdated: number;
}> {
  const cRes = await db
    .prepare(
      `UPDATE clients SET is_demo = 1, data_scope = 'test'
       WHERE organization_id = ?
         AND (id ~ '^cli_e2e_[0-9]+$' OR client_code ~ '^E2E-CLI-[0-9]+$')
         AND (data_scope != 'test' OR is_demo != 1)`,
    )
    .run(organizationId);

  const sRes = await db
    .prepare(
      `UPDATE client_sites SET data_scope = 'test'
       WHERE (id ~ '^site_e2e_[0-9]+$' OR site_code ~ '^E2E-SITE-[0-9]+$'
              OR client_id IN (SELECT id FROM clients WHERE organization_id = ? AND data_scope = 'test'))
         AND data_scope != 'test'`,
    )
    .run(organizationId);

  const ctrRes = await db
    .prepare(
      `UPDATE contracts SET data_scope = 'test'
       WHERE (id ~ '^ctr_e2e_[0-9]+$' OR contract_code ~ '^E2E-CTR-[0-9]+$'
              OR client_id IN (SELECT id FROM clients WHERE organization_id = ? AND data_scope = 'test'))
         AND data_scope != 'test'`,
    )
    .run(organizationId);

  const empRes = await db
    .prepare(
      `UPDATE employees SET data_scope = 'test'
       WHERE organization_id = ?
         AND (id ~ '^emp_e2e_(guard|sup)_[0-9]+$' OR employee_code ~ '^E2E-(G|SUP)-[0-9]+$'
              OR user_id IN (SELECT id FROM users WHERE organization_id = ? AND is_demo = 1))
         AND data_scope != 'test'`,
    )
    .run(organizationId, organizationId);

  return {
    clientsUpdated: cRes.changes,
    sitesUpdated: sRes.changes,
    contractsUpdated: ctrRes.changes,
    employeesUpdated: empRes.changes,
  };
}

/**
 * Controlled, strictly-isolated workflow to activate synthetic E2E employees (`emp_e2e_*`)
 * for isolated E2E verification without weakening genuine employee onboarding or fabricating KYC docs.
 */
export async function prepareAndActivateSyntheticE2EEmployees(params: {
  actorUserId: string;
  organizationId: string;
  employeeIds?: string[];
  activateContracts?: boolean;
  confirmPhrase: string;
}): Promise<{
  ok: true;
  activatedEmployees: string[];
  activatedUsers: number;
  activatedContracts: number;
}> {
  if (params.confirmPhrase !== "ACTIVATE_SYNTHETIC_E2E_ONLY") {
    throw new Error("Confirmation phrase ACTIVATE_SYNTHETIC_E2E_ONLY is required");
  }

  return await db.transaction(async () => {
    await classifyConfirmedSyntheticRecords(params.organizationId);

    const targetFilter = params.employeeIds?.length
      ? params.employeeIds.filter((eid) => SYNTHETIC_E2E_EMPLOYEE_RE.test(eid))
      : null;

    if (params.employeeIds?.length && (!targetFilter || targetFilter.length !== params.employeeIds.length)) {
      throw new Error("Refused: non-synthetic employee ID passed to E2E activation workflow");
    }

    const candidates = (await db
      .prepare(
        `SELECT id, user_id, employee_code, full_name, status
         FROM employees
         WHERE organization_id = ?
           AND data_scope = 'test'
           AND id ~ '^emp_e2e_(guard|sup)_[0-9]+$'`,
      )
      .all(params.organizationId)) as Array<{
      id: string;
      user_id: string | null;
      employee_code: string;
      full_name: string;
      status: string;
    }>;

    const selected = targetFilter
      ? candidates.filter((c) => targetFilter.includes(c.id))
      : candidates;

    const activatedEmployees: string[] = [];
    let activatedUsers = 0;

    for (const emp of selected) {
      await db
        .prepare(
          `UPDATE employees
           SET status = 'active',
               availability_status = 'available',
               training_status = CASE WHEN training_status = 'pending' THEN 'synthetic_bypass' ELSE training_status END,
               verification_status = CASE WHEN verification_status = 'pending' THEN 'synthetic_bypass' ELSE verification_status END
           WHERE id = ? AND data_scope = 'test'`,
        )
        .run(emp.id);

      if (emp.user_id) {
        const uRes = await db
          .prepare(
            `UPDATE users SET is_active = 1, is_demo = 1, updated_at = ?
             WHERE id = ? AND is_demo = 1`,
          )
          .run(nowIso(), emp.user_id);
        activatedUsers += uRes.changes;
      }

      activatedEmployees.push(emp.id);
    }

    let activatedContracts = 0;
    if (params.activateContracts) {
      const ctrRes = await db
        .prepare(
          `UPDATE contracts
           SET status = 'active', approval_status = 'approved'
           WHERE data_scope = 'test'
             AND id ~ '^ctr_e2e_[0-9]+$'
             AND client_id IN (SELECT id FROM clients WHERE organization_id = ? AND data_scope = 'test')
             AND status = 'draft'`,
        )
        .run(params.organizationId);
      activatedContracts = ctrRes.changes;
    }

    await auditExtended({
      actorUserId: params.actorUserId,
      organizationId: params.organizationId,
      action: "e2e_synthetic_employee_activated",
      entityType: "employees",
      entityId: "synthetic_e2e_batch",
      reason: "Controlled synthetic E2E preparation without fabricating genuine KYC evidence",
      newValue: {
        dataScope: "test",
        activatedCount: activatedEmployees.length,
        activatedEmployeeIds: activatedEmployees,
        activatedUsers,
        activatedContracts,
      },
    });

    return {
      ok: true as const,
      activatedEmployees,
      activatedUsers,
      activatedContracts,
    };
  })();
}
