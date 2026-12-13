import { PageLoadingBoundary } from "@/components/layout/PageLoadingBoundary";
import {
  CLIENT_NAV_ITEMS,
  hasClientPermission,
  ROLE_LABELS,
  type ClientPermission,
  type Role,
} from "@sentricore/shared";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  FileSignature,
  FileSpreadsheet,
  FolderOpen,
  Globe,
  HelpCircle,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Moon,
  Plus,
  RefreshCw,
  Route as RouteIcon,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Sun,
  Users,
  Wrench,
  X,
} from "lucide-react";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useAppMode } from "@/lib/app-mode-context";
import { useAuth } from "@/lib/auth";
import {
  AppOfflineState,
  AppUpdateBanner,
  MobileBottomNavigation,
} from "@/components/pwa/MobileAppShell";
import { cn } from "@/lib/utils";

const ICON_MAP: Record<string, typeof LayoutDashboard> = {
  LayoutDashboard,
  Building2,
  MapPin,
  ClipboardList: FileSpreadsheet,
  FileSpreadsheet,
  FileSignature,
  ShieldCheck,
  Users,
  CalendarDays,
  Clock,
  Wrench,
  RefreshCw,
  Route: RouteIcon,
  AlertTriangle,
  CreditCard,
  LifeBuoy,
  FolderOpen,
  BarChart3,
  Bell,
  Settings,
  MessageSquare,
};

export type ClientSessionData = {
  activeClientId: string | null;
  isProspect?: boolean;
  userProfile?: {
    fullName: string;
    email: string;
    phone: string;
  };
  role: string;
  isAdminPreview: boolean;
  client: {
    id: string;
    client_code: string | null;
    name: string;
    display_name: string | null;
    legal_name: string | null;
    logo_url: string | null;
    industry: string | null;
    status: string;
    branch_name: string | null;
  } | null;
  memberships: Array<{ client_id: string; client_name: string; client_code: string | null }>;
  sites: Array<{ id: string; site_code: string | null; name: string; city: string | null; state: string | null; status: string }>;
  permissions: ClientPermission[];
};

type ClientPortalCtxValue = {
  session: ClientSessionData | null;
  selectedSiteId: string;
  setSelectedSiteId: (id: string) => void;
  selectedClientId: string;
  setSelectedClientId: (id: string) => void;
  canClient: (perm: ClientPermission) => boolean;
};

const ClientPortalContext = createContext<ClientPortalCtxValue>({
  session: null,
  selectedSiteId: "all",
  setSelectedSiteId: () => undefined,
  selectedClientId: "",
  setSelectedClientId: () => undefined,
  canClient: () => false,
});

export function useClientPortal() {
  return useContext(ClientPortalContext);
}

export function ClientLayout() {
  const { user, logout } = useAuth();
  const { isMobileApp } = useAppMode();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("sc_client_sidebar") === "1");
  const [dark, setDark] = useState(() => localStorage.getItem("sc_client_theme") === "dark");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState(
    () => localStorage.getItem("sc_client_org") || "",
  );
  const [selectedSiteId, setSelectedSiteId] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    localStorage.setItem("sc_client_sidebar", collapsed ? "1" : "0");
  }, [collapsed]);

  useEffect(() => {
    localStorage.setItem("sc_client_theme", dark ? "dark" : "light");
  }, [dark]);

  useEffect(() => {
    if (selectedClientId) localStorage.setItem("sc_client_org", selectedClientId);
  }, [selectedClientId]);

  const { data: sessionData, error: sessionError } = useQuery({
    queryKey: ["client-session", selectedClientId],
    queryFn: () =>
      api<ClientSessionData>(
        selectedClientId ? `/client/session?clientId=${encodeURIComponent(selectedClientId)}` : "/client/session",
      ),
    enabled: Boolean(user),
    retry: false,
  });

  const { data: notifData } = useQuery({
    queryKey: ["user-notifications", user?.id],
    queryFn: () => api<{ notifications: Array<{ read_at: string | null }> }>('/notifications'),
    enabled: Boolean(user),
    refetchInterval: 2000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });

  const { data: brandingData } = useQuery({
    queryKey: ["public-branding"],
    queryFn: () => api<{ branding: { name?: string; logoUrl?: string | null } | null }>("/public/settings/branding"),
  });

  const unreadCount = useMemo(
    () => (notifData?.notifications ?? []).filter((n) => !n.read_at).length,
    [notifData],
  );

  const canClient = (perm: ClientPermission) => {
    if (sessionData?.permissions) {
      return sessionData.permissions.includes(perm);
    }
    return hasClientPermission(user?.role, perm);
  };

  const visibleNav = useMemo(
    () =>
      CLIENT_NAV_ITEMS.filter((item) => {
        if (item.permission && !canClient(item.permission)) return false;
        if (!searchQuery.trim()) return true;
        return item.label.toLowerCase().includes(searchQuery.trim().toLowerCase());
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sessionData, user?.role, searchQuery],
  );

  const brandLogoUrl = brandingData?.branding?.logoUrl || null;
  const activeOrgName =
    sessionData?.client?.display_name ||
    sessionData?.client?.name ||
    (sessionData?.isProspect ? sessionData?.userProfile?.fullName || "Client Prospect" : "Client Portal");

  const renderSidebar = (isMobile = false) => (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
        <Link to="/app/client/dashboard" className="flex shrink-0 items-center gap-2.5">
          {brandLogoUrl ? (
            <img src={brandLogoUrl} alt="RajCommando" className="h-8 w-8 shrink-0 rounded-lg bg-white object-contain p-0.5" />
          ) : (
            <img
              src="/branding/rajcommando-symbol.svg"
              alt="RajCommando"
              className="aspect-[120/132] h-8 w-auto shrink-0"
            />
          )}
          {(!collapsed || isMobile) && (
            <div className="leading-tight">
              <span className="block whitespace-nowrap font-display text-[15px] font-bold tracking-tight text-white">
                Raj<span className="text-[#C5A45D]">Commando</span>
              </span>
              <p className="truncate text-[10px] uppercase tracking-widest text-slate-400">Client Portal</p>
            </div>
          )}
        </Link>
        {isMobile ? (
          <button type="button" onClick={() => setMobileOpen(false)} className="rounded p-1 text-slate-400 hover:text-white" aria-label="Close menu">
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

      {(!collapsed || isMobile) && (
        <div className="border-b border-white/10 px-3 py-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find module..."
              className="w-full rounded-lg border border-white/10 bg-white/5 py-1.5 pl-8 pr-2.5 text-xs text-white placeholder:text-slate-400 focus:border-royal focus:outline-none"
            />
          </div>
        </div>
      )}

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
        {visibleNav.map((item) => {
          const Icon = ICON_MAP[item.icon] || LayoutDashboard;
          return (
            <NavLink
              key={item.id}
              to={item.to}
              onClick={() => isMobile && setMobileOpen(false)}
              title={collapsed && !isMobile ? item.label : undefined}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors",
                  isActive ? "bg-royal text-white shadow-sm" : "text-slate-300 hover:bg-white/5 hover:text-white",
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
            </NavLink>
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
    <ClientPortalContext.Provider
      value={{
        session: sessionData ?? null,
        selectedSiteId,
        setSelectedSiteId,
        selectedClientId: sessionData?.activeClientId || selectedClientId,
        setSelectedClientId: (id) => {
          setSelectedClientId(id);
          setSelectedSiteId("all");
        },
        canClient,
      }}
    >
      <div className={cn("rajcommando-portal min-h-screen w-full", dark ? "dark bg-slate-950 text-slate-100" : "bg-[#F7F8FA] text-[#222222]")}>
        <div className="flex min-h-screen w-full">
          {!isMobileApp && (
            <aside
              className={cn(
                "sticky top-0 hidden h-screen shrink-0 bg-navy text-white transition-[width] duration-200 lg:block",
                collapsed ? "w-[68px]" : "w-64",
              )}
            >
              {renderSidebar(false)}
            </aside>
          )}

          {mobileOpen && (
            <div className="fixed inset-0 z-50 flex lg:hidden">
              <div className="w-64 max-w-[85vw] bg-navy text-white shadow-2xl">{renderSidebar(true)}</div>
              <div className="flex-1 bg-black/50" onClick={() => setMobileOpen(false)} />
            </div>
          )}

          <div className="flex min-w-0 flex-1 flex-col">
            <header
              className={cn(
                "sticky top-0 z-30 flex flex-nowrap items-center justify-between gap-2 border-b px-3 py-2.5 backdrop-blur sm:gap-3 sm:px-4",
                dark ? "border-white/10 bg-slate-900/90" : "border-navy/10 bg-white/90",
              )}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setMobileOpen(true)}
                  className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
                  aria-label="Open menu"
                >
                  <Menu className="h-5 w-5" />
                </button>
                <div className="min-w-0">
                  <p className="truncate font-display text-sm font-bold">{activeOrgName}</p>
                  <p className="text-[11px] text-slategray">
                    {sessionData?.client?.branch_name ||
                      (sessionData?.isProspect ? "Prospect Account · Request Security Services" : "Client Security Command")}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                {(sessionData?.memberships?.length ?? 0) > 1 && (
                  <select
                    aria-label="Switch client organization"
                    value={sessionData?.activeClientId || selectedClientId}
                    onChange={(e) => {
                      setSelectedClientId(e.target.value);
                      setSelectedSiteId("all");
                    }}
                    className="h-8 max-w-[105px] truncate rounded-lg border border-navy/15 bg-white px-2 text-xs text-slate-900 sm:max-w-[160px]"
                  >
                    {sessionData?.memberships.map((m) => (
                      <option key={m.client_id} value={m.client_id}>
                        {m.client_name}
                      </option>
                    ))}
                  </select>
                )}

                {(sessionData?.sites?.length ?? 0) > 0 && (
                  <select
                    aria-label="Filter by site"
                    value={selectedSiteId}
                    onChange={(e) => setSelectedSiteId(e.target.value)}
                    className="hidden h-8 max-w-[165px] rounded-lg border border-navy/15 bg-white px-2 text-xs text-slate-900 sm:block"
                  >
                    <option value="all">All Authorized Sites</option>
                    {sessionData?.sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                )}

                <Button
                  variant="ghost"
                  size="sm"
                  className="hidden h-8 px-2 sm:inline-flex"
                  title="Help & Support"
                  onClick={() => navigate("/app/client/support")}
                >
                  <HelpCircle className="h-4 w-4" />
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1 px-2 text-xs"
                  onClick={() => navigate("/app/client/notifications")}
                >
                  <Bell className="h-3.5 w-3.5" /> {unreadCount}
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2"
                  onClick={() => setDark((v) => !v)}
                  aria-label="Toggle theme"
                >
                  {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </Button>

                <div className="hidden text-right leading-tight sm:block">
                  <p className="text-xs font-semibold">{user?.full_name}</p>
                  <p className="text-[10px] text-slategray">{user ? ROLE_LABELS[user.role as Role] : ""}</p>
                </div>

                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2 text-xs"
                  onClick={async () => {
                    await logout();
                    navigate("/");
                  }}
                >
                  <LogOut className="h-3.5 w-3.5" />
                </Button>
              </div>
            </header>

            <main className={cn("mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 lg:p-8", isMobileApp && "pb-[84px]")}>
              {isMobileApp && (
                <>
                  <AppOfflineState />
                  <AppUpdateBanner />
                </>
              )}
              {sessionError && !sessionData ? (
                <div className="mx-auto mt-10 max-w-lg rounded-2xl border border-navy/15 bg-white p-6 text-center shadow-sm dark:border-white/10 dark:bg-slate-900">
                  <ShieldCheck className="mx-auto h-10 w-10 text-royal" />
                  <h2 className="mt-3 font-display text-lg font-bold">Client Account Active — Pending Organization Link</h2>
                  <p className="mt-1.5 text-sm text-slategray">
                    {(sessionError as Error).message || "Your account is active and awaiting assignment to a Client organization by RajCommando Admin."}
                  </p>
                  <p className="mt-2 text-xs text-slategray">
                    An administrator can link your Client Organization under Access Control → Users.
                  </p>
                </div>
              ) : (
                <PageLoadingBoundary><Outlet /></PageLoadingBoundary>
              )}
            </main>
          </div>
        </div>
        {isMobileApp && <MobileBottomNavigation onMoreClick={() => setMobileOpen(true)} />}
      </div>
    </ClientPortalContext.Provider>
  );
}
