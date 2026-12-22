// Queries use sh for the duty and d for its deployment. Explicit shift edits win.
export const shiftSupervisorSql = `(CASE
  WHEN sh.management_mode IN ('admin_managed', 'not_assigned') THEN NULL
  ELSE COALESCE(sh.supervisor_id, d.supervisor_id)
END)`;

export function attendanceSupervisor(shift: Record<string, unknown> | undefined, fallback: string | null) {
  if (shift?.management_mode === "admin_managed" || shift?.management_mode === "not_assigned") return null;
  return shift?.supervisor_id ?? fallback ?? null;
}
