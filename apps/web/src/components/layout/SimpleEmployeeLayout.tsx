import { rememberDuty } from "@/lib/offline-duty";
import { EmployeeWebsiteBar } from "./EmployeeWebsiteBar";
import { PageLoadingBoundary } from "@/components/layout/PageLoadingBoundary";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bell,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  FileWarning,
  Globe,
  HelpCircle,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Shield,
  Sun,
  User,
  Wallet,
  WifiOff,
  X,
} from "lucide-react";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { EMP_STRINGS, getEmpRouteTitle, speakText, type EmpLang } from "@/lib/employee-i18n";
import { api } from "@/lib/api";
import { useAppMode } from "@/lib/app-mode-context";
import { useAuth } from "@/lib/auth";
import { AppOfflineState, AppUpdateBanner } from "@/components/pwa/MobileAppShell";
import { cn } from "@/lib/utils";

type SimpleEmployeeCtx = {
  lang: EmpLang;
  setLang: (l: EmpLang) => void;
  audioAssist: boolean;
  setAudioAssist: (v: boolean) => void;
  dark: boolean;
  setDark: (v: boolean) => void;
  t: (typeof EMP_STRINGS)["hi"] | (typeof EMP_STRINGS)["en"];
  speak: (text: string) => void;
  homeData: any;
  isLoading: boolean;
  refetchHome: () => Promise<void>;
  online: boolean;
};

const Ctx = createContext<SimpleEmployeeCtx | null>(null);

export function useSimpleEmployee() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSimpleEmployee must be used within SimpleEmployeeLayout");
  return v;
}

function useProvideSimpleEmployee(): SimpleEmployeeCtx & { handleLogout: () => void; displayName: string; displayCode: string; unreadCount: number } {
  const { user, logout, refresh } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [dark, setDarkState] = useState(() => localStorage.getItem("sc_emp_theme") === "dark");
  const [langOverride, setLangOverride] = useState<EmpLang | null>(() => {
    const saved = localStorage.getItem("sentricore_emp_lang");
    return saved === "en" || saved === "hi" ? saved : null;
  });
  const [audioOverride, setAudioOverride] = useState<boolean | null>(null);
  const [online, setOnline] = useState(() => (typeof navigator !== "undefined" ? navigator.onLine : true));

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  const { data: homeData, dataUpdatedAt, isLoading, refetch } = useQuery({
    queryKey: ["employee", "home", user?.id],
    queryFn: () => api<any>("/employee/home"),
    enabled: Boolean(user),
    retry: 1,
  });

  useEffect(() => {
    if (user?.id && online && homeData && Date.now() - dataUpdatedAt < 30000) void rememberDuty(user.id, homeData);
  }, [user?.id, online, homeData, dataUpdatedAt]);

  const prefMut = useMutation({
    mutationFn: (payload: { locale?: EmpLang; audioAssist?: boolean }) =>
      api("/employee/preferences", { method: "PATCH", json: payload }),
    onSuccess: (_data, payload) => {
      if (payload.locale) {
        qc.setQueryData(["employee", "home", user?.id], (prev: any) =>
          prev ? { ...prev, locale: payload.locale } : prev,
        );
      }
      if (typeof payload.audioAssist === "boolean") {
        qc.setQueryData(["employee", "home", user?.id], (prev: any) =>
          prev ? { ...prev, audioAssist: payload.audioAssist } : prev,
        );
      }
      void qc.invalidateQueries({ queryKey: ["employee", "home"] });
      void qc.invalidateQueries({ queryKey: ["employee", "profile"] });
      void refresh();
    },
  });

  const lang: EmpLang =
    langOverride ??
    (homeData?.locale === "en" || homeData?.locale === "hi"
      ? homeData.locale
      : user?.locale === "en"
        ? "en"
        : "hi");

  const audioAssist =
    audioOverride ?? (typeof homeData?.audioAssist === "boolean" ? homeData.audioAssist : true);

  function setLang(l: EmpLang) {
    setLangOverride(l);
    localStorage.setItem("sentricore_emp_lang", l);
    prefMut.mutate({ locale: l });
  }

  function setAudioAssist(v: boolean) {
    setAudioOverride(v);
    prefMut.mutate({ audioAssist: v });
  }

  function setDark(v: boolean) {
    setDarkState(v);
    localStorage.setItem("sc_emp_theme", v ? "dark" : "light");
  }

  function handleLogout() {
    localStorage.removeItem("sentricore_emp_offline_att");
    void logout().then(() => navigate("/"));
  }

  const t = EMP_STRINGS[lang];
  return {
    lang,
    setLang,
    audioAssist,
    setAudioAssist,
    dark,
    setDark,
    t,
    speak: (text: string) => speakText(text, lang, audioAssist),
    homeData,
    isLoading,
    refetchHome: async () => { await refetch(); },
    online,
    handleLogout,
    displayName: homeData?.employee?.full_name || user?.full_name || t.employeeLabel,
    displayCode: homeData?.employee?.employee_code || "",
    unreadCount: homeData?.unreadCount || 0,
  };
}

export function SimpleEmployeeLayout() {
  const { isMobileApp } = useAppMode();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("sc_emp_sidebar") === "1");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const ctx = useProvideSimpleEmployee();
  const { lang, setLang, dark, setDark, t, online, handleLogout, displayName, displayCode, unreadCount } = ctx;

  useEffect(() => {
    localStorage.setItem("sc_emp_sidebar", collapsed ? "1" : "0");
  }, [collapsed]);

  const desktopNavItems = [
    { to: "/app/employee", label: t.dashboard, icon: LayoutDashboard, end: true },
    { to: "/app/employee/duty", label: t.dutyShifts, icon: Clock, end: false },
    { to: "/app/employee/attendance", label: t.attendance, icon: Shield, end: false },
    { to: "/app/employee/salary", label: t.payslipsAndId, icon: CreditCard, end: false },
    { to: "/app/employee/leave", label: t.leaveManagement, icon: CalendarDays, end: false },
    { to: "/app/employee/incidents", label: t.incidentReports, icon: AlertTriangle, end: false },
    { to: "/app/employee/profile", label: t.myProfile || "My Profile", icon: User, end: false },
  ];

  const currentBreadcrumb = getEmpRouteTitle(location.pathname, lang);

  const bottomNav = [
    { to: "/app/employee", label: t.home, icon: Home, end: true },
    { to: "/app/employee/attendance", label: t.attendance, icon: Clock },
    { to: "/app/employee/duty", label: t.duty, icon: CalendarDays },
    { to: "/app/employee/salary", label: t.salary, icon: Wallet },
    { to: "/app/employee/help", label: t.help, icon: HelpCircle },
  ];

  const renderSidebarContent = (isDrawer = false) => (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
        <Link to="/app/employee" className="flex shrink-0 items-center gap-2.5" onClick={() => setDrawerOpen(false)}>
          <img src="/branding/rajcommando-symbol.svg" alt="RajCommando" className="aspect-[120/132] h-8 w-auto shrink-0" />
          {(!collapsed || isDrawer) && (
            <div className="leading-tight">
              <span className="block whitespace-nowrap font-display text-[15px] font-bold tracking-tight text-white">
                Raj<span className="text-[#C5A45D]">Commando</span>
              </span>
              <p className="truncate text-[10px] uppercase tracking-widest text-slate-400">{t.employeePortal}</p>
            </div>
          )}
        </Link>
        {isDrawer ? (
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="rounded p-1 text-slate-400 hover:text-white"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-2.5 py-4">
        {isDrawer && (
          <Link to="/app/employee/profile" onClick={() => setDrawerOpen(false)} className="flex items-center gap-2 px-3 py-2 text-sm font-semibold text-white">
            <User className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="[overflow-wrap:anywhere]">{displayName}</span>
          </Link>
        )}
        {desktopNavItems.map((item) => {
          const Icon = item.icon;
          const incidentAliasActive =
            item.to === "/app/employee/incidents" && location.pathname === "/app/employee/help";
          const salaryAliasActive =
            item.to === "/app/employee/salary" &&
            (location.pathname === "/app/employee/payslips" || location.pathname === "/app/employee/id-card");
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => isDrawer && setDrawerOpen(false)}
              title={collapsed && !isDrawer ? item.label : undefined}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                  isActive || incidentAliasActive || salaryAliasActive
                    ? "bg-royal text-white shadow-sm"
                    : "text-slate-300 hover:bg-white/10 hover:text-white",
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              {(!collapsed || isDrawer) && <span className="min-w-0 break-words">{item.label}</span>}
            </NavLink>
          );
        })}
      </nav>

      {/* Bottom: Visit Website, My Profile & Logout */}
      <div className="space-y-1 border-t border-white/10 px-2.5 py-3">
        <Link
          to="/"
          onClick={() => isDrawer && setDrawerOpen(false)}
          title={collapsed && !isDrawer ? "Visit Website" : undefined}
          className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          <Globe className="h-4 w-4 shrink-0" />
          {(!collapsed || isDrawer) && <span className="truncate">Visit Website</span>}
        </Link>
        <NavLink
          to="/app/employee/profile"
          onClick={() => isDrawer && setDrawerOpen(false)}
          title={collapsed && !isDrawer ? t.myProfile : undefined}
          className={({ isActive }) =>
            cn(
              "flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
              isActive ? "bg-royal text-white shadow-sm" : "text-slate-300 hover:bg-white/10 hover:text-white",
            )
          }
        >
          <User className="h-4 w-4 shrink-0" />
          {(!collapsed || isDrawer) && <span className="truncate">{t.myProfile}</span>}
        </NavLink>
        <button
          type="button"
          onClick={handleLogout}
          title={collapsed && !isDrawer ? t.logout : undefined}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {(!collapsed || isDrawer) && <span className="truncate">{t.logout}</span>}
        </button>
      </div>
    </div>
  );

  return (
    <Ctx.Provider value={ctx}>
      <div className={cn("rajcommando-portal min-h-screen w-full", dark ? "dark bg-slate-950 text-slate-100" : "bg-[#F7F8FA] text-[#222222]")}>
        <div className="flex min-h-screen w-full">
          {/* DesktopSidebar (1024px and above) */}
          {!isMobileApp && (
            <aside
              data-testid="employee-desktop-sidebar"
              className={cn(
                "sticky top-0 hidden h-screen shrink-0 bg-navy text-white transition-[width] duration-200 lg:block",
                collapsed ? "w-[68px]" : "w-64",
              )}
            >
              {renderSidebarContent(false)}
            </aside>
          )}

          {drawerOpen && (
            <div className={cn("fixed inset-0 z-50 flex", !isMobileApp && "lg:hidden")}>
              <div className="w-72 max-w-[90vw] bg-navy pt-[var(--app-safe-top)] pb-[var(--app-safe-bottom)] text-white shadow-2xl">{renderSidebarContent(true)}</div>
              <div className="flex-1 bg-black/50" onClick={() => setDrawerOpen(false)} />
            </div>
          )}

          {/* Main Full-Width Content Wrapper */}
          <div className="flex min-w-0 flex-1 flex-col">
            {/* DesktopHeader & TabletHeader (768px and above) */}
            <header
              data-testid="employee-desktop-header"
              className={cn(
                "sticky top-0 z-30 hidden items-center justify-between gap-4 border-b px-4 py-2.5 backdrop-blur md:flex lg:px-6",
                dark ? "border-white/10 bg-slate-900/90 text-slate-100" : "border-navy/10 bg-white/95 text-navy",
              )}
            >
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  className={cn("rounded-lg p-2 text-slate-600 hover:bg-slate-100", !isMobileApp && "lg:hidden")}
                  aria-label="Open navigation menu"
                >
                  <Menu className="h-5 w-5" />
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs text-slate">
                    <Link to="/app/employee" className="hover:text-royal">
                      {t.employeePortal}
                    </Link>
                    <span>/</span>
                    <span className="font-semibold text-navy dark:text-white">{currentBreadcrumb}</span>
                  </div>
                  <p className="truncate font-display text-sm font-bold">
                    {displayName}
                    {displayCode ? ` (${displayCode})` : ""}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div
                  role="group"
                  aria-label="Language"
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

                <button
                  type="button"
                  onClick={() => setDark(!dark)}
                  aria-label="Toggle theme"
                  className="rounded-lg border border-navy/15 p-2 hover:bg-cloud"
                >
                  {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </button>

                <Link
                  to="/app/employee/messages"
                  aria-label="Notifications"
                  className="relative rounded-lg border border-navy/15 p-2 hover:bg-cloud"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white">
                      {unreadCount}
                    </span>
                  )}
                </Link>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setProfileMenuOpen((v) => !v)}
                    className="flex items-center gap-2 rounded-lg border border-navy/15 px-2.5 py-1.5 text-xs font-semibold hover:bg-cloud"
                  >
                    <div className="flex h-6 w-6 items-center justify-center rounded-full bg-royal text-[11px] font-bold text-white">
                      {displayName.slice(0, 2).toUpperCase()}
                    </div>
                    <span className="hidden max-w-36 truncate xl:inline">{displayName}</span>
                  </button>
                  {profileMenuOpen && (
                    <div className="absolute right-0 mt-1.5 w-48 rounded-lg border border-navy/10 bg-white py-1 text-sm text-navy shadow-lg">
                      <Link
                        to="/app/employee/profile"
                        onClick={() => setProfileMenuOpen(false)}
                        className="flex items-center gap-2 px-3 py-2 hover:bg-cloud"
                      >
                        <User className="h-4 w-4" />
                        {t.myProfile}
                      </Link>
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-red-600 hover:bg-red-50"
                      >
                        <LogOut className="h-4 w-4" />
                        {t.logout}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </header>

            {/* MobileHeader (below 768px only) */}
            <header
              data-testid="employee-mobile-header"
              className="sticky top-0 z-30 flex items-center justify-between gap-1 border-b border-navy/10 bg-white px-2.5 py-2.5 sm:px-4 md:hidden"
            >
              <div className="flex shrink-0 items-center gap-1 min-[375px]:gap-1.5">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  aria-expanded={drawerOpen}
                  aria-label="Open navigation menu"
                  className="flex h-9 w-9 min-[375px]:h-11 min-[375px]:w-11 shrink-0 items-center justify-center rounded-lg text-navy hover:bg-cloud"
                >
                  <Menu className="h-5 w-5 shrink-0" aria-hidden="true" />
                </button>
                <Link to="/app/employee" className="flex shrink-0 items-center gap-1 min-[375px]:gap-1.5" aria-label="RajCommando Employee Home">
                  <img
                    src="/branding/rajcommando-symbol.svg"
                    alt="RajCommando"
                    className="aspect-[120/132] h-[28px] w-auto shrink-0"
                  />
                  <span className="whitespace-nowrap font-display text-[15px] font-bold tracking-tight text-[#222222] min-[375px]:text-[16px]">
                    Raj<span className="text-[#86242A]">Commando</span>
                  </span>
                </Link>
              </div>

              <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
                <div
                  role="group"
                  aria-label="Language"
                  className="inline-flex min-h-[36px] min-[375px]:min-h-[38px] overflow-hidden rounded-full border border-navy/20 bg-cloud"
                >
                  <button
                    type="button"
                    aria-pressed={lang === "hi"}
                    onClick={() => setLang("hi")}
                    className={cn(
                      "px-2 min-[375px]:px-2.5 text-[11px] min-[375px]:text-xs font-bold transition-colors",
                      lang === "hi" ? "bg-royal text-white" : "text-navy",
                    )}
                  >
                    हिंदी
                  </button>
                  <button
                    type="button"
                    aria-pressed={lang === "en"}
                    onClick={() => setLang("en")}
                    className={cn(
                      "px-2 min-[375px]:px-2.5 text-[11px] min-[375px]:text-xs font-bold transition-colors",
                      lang === "en" ? "bg-royal text-white" : "text-navy",
                    )}
                  >
                    EN
                  </button>
                </div>
                <Link
                  to="/app/employee/messages"
                  aria-label={t.messages}
                  className="relative flex h-9 w-9 min-[375px]:h-11 min-[375px]:w-11 items-center justify-center rounded-full bg-cloud text-navy"
                >
                  <Bell className="h-4 w-4 min-[375px]:h-5 min-[375px]:w-5" />
                  {unreadCount > 0 && (
                    <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white">
                      {unreadCount}
                    </span>
                  )}
                </Link>
                <Link
                  to="/app/employee/profile"
                  aria-label={t.profile}
                  className="flex h-9 w-9 min-[375px]:h-11 min-[375px]:w-11 items-center justify-center rounded-full bg-royal text-white"
                >
                  <User className="h-4 w-4 min-[375px]:h-5 min-[375px]:w-5" />
                </Link>
              </div>
            </header>

            <EmployeeWebsiteBar name={displayName} lang={lang} isMobileApp={isMobileApp} />
            {isMobileApp ? (
              <>
                <AppOfflineState />
                <AppUpdateBanner />
              </>
            ) : (
              !online && (
                <div className="flex items-center gap-2 bg-amber-100 px-4 py-2 text-sm font-semibold text-amber-900">
                  <WifiOff className="h-4 w-4 shrink-0" />
                  <span>{t.noInternet}</span>
                </div>
              )
            )}

            {/* EmployeePageContent — Full available width on tablet/desktop, safe bottom padding on mobile */}
            <main
              data-testid="employee-page-content"
              className="w-full flex-1 p-3 sm:p-4 md:p-6"
              style={{ paddingBottom: "calc(5rem + var(--app-safe-bottom))" }}
            >
              <PageLoadingBoundary variant="dashboard"><Outlet /></PageLoadingBoundary>
            </main>
          </div>
        </div>

        {/* MobileBottomNavigation (strictly below 768px, or standalone mobile/tablet PWA) */}
        <nav
          data-testid="employee-mobile-bottom-nav"
          className={cn(
            "fixed bottom-0 left-0 right-0 z-40 flex border-t border-navy/15 bg-white pb-[env(safe-area-inset-bottom)]",
            !isMobileApp && "md:hidden",
          )}
        >
          {bottomNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex min-h-[56px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 py-2 text-[11px] font-semibold ${
                    isActive ? "text-royal" : "text-slate"
                  }`
                }
              >
                <Icon className="h-5 w-5" />
                <span className="max-w-full text-center [overflow-wrap:anywhere]">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>
    </Ctx.Provider>
  );
}

export { FileWarning };

export function EmployeeSimpleContextProvider({ children }: { children: ReactNode }) {
  const ctx = useProvideSimpleEmployee();
  return <Ctx.Provider value={ctx}>{children}</Ctx.Provider>;
}
