import { PageLoadingBoundary } from "@/components/layout/PageLoadingBoundary";
import {
  ROLE_LABELS,
  SUPERVISOR_NAV_ITEMS,
  type Role,
  type SupervisorPermission,
} from "@sentricore/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  CalendarDays,
  CalendarOff,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  Globe,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Moon,
  RefreshCw,
  Shield,
  Sun,
  User,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import { createContext, useContext, useEffect, useMemo, useState, type ComponentType } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useAppMode } from "@/lib/app-mode-context";
import { useAuth } from "@/lib/auth";
import { AppOfflineState, AppUpdateBanner } from "@/components/pwa/MobileAppShell";
import { getSupBreadcrumb, SUP_STRINGS, type SupLang } from "@/lib/supervisor-i18n";
import { cn } from "@/lib/utils";

const ICON_MAP: Record<string, ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  MapPin,
  Users,
  CalendarDays,
  Clock,
  CalendarOff,
  RefreshCw,
  ClipboardCheck,
  AlertTriangle,
  FileSpreadsheet,
  User,
};

export type SupervisorSession = {
  user: {
    id: string;
    email: string;
    fullName: string;
    role: string;
    locale: string;
    employeeId: string | null;
  };
  employee: {
    id: string;
    employee_code: string;
    full_name: string;
    designation: string;
    photo_url?: string | null;
    phone?: string | null;
    branch_name?: string | null;
  } | null;
  sites: Array<{
    id: string;
    site_code: string | null;
    name: string;
    city: string | null;
    state: string | null;
    status: string;
    client_name: string;
  }>;
  permissions: SupervisorPermission[];
  canSwitchToEmployee: boolean;
};

type SupervisorCtx = {
  session: SupervisorSession | null;
  isLoadingSession: boolean;
  selectedSiteId: string;
  setSelectedSiteId: (id: string) => void;
  lang: SupLang;
  setLang: (l: SupLang) => void;
  dark: boolean;
  setDark: (d: boolean) => void;
  t: (typeof SUP_STRINGS)["en"] | (typeof SUP_STRINGS)["hi"];
  canSup: (perm: SupervisorPermission) => boolean;
  online: boolean;
  refetchSession: () => void;
};

const Ctx = createContext<SupervisorCtx | null>(null);

export function useSupervisorPortal() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSupervisorPortal must be used within SupervisorLayout");
  return v;
}

function getNotificationRoute(category: string): string {
  switch (category) {
    case "attendance":
      return "/app/supervisor/attendance";
    case "leave":
      return "/app/supervisor/leave";
    case "replacement":
      return "/app/supervisor/replacements";
    case "incident":
      return "/app/supervisor/incidents";
    case "report":
      return "/app/supervisor/reports";
    case "operations":
    case "task":
      return "/app/supervisor/operations";
    case "roster":
      return "/app/supervisor/duty-shifts";
    default:
      return "/app/supervisor/dashboard";
  }
}

export function SupervisorLayout() {
  const { user, logout } = useAuth();
  const { isMobileApp } = useAppMode();
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();

  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("sc_sup_sidebar") === "1");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [dark, setDarkState] = useState(() => localStorage.getItem("sc_sup_theme") === "dark");
  const [lang, setLangState] = useState<SupLang>(() =>
    localStorage.getItem("sc_sup_lang") === "hi" ? "hi" : "en",
  );
  const [selectedSiteId, setSelectedSiteIdState] = useState(() => localStorage.getItem("sc_sup_site") || "all");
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

  const { data: sessionData, isLoading: isLoadingSession, refetch: refetchSession } = useQuery({
    queryKey: ["supervisor", "session", user?.id],
    queryFn: () => api<SupervisorSession>("/supervisor/session"),
    enabled: Boolean(user),
    refetchInterval: online ? 60_000 : false,
    refetchIntervalInBackground: false,
  });

  const { data: notifData } = useQuery({
    queryKey: ["supervisor", "notifications", user?.id],
    queryFn: () =>
      api<{
        notifications: Array<{
          id: string;
          title: string;
          body: string;
          category: string;
          read_at: string | null;
          acknowledged_at: string | null;
          created_at: string;
        }>;
      }>("/supervisor/notifications"),
    enabled: Boolean(user),
    refetchInterval: online ? 30_000 : false,
    refetchIntervalInBackground: false,
  });

  const prefMut = useMutation({
    mutationFn: (payload: { locale?: SupLang; theme?: "light" | "dark" }) =>
      api("/supervisor/preferences", { method: "PATCH", json: payload }),
  });

  const markReadMut = useMutation({
    mutationFn: (id: string) => api(`/supervisor/notifications/${id}/read`, { method: "PATCH" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["supervisor", "notifications"] }),
  });

  const ackMut = useMutation({
    mutationFn: (id: string) => api(`/supervisor/notifications/${id}/acknowledge`, { method: "POST" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["supervisor", "notifications"] }),
  });

  const readAllMut = useMutation({
    mutationFn: () => api("/supervisor/notifications/read-all", { method: "POST" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["supervisor", "notifications"] }),
  });

  function setLang(l: SupLang) {
    setLangState(l);
    localStorage.setItem("sc_sup_lang", l);
    prefMut.mutate({ locale: l });
  }

  function setDark(v: boolean) {
    setDarkState(v);
    localStorage.setItem("sc_sup_theme", v ? "dark" : "light");
    prefMut.mutate({ theme: v ? "dark" : "light" });
  }

  function setSelectedSiteId(id: string) {
    setSelectedSiteIdState(id);
    localStorage.setItem("sc_sup_site", id);
  }

  function handleLogout() {
    localStorage.removeItem("sc_sup_insp_drafts");
    localStorage.removeItem("sc_sup_daily_drafts");
    localStorage.removeItem("sc_sup_site");
    void logout().then(() => navigate("/"));
  }

  const canSup = (perm: SupervisorPermission) => Boolean(sessionData?.permissions?.includes(perm));

  const mainNav = useMemo(
    () =>
      SUPERVISOR_NAV_ITEMS.filter(
        (item) => !item.footer && (!item.permission || !sessionData || sessionData.permissions.includes(item.permission)),
      ),
    [sessionData],
  );
  const profileItem = SUPERVISOR_NAV_ITEMS.find((i) => i.footer);

  const notifications = notifData?.notifications || [];
  const unreadCount = notifications.filter((n) => !n.read_at).length;
  const t = SUP_STRINGS[lang];
  const breadcrumb = getSupBreadcrumb(location.pathname, lang);
  const displayName = sessionData?.employee?.full_name || user?.full_name || "Supervisor";
  const displayCode = sessionData?.employee?.employee_code || "";

  const renderSidebarContent = (isDrawer = false) => (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
        <Link
          to="/app/supervisor/dashboard"
          className="flex shrink-0 items-center gap-2.5"
          onClick={() => setDrawerOpen(false)}
        >
          <img src="/branding/rajcommando-symbol.svg" alt="RajCommando" className="aspect-[120/132] h-8 w-auto shrink-0" />
          {(!collapsed || isDrawer) && (
            <div className="leading-tight">
              <span className="block whitespace-nowrap font-display text-[15px] font-bold tracking-tight text-white">
                Raj<span className="text-[#C5A45D]">Commando</span>
              </span>
              <p className="truncate text-[10px] uppercase tracking-widest text-slate-400">{t.portalTitle}</p>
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
            onClick={() => {
              const next = !collapsed;
              setCollapsed(next);
              localStorage.setItem("sc_sup_sidebar", next ? "1" : "0");
            }}
            className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      {/* Authorized 10 Operational Navigation Items */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
        {mainNav.map((item) => {
          const Icon = ICON_MAP[item.icon] || LayoutDashboard;
          const label = lang === "hi" ? item.labelHi : item.label;
          return (
            <NavLink
              key={item.id}
              to={item.to}
              onClick={() => isDrawer && setDrawerOpen(false)}
              title={collapsed && !isDrawer ? label : undefined}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors md:text-sm",
                  isActive ? "bg-royal text-white shadow-sm" : "text-slate-300 hover:bg-white/10 hover:text-white",
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              {(!collapsed || isDrawer) && <span className="truncate">{label}</span>}
            </NavLink>
          );
        })}
      </nav>

      {/* Bottom Anchored: My Profile & Logout */}
      <div className="space-y-1 border-t border-white/10 px-2.5 py-3">
        {profileItem && (
          <NavLink
            to={profileItem.to}
            onClick={() => isDrawer && setDrawerOpen(false)}
            title={collapsed && !isDrawer ? t.myProfile : undefined}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                isActive ? "bg-royal text-white shadow-sm" : "text-slate-300 hover:bg-white/10 hover:text-white",
              )
            }
          >
            <User className="h-4 w-4 shrink-0" />
            {(!collapsed || isDrawer) && <span className="truncate">{t.myProfile}</span>}
          </NavLink>
        )}
        <Link
          to="/"
          onClick={() => isDrawer && setDrawerOpen(false)}
          title={collapsed && !isDrawer ? "Visit Website" : undefined}
          className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          <Globe className="h-4 w-4 shrink-0" />
          {(!collapsed || isDrawer) && <span className="truncate">Visit Website</span>}
        </Link>
        <button
          type="button"
          onClick={handleLogout}
          title={collapsed && !isDrawer ? t.logout : undefined}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {(!collapsed || isDrawer) && <span className="truncate">{t.logout}</span>}
        </button>
      </div>
    </div>
  );

  const mobileBottomNav = [
    { to: "/app/supervisor/dashboard", label: t.homeBottom, icon: LayoutDashboard },
    { to: "/app/supervisor/sites", label: t.sitesBottom, icon: MapPin },
    { to: "/app/supervisor/attendance", label: t.attendanceBottom, icon: Clock },
    { to: "/app/supervisor/incidents", label: t.incidentsBottom, icon: AlertTriangle },
  ];

  return (
    <Ctx.Provider
      value={{
        session: sessionData ?? null,
        isLoadingSession,
        selectedSiteId,
        setSelectedSiteId,
        lang,
        setLang,
        dark,
        setDark,
        t,
        canSup,
        online,
        refetchSession: () => void refetchSession(),
      }}
    >
      <div className={cn("rajcommando-portal min-h-screen w-full", dark ? "dark bg-slate-950 text-slate-100" : "bg-[#F7F8FA] text-[#222222]")}>
        <div className="flex min-h-screen w-full">
          {/* Desktop Full-Height Sidebar (1024px+) */}
          {!isMobileApp && (
            <aside
              data-testid="supervisor-desktop-sidebar"
              className={cn(
                "sticky top-0 hidden h-screen shrink-0 bg-navy text-white transition-[width] duration-200 lg:block",
                collapsed ? "w-[68px]" : "w-64",
              )}
            >
              {renderSidebarContent(false)}
            </aside>
          )}

          {/* Tablet / Mobile Full Navigation Drawer */}
          {drawerOpen && (
            <div className="fixed inset-0 z-50 flex lg:hidden">
              <div className="w-64 max-w-[85vw] bg-navy text-white shadow-2xl">{renderSidebarContent(true)}</div>
              <div className="flex-1 bg-black/50" onClick={() => setDrawerOpen(false)} />
            </div>
          )}

          {/* Main Full-Width Content Wrapper */}
          <div className="flex min-w-0 flex-1 flex-col">
            {/* Desktop & Tablet Header */}
            <header
              data-testid="supervisor-header"
              className={cn(
                "sticky top-0 z-30 flex items-center justify-between gap-2 border-b px-3 py-2.5 backdrop-blur sm:gap-3 sm:px-4 lg:px-6",
                dark ? "border-white/10 bg-slate-900/95 text-slate-100" : "border-navy/10 bg-white/95 text-navy",
              )}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300"
                  aria-label="Open navigation menu"
                >
                  <Menu className="h-5 w-5" />
                </button>
                <div className="min-w-0">
                  <div className="hidden items-center gap-1.5 text-xs text-slate md:flex">
                    <Link to="/app/supervisor/dashboard" className="hover:text-royal">
                      {t.portalTitle}
                    </Link>
                    <span>/</span>
                    <span className="font-semibold text-navy dark:text-white">{breadcrumb}</span>
                  </div>
                  <p className="truncate font-display text-sm font-bold">
                    {displayName}
                    {displayCode ? ` (${displayCode})` : ""}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                {(sessionData?.sites?.length ?? 0) > 0 && (
                  <select
                    aria-label={t.filterSite}
                    value={selectedSiteId}
                    onChange={(e) => setSelectedSiteId(e.target.value)}
                    className="hidden h-8 max-w-[180px] rounded-lg border border-navy/15 bg-white px-2 text-xs text-slate-900 sm:block"
                  >
                    <option value="all">{t.allSites}</option>
                    {sessionData?.sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                )}

                {sessionData?.canSwitchToEmployee && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="hidden h-8 gap-1 px-2.5 text-xs xl:inline-flex"
                    onClick={() => navigate("/app/employee")}
                    title={t.switchToEmployee}
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    {t.switchToEmployee}
                  </Button>
                )}

                {/* Language Pill */}
                <div
                  role="group"
                  aria-label="Language"
                  className="inline-flex overflow-hidden rounded-lg border border-navy/15 dark:border-white/20"
                >
                  <button
                    type="button"
                    aria-pressed={lang === "en"}
                    onClick={() => setLang("en")}
                    className={cn(
                      "px-2 py-1 text-xs font-semibold transition-colors",
                      lang === "en" ? "bg-royal text-white" : "hover:bg-cloud dark:hover:bg-white/10",
                    )}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    aria-pressed={lang === "hi"}
                    onClick={() => setLang("hi")}
                    className={cn(
                      "px-2 py-1 text-xs font-semibold transition-colors",
                      lang === "hi" ? "bg-royal text-white" : "hover:bg-cloud dark:hover:bg-white/10",
                    )}
                  >
                    हिंदी
                  </button>
                </div>

                {/* Theme Switcher */}
                <button
                  type="button"
                  onClick={() => setDark(!dark)}
                  aria-label="Toggle theme"
                  className="rounded-lg border border-navy/15 p-1.5 hover:bg-cloud dark:border-white/20 dark:hover:bg-white/10"
                >
                  {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </button>

                {/* Notification Bell Drawer Trigger */}
                <button
                  type="button"
                  aria-label={t.notifications}
                  onClick={() => setNotifOpen((v) => !v)}
                  className="relative rounded-lg border border-navy/15 p-1.5 hover:bg-cloud dark:border-white/20 dark:hover:bg-white/10"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {/* Profile Dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setProfileMenuOpen((v) => !v)}
                    className="flex items-center gap-2 rounded-lg border border-navy/15 px-2 py-1 text-xs font-semibold hover:bg-cloud dark:border-white/20"
                  >
                    <div className="flex h-6 w-6 items-center justify-center rounded-full bg-royal text-[11px] font-bold text-white">
                      {displayName.slice(0, 2).toUpperCase()}
                    </div>
                    <span className="hidden xl:inline">{displayName}</span>
                  </button>
                  {profileMenuOpen && (
                    <div className="absolute right-0 mt-1.5 w-52 rounded-lg border border-navy/10 bg-white py-1 text-sm text-navy shadow-lg dark:border-white/10 dark:bg-slate-900 dark:text-white">
                      <div className="border-b border-navy/10 px-3 py-2 text-xs text-slate dark:border-white/10">
                        <p className="font-bold text-navy dark:text-white">{displayName}</p>
                        <p>{user ? ROLE_LABELS[user.role as Role] || user.role : ""}</p>
                      </div>
                      <Link
                        to="/app/supervisor/profile"
                        onClick={() => setProfileMenuOpen(false)}
                        className="flex items-center gap-2 px-3 py-2 hover:bg-cloud dark:hover:bg-white/10"
                      >
                        <User className="h-4 w-4" />
                        {t.myProfile}
                      </Link>
                      {sessionData?.canSwitchToEmployee && (
                        <Link
                          to="/app/employee"
                          onClick={() => setProfileMenuOpen(false)}
                          className="flex items-center gap-2 px-3 py-2 hover:bg-cloud dark:hover:bg-white/10"
                        >
                          <ArrowLeftRight className="h-4 w-4" />
                          {t.switchToEmployee}
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <LogOut className="h-4 w-4" />
                        {t.logout}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </header>

            {isMobileApp ? (
              <>
                <AppOfflineState />
                <AppUpdateBanner />
              </>
            ) : (
              !online && (
                <div className="flex items-center gap-2 bg-amber-100 px-4 py-2 text-xs font-semibold text-amber-900">
                  <WifiOff className="h-4 w-4 shrink-0" />
                  <span>{t.offlineNotice}</span>
                </div>
              )
            )}

            <main className="w-full flex-1 p-3 pb-24 sm:p-4 sm:pb-24 md:p-6 md:pb-8">
              <PageLoadingBoundary variant="dashboard"><Outlet /></PageLoadingBoundary>
            </main>
          </div>
        </div>

        {/* Slide-Over Header Notification Panel */}
        {notifOpen && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <div className="flex-1 bg-black/40" onClick={() => setNotifOpen(false)} />
            <div className="flex h-full w-full max-w-md flex-col bg-white p-4 text-navy shadow-2xl dark:bg-slate-900 dark:text-slate-100">
              <div className="flex items-center justify-between border-b border-navy/10 pb-3 dark:border-white/10">
                <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                  <Bell className="h-4 w-4 text-royal" />
                  <h2 className="text-base font-bold">
                    {t.notifications} ({unreadCount})
                  </h2>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                  {unreadCount > 0 && (
                    <Button size="sm" variant="outline" onClick={() => readAllMut.mutate()}>
                      {t.markAllRead}
                    </Button>
                  )}
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="rounded p-1 hover:bg-cloud dark:hover:bg-white/10"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto">
                {notifications.length === 0 ? (
                  <p className="py-12 text-center text-sm text-slate">{t.noNotifications}</p>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      className={cn(
                        "space-y-1.5 rounded-lg border p-3 text-sm",
                        n.read_at
                          ? "border-navy/10 bg-cloud/50 dark:border-white/10 dark:bg-slate-800/50"
                          : "border-royal/30 bg-royal/5",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold">{n.title}</p>
                        <span className="rounded bg-cloud px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate">
                          {n.category}
                        </span>
                      </div>
                      <p className="text-xs text-slate dark:text-slate-300">{n.body}</p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate">
                        <span>{new Date(n.created_at).toLocaleString()}</span>
                        <div className="flex items-center gap-1.5">
                          <Link
                            to={getNotificationRoute(n.category)}
                            onClick={() => {
                              if (!n.read_at) markReadMut.mutate(n.id);
                              setNotifOpen(false);
                            }}
                            className="font-semibold text-royal hover:underline"
                          >
                            Open
                          </Link>
                          {!n.read_at && (
                            <button
                              type="button"
                              onClick={() => markReadMut.mutate(n.id)}
                              className="inline-flex items-center gap-0.5 font-semibold text-slate hover:text-navy"
                            >
                              <Check className="h-3 w-3" />
                              {t.markRead}
                            </button>
                          )}
                          {!n.acknowledged_at && ["incident", "replacement", "operations"].includes(n.category) && (
                            <button
                              type="button"
                              onClick={() => ackMut.mutate(n.id)}
                              className="rounded bg-amber-100 px-1.5 py-0.5 font-bold text-amber-900"
                            >
                              {t.acknowledge}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* Mobile Bottom Navigation (<768px, or standalone mobile/tablet PWA) */}
        <nav
          data-testid="supervisor-mobile-bottom-nav"
          className={cn(
            "fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 border-t border-navy/15 bg-white pb-[env(safe-area-inset-bottom)] dark:border-white/10 dark:bg-slate-900",
            !isMobileApp && "md:hidden",
          )}
        >
          {mobileBottomNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    "flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-semibold",
                    isActive ? "text-royal" : "text-slate",
                  )
                }
              >
                <Icon className="h-5 w-5" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-semibold text-slate"
          >
            <Menu className="h-5 w-5" />
            <span className="truncate">{t.moreBottom}</span>
          </button>
        </nav>
      </div>
    </Ctx.Provider>
  );
}
