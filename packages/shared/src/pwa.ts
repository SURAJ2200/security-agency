import { PORTAL_BY_ROLE, type Role } from "./roles.js";

export type AppFormFactor = "mobile" | "tablet" | "desktop";
export type AppDisplayMode =
  | "mobile-browser"
  | "desktop-browser"
  | "mobile-pwa"
  | "desktop-pwa"
  | "tablet-browser"
  | "tablet-pwa";

export type AppNavTab = {
  id: string;
  label: string;
  to: string;
  icon:
    | "home"
    | "services"
    | "careers"
    | "support"
    | "login"
    | "attendance"
    | "duty"
    | "notifications"
    | "profile"
    | "workforce"
    | "reports"
    | "operations"
    | "more";
  matchPrefix?: string;
};

export function checkStandaloneDisplay(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  try {
    const matchStandalone =
      typeof window.matchMedia === "function" &&
      (window.matchMedia("(display-mode: standalone)").matches ||
        window.matchMedia("(display-mode: fullscreen)").matches ||
        window.matchMedia("(display-mode: minimal-ui)").matches);
    const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
    return Boolean(matchStandalone || iosStandalone);
  } catch {
    return false;
  }
}

export function detectFormFactor(width?: number): AppFormFactor {
  const w = width ?? (typeof window !== "undefined" ? window.innerWidth : 1280);
  if (w < 768) return "mobile";
  if (w < 1024) return "tablet";
  return "desktop";
}

export function computeDisplayMode(isStandalone: boolean, formFactor: AppFormFactor): AppDisplayMode {
  if (isStandalone) {
    if (formFactor === "mobile") return "mobile-pwa";
    if (formFactor === "tablet") return "tablet-pwa";
    return "desktop-pwa";
  }
  if (formFactor === "mobile") return "mobile-browser";
  if (formFactor === "tablet") return "tablet-browser";
  return "desktop-browser";
}

export function checkIsIosSafari(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isWebkit = /WebKit/.test(ua);
  const isOtherIosBrowser = /CriOS|FxiOS|OPiOS|EdgiOS/.test(ua);
  return isIos && isWebkit && !isOtherIosBrowser;
}

export function getRoleHomePath(role?: Role | null): string {
  if (!role) return "/";
  const portal = PORTAL_BY_ROLE[role] || "employee";
  if (portal === "admin") return "/app/admin/dashboard";
  if (portal === "client") return "/app/client/dashboard";
  if (portal === "supervisor") return "/app/supervisor/dashboard";
  return "/app/employee";
}

export function getRoleBottomNav(role?: Role | null): AppNavTab[] {
  if (!role) {
    return [
      { id: "home", label: "Home", to: "/", icon: "home" },
      { id: "services", label: "Services", to: "/services", icon: "services", matchPrefix: "/services" },
      { id: "careers", label: "Careers", to: "/careers", icon: "careers", matchPrefix: "/careers" },
      { id: "support", label: "Support", to: "/contact", icon: "support", matchPrefix: "/contact" },
      { id: "login", label: "Login", to: "/login", icon: "login", matchPrefix: "/login" },
    ];
  }

  const portal = PORTAL_BY_ROLE[role] || "employee";
  if (portal === "employee") {
    return [
      { id: "home", label: "Home", to: "/app/employee", icon: "home" },
      { id: "attendance", label: "Attendance", to: "/app/employee/attendance", icon: "attendance", matchPrefix: "/app/employee/attendance" },
      { id: "duty", label: "Duty", to: "/app/employee/duty", icon: "duty", matchPrefix: "/app/employee/duty" },
      { id: "notifications", label: "Alerts", to: "/app/employee/messages", icon: "notifications", matchPrefix: "/app/employee/messages" },
      { id: "profile", label: "Profile", to: "/app/employee/profile", icon: "profile", matchPrefix: "/app/employee/profile" },
    ];
  }

  if (portal === "client") {
    return [
      { id: "home", label: "Home", to: "/app/client/dashboard", icon: "home" },
      { id: "services", label: "Requests", to: "/app/client/deployment-requests", icon: "services", matchPrefix: "/app/client/deployment-requests" },
      { id: "reports", label: "Reports", to: "/app/client/reports", icon: "reports", matchPrefix: "/app/client/reports" },
      { id: "support", label: "Support", to: "/app/client/support", icon: "support", matchPrefix: "/app/client/support" },
      { id: "profile", label: "Alerts", to: "/app/client/notifications", icon: "notifications", matchPrefix: "/app/client/notifications" },
    ];
  }

  if (portal === "supervisor") {
    return [
      { id: "home", label: "Home", to: "/app/supervisor/dashboard", icon: "home" },
      { id: "team", label: "Team", to: "/app/supervisor/workforce", icon: "workforce", matchPrefix: "/app/supervisor/workforce" },
      { id: "ops", label: "Operations", to: "/app/supervisor/operations", icon: "operations", matchPrefix: "/app/supervisor/operations" },
      { id: "notifications", label: "Alerts", to: "/app/supervisor/notifications", icon: "notifications", matchPrefix: "/app/supervisor/notifications" },
      { id: "profile", label: "Sites", to: "/app/supervisor/sites", icon: "services", matchPrefix: "/app/supervisor/sites" },
    ];
  }

  return [
    { id: "overview", label: "Overview", to: "/app/admin/dashboard", icon: "home" },
    { id: "people", label: "People", to: "/app/admin/employees", icon: "workforce", matchPrefix: "/app/admin/employees" },
    { id: "operations", label: "Operations", to: "/app/admin/operations", icon: "operations", matchPrefix: "/app/admin/operations" },
    { id: "notifications", label: "Alerts", to: "/app/admin/communications", icon: "notifications", matchPrefix: "/app/admin/communications" },
    { id: "more", label: "CMS", to: "/app/admin/cms", icon: "more", matchPrefix: "/app/admin/cms" },
  ];
}

export function resolveScreenTitle(pathname: string): string {
  if (pathname === "/") return "RajForce";
  if (pathname.startsWith("/services")) return "Services";
  if (pathname.startsWith("/industries")) return "Industries";
  if (pathname.startsWith("/careers")) return "Careers";
  if (pathname.startsWith("/contact")) return "Support";
  if (pathname.startsWith("/request-deployment")) return "Request a Quote";
  if (pathname.startsWith("/login")) return "Sign In";
  if (pathname.startsWith("/signup")) return "Create Account";
  if (pathname.startsWith("/about")) return "About Us";
  if (pathname.startsWith("/faq")) return "FAQ";
  return "RajForce";
}
