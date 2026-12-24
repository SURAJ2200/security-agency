import { PageLoadingBoundary } from "@/components/layout/PageLoadingBoundary";
import {
  ADMIN_NAV_GROUPS,
  BRAND,
  ROLE_LABELS,
  type AdminNavGroup,
  type Role,
} from "@sentricore/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  CalendarCheck,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  FileCheck2,
  Globe,
  Handshake,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Siren,
  Sun,
  UserCircle,
  UserPlus,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type ComponentType } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useAppMode } from "@/lib/app-mode-context";
import { useAuth } from "@/lib/auth";
import {
  AppOfflineState,
  AppUpdateBanner,
  MobileBottomNavigation,
} from "@/components/pwa/MobileAppShell";
import { cn } from "@/lib/utils";

const ICON_MAP: Record<string, ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  Building2,
  Handshake,
  Briefcase,
  Users,
  UserPlus,
  MapPin,
  CalendarClock,
  CalendarCheck,
  RefreshCw,
  ClipboardList,
  ShieldCheck,
  Siren,
  Wallet,
  Receipt,
  Package,
  FileCheck2,
  BarChart3,
  Globe,
  Bell,
  Settings,
};

export function AdminLayout() {
  const { user, logout, can } = useAuth();
  const { isMobileApp } = useAppMode();
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const [notifOpen, setNotifOpen] = useState(false);

  const [collapsed, setCollapsed] = useState<boolean>(() => localStorage.getItem("sc_admin_collapsed") === "1");
  const [dark, setDark] = useState<boolean>(() => localStorage.getItem("sc_admin_dark") === "1");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [navSearch, setNavSearch] = useState("");
  const [globalQuery, setGlobalQuery] = useState("");

  const [debouncedGlobalQuery, setDebouncedGlobalQuery] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedGlobalQuery(globalQuery.trim());
    }, 300);

    return () => window.clearTimeout(timer);
  }, [globalQuery]);

  const [selectedBranch, setSelectedBranch] = useState<string>(() => localStorage.getItem("sc_admin_branch") || "all");
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    command_center: true,
    organization: true,
    administration: true,
  });

  useEffect(() => {
    localStorage.setItem("sc_admin_collapsed", collapsed ? "1" : "0");
  }, [collapsed]);

  useEffect(() => {
    localStorage.setItem("sc_admin_dark", dark ? "1" : "0");
  }, [dark]);

  useEffect(() => {
    localStorage.setItem("sc_admin_branch", selectedBranch);
  }, [selectedBranch]);

  // Auto-expand the group containing the active route & trigger live permission revalidation
  useEffect(() => {
    for (const grp of ADMIN_NAV_GROUPS) {
      if (grp.pages.some((p) => location.pathname === p.to || location.pathname.startsWith(`${p.to}/`))) {
        setExpandedGroups((prev) => (prev[grp.id] ? prev : { ...prev, [grp.id]: true }));
      }
    }
    window.dispatchEvent(new CustomEvent("sc:auth-refresh"));
  }, [location.pathname]);

  const { data: branchesData } = useQuery({
    queryKey: ["admin-branches-selector"],
    queryFn: () => api<{ branches: Array<{ id: string; name: string; code: string | null }> }>("/branches"),
    enabled: Boolean(user),
  });

  const { data: notifData } = useQuery({
    queryKey: ["user-notifications", user?.id],
    queryFn: () =>
      api<{
        notifications: Array<{
          id: string;
          title: string;
          body: string;
          category: string;
          meta?: Record<string, unknown>;
          read_at: string | null;
          created_at: string;
        }>;
        unreadCount?: number;
      }>("/notifications"),
    enabled: Boolean(user),
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });
  const { data: newEnquiryData } = useQuery({
    queryKey: ["admin-new-enquiries-count"],
    queryFn: () => api<{ leads: Array<{ id: string }> }>("/leads?status=new&source=contact"),
    enabled: Boolean(user) && can("crm", "view"),
    refetchInterval: 60000,
  });
  const newEnquiriesCount = newEnquiryData?.leads?.length ?? 0;

  const { data: qaLabStatus } = useQuery({
    queryKey: ["qa-lab-status", user?.id, user?.role],
    queryFn: () =>
      api<{ enabled: boolean; roleAllowed: boolean; databaseName?: string }>("/admin/qa-lab/status"),
    enabled: user?.role === "super_admin",
    staleTime: 60_000,
    retry: false,
  });

  const { data: searchData } = useQuery({
    queryKey: ["admin-global-search", user?.id, debouncedGlobalQuery],
    queryFn: () =>
      api<{ results: Array<{ type: string; id: string; title: string; subtitle: string; to: string }> }>(
        `/admin/search?q=${encodeURIComponent(debouncedGlobalQuery)}`,
      ),
    enabled: Boolean(user)
      && debouncedGlobalQuery.length >= 2
      && globalQuery.trim() === debouncedGlobalQuery,
  });

  const unreadCount = useMemo(
    () =>
      typeof notifData?.unreadCount === "number"
        ? notifData.unreadCount
        : (notifData?.notifications ?? []).filter((n) => !n.read_at).length,
    [notifData],
  );

  const visibleGroups: AdminNavGroup[] = useMemo(() => {
    const q = navSearch.trim().toLowerCase();
    return ADMIN_NAV_GROUPS.map((g) => {
      const permittedPages = g.pages.filter((p) => {
        if (p.to === "/app/admin/settings/qa-lab") {
          return user?.role === "super_admin" && Boolean(qaLabStatus?.enabled);
        }
        return can(p.module, p.action || "view");
      });
      const filteredPages = q
        ? permittedPages.filter(
            (p) => p.label.toLowerCase().includes(q) || g.label.toLowerCase().includes(q),
          )
        : permittedPages;
      return { ...g, pages: filteredPages };
    }).filter((g) => g.pages.length > 0);
  }, [can, navSearch, qaLabStatus?.enabled, user?.role]);

  const quickCreateItems = useMemo(
    () =>
      [
        { label: "New Branch", to: "/app/admin/organization/branches", module: "organization" as const, action: "create" as const },
        { label: "Invite Admin User", to: "/app/admin/settings/users", module: "administration" as const, action: "create" as const },
        { label: "New Lead", to: "/app/admin/crm", module: "crm" as const, action: "create" as const },
        { label: "Add Employee", to: "/app/admin/employees/new", module: "employees" as const, action: "create" as const },
        { label: "Create Deployment", to: "/app/admin/deployments/new", module: "deployments" as const, action: "create" as const },
      ].filter((item) => can(item.module, item.action)),
    [can],
  );

  const defaultAdminRoute = useMemo(
    () => visibleGroups[0]?.pages[0]?.to || "/app/admin/profile",
    [visibleGroups],
  );

  const toggleGroup = (id: string) => {
    setExpandedGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
        <Link to={defaultAdminRoute} onClick={() => setMobileOpen(false)} className="flex shrink-0 items-center gap-2.5">
          <img
            src={BRAND.assets.logoShield}
            alt="RajCommando"
            className="aspect-[120/132] h-8 w-auto shrink-0"
          />
          {(!collapsed || isMobile) && (
            <div className="leading-tight">
              <span className="block whitespace-nowrap font-display text-[15px] font-bold tracking-tight text-white">
                Raj<span className="text-[#C5A45D]">Commando</span>
              </span>
              <p className="text-[10px] uppercase tracking-widest text-slate-400">Admin Command</p>
            </div>
          )}
        </Link>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded p-1 text-slate-400 hover:text-white"
            aria-label="Close navigation"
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
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        )}
      </div>

      {(!collapsed || isMobile) && (
        <div className="border-b border-white/10 p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={navSearch}
              onChange={(e) => setNavSearch(e.target.value)}
              placeholder="Search 21 modules..."
              aria-label="Search navigation"
              className="w-full rounded-lg border border-white/10 bg-white/5 py-1.5 pl-8 pr-2.5 text-xs text-white placeholder:text-slate-400 focus:border-royal focus:outline-none"
            />
          </div>
        </div>
      )}

      <nav className="premium-scroll-y min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-2.5 py-3" aria-label="Admin sidebar navigation">
        {visibleGroups.map((group) => {
          const Icon = ICON_MAP[group.icon] || LayoutDashboard;
          const isOpen = navSearch.trim().length > 0 || Boolean(expandedGroups[group.id]);

          if (collapsed && !isMobile) {
            const firstRoute = group.pages[0]?.to || "/app/admin/dashboard";
            return (
              <NavLink
                key={group.id}
                to={firstRoute}
                title={group.label}
                className={({ isActive }) =>
                  cn(
                    "flex items-center justify-center rounded-lg p-2.5 transition-colors",
                    isActive ? "bg-royal text-white" : "text-slate-300 hover:bg-white/10 hover:text-white",
                  )
                }
              >
                <Icon className="h-4 w-4" />
              </NavLink>
            );
          }

          return (
            <div key={group.id} className="space-y-0.5">
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-slate-200 transition-colors hover:bg-white/5 hover:text-white"
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="h-4 w-4 shrink-0 text-slate-400" />
                  <span className="whitespace-normal break-words">{group.label}</span>
                </span>
                <span className="flex items-center gap-1.5 text-[10px] text-slate-400">
                  <span>{group.pages.length}</span>
                  {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                </span>
              </button>
              {isOpen && (
                <div className="ml-4 space-y-0.5 border-l border-white/10 pl-2.5">
                  {group.pages.map((page) => (
                    <NavLink
                      key={page.to}
                      to={page.to}
                      end
                      onClick={() => isMobile && setMobileOpen(false)}
                      className={({ isActive }) =>
                        cn(
                          "flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs transition-colors",
                          isActive
                            ? "bg-royal font-medium text-white"
                            : "text-slate-300 hover:bg-white/5 hover:text-white",
                        )
                      }
                    >
                      <span className="min-w-0 whitespace-normal break-words">{page.label}</span>
                      {page.to === "/app/admin/crm/enquiries" && newEnquiriesCount > 0 && (
                        <span className="ml-2 inline-flex min-w-[18px] items-center justify-center rounded-full bg-[#C5A45D] px-1.5 py-0.5 text-[10px] font-bold text-[#1E242B]">
                          {newEnquiriesCount}
                        </span>
                      )}
                    </NavLink>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>
      <div className="border-t border-white/10 p-2.5">
        <Link
          to="/"
          onClick={() => isMobile && setMobileOpen(false)}
          title={collapsed && !isMobile ? "Visit Website" : undefined}
          className={cn(
            "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white",
            collapsed && !isMobile && "justify-center",
          )}
        >
          <Globe className="h-4 w-4 shrink-0" />
          {(!collapsed || isMobile) && <span className="truncate">Visit Website</span>}
        </Link>
      </div>
    </div>
  );

  return (
    <div className={cn("rajcommando-portal flex min-h-screen", dark ? "dark bg-slate-950 text-slate-100" : "bg-[#F7F8FA] text-[#222222]")}>
      {/* Desktop Sidebar */}
      {!isMobileApp && (
        <aside
          className={cn(
            "sticky top-0 hidden h-dvh shrink-0 bg-navy text-white transition-all duration-200 md:block",
            collapsed ? "w-16" : "w-68",
          )}
        >
          {renderSidebarContent(false)}
        </aside>
      )}

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className={cn("fixed inset-0 z-50 flex", !isMobileApp && "md:hidden")}>
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 h-full w-80 max-w-[90vw] bg-navy text-white shadow-xl pt-[var(--app-safe-top)] pb-[var(--app-safe-bottom)] pl-[var(--app-safe-left)]">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col pl-[var(--app-safe-left)] pr-[var(--app-safe-right)]">
        <header
          className={cn(
            "sticky top-0 z-30 flex w-full flex-col gap-2 border-b px-3 pb-2.5 pt-[calc(0.625rem+var(--app-safe-top))] backdrop-blur sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-4 md:px-6",
            dark ? "border-white/10 bg-slate-900/90" : "border-navy/10 bg-white/90",
          )}
        >
          <div className="flex min-w-0 items-center gap-2 sm:min-w-32 sm:flex-1 sm:gap-3">
            <button
              type="button"
              className={cn("shrink-0 rounded-lg p-1.5 hover:bg-navy/5", !isMobileApp && "md:hidden")}
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link
              to="/app/admin/dashboard"
              className={cn("flex shrink-0 items-center gap-1.5", !isMobileApp && "md:hidden")}
              aria-label="RajCommando Admin Home"
            >
              <img
                src="/branding/rajcommando-symbol.svg"
                alt="RajCommando"
                className="aspect-[120/132] h-[28px] w-auto shrink-0"
              />
              <span className="whitespace-nowrap font-display text-[15px] font-bold tracking-tight text-[#222222] dark:text-white">
                Raj<span className="text-[#86242A] dark:text-[#C5A45D]">Commando</span>
              </span>
            </Link>

            {/* Global Search */}
            <div className="relative hidden w-full max-w-md sm:block">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slategray" />
              <Input
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder="Global search (branches, employees, clients)..."
                className="h-9 pl-8 text-xs"
              />
              {globalQuery.trim().length >= 2 && globalQuery.trim() === debouncedGlobalQuery && searchData?.results && (
                <div className="absolute left-0 right-0 z-40 mt-1 max-h-72 overflow-y-auto rounded-lg border border-navy/15 bg-white p-1.5 text-navy shadow-xl">
                  {searchData.results.length === 0 ? (
                    <p className="px-3 py-2 text-xs text-slategray">No authorized records matched.</p>
                  ) : (
                    searchData.results.map((r) => (
                      <button
                        key={`${r.type}-${r.id}`}
                        type="button"
                        onClick={() => {
                          setGlobalQuery("");
                          navigate(r.to);
                        }}
                        className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-xs hover:bg-cloud"
                      >
                        <div>
                          <p className="font-medium">{r.title}</p>
                          <p className="text-[11px] text-slategray">{r.subtitle}</p>
                        </div>
                        <span className="rounded bg-royal/10 px-1.5 py-0.5 text-[10px] font-medium text-royal">
                          {r.type}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex min-w-0 flex-nowrap items-center justify-end gap-1.5 sm:flex-wrap sm:gap-2.5 lg:gap-3">
            {/* Branch Selector */}
            <select
              aria-label="Branch scope selector"
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              className={cn(
                "h-8 min-w-0 flex-1 truncate rounded-lg border px-2 text-xs font-medium sm:h-9 sm:max-w-[190px] sm:flex-none sm:px-3 lg:max-w-[210px]",
                dark ? "border-white/15 bg-slate-800 text-white" : "border-navy/15 bg-white text-navy",
              )}
            >
              <option value="all">All Authorized Branches</option>
              {(branchesData?.branches ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code ? `${b.code} — ` : ""}
                  {b.name}
                </option>
              ))}
            </select>

            {/* Quick Create */}
            {quickCreateItems.length > 0 && (
              <div className="sm:relative">
                <Button
                  size="sm"
                  onClick={() => setQuickCreateOpen((v) => !v)}
                  aria-label="Quick Create"
                  className="h-8 gap-1 px-2 text-xs sm:h-9 sm:px-3"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Quick Create</span>
                </Button>
                {quickCreateOpen && (
                  <div className="absolute right-0 z-40 mt-1 w-48 max-h-[60dvh] overflow-y-auto rounded-lg border border-navy/15 bg-white p-1 text-navy shadow-xl max-sm:inset-x-2 max-sm:top-full max-sm:w-auto">
                    {quickCreateItems.map((item) => (
                      <button
                        key={item.to}
                        type="button"
                        onClick={() => {
                          setQuickCreateOpen(false);
                          navigate(item.to);
                        }}
                        className="block w-full rounded-md px-3 py-1.5 text-left text-xs hover:bg-cloud"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Notifications */}
            <div className="sm:relative">
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1 px-2 text-xs sm:h-9 sm:gap-1.5 sm:px-3"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notifications"
                aria-expanded={notifOpen}
              >
                <Bell className="h-3.5 w-3.5" />
                <span>{unreadCount}</span>
              </Button>

              {notifOpen && (
                <div className="absolute right-0 top-11 z-50 w-80 max-h-[70dvh] overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl max-sm:inset-x-2 max-sm:top-full max-sm:w-auto">
                  <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2.5">
                    <span className="text-xs font-semibold text-navy">
                      Notifications ({unreadCount} unread)
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        className="text-[11px] font-medium text-[#86242A] hover:underline"
                        onClick={async () => {
                          await api("/notifications/read-all", { method: "POST" }).catch(() => {});
                          void qc.invalidateQueries({ queryKey: ["user-notifications", user?.id] });
                        }}
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                    {(notifData?.notifications ?? []).length === 0 ? (
                      <p className="p-4 text-center text-xs text-slategray">No notifications yet.</p>
                    ) : (
                      (notifData?.notifications ?? []).slice(0, 8).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={async () => {
                            if (!n.read_at) {
                              await api(`/notifications/${n.id}/read`, { method: "POST" }).catch(() => {});
                              void qc.invalidateQueries({ queryKey: ["user-notifications", user?.id] });
                            }
                            setNotifOpen(false);
                            navigate(n.category === "lead" ? "/app/admin/crm/enquiries" : "/app/admin/communications");
                          }}
                          className={`block w-full px-3 py-2.5 text-left transition-colors hover:bg-slate-50 ${
                            !n.read_at ? "bg-amber-50/50" : ""
                          }`}
                        >
                          <p className="text-xs font-semibold text-navy">{n.title}</p>
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-slategray">{n.body}</p>
                        </button>
                      ))
                    )}
                  </div>
                  <div className="border-t border-slate-100 px-3 py-2 text-center">
                    <button
                      type="button"
                      className="text-xs font-semibold text-[#86242A] hover:underline"
                      onClick={() => {
                        setNotifOpen(false);
                        navigate("/app/admin/communications");
                      }}
                    >
                      View all notifications
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Theme Switcher */}
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 sm:h-9 sm:w-9"
              onClick={() => setDark((v) => !v)}
              aria-label="Toggle theme"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>

            {/* User Profile */}
            <Link
              to="/app/admin/profile"
              className="hidden items-center gap-2 rounded-lg border border-navy/10 px-2.5 py-1.5 text-xs hover:bg-navy/5 lg:flex"
            >
              <UserCircle className="h-4 w-4 text-royal" />
              <div className="text-left leading-tight">
                <p className="font-semibold">{user?.full_name}</p>
                <p className="text-[10px] text-slategray">{user ? ROLE_LABELS[user.role as Role] : ""}</p>
              </div>
            </Link>

            <Button
              variant="ghost"
              size="sm"
              className="h-9 gap-1 text-xs"
              onClick={async () => {
                await logout();
                navigate("/");
              }}
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </Button>
          </div>
        </header>

        <main className="min-w-0 w-full flex-1 overflow-x-clip p-4 sm:p-6 lg:p-8"
          style={isMobileApp ? { paddingBottom: "calc(84px + var(--app-safe-bottom))" } : undefined}>
          {isMobileApp && (
            <>
              <AppOfflineState />
              <AppUpdateBanner />
            </>
          )}
          <PageLoadingBoundary variant="dashboard"><Outlet /></PageLoadingBoundary>
        </main>
      </div>
      {isMobileApp && <MobileBottomNavigation onMoreClick={() => setMobileOpen(true)} />}
    </div>
  );
}
