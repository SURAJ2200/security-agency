export const RBAC_ACTIONS = [
  "view",
  "create",
  "edit",
  "delete",
  "assign",
  "approve",
  "reject",
  "export",
  "download",
  "print",
] as const;

export type RbacAction = (typeof RBAC_ACTIONS)[number];

export const DATA_ACCESS_SCOPES = [
  "own",
  "assigned",
  "department",
  "branch",
  "all",
] as const;

export type DataAccessScope = (typeof DATA_ACCESS_SCOPES)[number];

export const PORTAL_ACCESS_TYPES = [
  "admin",
  "employee",
  "supervisor",
  "client",
] as const;

export type PortalAccessType = (typeof PORTAL_ACCESS_TYPES)[number];

export const EMPLOYEE_PORTAL_MODULES = [
  { key: "dashboard", label: "Dashboard", category: "Core", route: "/app/employee", icon: "LayoutDashboard" },
  { key: "leads", label: "Leads", category: "Sales & CRM", route: "/app/employee/m/leads", icon: "Target" },
  { key: "followups", label: "Follow-ups", category: "Sales & CRM", route: "/app/employee/m/followups", icon: "PhoneCall" },
  { key: "deployment_requests", label: "Deployment Requests", category: "Sales & CRM", route: "/app/employee/m/deployment_requests", icon: "ClipboardList" },
  { key: "site_surveys", label: "Site Surveys", category: "Sales & CRM", route: "/app/employee/m/site_surveys", icon: "MapPin" },
  { key: "quotations", label: "Quotations", category: "Sales & CRM", route: "/app/employee/m/quotations", icon: "FileSpreadsheet" },
  { key: "contracts", label: "Contracts", category: "Sales & CRM", route: "/app/employee/m/contracts", icon: "FileSignature" },
  { key: "recruitment", label: "Recruitment", category: "HR", route: "/app/employee/m/recruitment", icon: "UserPlus" },
  { key: "employees", label: "Employees", category: "HR", route: "/app/employee/m/employees", icon: "Users" },
  { key: "verification", label: "Police Verification", category: "HR", route: "/app/employee/m/verification", icon: "ShieldCheck" },
  { key: "training", label: "Training", category: "HR", route: "/app/employee/m/training", icon: "GraduationCap" },
  { key: "leave", label: "Leave Management", category: "HR", route: "/app/employee/m/leave", icon: "CalendarOff" },
  { key: "deployments", label: "Deployments", category: "Operations", route: "/app/employee/m/deployments", icon: "MapPinned" },
  { key: "shifts", label: "Duty Shifts", category: "Operations", route: "/app/employee/m/shifts", icon: "CalendarClock" },
  { key: "attendance", label: "Attendance", category: "Operations", route: "/app/employee/m/attendance", icon: "Clock" },
  { key: "replacements", label: "Replacements", category: "Operations", route: "/app/employee/m/replacements", icon: "RefreshCw" },
  { key: "incidents", label: "Incident Reports", category: "Operations", route: "/app/employee/m/incidents", icon: "AlertTriangle" },
  { key: "payroll", label: "Payroll", category: "Finance", route: "/app/employee/m/payroll", icon: "Wallet" },
  { key: "payslips", label: "Payslips & ID", category: "Self Service", route: "/app/employee/m/payslips", icon: "CreditCard" },
  { key: "invoices", label: "Invoices", category: "Finance", route: "/app/employee/m/invoices", icon: "Receipt" },
  { key: "payments", label: "Payments", category: "Finance", route: "/app/employee/m/payments", icon: "Banknote" },
  { key: "expenses", label: "Expenses", category: "Finance", route: "/app/employee/m/expenses", icon: "TrendingDown" },
  { key: "reports", label: "Reports", category: "Analytics", route: "/app/employee/m/reports", icon: "BarChart3" },
  { key: "system_settings", label: "System Settings", category: "Admin", route: "/app/employee/m/system_settings", icon: "Settings" },
] as const;

export type EmployeeModuleKey = (typeof EMPLOYEE_PORTAL_MODULES)[number]["key"];

export type ModuleRule = {
  enabled: boolean;
  actions: RbacAction[];
  scope: DataAccessScope;
};

export type EmployeeModulePermissionMap = Partial<Record<EmployeeModuleKey, ModuleRule>>;

export const DASHBOARD_WIDGETS = [
  { key: "kpi_my_shift", label: "Today's Shift & Check-in", type: "card" },
  { key: "kpi_my_leads", label: "Assigned Leads", type: "card" },
  { key: "kpi_assigned_surveys", label: "Assigned Site Surveys", type: "card" },
  { key: "kpi_quotations", label: "Quotations Pipeline", type: "card" },
  { key: "kpi_employees", label: "Active Workforce", type: "card" },
  { key: "kpi_pending_leaves", label: "Pending Leave Requests", type: "card" },
  { key: "kpi_attendance_today", label: "Today's Attendance", type: "card" },
  { key: "kpi_pending_payroll", label: "Payroll Runs", type: "card" },
  { key: "kpi_unpaid_invoices", label: "Pending Invoices", type: "card" },
  { key: "kpi_open_incidents", label: "Open Incidents", type: "card" },
  { key: "chart_attendance_7d", label: "7-Day Attendance Trend", type: "chart" },
  { key: "chart_sales_pipeline", label: "Sales Leads by Status", type: "chart" },
  { key: "shortcut_checkin", label: "Quick Check-in / Check-out", type: "shortcut" },
  { key: "shortcut_apply_leave", label: "Apply Leave Shortcut", type: "shortcut" },
  { key: "shortcut_new_lead", label: "Create Lead Shortcut", type: "shortcut" },
  { key: "notif_tasks", label: "Assigned Tasks & Alerts", type: "notification" },
] as const;

export type DashboardWidgetKey = (typeof DASHBOARD_WIDGETS)[number]["key"];

export type RoleDashboardConfig = {
  widgets: DashboardWidgetKey[];
};

const ALL_ACTIONS: RbacAction[] = [...RBAC_ACTIONS];
const VIEW_ONLY: RbacAction[] = ["view"];
const READ_WRITE: RbacAction[] = ["view", "create", "edit"];

function makeRules(
  entries: Array<[EmployeeModuleKey, RbacAction[], DataAccessScope]>,
): EmployeeModulePermissionMap {
  const map: EmployeeModulePermissionMap = {};
  for (const [key, actions, scope] of entries) {
    map[key] = { enabled: true, actions, scope };
  }
  return map;
}

export const DEFAULT_EMPLOYEE_ROLE_MODULES: Record<string, EmployeeModulePermissionMap> = {
  super_admin: makeRules(EMPLOYEE_PORTAL_MODULES.map((m) => [m.key, ALL_ACTIONS, "all"])),
  hr_manager: makeRules([
    ["dashboard", VIEW_ONLY, "branch"],
    ["recruitment", ["view", "create", "edit", "assign", "approve", "reject", "export"], "all"],
    ["employees", ["view", "create", "edit", "export", "download", "print"], "all"],
    ["verification", ["view", "create", "edit", "approve", "reject"], "all"],
    ["training", ["view", "create", "edit", "approve"], "all"],
    ["leave", ["view", "create", "edit", "approve", "reject"], "all"],
    ["attendance", ["view", "edit", "approve", "export"], "all"],
    ["payslips", ["view", "download", "print"], "own"],
    ["reports", ["view", "export", "download"], "all"],
  ]),
  hr_executive: makeRules([
    ["dashboard", VIEW_ONLY, "branch"],
    ["recruitment", READ_WRITE, "branch"],
    ["employees", READ_WRITE, "branch"],
    ["verification", READ_WRITE, "branch"],
    ["training", READ_WRITE, "branch"],
    ["leave", ["view", "create"], "branch"],
    ["attendance", ["view", "export"], "branch"],
    ["payslips", ["view", "download", "print"], "own"],
  ]),
  finance_manager: makeRules([
    ["dashboard", VIEW_ONLY, "all"],
    ["payroll", ["view", "create", "edit", "approve", "reject", "export", "print"], "all"],
    ["payslips", ["view", "download", "print"], "all"],
    ["invoices", ["view", "create", "edit", "approve", "export", "download", "print"], "all"],
    ["payments", ["view", "create", "edit", "approve", "reject", "export"], "all"],
    ["expenses", ["view", "create", "edit", "approve", "reject", "export"], "all"],
    ["reports", ["view", "export", "download", "print"], "all"],
  ]),
  sales_manager: makeRules([
    ["dashboard", VIEW_ONLY, "all"],
    ["leads", ["view", "create", "edit", "assign", "export"], "all"],
    ["followups", ["view", "create", "edit"], "all"],
    ["deployment_requests", ["view", "create", "edit", "assign"], "all"],
    ["site_surveys", ["view", "create", "edit", "assign", "approve", "reject"], "all"],
    ["quotations", ["view", "create", "edit", "approve", "reject", "download", "print"], "all"],
    ["contracts", ["view", "create", "edit", "approve", "download", "print"], "all"],
    ["payslips", ["view", "download", "print"], "own"],
    ["reports", ["view", "export"], "all"],
  ]),
  sales_executive: makeRules([
    ["dashboard", VIEW_ONLY, "assigned"],
    ["leads", READ_WRITE, "assigned"],
    ["followups", READ_WRITE, "assigned"],
    ["deployment_requests", ["view", "create", "edit"], "assigned"],
    ["quotations", ["view", "create", "edit", "download", "print"], "assigned"],
    ["payslips", ["view", "download", "print"], "own"],
  ]),
  survey_officer: makeRules([
    ["dashboard", VIEW_ONLY, "assigned"],
    ["deployment_requests", VIEW_ONLY, "assigned"],
    ["site_surveys", ["view", "create", "edit"], "assigned"],
    ["attendance", ["view", "create"], "own"],
    ["payslips", ["view", "download", "print"], "own"],
  ]),
  operations_manager: makeRules([
    ["dashboard", VIEW_ONLY, "branch"],
    ["site_surveys", ["view", "assign", "approve", "reject"], "branch"],
    ["deployments", ["view", "create", "edit", "assign"], "branch"],
    ["shifts", ["view", "create", "edit", "assign"], "branch"],
    ["attendance", ["view", "edit", "approve", "reject", "export"], "branch"],
    ["replacements", ["view", "create", "edit", "assign", "approve"], "branch"],
    ["incidents", ["view", "create", "edit", "assign", "approve"], "branch"],
    ["leave", ["view", "approve", "reject"], "branch"],
    ["payslips", ["view", "download", "print"], "own"],
    ["reports", ["view", "export"], "branch"],
  ]),
  field_supervisor: makeRules([
    ["dashboard", VIEW_ONLY, "assigned"],
    ["deployments", VIEW_ONLY, "assigned"],
    ["shifts", VIEW_ONLY, "assigned"],
    ["attendance", ["view", "create", "edit"], "assigned"],
    ["replacements", ["view", "create"], "assigned"],
    ["incidents", ["view", "create", "edit"], "assigned"],
    ["leave", ["view", "create"], "own"],
    ["payslips", ["view", "download", "print"], "own"],
  ]),
  security_guard: makeRules([
    ["dashboard", VIEW_ONLY, "own"],
    ["shifts", VIEW_ONLY, "own"],
    ["attendance", ["view", "create"], "own"],
    ["leave", ["view", "create"], "own"],
    ["incidents", ["view", "create"], "own"],
    ["payslips", ["view", "download", "print"], "own"],
  ]),
  workforce_employee: makeRules([
    ["dashboard", VIEW_ONLY, "own"],
    ["attendance", ["view", "create"], "own"],
    ["leave", ["view", "create"], "own"],
    ["payslips", ["view", "download", "print"], "own"],
  ]),
};

export const DEFAULT_ROLE_DASHBOARDS: Record<string, DashboardWidgetKey[]> = {
  super_admin: DASHBOARD_WIDGETS.map((w) => w.key),
  hr_manager: ["kpi_employees", "kpi_pending_leaves", "kpi_attendance_today", "chart_attendance_7d", "notif_tasks"],
  hr_executive: ["kpi_employees", "kpi_pending_leaves", "kpi_attendance_today", "shortcut_apply_leave", "notif_tasks"],
  finance_manager: ["kpi_pending_payroll", "kpi_unpaid_invoices", "notif_tasks"],
  sales_manager: ["kpi_my_leads", "kpi_assigned_surveys", "kpi_quotations", "chart_sales_pipeline", "shortcut_new_lead", "notif_tasks"],
  sales_executive: ["kpi_my_leads", "kpi_quotations", "chart_sales_pipeline", "shortcut_new_lead", "notif_tasks"],
  survey_officer: ["kpi_assigned_surveys", "shortcut_checkin", "notif_tasks"],
  operations_manager: ["kpi_attendance_today", "kpi_open_incidents", "kpi_pending_leaves", "chart_attendance_7d", "notif_tasks"],
  field_supervisor: ["kpi_my_shift", "kpi_attendance_today", "kpi_open_incidents", "shortcut_checkin", "notif_tasks"],
  security_guard: ["kpi_my_shift", "shortcut_checkin", "shortcut_apply_leave", "notif_tasks"],
  workforce_employee: ["kpi_my_shift", "shortcut_checkin", "shortcut_apply_leave", "notif_tasks"],
};

export function scopeRank(scope: DataAccessScope): number {
  switch (scope) {
    case "own":
      return 1;
    case "assigned":
      return 2;
    case "department":
      return 3;
    case "branch":
      return 4;
    case "all":
      return 5;
  }
}
