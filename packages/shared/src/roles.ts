export const ROLES = [
  "super_admin",
  "branch_admin",
  "operations_manager",
  "hr_manager",
  "finance_manager",
  "sales_manager",
  "client_org_admin",
  "client_site_manager",
  "field_supervisor",
  "security_guard",
  "workforce_employee",
  "job_applicant",
] as const;

export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: "Super Admin",
  branch_admin: "Branch Admin",
  operations_manager: "Operations Manager",
  hr_manager: "HR Manager",
  finance_manager: "Finance Manager",
  sales_manager: "Sales Manager",
  client_org_admin: "Client Organization Admin",
  client_site_manager: "Client Site Manager",
  field_supervisor: "Field Supervisor",
  security_guard: "Security Guard",
  workforce_employee: "Other Workforce Employee",
  job_applicant: "Job Applicant",
};

export const PORTAL_BY_ROLE: Record<Role, "admin" | "client" | "employee" | "supervisor" | "applicant"> = {
  super_admin: "admin",
  branch_admin: "admin",
  operations_manager: "admin",
  hr_manager: "admin",
  finance_manager: "admin",
  sales_manager: "admin",
  client_org_admin: "client",
  client_site_manager: "client",
  field_supervisor: "supervisor",
  security_guard: "employee",
  workforce_employee: "employee",
  job_applicant: "applicant",
};

export const ADMIN_ROLES: Role[] = [
  "super_admin",
  "branch_admin",
  "operations_manager",
  "hr_manager",
  "finance_manager",
  "sales_manager",
];
