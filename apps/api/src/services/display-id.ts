import { db } from "../db/index.js";

export type DisplaySequenceKey = "guard" | "supervisor" | "client";

/**
 * Classifies an employee's sequential display prefix from designation or account role.
 * Supervisors use S-#; security guards and other field personnel use G-#.
 */
export function resolveEmployeeSequenceKey(
  designation: string | null | undefined,
  role?: string | null,
): Exclude<DisplaySequenceKey, "client"> {
  if (
    role === "field_supervisor" ||
    String(designation || "").toUpperCase().includes("SUPERVISOR")
  ) {
    return "supervisor";
  }
  return "guard";
}

/**
 * Atomically allocates the next persistent sequential display code from PostgreSQL.
 * Safe under concurrent transactions and never reuses deleted codes.
 */
export async function allocateDisplayCode(sequenceKey: DisplaySequenceKey): Promise<string> {
  const row = (await db
    .prepare(`SELECT allocate_display_code(?) AS code`)
    .get(sequenceKey)) as { code?: string | null } | undefined;

  if (!row?.code) {
    throw new Error(`Failed to allocate sequential display code for '${sequenceKey}'`);
  }
  return row.code;
}

export async function allocateEmployeeDisplayCode(
  designation: string | null | undefined,
  role?: string | null,
): Promise<string> {
  return allocateDisplayCode(resolveEmployeeSequenceKey(designation, role));
}

export async function allocateClientDisplayCode(): Promise<string> {
  return allocateDisplayCode("client");
}
