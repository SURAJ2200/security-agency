import type { DashboardWidgetKey, DataAccessScope, EmployeeModuleKey, RbacAction } from "@sentricore/shared";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bell,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Moon,
  Shield,
  Sun,
  User,
  Wallet,
  X,
} from "lucide-react";
import { createContext, useContext, useEffect, useMemo, useState, type ComponentType } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

export type EmployeeNavItem = {
  key: EmployeeModuleKey;
  label: string;
  category: string;
  route: string;
  icon: string;
  actions: RbacAction[];
  scope: DataAccessScope;
};

export type EmployeeBootstrap = {
  user: { id: string; email: string; full_name: string; roles: string[]; portalAccess: string; branchId: string | null; departmentId: string | null; employeeId: string | null };
  employee: { id: string; employee_code: string; full_name: string; designation: string; photo_url?: string | null; branch_name?: string | null; department_name?: string | null } | null;
  nav: EmployeeNavItem[];
  employeeModules: Record<string, { enabled: boolean; actions: RbacAction[]; scope: DataAccessScope }>;
  dashboardWidgets: DashboardWidgetKey[];
};

const ICON_MAP: Record<string, ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  CalendarClock: CalendarDays,
  Clock,
  MapPin,
  Wallet,
  CreditCard,
  ClipboardList: CalendarDays,
  MessagesSquare: Bell,
  AlertTriangle,
  HelpCircle,
  User,
};

const FIXED_NAV: Array<{ key: EmployeeModuleKey; label: string; route: string; icon: ComponentType<{ className?: string }> }> = [
  { key: "dashboard", label: "Dashboard", route: "/app/employee/dashboard", icon: LayoutDashboard },
  { key: "attendance", label: "Attendance", route: "/app/employee/attendance", icon: Clock },
  { key: "duty", label: "My Duty", route: "/app/employee/duty", icon: CalendarDays },
  { key: "payroll", label: "My Salary", route: "/app/employee/salary", icon: Wallet },
  { key: "leave", label: "Leave", route: "/app/employee/leave", icon: CalendarDays },
  { key: "id_cards", label: "My ID Card", route: "/app/employee/id-card", icon: CreditCard },
  { key: "tasks", label: "Patrol & Tasks", route: "/app/employee/tasks", icon: MapPin },
  { key: "messages", label: "Messages", route: "/app/employee/messages", icon: Bell },
  { key: "help", label: "Help & Emergency", route: "/app/employee/help", icon: HelpCircle },
  { key: "profile", label: "My Profile", route: "/app/employee/profile", icon: User },
];

const MOBILE_NAV = [
  { label: "Home", route: "/app/employee", icon: LayoutDashboard, end: true },
  { label: "Attendance", route: "/app/employee/attendance", icon: Clock },
  { label: "Duty", route: "/app/employee/duty", icon: CalendarDays },
  { label: "Salary", route: "/app/employee/salary", icon: Wallet },
  { label: "Help", route: "/app/employee/help", icon: HelpCircle },
];

type EmployeePortalCtx = { bootstrap: EmployeeBootstrap | null; hasEmpPerm: (moduleKey: EmployeeModuleKey, action?: RbacAction) => boolean; refetchBootstrap: () => void };
const EmployeePortalContext = createContext<EmployeePortalCtx | null>(null);

export function useEmployeePortal() {
  const ctx = useContext(EmployeePortalContext);
  if (!ctx) throw new Error("useEmployeePortal must be used within EmployeeLayout");
  return ctx;
}

export function EmployeeLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("sc_employee_sidebar") === "1");
  const [dark, setDark] = useState(() => localStorage.getItem("sc_employee_theme") === "dark");

  useEffect(() => localStorage.setItem("sc_employee_sidebar", collapsed ? "1" : "0"), [collapsed]);
  useEffect(() => localStorage.setItem("sc_employee_theme", dark ? "dark" : "light"), [dark]);

  const { data: bootstrap, refetch } = useQuery({
    queryKey: ["employee", "bootstrap", user?.id],
    queryFn: () => api<EmployeeBootstrap>("/employee/bootstrap"),
    enabled: Boolean(user),
    refetchOnWindowFocus: true,
  });

  function hasEmpPerm(moduleKey: EmployeeModuleKey, action: RbacAction = "view") {
    const rule = bootstrap?.employeeModules?.[moduleKey];
    return Boolean(rule?.enabled && rule.actions.includes(action));
  }

  const nav = useMemo(() => {
    const dynamic = bootstrap?.nav || [];
    if (dynamic.length > 0) {
      return dynamic
        .filter((item) => item.key !== "dashboard" || item.route)
        .filter((item) => item.key !== "tasks" || hasEmpPerm("tasks"))
        .map((item) => ({ key: item.key, label: item.label, route: item.route, icon: ICON_MAP[item.icon] || LayoutDashboard }))
        .slice(0, 10);
    }
    return FIXED_NAV;
  }, [bootstrap]);

  const roleLabel = (bootstrap?.user?.roles || user?.roles || [user?.role]).join(", ");
  const breadcrumb = location.pathname.split("/").filter(Boolean).slice(2).join(" / ") || "Dashboard";

  const renderNav = (isMobile = false) => (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
      {nav.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.key}
            to={item.route}
            end={item.route.endsWith("/employee/dashboard")}
            onClick={() => setMobileOpen(false)}
            title={!isMobile && collapsed ? item.label : undefined}
            className={({ isActive }) => cn("flex items-center rounded-lg text-sm font-semibold transition", collapsed && !isMobile ? "justify-center px-2 py-3" : "gap-3 px-3 py-2.5", isActive ? "bg-royal text-white shadow-sm" : "text-slate-300 hover:bg-white/10 hover:text-white")}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <EmployeePortalContext.Provider value={{ bootstrap: bootstrap ?? null, hasEmpPerm, refetchBootstrap: () => void refetch() }}>
      <div className={cn("flex min-h-screen", dark ? "dark bg-slate-950 text-slate-100" : "bg-cloud text-navy")}>
        <aside className={cn("fixed inset-y-0 left-0 z-50 hidden h-screen flex-col bg-navy text-white md:flex", collapsed ? "w-[76px]" : "w-64")}>
          <div className="flex h-[68px] items-center justify-between border-b border-white/10 px-4">
            <Link to="/app/employee/dashboard" className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-royal"><Shield className="h-5 w-5" /></div>
              {!collapsed && <div className="min-w-0"><p className="truncate text-sm font-bold">SentriCore</p><p className="truncate text-[10px] uppercase tracking-widest text-slate-400">Employee Portal</p></div>}
            </Link>
            {!collapsed && <button type="button" onClick={() => setCollapsed(true)} className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white" aria-label="Collapse sidebar"><ChevronLeft className="h-4 w-4" /></button>}
          </div>
          {collapsed && <button type="button" onClick={() => setCollapsed(false)} className="mx-auto mt-3 rounded p-2 text-slate-400 hover:bg-white/10 hover:text-white" aria-label="Expand sidebar"><ChevronRight className="h-4 w-4" /></button>}
          {renderNav()}
          <div className="space-y-1 border-t border-white/10 p-3">
            <Link to="/app/employee/profile" title={collapsed ? "My Profile" : undefined} className={cn("flex items-center rounded-lg py-2.5 text-sm text-slate-300 hover:bg-white/10 hover:text-white", collapsed ? "justify-center" : "gap-3 px-3")}><User className="h-4 w-4" />{!collapsed && "My Profile"}</Link>
            <button type="button" onClick={() => void logout().then(() => navigate("/login/employee"))} title={collapsed ? "Logout" : undefined} className={cn("flex w-full items-center rounded-lg py-2.5 text-sm text-slate-300 hover:bg-white/10 hover:text-white", collapsed ? "justify-center" : "gap-3 px-3")}><LogOut className="h-4 w-4" />{!collapsed && "Logout"}</button>
          </div>
        </aside>

        {mobileOpen && <button type="button" aria-label="Close menu" className="fixed inset-0 z-40 bg-slate-950/50 md:hidden" onClick={() => setMobileOpen(false)} />}
        <aside className={cn("fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col bg-navy text-white transition-transform md:hidden", mobileOpen ? "translate-x-0" : "-translate-x-full")}>
          <div className="flex h-[68px] items-center justify-between border-b border-white/10 px-4"><div className="flex items-center gap-2.5"><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-royal"><Shield className="h-5 w-5" /></div><div><p className="text-sm font-bold">SentriCore</p><p className="text-[10px] uppercase tracking-widest text-slate-400">Employee Portal</p></div></div><button type="button" onClick={() => setMobileOpen(false)}><X className="h-5 w-5" /></button></div>
          {renderNav(true)}
        </aside>

        <div className={cn("flex min-h-screen min-w-0 flex-1 flex-col pb-16 md:pb-0", collapsed ? "md:ml-[76px]" : "md:ml-64")}>
          <header className="sticky top-0 z-30 flex h-[68px] items-center justify-between border-b border-navy/10 bg-white/95 px-4 backdrop-blur md:px-6 dark:border-white/10 dark:bg-slate-900/95">
            <div className="flex min-w-0 items-center gap-3">
              <Button size="icon" variant="outline" className="md:hidden" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu className="h-5 w-5" /></Button>
              <div className="hidden md:block"><p className="text-[11px] uppercase tracking-wider text-slate-500">Employee Portal</p><p className="truncate text-sm font-bold capitalize">{breadcrumb}</p></div>
              <div className="md:hidden"><p className="text-sm font-bold">Employee Portal</p><p className="truncate text-xs text-slate-500">{bootstrap?.employee?.designation || roleLabel}</p></div>
            </div>
            <div className="flex items-center gap-2">
              <Button size="icon" variant="ghost" onClick={() => setDark((v) => !v)} aria-label="Toggle theme">{dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}</Button>
              <Link to="/app/employee/messages" aria-label="Notifications"><Button size="icon" variant="ghost" className="relative"><Bell className="h-4 w-4" /></Button></Link>
              <Link to="/app/employee/profile" className="hidden items-center gap-2 md:flex"><div className="flex h-9 w-9 items-center justify-center rounded-full bg-royal text-sm font-bold text-white">{(bootstrap?.employee?.full_name || user?.full_name || "E").slice(0, 2).toUpperCase()}</div><div className="hidden xl:block"><p className="max-w-[160px] truncate text-sm font-semibold">{bootstrap?.employee?.full_name || user?.full_name}</p><p className="text-xs text-slate-500">{bootstrap?.employee?.employee_code || roleLabel}</p></div></Link>
            </div>
          </header>
          <main className="flex-1 p-4 md:p-6 xl:p-8"><div className="mx-auto max-w-[1500px]"><Outlet /></div></main>
        </div>

        <nav className="fixed bottom-0 left-0 right-0 z-40 grid h-[64px] grid-cols-5 border-t border-navy/10 bg-white md:hidden dark:border-white/10 dark:bg-slate-900">
          {MOBILE_NAV.map((item) => { const Icon = item.icon; return <NavLink key={item.route} to={item.route} end={item.end} className={({ isActive }) => cn("flex flex-col items-center justify-center gap-1 px-1 text-[10px] font-bold", isActive ? "text-royal" : "text-slate-500")}><Icon className="h-5 w-5" /><span>{item.label}</span></NavLink>; })}
        </nav>
      </div>
    </EmployeePortalContext.Provider>
  );
}
