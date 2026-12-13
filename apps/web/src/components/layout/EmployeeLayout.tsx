import { PageLoadingBoundary } from "@/components/layout/PageLoadingBoundary";
import { EmployeeWebsiteBar } from "./EmployeeWebsiteBar";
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
  Globe,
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
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useAppMode } from "@/lib/app-mode-context";
import { useAuth } from "@/lib/auth";
import { AppOfflineState, AppUpdateBanner } from "@/components/pwa/MobileAppShell";
import { cn } from "@/lib/utils";
import { EmployeeSimpleContextProvider, useSimpleEmployee } from "@/components/layout/SimpleEmployeeLayout";
import { getEmpRouteTitle } from "@/lib/employee-i18n";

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

type EmployeePortalCtx = { bootstrap: EmployeeBootstrap | null; hasEmpPerm: (moduleKey: EmployeeModuleKey, action?: RbacAction) => boolean; refetchBootstrap: () => void };
const EmployeePortalContext = createContext<EmployeePortalCtx | null>(null);

export function useEmployeePortal() {
  const ctx = useContext(EmployeePortalContext);
  if (!ctx) throw new Error("useEmployeePortal must be used within EmployeeLayout");
  return ctx;
}

export function EmployeeLayout() {
  return (
    <EmployeeSimpleContextProvider>
      <EmployeeLayoutInner />
    </EmployeeSimpleContextProvider>
  );
}

function EmployeeLayoutInner() {
  const { user, logout } = useAuth();
  const { isMobileApp } = useAppMode();
  const { lang, setLang, t } = useSimpleEmployee();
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

  const nav = useMemo(
    () => [
      { key: "dashboard", label: t.dashboard, route: "/app/employee/dashboard", icon: LayoutDashboard },
      { key: "leave", label: t.leaveManagement, route: "/app/employee/leave", icon: CalendarDays },
      { key: "duty", label: t.dutyShifts, route: "/app/employee/duty", icon: MapPin },
      { key: "attendance", label: t.attendance, route: "/app/employee/attendance", icon: Clock },
      { key: "incidents", label: t.incidentReports, route: "/app/employee/incidents", icon: AlertTriangle },
      { key: "payroll", label: t.payslipsAndId, route: "/app/employee/payslips-id", icon: CreditCard },
    ],
    [t],
  );
  const mobileNav = useMemo(
    () => [
      { label: t.home, route: "/app/employee/dashboard", icon: LayoutDashboard, end: true },
      { label: t.duty, route: "/app/employee/duty", icon: CalendarDays },
      { label: t.attendance, route: "/app/employee/attendance", icon: Clock },
      { label: t.salary, route: "/app/employee/payslips-id", icon: Wallet },
      { label: t.profile, route: "/app/employee/profile", icon: User },
    ],
    [t],
  );

  const roleLabel = (bootstrap?.user?.roles || user?.roles || [user?.role]).join(", ");
  const breadcrumb = getEmpRouteTitle(location.pathname, lang);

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
        <div className={cn("rajcommando-portal flex min-h-screen w-full overflow-x-clip", dark ? "dark bg-slate-950 text-slate-100" : "bg-[#F7F8FA] text-[#222222]")}>
          {!isMobileApp && (
            <aside className={cn("fixed inset-y-0 left-0 z-50 hidden h-screen flex-col bg-navy text-white lg:flex", collapsed ? "w-[76px]" : "w-64")}>
              <div className="flex h-[68px] items-center justify-between border-b border-white/10 px-4">
                <Link to="/app/employee/dashboard" className="flex shrink-0 items-center gap-2.5">
                  <img src="/branding/rajcommando-symbol.svg" alt="RajCommando" className="aspect-[120/132] h-8 w-auto shrink-0" />
                  {!collapsed && (
                    <div>
                      <p className="whitespace-nowrap text-[15px] font-bold tracking-tight text-white">
                        Raj<span className="text-[#C5A45D]">Commando</span>
                      </p>
                      <p className="truncate text-[10px] uppercase tracking-widest text-slate-400">{t.employeePortal}</p>
                    </div>
                  )}
                </Link>
                {!collapsed && <button type="button" onClick={() => setCollapsed(true)} className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white" aria-label="Collapse sidebar"><ChevronLeft className="h-4 w-4" /></button>}
              </div>
              {collapsed && <button type="button" onClick={() => setCollapsed(false)} className="mx-auto mt-3 rounded p-2 text-slate-400 hover:bg-white/10 hover:text-white" aria-label="Expand sidebar"><ChevronRight className="h-4 w-4" /></button>}
              {renderNav()}
              <div className="space-y-1 border-t border-white/10 p-3">
                <Link to="/" title={collapsed ? "Visit Website" : undefined} className={cn("flex items-center rounded-lg py-2.5 text-sm text-slate-300 hover:bg-white/10 hover:text-white", collapsed ? "justify-center" : "gap-3 px-3")}><Globe className="h-4 w-4" />{!collapsed && "Visit Website"}</Link>
                <Link to="/app/employee/profile" title={collapsed ? t.myProfile : undefined} className={cn("flex items-center rounded-lg py-2.5 text-sm text-slate-300 hover:bg-white/10 hover:text-white", collapsed ? "justify-center" : "gap-3 px-3")}><User className="h-4 w-4" />{!collapsed && t.myProfile}</Link>
                <button type="button" onClick={() => void logout().then(() => navigate("/"))} title={collapsed ? t.logout : undefined} className={cn("flex w-full items-center rounded-lg py-2.5 text-sm text-slate-300 hover:bg-white/10 hover:text-white", collapsed ? "justify-center" : "gap-3 px-3")}><LogOut className="h-4 w-4" />{!collapsed && t.logout}</button>
              </div>
            </aside>
          )}

          {mobileOpen && <button type="button" aria-label="Close menu" className={cn("fixed inset-0 z-50 bg-slate-950/50", !isMobileApp && "lg:hidden")} onClick={() => setMobileOpen(false)} />}
          <aside inert={!mobileOpen} className={cn("fixed inset-y-0 left-0 z-50 flex w-[280px] max-w-[85vw] flex-col bg-navy pt-[var(--app-safe-top)] pb-[var(--app-safe-bottom)] text-white transition-transform", !isMobileApp && "lg:hidden", mobileOpen ? "translate-x-0" : "-translate-x-full")}>
            <div className="flex h-[68px] items-center justify-between border-b border-white/10 px-4"><div className="flex shrink-0 items-center gap-2.5"><img src="/branding/rajcommando-symbol.svg" alt="RajCommando" className="aspect-[120/132] h-8 w-auto shrink-0" /><div><p className="whitespace-nowrap text-[15px] font-bold tracking-tight text-white">Raj<span className="text-[#C5A45D]">Commando</span></p><p className="text-[10px] uppercase tracking-widest text-slate-400">{t.employeePortal}</p></div></div><button type="button" onClick={() => setMobileOpen(false)}><X className="h-5 w-5" /></button></div>
            {renderNav(true)}
            <div className="space-y-1 border-t border-white/10 p-3">
              <Link to="/" onClick={() => setMobileOpen(false)} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-300 hover:bg-white/10 hover:text-white"><Globe className="h-4 w-4" />Visit Website</Link>
              <button type="button" onClick={() => void logout().then(() => navigate("/"))} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-300 hover:bg-white/10 hover:text-white"><LogOut className="h-4 w-4" />{t.logout}</button>
            </div>
          </aside>

          <div className={cn("flex min-h-screen min-w-0 flex-1 flex-col pb-16 md:pb-0 lg:pb-0", !isMobileApp && (collapsed ? "lg:ml-[76px]" : "lg:ml-64"), isMobileApp && "pb-20 md:pb-20 lg:pb-20")}>
            <header className="sticky top-0 z-30 flex h-[68px] items-center justify-between gap-2 border-b border-navy/10 bg-white/95 px-3 backdrop-blur sm:px-4 md:px-6 dark:border-white/10 dark:bg-slate-900/95">
              <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                <Button size="icon" variant="outline" className={cn("shrink-0", !isMobileApp && "lg:hidden")} onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu className="h-5 w-5" /></Button>
                <div className="hidden md:block"><p className="text-[11px] uppercase tracking-wider text-slate-500">{t.employeePortal}</p><p className="truncate text-sm font-bold">{breadcrumb}</p></div>
                <div className="min-w-0 md:hidden"><p className="truncate text-sm font-bold">{t.employeePortal}</p><p className="truncate text-xs text-slate-500">{bootstrap?.employee?.designation || roleLabel}</p></div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                <Button size="icon" variant="ghost" onClick={() => setDark((v) => !v)} aria-label="Toggle theme">{dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}</Button>
                <Link to="/app/employee/messages" aria-label={t.messages}><Button size="icon" variant="ghost" className="relative"><Bell className="h-4 w-4" /></Button></Link>
                <Link to="/app/employee/profile" className="hidden items-center gap-2 lg:flex"><div className="flex h-9 w-9 items-center justify-center rounded-full bg-royal text-sm font-bold text-white">{(bootstrap?.employee?.full_name || user?.full_name || "E").slice(0, 2).toUpperCase()}</div><div className="hidden xl:block"><p className="max-w-[160px] truncate text-sm font-semibold">{bootstrap?.employee?.full_name || user?.full_name}</p><p className="text-xs text-slate-500">{bootstrap?.employee?.employee_code || roleLabel}</p></div></Link>
                <div
                  role="group"
                  aria-label="Switch language"
                  className="inline-flex overflow-hidden rounded-lg border border-navy/15"
                >
                  <button
                    type="button"
                    aria-pressed={lang === "hi"}
                    onClick={() => setLang("hi")}
                    className={cn(
                      "px-2.5 py-1.5 text-xs font-semibold transition-colors",
                      lang === "hi" ? "bg-royal text-white" : "hover:bg-cloud",
                    )}
                  >
                    हिंदी
                  </button>
                  <button
                    type="button"
                    aria-pressed={lang === "en"}
                    onClick={() => setLang("en")}
                    className={cn(
                      "px-2.5 py-1.5 text-xs font-semibold transition-colors",
                      lang === "en" ? "bg-royal text-white" : "hover:bg-cloud",
                    )}
                  >
                    EN
                  </button>
                </div>
              </div>
            </header>
            <EmployeeWebsiteBar name={bootstrap?.employee?.full_name || user?.full_name || t.employeeLabel} lang={lang} isMobileApp={isMobileApp} />
            <main className={cn("flex-1 p-3 pb-20 sm:p-4 sm:pb-20 md:p-6 md:pb-6 xl:p-8", isMobileApp && "pb-24 md:pb-24")}>
              {isMobileApp && (
                <>
                  <AppOfflineState />
                  <AppUpdateBanner />
                </>
              )}
              <div className="mx-auto max-w-[1500px]"><PageLoadingBoundary variant="dashboard"><Outlet /></PageLoadingBoundary></div>
            </main>
          </div>

          <nav className={cn("fixed bottom-0 left-0 right-0 z-40 grid min-h-[64px] grid-cols-5 border-t border-navy/10 bg-white pb-[env(safe-area-inset-bottom)] dark:border-white/10 dark:bg-slate-900", !isMobileApp && "md:hidden")}>
            {mobileNav.map((item) => { const Icon = item.icon; return <NavLink key={item.route} to={item.route} end={item.end} className={({ isActive }) => cn("flex flex-col items-center justify-center gap-1 px-1 text-[10px] font-bold", isActive ? "text-royal" : "text-slate-500")}><Icon className="h-5 w-5" /><span>{item.label}</span></NavLink>; })}
          </nav>
        </div>
      </EmployeePortalContext.Provider>
  );
}
