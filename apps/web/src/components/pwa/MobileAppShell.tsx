import {
  getRoleBottomNav,
  getRoleHomePath,
  resolveScreenTitle,
  type AppNavTab,
} from "@sentricore/shared";
import { useAppMode } from "@/lib/app-mode-context";
import { useAuth } from "@/lib/auth";
import { usePublicBranding } from "@/components/public/PublicUI";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Briefcase,
  CalendarDays,
  Clock,
  Download,
  Ellipsis,
  FileBarChart2,
  Home,
  LayoutDashboard,
  LayoutGrid,
  LifeBuoy,
  LogIn,
  LogOut,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  User,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { NotificationBell } from "@/components/public/NotificationBell";

function TabIcon({ name, className }: { name: AppNavTab["icon"]; className?: string }) {
  switch (name) {
    case "more":
      return <Ellipsis className={className} aria-hidden="true" />;
    case "home":
      return <Home className={className} aria-hidden="true" />;
    case "services":
      return <ShieldCheck className={className} aria-hidden="true" />;
    case "careers":
      return <Briefcase className={className} aria-hidden="true" />;
    case "support":
      return <LifeBuoy className={className} aria-hidden="true" />;
    case "login":
      return <LogIn className={className} aria-hidden="true" />;
    case "attendance":
      return <Clock className={className} aria-hidden="true" />;
    case "duty":
      return <CalendarDays className={className} aria-hidden="true" />;
    case "notifications":
      return <Bell className={className} aria-hidden="true" />;
    case "profile":
      return <User className={className} aria-hidden="true" />;
    case "workforce":
      return <Users className={className} aria-hidden="true" />;
    case "reports":
      return <FileBarChart2 className={className} aria-hidden="true" />;
    case "operations":
      return <LayoutGrid className={className} aria-hidden="true" />;
    default:
      return <LayoutGrid className={className} aria-hidden="true" />;
  }
}

export function AppOfflineState() {
  const { isOnline } = useAppMode();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-between gap-3 border-b border-[#DEDEDA] bg-[#F5F4F0] px-4 py-2.5 text-[13px] text-[#222222]"
    >
      <div className="flex items-center gap-2">
        <WifiOff className="h-4 w-4 shrink-0 text-[#86242A]" aria-hidden="true" />
        <span>You are offline. Showing cached app content where available.</span>
      </div>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-[4px] border border-[#DEDEDA] bg-white px-2.5 text-[12px] font-semibold text-[#222222]"
      >
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        Retry
      </button>
    </div>
  );
}

export function AppUpdateBanner() {
  const { updateAvailable, applyAppUpdate } = useAppMode();
  const location = useLocation();
  if (!updateAvailable) return null;

  // Never interrupt active form or attendance workflows
  const busyRoutes = [
    "/request-deployment",
    "/attendance",
    "/login",
    "/signup",
    "/cms",
    "/careers/",
    "/contact",
    "/onboarding",
  ];
  if (busyRoutes.some((p) => location.pathname.includes(p))) return null;

  return (
    <div
      role="status"
      className="flex items-center justify-between gap-3 border-b border-[#DEDEDA] bg-[#F5F4F0] px-4 py-2.5 text-[13px] text-[#222222]"
    >
      <span>A new version of RajCommando is available.</span>
      <button
        type="button"
        onClick={applyAppUpdate}
        className="min-h-[36px] shrink-0 rounded-[4px] bg-[#86242A] px-3 text-[12px] font-semibold text-white hover:bg-[#6D1D22]"
      >
        Update
      </button>
    </div>
  );
}

export function InstallAppBanner() {
  const { installPromptVisible, canInstallNative, isIosSafari, triggerInstall, dismissInstallPrompt } =
    useAppMode();
  const [iosHelpOpen, setIosHelpOpen] = useState(false);

  if (!installPromptVisible) return null;

  return (
    <aside
      aria-label="Install RajCommando application"
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-md rounded-[10px] border border-[#DEDEDA] bg-white p-4 shadow-lg"
      style={{ marginBottom: "var(--app-safe-bottom)" }}
    >
      <div className="flex items-start gap-3">
        <img
          src="/icon-192.png"
          alt="RajCommando"
          width={40}
          height={40}
          className="h-10 w-10 shrink-0 rounded-[8px]"
        />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-[#222222]">Install RajCommando</p>
          <p className="mt-0.5 text-[13px] leading-[1.45] text-[#555555]">
            Access your security services, portal and important updates directly from your phone.
          </p>
          {iosHelpOpen && isIosSafari && (
            <p className="mt-2 rounded-[4px] bg-[#F5F4F0] p-2 text-[12px] text-[#222222]">
              Tap the Share icon in Safari, then choose &ldquo;Add to Home Screen&rdquo;.
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {canInstallNative ? (
              <button
                type="button"
                onClick={() => void triggerInstall()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[4px] bg-[#86242A] px-4 text-[14px] font-semibold text-white hover:bg-[#6D1D22]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Install App
              </button>
            ) : isIosSafari ? (
              <button
                type="button"
                onClick={() => setIosHelpOpen((v) => !v)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[4px] bg-[#86242A] px-4 text-[14px] font-semibold text-white hover:bg-[#6D1D22]"
              >
                How to Install
              </button>
            ) : null}
            <button
              type="button"
              onClick={dismissInstallPrompt}
              className="inline-flex min-h-[44px] items-center rounded-[4px] border border-[#DEDEDA] bg-white px-3 text-[13px] font-medium text-[#555555] hover:bg-[#F5F4F0]"
            >
              Not Now
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={dismissInstallPrompt}
          aria-label="Dismiss install prompt"
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[4px] text-[#666666] hover:bg-[#F5F4F0]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}

export function MobileBottomNavigation({ onMoreClick }: { onMoreClick?: () => void }) {
  const { user } = useAuth();
  const location = useLocation();

  const hiddenRoutes = ["/login", "/signup", "/request-deployment", "/forgot-password"];
  if (hiddenRoutes.some((p) => location.pathname.startsWith(p))) {
    return null;
  }

  const isPortalRoute = location.pathname.startsWith("/app/");
  const tabs = getRoleBottomNav(isPortalRoute ? user?.role : null);

  return (
    <nav
      aria-label="Application bottom navigation"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#DEDEDA] bg-white"
      style={{ paddingBottom: "var(--app-safe-bottom)" }}
    >
      <div
        className={`mx-auto grid max-w-xl ${tabs.length === 4 ? "grid-cols-4" : "grid-cols-5"}`}
      >
        {tabs.map((tab) =>
          tab.to === "#more" ? (
            <button
              key={tab.id}
              type="button"
              onClick={onMoreClick}
              className="flex min-h-[58px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] font-medium text-[#555555] transition-colors duration-150 hover:text-[#222222]"
            >
              <TabIcon name={tab.icon} className="h-5 w-5" />
              <span className="max-w-full truncate">{tab.label}</span>
            </button>
          ) : (
            <NavLink
              key={tab.id}
              to={tab.to}
              end={tab.to === "/" || tab.to === "/app/employee" || tab.to.endsWith("/dashboard")}
              className={({ isActive }) =>
                `flex min-h-[58px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] font-medium transition-colors duration-150 ${
                  isActive ? "text-[#86242A]" : "text-[#555555] hover:text-[#222222]"
                }`
              }
            >
              <TabIcon name={tab.icon} className="h-5 w-5" />
              <span className="max-w-full truncate">{tab.label}</span>
            </NavLink>
          ),
        )}
      </div>
    </nav>
  );
}

export function MobileAppHeader({ title }: { title?: string }) {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const homePath = getRoleHomePath(user?.role);
  const isRootHome = location.pathname === homePath || location.pathname === "/";
  const resolvedTitle = title || resolveScreenTitle(location.pathname);

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(homePath);
    }
  };

  return (
    <header
      className="sticky top-0 z-40 border-b border-[#DEDEDA] bg-white"
      style={{ paddingTop: "var(--app-safe-top)" }}
    >
      <div className="flex h-14 items-center justify-between gap-2 px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          {!isRootHome ? (
            <button
              type="button"
              onClick={handleBack}
              aria-label="Go back"
              className="inline-flex min-h-[44px] min-w-[44px] -ml-2 items-center justify-center rounded-[8px] text-[#222222] hover:bg-[#F5F4F0]"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </button>
          ) : (
            <img
              src="/branding/rajcommando-symbol.svg"
              alt="RajCommando"
              width={30}
              height={33}
              className="aspect-[120/132] h-[30px] w-auto shrink-0"
            />
          )}
          {resolvedTitle === "RajCommando" ? (
            <span className="whitespace-nowrap text-[16px] font-bold tracking-tight text-[#222222]">
              Raj<span className="text-[#86242A]">Commando</span>
            </span>
          ) : (
            <h1 className="truncate text-[18px] font-semibold text-[#222222]">{resolvedTitle}</h1>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {user ? (
            <>
              <NotificationBell variant="pwa" />
              <Link
                to={homePath}
                title="My Dashboard"
                aria-label="My Dashboard"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] border border-[#86242A] bg-[#86242A] text-white transition-colors hover:bg-[#6D1D22]"
              >
                <LayoutDashboard className="h-5 w-5" aria-hidden="true" />
              </Link>
            </>
          ) : !location.pathname.startsWith("/login") && !location.pathname.startsWith("/signup") ? (
            <Link
              to="/login"
              className="inline-flex min-h-[44px] items-center rounded-[6px] bg-[#86242A] px-4 text-[14px] font-semibold text-white hover:bg-[#6D1D22]"
            >
              Login
            </Link>
          ) : null}
        </div>
      </div>
    </header>
  );
}

const PUBLIC_MORE_LINKS = [
  { label: "About RajCommando", to: "/about" },
  { label: "Industries Served", to: "/industries" },
  { label: "Why Choose RajCommando", to: "/why-choose-us" },
  { label: "Technology & Operations", to: "/technology" },
  { label: "Training & Recruitment", to: "/training-recruitment" },
  { label: "Compliance & Certifications", to: "/compliance" },
  { label: "Blog & Insights", to: "/blog" },
  { label: "Frequently Asked Questions", to: "/faq" },
  { label: "Request a Quote", to: "/request-deployment" },
  { label: "Portal Sign In", to: "/login" },
  { label: "Privacy Policy", to: "/privacy" },
  { label: "Terms & Conditions", to: "/terms" },
];

export function MobileAppShell({ children, title }: { children: ReactNode; title?: string }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [moreOpen, setMoreOpen] = useState(false);
  const dashboardPath = getRoleHomePath(user?.role);
  const { data: brandingData } = usePublicBranding();
  const branding = brandingData?.branding;

  return (
    <div className="app-standalone-shell public-site flex flex-col">
      <MobileAppHeader title={title} />
      <AppOfflineState />
      <AppUpdateBanner />
      <main
        id="main-content"
        className="flex-1"
        style={{ paddingBottom: "calc(76px + var(--app-safe-bottom))" }}
      >
        {children}
      </main>
      {moreOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/40" role="dialog" aria-modal="true" aria-label="More pages and company information">
          <button type="button" className="flex-1" aria-label="Close menu" onClick={() => setMoreOpen(false)} />
          <div
            className="max-h-[82vh] overflow-y-auto rounded-t-[16px] border-t border-[#DEDEDA] bg-white px-4 pb-6 pt-4"
            style={{ paddingBottom: "calc(24px + var(--app-safe-bottom))" }}
          >
            <div className="mb-3 flex items-center justify-between border-b border-[#DEDEDA] pb-3">
              <div>
                <p className="text-[16px] font-semibold text-[#222222]">
                  {branding?.name || "RajCommando Security Services"}
                </p>
                <p className="text-[12px] text-[#555555]">
                  {branding?.tagline || "Protecting people. Securing businesses."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close More menu"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[#222222] hover:bg-[#F5F4F0]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 divide-y divide-[#DEDEDA] border-b border-[#DEDEDA]">
              {user && (
                <Link
                  to={dashboardPath}
                  onClick={() => setMoreOpen(false)}
                  className="flex min-h-[48px] items-center gap-3 py-3 text-[14px] font-semibold text-[#86242A]"
                >
                  <LayoutDashboard className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    <span className="block">{dashboardPath.startsWith("/app/employee") ? "Employee Dashboard" : "My Dashboard"}</span>
                    <span className="block text-sm font-normal text-[#555555]">{user.full_name}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              )}
              {PUBLIC_MORE_LINKS.filter((item) => !(user && item.to === "/login")).map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMoreOpen(false)}
                  className="flex min-h-[46px] items-center justify-between py-2 text-[14px] font-medium text-[#222222] hover:text-[#86242A]"
                >
                  <span>{item.label}</span>
                  <ArrowRight className="h-4 w-4 text-[#666666]" aria-hidden="true" />
                </Link>
              ))}
              {user && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    void logout().then(() => navigate("/"));
                  }}
                  className="flex min-h-[46px] w-full items-center justify-between py-2 text-left text-[14px] font-semibold text-[#B42318]"
                >
                  <span className="inline-flex items-center gap-2">
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Logout
                  </span>
                </button>
              )}
            </div>

            {(branding?.phone || branding?.email || branding?.address) && (
              <div className="mt-4 space-y-2 rounded-[8px] bg-[#F5F4F0] p-3.5 text-[13px] text-[#555555]">
                {branding.address && (
                  <p className="flex items-start gap-2">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#86242A]" aria-hidden="true" />
                    <span>{branding.address}</span>
                  </p>
                )}
                {branding.phone && (
                  <a href={`tel:${branding.phone}`} className="flex items-center gap-2 font-medium text-[#222222]">
                    <Phone className="h-4 w-4 shrink-0 text-[#86242A]" aria-hidden="true" />
                    <span>{branding.phone}</span>
                  </a>
                )}
                {branding.email && (
                  <a href={`mailto:${branding.email}`} className="flex items-center gap-2 font-medium text-[#222222]">
                    <Mail className="h-4 w-4 shrink-0 text-[#86242A]" aria-hidden="true" />
                    <span>{branding.email}</span>
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      )}
      <MobileBottomNavigation onMoreClick={() => setMoreOpen(true)} />
    </div>
  );
}
