import { createHash } from "node:crypto";
import { getNotificationNavigationPath } from "@sentricore/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  absoluteIntervalsOverlap,
  computeShiftDurationMinutes,
  isOvernightShift,
} from "../../services/shift-scheduler.js";

const mockStore = vi.hoisted(() => ({
  ranSql: [] as Array<{ sql: string; params: unknown[] }>,
  allRows: vi.fn(async (_sql: string, ..._args: unknown[]) => [] as any[]),
  getRow: vi.fn(async (_sql: string, ..._args: unknown[]) => undefined as any),
  seq: 0,
}));

vi.mock("../../db/index.js", () => {
  const prepare = (sql: string) => ({
    all: (...args: unknown[]) => mockStore.allRows(sql, ...args),
    get: (...args: unknown[]) => mockStore.getRow(sql, ...args),
    run: async (...params: unknown[]) => {
      mockStore.ranSql.push({ sql, params });
      return { changes: 1 };
    },
  });
  return {
    db: {
      prepare,
      transaction: (fn: () => Promise<any>) => () => fn(),
    },
    pool: { query: vi.fn(async () => ({ rows: [{ ok: 1 }] })), end: vi.fn(async () => {}) },
    initSchema: vi.fn(async () => {}),
    verifyDatabasePrepared: vi.fn(async () => {}),
    id: (prefix = "") => `${prefix}test_${++mockStore.seq}`,
    nowIso: () => "2026-12-16T16:00:00.000Z",
    hashToken: (t: string) => createHash("sha256").update(t).digest("hex"),
  };
});

import { app } from "../../app.js";

function authHeader(token = "valid-token") {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

const adminUser = {
  id: "usr_admin",
  email: "admin@sentricore.test",
  full_name: "Ops Admin",
  role: "super_admin",
  organization_id: "org_1",
  branch_id: "br_1",
  employee_id: null,
  portal_access: "admin",
  is_active: 1,
};

const supervisorUser = {
  id: "usr_sup",
  email: "sup@sentricore.test",
  full_name: "Field Supervisor",
  role: "field_supervisor",
  organization_id: "org_1",
  branch_id: "br_1",
  employee_id: "emp_sup_1",
  portal_access: "supervisor",
  is_active: 1,
};

const guardUser = {
  id: "usr_guard",
  email: "guard@sentricore.test",
  full_name: "Guard One",
  role: "security_guard",
  organization_id: "org_1",
  branch_id: "br_1",
  employee_id: "emp_g1",
  portal_access: "employee",
  is_active: 1,
};

describe("SentriCore Phase 1 Simplified Operational Workflow", () => {
  beforeEach(() => {
    process.env.SENTRICORE_DB_INIT_MODE = "external";
    mockStore.ranSql = [];
    mockStore.seq = 0;
    mockStore.allRows.mockReset();
    mockStore.getRow.mockReset();
  });

  it("computes overnight durations and detects cross-midnight overlaps accurately", () => {
    expect(computeShiftDurationMinutes("06:00", "14:00")).toBe(480);
    expect(computeShiftDurationMinutes("22:00", "06:00")).toBe(480);
    expect(computeShiftDurationMinutes("09:15", "17:45")).toBe(510);
    expect(isOvernightShift("22:00", "06:00")).toBe(true);
    expect(isOvernightShift("06:00", "14:00")).toBe(false);

    // 22:00-06:00 on Dec 20 overlaps 05:00-13:00 on Dec 21
    expect(absoluteIntervalsOverlap("2026-12-20", "22:00", "06:00", "2026-12-21", "05:00", "13:00")).toBe(true);
    // 22:00-06:00 on Dec 20 does NOT overlap 06:00-14:00 on Dec 21
    expect(absoluteIntervalsOverlap("2026-12-20", "22:00", "06:00", "2026-12-21", "06:00", "14:00")).toBe(false);
    // Non-conflicting back-to-back shifts on same date
    expect(absoluteIntervalsOverlap("2026-12-20", "06:00", "14:00", "2026-12-20", "14:00", "22:00")).toBe(false);
  });

  it("assigns 10 guards across 3 dynamic shift groups (4 + 4 + 2) with supervisor grouping and idempotency", async () => {
    const guardIds = Array.from({ length: 10 }, (_, i) => `emp_g${i + 1}`);
    const supIds = ["emp_sup_1", "emp_sup_2"];
    const supervisorAssignments = Object.fromEntries(
      guardIds.map((gid, idx) => [gid, idx < 5 ? "emp_sup_1" : "emp_sup_2"]),
    );

    mockStore.getRow.mockImplementation(async (sql: string, ...params: unknown[]) => {
      if (sql.includes("FROM sessions s")) return adminUser;
      if (sql.includes("FROM operational_idempotency")) return undefined;
      if (sql.includes("FROM contracts ctr") && sql.includes("FOR UPDATE")) {
        return {
          id: "ctr_1",
          client_id: "cli_1",
          client_name: "Apex Tech Park",
          status: "active",
          start_date: "2026-12-01",
          end_date: "2027-11-30",
          guards_count: 10,
          supervisors_count: 2,
        };
      }
      if (sql.includes("FROM client_sites")) return { id: "site_1", client_id: "cli_1", name: "Main Gate" };
      if (sql.includes("COUNT(*)::int as c") && sql.includes("NOT LIKE '%SUPERVISOR%'")) return { c: 0 };
      if (sql.includes("COUNT(*)::int as c") && sql.includes("LIKE '%SUPERVISOR%'")) return { c: 0 };
      if (sql.includes("FROM employees e") && sql.includes("JOIN deployments d")) {
        const eid = String(params[1]);
        return {
          id: eid,
          full_name: `Employee ${eid}`,
          designation: eid.includes("sup") ? "Field Supervisor" : "Security Guard",
          status: "active",
          user_id: `usr_${eid}`,
          deployment_id: `dep_${eid}`,
          supervisor_id: eid.includes("sup") ? null : supervisorAssignments[eid],
          dep_start: "2026-12-17",
          dep_end: "2026-12-17",
        };
      }
      if (sql.includes("FROM employees WHERE id = ? AND organization_id = ?")) {
        const eid = String(params[0]);
        return {
          id: eid,
          employee_code: eid.toUpperCase(),
          full_name: `Employee ${eid}`,
          designation: eid.includes("sup") ? "Field Supervisor" : "Security Guard",
          status: "active",
          verification_status: "verified",
          training_status: "completed",
          organization_id: "org_1",
          user_id: `usr_${eid}`,
        };
      }
      return undefined;
    });

    const res = await app.request("/api/deployments/wizard/assign", {
      method: "POST",
      headers: authHeader(),
      body: JSON.stringify({
        contractId: "ctr_1",
        siteId: "site_1",
        guardIds,
        supervisorIds: supIds,
        withSupervisor: true,
        supervisorAssignments,
        startDate: "2026-12-17",
        endDate: "2026-12-17",
        idempotencyKey: "idem-10-guards-3-shifts",
        assignmentMode: "now",
        groups: [
          {
            name: "Morning Shift",
            startTime: "06:00",
            endTime: "14:00",
            effectiveStart: "2026-12-17",
            effectiveEnd: "2026-12-17",
            recurring: false,
            breakMinutes: 0,
            employeeIds: guardIds.slice(0, 4),
          },
          {
            name: "Afternoon Shift",
            startTime: "14:00",
            endTime: "22:00",
            effectiveStart: "2026-12-17",
            effectiveEnd: "2026-12-17",
            recurring: false,
            breakMinutes: 0,
            employeeIds: guardIds.slice(4, 8),
          },
          {
            name: "Night Shift",
            startTime: "22:00",
            endTime: "06:00",
            effectiveStart: "2026-12-17",
            effectiveEnd: "2026-12-17",
            recurring: false,
            breakMinutes: 0,
            employeeIds: guardIds.slice(8, 10),
          },
        ],
      }),
    });

    expect(res.status).toBe(201);
    const json = (await res.json()) as any;
    expect(json.ids).toHaveLength(12); // 10 guards + 2 supervisors
    expect(json.shiftIds).toHaveLength(10); // 4 + 4 + 2 shifts
    expect(json.scheduledEmployeeIds).toHaveLength(10);
    expect(json.pendingEmployeeIds).toEqual(supIds); // supervisors not assigned shifts yet

    // Verify each guard was mapped to their specific supervisor (not all supervisors)
    const depInserts = mockStore.ranSql.filter((q) => q.sql.includes("INSERT INTO deployments"));
    expect(depInserts).toHaveLength(12);
    const g1Insert = depInserts.find((q) => q.params[4] === "emp_g1");
    const g6Insert = depInserts.find((q) => q.params[4] === "emp_g6");
    expect(g1Insert?.params[5]).toBe("emp_sup_1");
    expect(g6Insert?.params[5]).toBe("emp_sup_2");
  });

  it("rejects assignments exceeding contract manpower limits or outside contract dates", async () => {
    mockStore.getRow.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM sessions s")) return adminUser;
      if (sql.includes("FROM contracts ctr") && sql.includes("FOR UPDATE")) {
        return {
          id: "ctr_1",
          client_id: "cli_1",
          client_name: "Apex",
          status: "active",
          start_date: "2026-12-01",
          end_date: "2026-12-31",
          guards_count: 2,
          supervisors_count: 0,
        };
      }
      if (sql.includes("FROM client_sites")) return { id: "site_1", client_id: "cli_1", name: "Gate A" };
      if (sql.includes("COUNT(*)::int as c") && sql.includes("NOT LIKE '%SUPERVISOR%'")) return { c: 1 };
      if (sql.includes("COUNT(*)::int as c") && sql.includes("LIKE '%SUPERVISOR%'")) return { c: 0 };
      return undefined;
    });

    // Exceeds remaining guard vacancy (2 required - 1 existing = 1 remaining, trying 2)
    const limitRes = await app.request("/api/deployments/wizard/assign", {
      method: "POST",
      headers: authHeader(),
      body: JSON.stringify({
        contractId: "ctr_1",
        siteId: "site_1",
        guardIds: ["emp_g1", "emp_g2"],
        startDate: "2026-12-17",
        endDate: "2026-12-31",
        assignmentMode: "later",
      }),
    });
    expect(limitRes.status).toBe(409);

    // Date outside contract period
    const dateRes = await app.request("/api/deployments/wizard/assign", {
      method: "POST",
      headers: authHeader(),
      body: JSON.stringify({
        contractId: "ctr_1",
        siteId: "site_1",
        guardIds: ["emp_g1"],
        startDate: "2027-01-05",
        endDate: "2027-01-10",
        assignmentMode: "later",
      }),
    });
    expect(dateRes.status).toBe(400);
  });

  it("enforces supervisor shift RBAC: allows own guards, blocks unrelated guards and supervisor self-scheduling", async () => {
    mockStore.getRow.mockImplementation(async (sql: string, ...params: unknown[]) => {
      if (sql.includes("FROM sessions s")) return supervisorUser;
      if (sql.includes("FROM client_sites s") && sql.includes("JOIN clients cl")) {
        return { id: "site_1", client_id: "cli_1", name: "Gate A", organization_id: "org_1" };
      }
      if (sql.includes("SELECT contract_id FROM deployments")) return { contract_id: "ctr_1" };
      if (sql.includes("SELECT ctr.* FROM contracts ctr")) {
        return { id: "ctr_1", client_id: "cli_1", start_date: "2026-12-01", end_date: "2026-12-31" };
      }
      if (sql.includes("FROM employees e") && sql.includes("JOIN deployments d")) {
        const eid = String(params[1]);
        return {
          id: eid,
          full_name: eid,
          designation: "Security Guard",
          status: "active",
          user_id: `usr_${eid}`,
          deployment_id: `dep_${eid}`,
          supervisor_id: eid === "emp_g1" ? "emp_sup_1" : "emp_sup_other",
          dep_start: "2026-12-01",
          dep_end: "2026-12-31",
        };
      }
      return undefined;
    });
    mockStore.allRows.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM supervisor_site_assignments") && sql.includes("status != 'active'")) {
        return [];
      }
      if (sql.includes("FROM supervisor_site_assignments") && sql.includes("status = 'active'")) {
        return [{ site_id: "site_1" }];
      }
      if (sql.includes("SELECT s.id") && sql.includes("FROM client_sites s")) {
        return [{ id: "site_1" }];
      }
      return [];
    });

    // Self-scheduling blocked (403)
    const selfRes = await app.request("/api/supervisor/shifts/bulk", {
      method: "POST",
      headers: authHeader(),
      body: JSON.stringify({
        siteId: "site_1",
        groups: [
          {
            startTime: "08:00",
            endTime: "16:00",
            effectiveStart: "2026-12-18",
            recurring: false,
            employeeIds: ["emp_sup_1"],
          },
        ],
      }),
    });
    expect(selfRes.status).toBe(403);
    expect(((await selfRes.json()) as any).error).toMatch(/own duty shifts/i);

    // Unrelated guard blocked (403)
    const unrelatedRes = await app.request("/api/supervisor/shifts/bulk", {
      method: "POST",
      headers: authHeader(),
      body: JSON.stringify({
        siteId: "site_1",
        groups: [
          {
            startTime: "08:00",
            endTime: "16:00",
            effectiveStart: "2026-12-18",
            recurring: false,
            employeeIds: ["emp_g_unrelated"],
          },
        ],
      }),
    });
    expect(unrelatedRes.status).toBe(403);
    expect(((await unrelatedRes.json()) as any).error).toMatch(/supervision/i);

    // Guard assigned under this supervisor succeeds (201)
    const okRes = await app.request("/api/supervisor/shifts/bulk", {
      method: "POST",
      headers: authHeader(),
      body: JSON.stringify({
        siteId: "site_1",
        groups: [
          {
            name: "Day Guard Shift",
            startTime: "08:00",
            endTime: "16:00",
            effectiveStart: "2026-12-18",
            recurring: false,
            employeeIds: ["emp_g1"],
          },
        ],
      }),
    });
    expect(okRes.status).toBe(201);
  });

  it("blocks supervisor self-approval and incomplete attendance approval, and preserves 7h actual vs 8h scheduled", async () => {
    // 1. Guard check-out after 7 hours on an 8-hour shift (09:00-17:00), matching mocked nowIso 16:00Z
    const sevenHoursEarlier = "2026-12-16T09:00:00.000Z";
    mockStore.allRows.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM attendance a") && sql.includes("check_out_id IS NULL")) {
        return [
          {
            id: "att_in_1",
            site_id: "site_1",
            shift_id: "sh_1",
            duty_date: "2026-12-16",
            recorded_at: sevenHoursEarlier,
            scheduled_start_time: "09:00",
            scheduled_end_time: "17:00",
            scheduled_work_minutes: 480,
          },
        ];
      }
      return [];
    });
    mockStore.getRow.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM sessions s")) return guardUser;
      if (sql.includes("SELECT id FROM employees") && sql.includes("user_id = ?")) return { id: "emp_g1" };
      if (sql.includes("FROM employees WHERE id = ? FOR UPDATE")) {
        return { id: "emp_g1", organization_id: "org_1", branch_id: "br_1", data_scope: "production" };
      }
      if (sql.includes("FROM client_sites s")) return { id: "site_1", client_id: "cli_1", organization_id: "org_1", name: "Main Gate", geofence_radius_m: 150, qr_token: "QR1" };
      if (sql.includes("FROM deployments d")) return { id: "dep_1", client_id: "cli_1", supervisor_id: "emp_sup_1" };
      if (sql.includes("FROM attendance a") && sql.includes("check_out_id IS NULL")) {
        return {
          id: "att_in_1",
          site_id: "site_1",
          shift_id: "sh_1",
          duty_date: "2026-12-16",
          recorded_at: sevenHoursEarlier,
          scheduled_start_time: "09:00",
          scheduled_end_time: "17:00",
          scheduled_work_minutes: 480,
        };
      }
      if (sql.includes("SELECT * FROM shifts WHERE id = ?")) {
        return { id: "sh_1", start_time: "09:00", end_time: "17:00", break_minutes: 0, shift_date: "2026-12-16", supervisor_id: "emp_sup_1" };
      }
      return undefined;
    });

    const checkoutRes = await app.request("/api/employee/attendance/check-out", {
      method: "POST",
      headers: authHeader(),
      body: JSON.stringify({ siteId: "site_1", qrToken: "QR1" }),
    });
    expect(checkoutRes.status).toBe(201);
    const checkoutJson = (await checkoutRes.json()) as any;
    expect(checkoutJson.actualWorkMinutes).toBe(420);
    expect(checkoutJson.shortMinutes).toBe(60);
    expect(checkoutJson.potentialOvertimeMinutes).toBe(0);
    expect(checkoutJson.dutyState).toBe("pending_verification");

    // 2. Supervisor self-approval blocked (403) & incomplete approval blocked (409)
    mockStore.getRow.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM sessions s")) return supervisorUser;
      if (sql.includes("SELECT * FROM attendance WHERE id = ?")) {
        if (sql.includes("FROM attendance WHERE id = ?")) {
          return {
            id: "att_self",
            employee_id: "emp_sup_1",
            site_id: "site_1",
            type: "check_out",
            validation_status: "pending_verification",
            recorded_at: "2026-12-16T15:00:00.000Z",
          };
        }
      }
      return undefined;
    });
    mockStore.allRows.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM supervisor_site_assignments") && sql.includes("status != 'active'")) {
        return [];
      }
      if (sql.includes("FROM supervisor_site_assignments") && sql.includes("status = 'active'")) {
        return [{ site_id: "site_1" }];
      }
      if (sql.includes("SELECT s.id") && sql.includes("FROM client_sites s")) {
        return [{ id: "site_1" }];
      }
      return [];
    });

    const selfApproveRes = await app.request("/api/supervisor/attendance/att_self/verify", {
      method: "POST",
      headers: authHeader(),
      body: JSON.stringify({ decision: "approved" }),
    });
    expect(selfApproveRes.status).toBe(403);

    // Admin cannot approve incomplete check-in without check-out
    mockStore.getRow.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM sessions s")) return adminUser;
      if (sql.includes("FROM attendance a")) {
        return {
          id: "att_inc",
          employee_id: "emp_g1",
          site_id: "site_1",
          type: "check_in",
          check_out_id: null,
          validation_status: "pending_verification",
          recorded_at: "2026-12-16T09:00:00.000Z",
          branch_id: "br_1",
        };
      }
      return undefined;
    });

    const incompleteRes = await app.request("/api/attendance/admin/records/att_inc/review", {
      method: "POST",
      headers: authHeader(),
      body: JSON.stringify({ decision: "approved" }),
    });
    expect(incompleteRes.status).toBe(409);
  });

  it("routes shift, deployment, and attendance notifications to the exact portal destinations", () => {
    expect(getNotificationNavigationPath({ role: "security_guard", portalAccess: "employee" }, "shift")).toBe("/app/employee/duty");
    expect(getNotificationNavigationPath({ role: "security_guard", portalAccess: "employee" }, "deployment")).toBe("/app/employee/duty");
    expect(getNotificationNavigationPath({ role: "field_supervisor", portalAccess: "supervisor" }, "shift")).toBe("/app/supervisor/duty-shifts");
    expect(getNotificationNavigationPath({ role: "field_supervisor", portalAccess: "supervisor" }, "workforce")).toBe("/app/supervisor/workforce");
    expect(getNotificationNavigationPath({ role: "super_admin", portalAccess: "admin" }, "shift")).toBe("/app/admin/duty/roster");
    expect(getNotificationNavigationPath({ role: "super_admin", portalAccess: "admin" }, "attendance")).toBe("/app/admin/duty/attendance");
  });
});
