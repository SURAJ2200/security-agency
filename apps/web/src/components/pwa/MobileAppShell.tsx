import {
  getRoleBottomNav,
  getRoleHomePath,
  resolveScreenTitle,
  type AppNavTab,
} from "@sentricore/shared";
import { useAppMode } from "@/lib/app-mode-context";
import { useAuth } from "@/lib/auth";
import {
  ArrowLeft,
  Bell,
  Briefcase,
  CalendarDays,
  Clock,
  Download,
  FileBarChart2,
  Home,
  LayoutGrid,
  LifeBuoy,
  LogIn,
  RefreshCw,
  ShieldCheck,
  User,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";

function TabIcon({ name, className }: { name: AppNavTab["icon"]; className?: string }) {
  switch (name) {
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
        <WifiOff className="h-4 w-4 shrink-0 text-[#8B252B]" aria-hidden="true" />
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
      <span>A new version of RajForce is available.</span>
      <button
        type="button"
        onClick={applyAppUpdate}
        className="min-h-[36px] shrink-0 rounded-[4px] bg-[#8B252B] px-3 text-[12px] font-semibold text-white hover:bg-[#702026]"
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
      aria-label="Install RajForce application"
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-md rounded-[10px] border border-[#DEDEDA] bg-white p-4 shadow-lg"
      style={{ marginBottom: "var(--app-safe-bottom)" }}
    >
      <div className="flex items-start gap-3">
        <img
          src="/icon-192.png"
          alt="RajForce"
          width={40}
          height={40}
          className="h-10 w-10 shrink-0 rounded-[8px]"
        />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-[#222222]">Install RajForce</p>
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
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[4px] bg-[#8B252B] px-4 text-[14px] font-semibold text-white hover:bg-[#702026]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Install App
              </button>
            ) : isIosSafari ? (
              <button
                type="button"
                onClick={() => setIosHelpOpen((v) => !v)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[4px] bg-[#8B252B] px-4 text-[14px] font-semibold text-white hover:bg-[#702026]"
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

export function MobileBottomNavigation() {
  const { user } = useAuth();
  const location = useLocation();

  const hiddenRoutes = ["/login", "/signup", "/request-deployment", "/forgot-password"];
  if (hiddenRoutes.some((p) => location.pathname.startsWith(p))) {
    return null;
  }

  const tabs = getRoleBottomNav(user?.role);

  return (
    <nav
      aria-label="Application bottom navigation"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#DEDEDA] bg-white"
      style={{ paddingBottom: "var(--app-safe-bottom)" }}
    >
      <div className="mx-auto grid max-w-xl grid-cols-5">
        {tabs.map((tab) => (
          <NavLink
            key={tab.id}
            to={tab.to}
            end={tab.to === "/" || tab.to === "/app/employee" || tab.to.endsWith("/dashboard")}
            className={({ isActive }) =>
              `flex min-h-[58px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] font-medium transition-colors duration-150 ${
                isActive ? "text-[#8B252B]" : "text-[#555555] hover:text-[#222222]"
              }`
            }
          >
            <TabIcon name={tab.icon} className="h-5 w-5" />
            <span className="truncate max-w-full">{tab.label}</span>
          </NavLink>
        ))}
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
              src="/branding/rajforce-symbol.svg"
              alt="RajForce"
              width={28}
              height={31}
              className="h-8 w-auto shrink-0"
            />
          )}
          <h1 className="truncate text-[18px] font-semibold text-[#222222]">{resolvedTitle}</h1>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {user ? (
            <Link
              to={homePath}
              aria-label="Open workspace"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[#222222] hover:bg-[#F5F4F0]"
            >
              <User className="h-5 w-5" aria-hidden="true" />
            </Link>
          ) : !location.pathname.startsWith("/login") && !location.pathname.startsWith("/signup") ? (
            <Link
              to="/login"
              className="inline-flex min-h-[40px] items-center rounded-[4px] border border-[#DEDEDA] px-3 text-[13px] font-semibold text-[#222222] hover:bg-[#F5F4F0]"
            >
              Sign In
            </Link>
          ) : null}
        </div>
      </div>
    </header>
  );
}

export function MobileAppShell({ children, title }: { children: ReactNode; title?: string }) {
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
      <MobileBottomNavigation />
    </div>
  );
}
