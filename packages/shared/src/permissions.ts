import type { Role } from "./roles.js";

export const PERMISSION_ACTIONS = [
  "view",
  "create",
  "edit",
  "archive",
  "approve",
  "reject",
  "assign",
  "publish",
  "export",
  "finalize",
  "reopen",
  "manage_confidential",
  "manage_permissions",
] as const;

export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

export const RESOURCE_SCOPES = [
  "organization",
  "branch",
  "client",
  "site",
  "assigned",
  "own",
] as const;

export type ResourceScope = (typeof RESOURCE_SCOPES)[number];

export const ADMIN_MODULES = [
  "command_center",
  "organization",
  "crm",
  "clients",
  "employees",
  "recruitment",
  "deployments",
  "rosters",
  "attendance",
  "replacements",
  "hr",
  "operations",
  "incidents",
  "payroll",
  "finance",
  "inventory",
  "compliance",
  "reports",
  "cms",
  "communications",
  "administration",
] as const;

export type AdminModule = (typeof ADMIN_MODULES)[number];

export type ModulePermissionMap = Partial<Record<AdminModule, PermissionAction[]>>;

export const ADMIN_MODULE_LABELS: Record<AdminModule, string> = {
  command_center: "Command Center",
  organization: "Organization",
  crm: "Sales & CRM",
  clients: "Client Management",
  employees: "Employee Management",
  recruitment: "Recruitment",
  deployments: "Deployment Management",
  rosters: "Shift & Roster",
  attendance: "Attendance",
  replacements: "Replacement Management",
  hr: "HR & Leave",
  operations: "Field Operations",
  incidents: "Incidents & Support",
  payroll: "Payroll",
  finance: "Finance",
  inventory: "Inventory",
  compliance: "Compliance",
  reports: "Reports & Analytics",
  cms: "Website CMS",
  communications: "Communications",
  administration: "Administration",
};

export type AdminNavPage = {
  label: string;
  to: string;
  module: AdminModule;
  action?: PermissionAction;
};

export type AdminNavGroup = {
  id: AdminModule;
  label: string;
  icon: string;
  pages: AdminNavPage[];
};

export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    id: "command_center",
    label: "Command Center",
    icon: "LayoutDashboard",
    pages: [
      { label: "Overview", to: "/app/admin/dashboard", module: "command_center" },
      { label: "Live Operations", to: "/app/admin/dashboard/live", module: "command_center" },
      { label: "My Tasks", to: "/app/admin/dashboard/tasks", module: "command_center" },
      { label: "Approval Center", to: "/app/admin/dashboard/approvals", module: "command_center" },
      { label: "Activity Feed", to: "/app/admin/dashboard/activity", module: "command_center" },
    ],
  },
  {
    id: "organization",
    label: "Organization",
    icon: "Building2",
    pages: [
      { label: "Company Profile", to: "/app/admin/organization", module: "organization" },
      { label: "Branches", to: "/app/admin/organization/branches", module: "organization" },
      { label: "Departments", to: "/app/admin/organization/departments", module: "organization" },
      { label: "Designations", to: "/app/admin/organization/designations", module: "organization" },
    ],
  },
  {
    id: "crm",
    label: "Sales & CRM",
    icon: "Handshake",
    pages: [
      { label: "Leads", to: "/app/admin/crm", module: "crm" },
      { label: "Contact Enquiries", to: "/app/admin/crm/enquiries", module: "crm" },
      { label: "Deployment Requests", to: "/app/admin/crm/deployment-requests", module: "crm" },
      { label: "Site Surveys", to: "/app/admin/crm/surveys", module: "crm" },
      { label: "Quotations", to: "/app/admin/crm/quotations", module: "crm" },
      { label: "Sales Pipeline", to: "/app/admin/crm/pipeline", module: "crm" },
      { label: "Follow-ups", to: "/app/admin/crm/follow-ups", module: "crm" },
    ],
  },
  {
    id: "clients",
    label: "Client Management",
    icon: "Briefcase",
    pages: [
      { label: "All Clients", to: "/app/admin/clients", module: "clients" },
      { label: "Client Contacts", to: "/app/admin/clients/contacts", module: "clients" },
      { label: "Client Sites", to: "/app/admin/clients/sites", module: "clients" },
      { label: "Client Accounts", to: "/app/admin/clients/accounts", module: "clients" },
      { label: "Service Requests", to: "/app/admin/clients/service-requests", module: "clients" },
      { label: "Contracts", to: "/app/admin/clients/contracts", module: "clients" },
      { label: "Renewals", to: "/app/admin/clients/renewals", module: "clients" },
    ],
  },
  {
    id: "employees",
    label: "Employee Management",
    icon: "Users",
    pages: [
      { label: "All Employees", to: "/app/admin/employees", module: "employees" },
      { label: "Add Employee", to: "/app/admin/employees/new", module: "employees", action: "create" },
      { label: "Employee Documents", to: "/app/admin/employees/documents", module: "employees" },
      { label: "Verification", to: "/app/admin/employees/verification", module: "employees" },
      { label: "Training", to: "/app/admin/employees/training", module: "employees" },
      { label: "Digital ID Cards", to: "/app/admin/employees/id-cards", module: "employees" },
      { label: "Deployment History", to: "/app/admin/employees/deployments", module: "employees" },
      { label: "Employee Exit", to: "/app/admin/employees/exit", module: "employees" },
    ],
  },
  {
    id: "recruitment",
    label: "Recruitment",
    icon: "UserPlus",
    pages: [
      { label: "Job Listings", to: "/app/admin/recruitment", module: "recruitment" },
      { label: "Applications", to: "/app/admin/recruitment/applications", module: "recruitment" },
      { label: "Candidate Pipeline", to: "/app/admin/recruitment/pipeline", module: "recruitment" },
      { label: "Interviews", to: "/app/admin/recruitment/interviews", module: "recruitment" },
      { label: "Onboarding", to: "/app/admin/recruitment/onboarding", module: "recruitment" },
    ],
  },
  {
    id: "deployments",
    label: "Deployment Management",
    icon: "MapPin",
    pages: [
      { label: "All Deployments", to: "/app/admin/deployments", module: "deployments" },
      { label: "Create Deployment", to: "/app/admin/deployments/new", module: "deployments", action: "create" },
      { label: "Site Assignments", to: "/app/admin/deployments/assignments", module: "deployments" },
      { label: "Workforce Availability", to: "/app/admin/deployments/availability", module: "deployments" },
      { label: "Deployment Changes", to: "/app/admin/deployments/changes", module: "deployments" },
    ],
  },
  {
    id: "attendance",
    label: "Duty & Payroll",
    icon: "CalendarCheck",
    pages: [
      { label: "Duty Shifts", to: "/app/admin/duty/roster", module: "rosters" },
      { label: "Attendance", to: "/app/admin/duty/attendance", module: "attendance" },
      { label: "Timesheets", to: "/app/admin/duty/timesheets", module: "attendance" },
      { label: "Attendance Finalization", to: "/app/admin/duty/finalization", module: "attendance" },
      { label: "Payroll", to: "/app/admin/duty/payroll", module: "payroll" },
      { label: "Salary Payments", to: "/app/admin/duty/payments", module: "payroll" },
    ],
  },
  {
    id: "replacements",
    label: "Replacement Management",
    icon: "RefreshCw",
    pages: [
      { label: "Replacement Requests", to: "/app/admin/replacements", module: "replacements" },
      { label: "Available Workforce", to: "/app/admin/replacements/available", module: "replacements" },
      { label: "Replacement Approval", to: "/app/admin/replacements/approvals", module: "replacements" },
      { label: "Replacement History", to: "/app/admin/replacements/history", module: "replacements" },
    ],
  },
  {
    id: "hr",
    label: "HR & Leave",
    icon: "ClipboardList",
    pages: [
      { label: "Leave Requests", to: "/app/admin/hr", module: "hr" },
      { label: "Leave Balances", to: "/app/admin/hr/balances", module: "hr" },
      { label: "Leave Policies", to: "/app/admin/hr/policies", module: "hr" },
      { label: "Holiday Calendar", to: "/app/admin/hr/holidays", module: "hr" },
      { label: "Grievances", to: "/app/admin/hr/grievances", module: "hr" },
    ],
  },
  {
    id: "operations",
    label: "Field Operations",
    icon: "ShieldCheck",
    pages: [
      { label: "Supervisors", to: "/app/admin/operations", module: "operations" },
      { label: "Patrol Checkpoints", to: "/app/admin/operations/checkpoints", module: "operations" },
      { label: "Patrol Logs", to: "/app/admin/operations/patrols", module: "operations" },
      { label: "Site Inspections", to: "/app/admin/operations/inspections", module: "operations" },
      { label: "Corrective Actions", to: "/app/admin/operations/corrective-actions", module: "operations" },
    ],
  },
  {
    id: "incidents",
    label: "Incidents & Support",
    icon: "Siren",
    pages: [
      { label: "All Incidents", to: "/app/admin/incidents", module: "incidents" },
      { label: "Emergency Alerts", to: "/app/admin/incidents/emergencies", module: "incidents" },
      { label: "Client Complaints", to: "/app/admin/incidents/complaints", module: "incidents" },
      { label: "Support Tickets", to: "/app/admin/incidents/tickets", module: "incidents" },
      { label: "Escalation Rules", to: "/app/admin/incidents/escalation-rules", module: "incidents" },
    ],
  },

  {
    id: "finance",
    label: "Finance",
    icon: "Receipt",
    pages: [
      { label: "Finance Overview", to: "/app/admin/finance/overview", module: "finance" },
      { label: "Invoices", to: "/app/admin/finance", module: "finance" },
      { label: "Payments", to: "/app/admin/finance/payments", module: "finance" },
      { label: "Outstanding Balances", to: "/app/admin/finance/outstanding", module: "finance" },
      { label: "Credit Notes", to: "/app/admin/finance/credit-notes", module: "finance" },
      { label: "Financial Reports", to: "/app/admin/finance/reports", module: "finance" },
    ],
  },
  {
    id: "inventory",
    label: "Inventory",
    icon: "Package",
    pages: [
      { label: "Inventory Items", to: "/app/admin/inventory", module: "inventory" },
      { label: "Stock Movements", to: "/app/admin/inventory/movements", module: "inventory" },
      { label: "Equipment Issuance", to: "/app/admin/inventory/issuance", module: "inventory" },
      { label: "Returns", to: "/app/admin/inventory/returns", module: "inventory" },
      { label: "Stock Alerts", to: "/app/admin/inventory/alerts", module: "inventory" },
    ],
  },
  {
    id: "compliance",
    label: "Compliance",
    icon: "FileCheck2",
    pages: [
      { label: "Agency Licenses", to: "/app/admin/compliance", module: "compliance" },
      { label: "PSARA Records", to: "/app/admin/compliance/psara", module: "compliance" },
      { label: "Employee Compliance", to: "/app/admin/compliance/employees", module: "compliance" },
      { label: "Insurance", to: "/app/admin/compliance/insurance", module: "compliance" },
      { label: "Expiring Documents", to: "/app/admin/compliance/expiring", module: "compliance" },
    ],
  },
  {
    id: "reports",
    label: "Reports & Analytics",
    icon: "BarChart3",
    pages: [
      { label: "Attendance Reports", to: "/app/admin/reports", module: "reports" },
      { label: "Deployment Reports", to: "/app/admin/reports/deployments", module: "reports" },
      { label: "Employee Reports", to: "/app/admin/reports/employees", module: "reports" },
      { label: "Client Reports", to: "/app/admin/reports/clients", module: "reports" },
      { label: "Financial Reports", to: "/app/admin/reports/financial", module: "reports" },
      { label: "Branch Performance", to: "/app/admin/reports/branches", module: "reports" },
      { label: "Export History", to: "/app/admin/reports/exports", module: "reports" },
    ],
  },
  {
    id: "cms",
    label: "Website CMS",
    icon: "Globe",
    pages: [
      { label: "Homepage", to: "/app/admin/cms", module: "cms" },
      { label: "Company Pages", to: "/app/admin/cms/pages", module: "cms" },
      { label: "Leadership & Team", to: "/app/admin/cms/leadership", module: "cms" },
      { label: "Services", to: "/app/admin/cms/services", module: "cms" },
      { label: "Industries", to: "/app/admin/cms/industries", module: "cms" },
      { label: "Statistics", to: "/app/admin/cms/statistics", module: "cms" },
      { label: "Testimonials", to: "/app/admin/cms/testimonials", module: "cms" },
      { label: "Case Studies", to: "/app/admin/cms/case-studies", module: "cms" },
      { label: "Certifications", to: "/app/admin/cms/certifications", module: "cms" },
      { label: "Blog", to: "/app/admin/cms/blog", module: "cms" },
      { label: "FAQs", to: "/app/admin/cms/faqs", module: "cms" },
      { label: "Media Library", to: "/app/admin/cms/media", module: "cms" },
      { label: "Navigation & Footer", to: "/app/admin/cms/navigation", module: "cms" },
      { label: "Website Settings", to: "/app/admin/cms/settings", module: "cms" },
      { label: "SEO Settings", to: "/app/admin/cms/seo", module: "cms" },
      { label: "Content History", to: "/app/admin/cms/history", module: "cms" },
    ],
  },
  {
    id: "communications",
    label: "Communications",
    icon: "Bell",
    pages: [
      { label: "Notifications", to: "/app/admin/communications", module: "communications" },
      { label: "Site Updates", to: "/app/admin/communications/site-updates", module: "communications" },
      { label: "Announcements", to: "/app/admin/communications/announcements", module: "communications" },
      { label: "Message Templates", to: "/app/admin/communications/templates", module: "communications" },
      { label: "Delivery Logs", to: "/app/admin/communications/delivery-logs", module: "communications" },
    ],
  },
  {
    id: "administration",
    label: "Administration",
    icon: "Settings",
    pages: [
      { label: "All Users", to: "/app/admin/settings/users", module: "administration" },
      { label: "Roles & Permissions", to: "/app/admin/settings/roles", module: "administration" },
      { label: "Email Management", to: "/app/admin/settings/email", module: "administration" },
      { label: "System Settings", to: "/app/admin/settings", module: "administration" },
      { label: "Integrations", to: "/app/admin/settings/integrations", module: "administration" },
      { label: "Audit Logs", to: "/app/admin/settings/audit-logs", module: "administration" },
      { label: "Security", to: "/app/admin/settings/security", module: "administration" },
      { label: "Backup & Recovery", to: "/app/admin/settings/backup", module: "administration" },
      { label: "QA Testing Lab", to: "/app/admin/settings/qa-lab", module: "administration" },
    ],
  },
];

const ALL_ACTIONS: PermissionAction[] = [...PERMISSION_ACTIONS];

export const DEFAULT_ROLE_PERMISSIONS: Partial<Record<Role, ModulePermissionMap>> = {
  super_admin: Object.fromEntries(ADMIN_MODULES.map((m) => [m, ALL_ACTIONS])) as ModulePermissionMap,
  branch_admin: {
    command_center: ["view", "create", "edit", "approve", "reject", "assign", "export"],
    organization: ["view", "edit"],
    crm: ["view", "create", "edit", "assign", "approve", "export"],
    clients: ["view", "create", "edit", "assign", "export"],
    employees: ["view", "create", "edit", "assign", "export"],
    recruitment: ["view", "create", "edit", "assign", "approve"],
    deployments: ["view", "create", "edit", "assign", "approve", "export"],
    rosters: ["view", "create", "edit", "assign", "publish", "export"],
    attendance: ["view", "create", "edit", "approve", "reject", "export"],
    replacements: ["view", "create", "edit", "assign", "approve", "reject"],
    hr: ["view", "create", "edit", "approve", "reject", "export"],
    operations: ["view", "create", "edit", "assign", "approve"],
    incidents: ["view", "create", "edit", "assign", "approve", "export"],
    payroll: ["view", "export"],
    finance: ["view", "export"],
    inventory: ["view", "create", "edit", "assign", "export"],
    compliance: ["view", "create", "edit", "export"],
    reports: ["view", "export"],
    communications: ["view", "create", "publish"],
    administration: ["view"],
  },
  sales_manager: {
    command_center: ["view", "create", "edit"],
    organization: ["view"],
    crm: ["view", "create", "edit", "archive", "approve", "reject", "assign", "export"],
    clients: ["view", "create", "edit", "assign", "export"],
    deployments: ["view"],
    reports: ["view", "export"],
    communications: ["view", "create"],
  },
  operations_manager: {
    command_center: ["view", "create", "edit", "approve", "reject", "assign"],
    organization: ["view"],
    clients: ["view", "edit"],
    employees: ["view", "assign"],
    deployments: ["view", "create", "edit", "archive", "approve", "reject", "assign", "export"],
    rosters: ["view", "create", "edit", "assign", "publish", "export"],
    attendance: ["view", "create", "edit", "approve", "reject", "export"],
    replacements: ["view", "create", "edit", "assign", "approve", "reject", "export"],
    hr: ["view", "approve", "reject"],
    operations: ["view", "create", "edit", "assign", "approve", "export"],
    incidents: ["view", "create", "edit", "assign", "approve", "reopen", "export"],
    inventory: ["view", "create", "edit", "assign"],
    compliance: ["view"],
    reports: ["view", "export"],
    communications: ["view", "create"],
  },
  hr_manager: {
    command_center: ["view", "create", "edit", "approve", "reject"],
    organization: ["view", "create", "edit"],
    employees: ["view", "create", "edit", "archive", "approve", "reject", "manage_confidential", "export"],
    recruitment: ["view", "create", "edit", "archive", "approve", "reject", "assign", "publish", "export"],
    attendance: ["view", "create", "edit", "approve", "reject", "finalize", "reopen", "export"],
    replacements: ["view", "create", "assign"],
    hr: ["view", "create", "edit", "approve", "reject", "manage_confidential", "export"],
    payroll: ["view", "create", "edit", "export"],
    compliance: ["view", "create", "edit", "export"],
    reports: ["view", "export"],
    communications: ["view", "create"],
  },
  finance_manager: {
    command_center: ["view", "create", "edit", "approve", "reject"],
    organization: ["view"],
    clients: ["view"],
    employees: ["view"],
    attendance: ["view"],
    payroll: ["view", "create", "edit", "approve", "reject", "finalize", "reopen", "manage_confidential", "export"],
    finance: ["view", "create", "edit", "archive", "approve", "reject", "finalize", "reopen", "export"],
    reports: ["view", "export"],
    communications: ["view", "create"],
  },
};

export const ADMIN_MODULE_PARENTS: Partial<Record<AdminModule, AdminModule>> = {
  organization: "command_center",
};

export function normalizeAdminPermissions(permissions: ModulePermissionMap | undefined): ModulePermissionMap {
  if (!permissions) return {};
  const result: ModulePermissionMap = {};
  const dashboardEnabled = Boolean(permissions.command_center?.includes("view"));
  for (const [mod, acts] of Object.entries(permissions) as Array<[AdminModule, PermissionAction[]]>) {
    if (!Array.isArray(acts) || acts.length === 0) continue;
    const parent = ADMIN_MODULE_PARENTS[mod];
    if (parent === "command_center" && !dashboardEnabled) continue;
    if (mod === "command_center" && !dashboardEnabled) continue;
    result[mod] = [...acts];
  }
  return result;
}

export function hasModulePermission(
  permissions: ModulePermissionMap | undefined,
  module: AdminModule,
  action: PermissionAction = "view",
): boolean {
  if (!permissions) return false;
  const parent = ADMIN_MODULE_PARENTS[module];
  if (parent) {
    const parentList = permissions[parent];
    if (!parentList?.includes("view")) return false;
  }
  const list = permissions[module];
  if (!list) return false;
  return list.includes(action);
}

// Client Portal Permissions & Navigation (20 Modules)
export const CLIENT_PERMISSIONS = [
  "client.organization.read",
  "client.organization.update",
  "client.users.manage",
  "client.sites.read",
  "client.sites.request_update",
  "client.requests.create",
  "client.requests.read",
  "client.quotations.read",
  "client.quotations.respond",
  "client.contracts.read",
  "client.contracts.respond",
  "client.deployments.read",
  "client.workforce.read",
  "client.rosters.read",
  "client.attendance.read",
  "client.attendance.dispute",
  "client.services.request",
  "client.replacements.request",
  "client.operations.read",
  "client.incidents.read",
  "client.incidents.create",
  "client.billing.read",
  "client.payments.submit",
  "client.documents.download",
  "client.reports.export",
  "client.support.manage",
  "client.notifications.manage",
] as const;

export type ClientPermission = (typeof CLIENT_PERMISSIONS)[number];

export const CLIENT_ROLE_PERMISSIONS: Record<string, readonly ClientPermission[]> = {
  client_org_admin: CLIENT_PERMISSIONS,
  client_site_manager: [
    "client.organization.read",
    "client.sites.read",
    "client.sites.request_update",
    "client.requests.create",
    "client.requests.read",
    "client.deployments.read",
    "client.workforce.read",
    "client.rosters.read",
    "client.attendance.read",
    "client.attendance.dispute",
    "client.services.request",
    "client.replacements.request",
    "client.operations.read",
    "client.incidents.read",
    "client.incidents.create",
    "client.documents.download",
    "client.reports.export",
    "client.support.manage",
    "client.notifications.manage",
  ],
};

export function hasClientPermission(
  role: string | undefined,
  permission: ClientPermission,
  delegated?: readonly string[],
): boolean {
  if (!role) return false;
  if (
    ["super_admin", "branch_admin", "operations_manager", "sales_manager", "finance_manager"].includes(role)
  ) {
    return true;
  }
  const base = CLIENT_ROLE_PERMISSIONS[role] ?? [];
  if (base.includes(permission)) return true;
  return Boolean(delegated?.includes(permission));
}

export type ClientNavItem = {
  id: string;
  label: string;
  to: string;
  icon: string;
  permission?: ClientPermission;
};

export const CLIENT_NAV_ITEMS: ClientNavItem[] = [
  { id: "dashboard", label: "Dashboard", to: "/app/client/dashboard", icon: "LayoutDashboard" },
  { id: "organization", label: "My Organization", to: "/app/client/organization", icon: "Building2", permission: "client.organization.read" },
  { id: "sites", label: "My Sites", to: "/app/client/sites", icon: "MapPin", permission: "client.sites.read" },
  { id: "deployment_requests", label: "Deployment Requests", to: "/app/client/deployment-requests", icon: "ClipboardList", permission: "client.requests.read" },
  { id: "quotations", label: "Quotations", to: "/app/client/quotations", icon: "FileSpreadsheet", permission: "client.quotations.read" },
  { id: "contracts", label: "Contracts", to: "/app/client/contracts", icon: "FileSignature", permission: "client.contracts.read" },
  { id: "deployments", label: "Deployments", to: "/app/client/deployments", icon: "ShieldCheck", permission: "client.deployments.read" },
  { id: "workforce", label: "Security Workforce", to: "/app/client/workforce", icon: "Users", permission: "client.workforce.read" },
  { id: "rosters", label: "Duty Roster", to: "/app/client/rosters", icon: "CalendarDays", permission: "client.rosters.read" },
  { id: "attendance", label: "Attendance", to: "/app/client/attendance", icon: "Clock", permission: "client.attendance.read" },
  { id: "service_requests", label: "Service Requests", to: "/app/client/service-requests", icon: "Wrench", permission: "client.services.request" },
  { id: "replacements", label: "Replacements", to: "/app/client/replacements", icon: "RefreshCw", permission: "client.replacements.request" },
  { id: "operations", label: "Patrols & Inspections", to: "/app/client/operations", icon: "Route", permission: "client.operations.read" },
  { id: "incidents", label: "Incidents & Emergencies", to: "/app/client/incidents", icon: "AlertTriangle", permission: "client.incidents.read" },
  { id: "billing", label: "Billing & Payments", to: "/app/client/billing", icon: "CreditCard", permission: "client.billing.read" },
  { id: "support", label: "Complaints & Support", to: "/app/client/support", icon: "LifeBuoy", permission: "client.support.manage" },
  { id: "documents", label: "Documents", to: "/app/client/documents", icon: "FolderOpen", permission: "client.documents.download" },
  { id: "reports", label: "Reports & Analytics", to: "/app/client/reports", icon: "BarChart3", permission: "client.reports.export" },
  { id: "notifications", label: "Notifications", to: "/app/client/notifications", icon: "Bell", permission: "client.notifications.manage" },
  { id: "settings", label: "Account Settings", to: "/app/client/settings", icon: "Settings" },
  { id: "enquiries", label: "My Enquiries", to: "/app/client/enquiries", icon: "MessageSquare" },
];

// Supervisor Portal Permissions & Navigation (11 Modules)
export const SUPERVISOR_PERMISSIONS = [
  "supervisor.dashboard.read",
  "supervisor.sites.read",
  "supervisor.sites.report_issue",
  "supervisor.workforce.read",
  "supervisor.workforce.observe",
  "supervisor.rosters.read",
  "supervisor.rosters.create",
  "supervisor.rosters.edit",
  "supervisor.rosters.request_change",
  "supervisor.attendance.read",
  "supervisor.attendance.verify",
  "supervisor.attendance.flag",
  "supervisor.attendance.request_correction",
  "supervisor.attendance.manual_request",
  "supervisor.attendance.overtime_recommend",
  "supervisor.leave.review",
  "supervisor.replacements.request",
  "supervisor.replacements.recommend",
  "supervisor.patrols.read",
  "supervisor.patrols.flag",
  "supervisor.tasks.assign",
  "supervisor.inspections.create",
  "supervisor.inspections.submit",
  "supervisor.corrective_actions.update",
  "supervisor.incidents.create",
  "supervisor.incidents.update",
  "supervisor.incidents.escalate",
  "supervisor.emergencies.acknowledge",
  "supervisor.reports.create",
  "supervisor.reports.submit",
  "supervisor.reports.export",
  // Separate final approval permissions (NOT granted to field_supervisor by default)
  "supervisor.leave.approve_final",
  "supervisor.replacements.approve_final",
  "supervisor.attendance.approve_correction_final",
  "supervisor.incidents.close_final",
  "supervisor.daily_reports.approve_final",
] as const;

export type SupervisorPermission = (typeof SUPERVISOR_PERMISSIONS)[number];

export const FIELD_SUPERVISOR_DEFAULT_PERMISSIONS: readonly SupervisorPermission[] = [
  "supervisor.dashboard.read",
  "supervisor.sites.read",
  "supervisor.sites.report_issue",
  "supervisor.workforce.read",
  "supervisor.workforce.observe",
  "supervisor.rosters.read",
  "supervisor.rosters.create",
  "supervisor.rosters.edit",
  "supervisor.rosters.request_change",
  "supervisor.attendance.read",
  "supervisor.attendance.verify",
  "supervisor.attendance.flag",
  "supervisor.attendance.request_correction",
  "supervisor.attendance.manual_request",
  "supervisor.attendance.overtime_recommend",
  "supervisor.leave.review",
  "supervisor.replacements.request",
  "supervisor.replacements.recommend",
  "supervisor.patrols.read",
  "supervisor.patrols.flag",
  "supervisor.tasks.assign",
  "supervisor.inspections.create",
  "supervisor.inspections.submit",
  "supervisor.corrective_actions.update",
  "supervisor.incidents.create",
  "supervisor.incidents.update",
  "supervisor.incidents.escalate",
  "supervisor.emergencies.acknowledge",
  "supervisor.reports.create",
  "supervisor.reports.submit",
  "supervisor.reports.export",
];

export const SUPERVISOR_ROLE_PERMISSIONS: Record<string, readonly SupervisorPermission[]> = {
  super_admin: SUPERVISOR_PERMISSIONS,
  operations_manager: SUPERVISOR_PERMISSIONS,
  branch_admin: SUPERVISOR_PERMISSIONS,
  field_supervisor: FIELD_SUPERVISOR_DEFAULT_PERMISSIONS,
};

export function hasSupervisorPermission(
  role: string | undefined,
  permission: SupervisorPermission,
  granted?: readonly string[],
): boolean {
  if (!role) return false;
  if (granted?.includes(permission)) return true;
  const base = SUPERVISOR_ROLE_PERMISSIONS[role] ?? [];
  return base.includes(permission);
}

export type SupervisorNavItem = {
  id: string;
  label: string;
  labelHi: string;
  to: string;
  icon: string;
  permission?: SupervisorPermission;
  footer?: boolean;
};

export const SUPERVISOR_NAV_ITEMS: SupervisorNavItem[] = [
  { id: "dashboard", label: "Dashboard", labelHi: "डैशबोर्ड", to: "/app/supervisor/dashboard", icon: "LayoutDashboard", permission: "supervisor.dashboard.read" },
  { id: "sites", label: "My Sites", labelHi: "मेरी साइटें", to: "/app/supervisor/sites", icon: "MapPin", permission: "supervisor.sites.read" },
  { id: "workforce", label: "My Guards", labelHi: "मेरे गार्ड", to: "/app/supervisor/workforce", icon: "Users", permission: "supervisor.workforce.read" },
  { id: "duty-shifts", label: "Duty Shifts", labelHi: "ड्यूटी शिफ्ट", to: "/app/supervisor/duty-shifts", icon: "CalendarDays", permission: "supervisor.rosters.read" },
  { id: "attendance", label: "Attendance", labelHi: "हाजिरी", to: "/app/supervisor/attendance", icon: "Clock", permission: "supervisor.attendance.read" },
  { id: "leave", label: "Leave Requests", labelHi: "छुट्टी अनुरोध", to: "/app/supervisor/leave", icon: "CalendarOff", permission: "supervisor.leave.review" },
  { id: "replacements", label: "Replacements", labelHi: "रिप्लेसमेंट", to: "/app/supervisor/replacements", icon: "RefreshCw", permission: "supervisor.replacements.request" },
  { id: "operations", label: "Patrols & Inspections", labelHi: "गश्त व निरीक्षण", to: "/app/supervisor/operations", icon: "ClipboardCheck", permission: "supervisor.patrols.read" },
  { id: "incidents", label: "Incident Reports", labelHi: "घटना रिपोर्ट", to: "/app/supervisor/incidents", icon: "AlertTriangle", permission: "supervisor.incidents.create" },
  { id: "reports", label: "Daily Reports", labelHi: "दैनिक रिपोर्ट", to: "/app/supervisor/reports", icon: "FileSpreadsheet", permission: "supervisor.reports.create" },
  { id: "profile", label: "My Profile", labelHi: "मेरी प्रोफाइल", to: "/app/supervisor/profile", icon: "User", footer: true },
];
