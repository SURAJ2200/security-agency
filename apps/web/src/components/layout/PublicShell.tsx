import { publicLiveOptions } from "@/lib/public-live-query";
import { PageLoadingBoundary } from "@/components/layout/PageLoadingBoundary";
import { PublicButton, usePublicWebsite } from "@/components/public/PublicUI";
import { BRAND, SERVICE_SLUGS } from "@sentricore/shared";
import { useQuery } from "@tanstack/react-query";
import { Bell, ChevronDown, LayoutDashboard, LogOut, Menu, User, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { api } from "@/lib/api";
import { useAppMode } from "@/lib/app-mode-context";
import { useAuth } from "@/lib/auth";
import {
  AppOfflineState,
  AppUpdateBanner,
  InstallAppBanner,
  MobileAppShell,
} from "@/components/pwa/MobileAppShell";
import { resolvePortalDestination } from "@/pages/auth/LoginPage";

const serviceLabels: Record<string, string> = {
  "residential-security": "Residential Security",
  "housing-society-apartment-security": "Housing Societies",
  "corporate-office-security": "Corporate Offices",
  "school-security": "Schools",
  "college-university-security": "Colleges & Universities",
  "hostel-security": "Hostels",
  "hospital-security": "Hospitals & Healthcare",
  "industrial-factory-security": "Industrial & Factory",
  "warehouse-logistics-security": "Warehouse & Logistics",
  "retail-shopping-mall-security": "Retail & Malls",
  "construction-site-security": "Construction Sites",
  "event-security": "Event Security",
  "female-security-personnel": "Female Security Personnel",
  "security-supervisors": "Security Supervisors",
  "reception-front-desk": "Reception & Front Desk",
  "facility-management": "Facility Management",
  "housekeeping-manpower": "Housekeeping Manpower",
  "security-risk-assessments": "Security Risk Assessments",
  "cctv-monitoring": "CCTV Monitoring",
};

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `whitespace-nowrap px-2 py-2 text-[15px] font-medium transition-colors duration-150 ${
    isActive
      ? "text-[#8B252B] underline decoration-2 underline-offset-8"
      : "text-[#222222] hover:text-[#8B252B]"
  }`;

export function PublicShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);
  const [mobileServicesOpen, setMobileServicesOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const { user, logout } = useAuth();
  const prevPathRef = useRef(location.pathname);

  const { data: websiteData } = usePublicWebsite();
  const { data: brandingData } = useQuery({
    queryKey: ["public-branding"],
    ...publicLiveOptions,
    queryFn: () =>
      api<{
        branding: {
          name?: string;
          legalName?: string;
          tagline?: string;
          logoUrl?: string | null;
          phone?: string | null;
          email?: string | null;
          address?: string | null;
          headerCtaLabel?: string | null;
          headerCtaTo?: string | null;
          footerDescription?: string | null;
          copyrightText?: string | null;
        } | null;
      }>("/public/settings/branding"),
  });

  const { data: notificationData } = useQuery({
    queryKey: ["public-header-notifications", user?.id],
    queryFn: () => api<{ notifications: Array<{ read_at: string | null }> }>("/notifications"),
    enabled: Boolean(user),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });
  const unreadNotificationCount = notificationData?.notifications.filter((item) => !item.read_at).length ?? 0;

  const branding = brandingData?.branding;
  const brandName = branding?.name || BRAND.shortName;
  const brandFullName = branding?.legalName || branding?.name || BRAND.name;
  const brandLogoUrl = branding?.logoUrl || null;
  const supportPhone = branding?.phone || null;
  const supportEmail = branding?.email || null;
  const officeAddress = branding?.address || null;
  const headerCtaLabel = branding?.headerCtaLabel || "Request a Quote";
  const headerCtaTo = branding?.headerCtaTo || "/request-deployment";
  const footerDescription = branding?.footerDescription || branding?.tagline || BRAND.tagline;
  const copyrightText = branding?.copyrightText || `© ${new Date().getFullYear()} ${brandFullName}. All rights reserved.`;

  const cmsServices = websiteData?.sections?.service || [];
  const serviceDropdownLinks =
    cmsServices.length > 0
      ? cmsServices.slice(0, 14).map((s) => ({ slug: s.slug, label: s.title }))
      : SERVICE_SLUGS.slice(0, 14).map((slug) => ({
          slug,
          label: serviceLabels[slug] || slug.replaceAll("-", " "),
        }));

  const portalTarget = user ? resolvePortalDestination(user) : "/login";
  const portalLabel = user ? "My Dashboard" : "Portal Login";
  const profileTarget = user?.role
    ? user.role.startsWith("client_")
      ? "/app/client/organization"
      : user.role === "field_supervisor"
        ? "/app/supervisor/profile"
        : user.role === "security_guard" || user.role === "workforce_employee"
          ? "/app/employee/profile"
          : "/app/admin/profile"
    : "/login";

  const notificationTarget = user?.role
    ? user.role.startsWith("client_")
      ? "/app/client/notifications"
      : user.role === "field_supervisor"
        ? "/app/supervisor/dashboard"
        : user.role === "security_guard" || user.role === "workforce_employee"
          ? "/app/employee/messages"
          : "/app/admin/communications"
    : "/login";

  useEffect(() => {
    setMobileOpen(false);
    setServicesOpen(false);
    setMobileServicesOpen(false);
    setAccountMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const pathChanged = prevPathRef.current !== location.pathname;
    prevPathRef.current = location.pathname;

    // Preserve browser back/forward scroll restoration
    if (navigationType === "POP") return;

    // Preserve anchor link navigation when a hash is present
    if (location.hash) {
      const targetId = location.hash.slice(1);
      requestAnimationFrame(() => {
        const el = document.getElementById(targetId);
        if (el) {
          el.scrollIntoView({ behavior: "auto" });
        }
      });
      return;
    }

    if (!pathChanged) return;

    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    document.querySelectorAll<HTMLElement>("[data-scroll-container], main").forEach((el) => {
      if (el.scrollTop > 0) el.scrollTop = 0;
    });
  }, [location.pathname, location.hash, navigationType]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setServicesOpen(false);
        setMobileOpen(false);
        setAccountMenuOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setServicesOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, []);

  const { isMobileApp } = useAppMode();

  if (isMobileApp) {
    return (
      <MobileAppShell>
        <PageLoadingBoundary>
          <Outlet />
        </PageLoadingBoundary>
      </MobileAppShell>
    );
  }

  return (
    <div className="public-site flex min-h-screen flex-col bg-white text-[#555555]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-[4px] focus:bg-[#8B252B] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-50 border-b border-[#DEDEDA] bg-white">
        <div className="pub-container flex min-h-[76px] items-center justify-between gap-4">
          <Link
            to="/"
            className="flex min-w-0 shrink items-center gap-2.5 text-[#222222]"
            aria-label={`${brandFullName} Home`}
          >
            {brandLogoUrl ? (
              <img
                src={brandLogoUrl}
                alt={brandName}
                width={32}
                height={32}
                className="h-8 w-8 shrink-0 rounded-[4px] border border-[#DEDEDA] bg-white object-contain p-0.5"
              />
            ) : (
              <img
                src="/branding/rajforce-logo-horizontal.svg"
                alt={brandFullName}
                width={190}
                height={44}
                className="h-9 w-auto shrink-0 sm:h-11"
              />
            )}
            {brandLogoUrl && (
              <span className="truncate text-[17px] font-semibold tracking-tight text-[#222222]">
                {brandName}
              </span>
            )}
          </Link>

          <nav aria-label="Primary navigation" className="hidden items-center gap-4 lg:flex xl:gap-6">
            <NavLink to="/" end className={navLinkClass}>
              Home
            </NavLink>
            <NavLink to="/about" className={navLinkClass}>
              About Us
            </NavLink>

            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                aria-expanded={servicesOpen}
                aria-controls="services-menu-dropdown"
                onClick={() => setServicesOpen((v) => !v)}
                className={`inline-flex items-center gap-1 whitespace-nowrap px-2 py-2 text-[15px] font-medium transition-colors duration-150 ${
                  location.pathname.startsWith("/services")
                    ? "text-[#8B252B] underline decoration-2 underline-offset-8"
                    : "text-[#222222] hover:text-[#8B252B]"
                }`}
              >
                <span>Services</span>
                <ChevronDown
                  className={`h-4 w-4 transition-transform duration-150 ${servicesOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>

              {servicesOpen && (
                <div
                  id="services-menu-dropdown"
                  className="absolute left-0 top-full z-50 mt-2 w-[540px] max-w-[calc(100vw-2rem)] rounded-[6px] border border-[#DEDEDA] bg-white p-4 shadow-md"
                >
                  <div className="mb-3 flex items-center justify-between border-b border-[#DEDEDA] pb-2">
                    <span className="text-[13px] font-semibold text-[#222222]">Security &amp; Facility Services</span>
                    <Link
                      to="/services"
                      onClick={() => setServicesOpen(false)}
                      className="text-[13px] font-semibold text-[#8B252B] hover:underline"
                    >
                      View all services →
                    </Link>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {serviceDropdownLinks.map((svc) => (
                      <Link
                        key={svc.slug}
                        to={`/services/${svc.slug}`}
                        onClick={() => setServicesOpen(false)}
                        className="rounded-[4px] px-2.5 py-2 text-[14px] text-[#222222] transition-colors hover:bg-[#F5F4F0] hover:text-[#8B252B]"
                      >
                        {svc.label}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <NavLink to="/industries" className={navLinkClass}>
              Industries
            </NavLink>
            <NavLink to="/blog" className={navLinkClass}>
              Insights
            </NavLink>
            <NavLink to="/careers" className={navLinkClass}>
              Careers
            </NavLink>
            <NavLink to="/contact" className={navLinkClass}>
              Contact
            </NavLink>
          </nav>

          <div className="hidden shrink-0 items-center gap-3 lg:flex">
            <button
              type="button"
              onClick={() => navigate(notificationTarget)}
              aria-label={user ? `Notifications${unreadNotificationCount ? `, ${unreadNotificationCount} unread` : ""}` : "Notifications — sign in required"}
              className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[4px] border border-[#DEDEDA] text-[#222222] transition-colors hover:border-[#8B252B] hover:text-[#8B252B]"
            >
              <Bell className="h-5 w-5" aria-hidden="true" />
              {unreadNotificationCount > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex min-h-5 min-w-5 items-center justify-center rounded-full bg-[#8B252B] px-1 text-[10px] font-bold text-white">
                  {unreadNotificationCount > 99 ? "99+" : unreadNotificationCount}
                </span>
              )}
            </button>
            {user ? (
              <div ref={accountRef} className="relative flex items-center gap-2">
                <Link
                  to={portalTarget}
                  className="inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-[4px] border border-[#DEDEDA] bg-white px-3 text-[14px] font-semibold text-[#222222] transition-colors hover:border-[#8B252B] hover:text-[#8B252B]"
                >
                  <LayoutDashboard className="h-4 w-4 text-[#8B252B]" aria-hidden="true" />
                  <span>My Dashboard</span>
                </Link>
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((v) => !v)}
                  aria-expanded={accountMenuOpen}
                  aria-haspopup="menu"
                  aria-label="Account menu"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[4px] border border-[#DEDEDA] px-2.5 text-[13px] font-medium text-[#222222] hover:bg-[#F5F4F0]"
                >
                  <User className="h-4 w-4" aria-hidden="true" />
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                {accountMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-full z-50 mt-2 w-56 rounded-[6px] border border-[#DEDEDA] bg-white p-1.5 shadow-lg"
                  >
                    <div className="border-b border-[#DEDEDA] px-3 py-2">
                      <p className="truncate text-[13px] font-semibold text-[#222222]">{user.full_name}</p>
                      <p className="truncate text-[11px] text-[#6B7280]">{user.email}</p>
                    </div>
                    <Link
                      role="menuitem"
                      to={portalTarget}
                      className="mt-1 flex items-center gap-2 rounded-[4px] px-3 py-2 text-[13px] font-medium text-[#222222] hover:bg-[#F5F4F0]"
                    >
                      <LayoutDashboard className="h-4 w-4 text-[#8B252B]" aria-hidden="true" />
                      My Dashboard
                    </Link>
                    <Link
                      role="menuitem"
                      to={profileTarget}
                      className="flex items-center gap-2 rounded-[4px] px-3 py-2 text-[13px] font-medium text-[#222222] hover:bg-[#F5F4F0]"
                    >
                      <User className="h-4 w-4" aria-hidden="true" />
                      My Profile
                    </Link>
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        void logout().then(() => navigate("/"));
                      }}
                      className="flex w-full items-center gap-2 rounded-[4px] px-3 py-2 text-left text-[13px] font-medium text-[#B42318] hover:bg-[#F5F4F0]"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      Logout
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link
                to={portalTarget}
                className="inline-flex min-h-[48px] items-center gap-1.5 whitespace-nowrap px-3 text-[15px] font-medium text-[#222222] transition-colors hover:text-[#8B252B]"
              >
                <span>{portalLabel}</span>
              </Link>
            )}
            <PublicButton to={headerCtaTo} variant="primary" className="whitespace-nowrap">
              {headerCtaLabel}
            </PublicButton>
          </div>

          <div className="flex shrink-0 items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => navigate(notificationTarget)}
              aria-label={user ? `Notifications${unreadNotificationCount ? `, ${unreadNotificationCount} unread` : ""}` : "Notifications — sign in required"}
              className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[4px] border border-[#DEDEDA] text-[#222222]"
            >
              <Bell className="h-5 w-5" aria-hidden="true" />
              {unreadNotificationCount > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex min-h-5 min-w-5 items-center justify-center rounded-full bg-[#8B252B] px-1 text-[10px] font-bold text-white">
                  {unreadNotificationCount > 99 ? "99+" : unreadNotificationCount}
                </span>
              )}
            </button>
            <button
              type="button"
              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[4px] border border-[#DEDEDA] text-[#222222]"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileOpen}
              aria-controls="mobile-public-nav"
            >
              {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <nav
            id="mobile-public-nav"
            aria-label="Mobile navigation"
            className="border-t border-[#DEDEDA] bg-white px-4 py-4 lg:hidden"
          >
            <div className="flex flex-col space-y-1">
              <Link
                to="/"
                onClick={() => setMobileOpen(false)}
                className="min-h-[44px] rounded-[4px] px-3 py-2.5 text-[16px] font-medium text-[#222222] hover:bg-[#F5F4F0]"
              >
                Home
              </Link>
              <Link
                to="/about"
                onClick={() => setMobileOpen(false)}
                className="min-h-[44px] rounded-[4px] px-3 py-2.5 text-[16px] font-medium text-[#222222] hover:bg-[#F5F4F0]"
              >
                About Us
              </Link>
              <div>
                <button
                  type="button"
                  aria-expanded={mobileServicesOpen}
                  onClick={() => setMobileServicesOpen((v) => !v)}
                  className="flex min-h-[44px] w-full items-center justify-between rounded-[4px] px-3 py-2.5 text-left text-[16px] font-medium text-[#222222] hover:bg-[#F5F4F0]"
                >
                  <span>Services</span>
                  <ChevronDown
                    className={`h-4 w-4 transition-transform ${mobileServicesOpen ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  />
                </button>
                {mobileServicesOpen && (
                  <div className="ml-3 space-y-1 border-l border-[#DEDEDA] pl-3 py-1">
                    <Link
                      to="/services"
                      onClick={() => setMobileOpen(false)}
                      className="block py-2 text-[15px] font-semibold text-[#8B252B]"
                    >
                      All Services
                    </Link>
                    {serviceDropdownLinks.slice(0, 10).map((svc) => (
                      <Link
                        key={svc.slug}
                        to={`/services/${svc.slug}`}
                        onClick={() => setMobileOpen(false)}
                        className="block py-1.5 text-[14px] text-[#555555] hover:text-[#222222]"
                      >
                        {svc.label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
              <Link
                to="/industries"
                onClick={() => setMobileOpen(false)}
                className="min-h-[44px] rounded-[4px] px-3 py-2.5 text-[16px] font-medium text-[#222222] hover:bg-[#F5F4F0]"
              >
                Industries
              </Link>
              <Link
                to="/blog"
                onClick={() => setMobileOpen(false)}
                className="min-h-[44px] rounded-[4px] px-3 py-2.5 text-[16px] font-medium text-[#222222] hover:bg-[#F5F4F0]"
              >
                Insights
              </Link>
              <Link
                to="/careers"
                onClick={() => setMobileOpen(false)}
                className="min-h-[44px] rounded-[4px] px-3 py-2.5 text-[16px] font-medium text-[#222222] hover:bg-[#F5F4F0]"
              >
                Careers
              </Link>
              <Link
                to="/contact"
                onClick={() => setMobileOpen(false)}
                className="min-h-[44px] rounded-[4px] px-3 py-2.5 text-[16px] font-medium text-[#222222] hover:bg-[#F5F4F0]"
              >
                Contact
              </Link>

              <div className="mt-3 flex flex-col gap-2 border-t border-[#DEDEDA] pt-4">
                <PublicButton to={headerCtaTo} variant="primary" className="w-full">
                  {headerCtaLabel}
                </PublicButton>
                <PublicButton to={portalTarget} variant="secondary" className="w-full">
                  {portalLabel}
                </PublicButton>
              </div>
            </div>
          </nav>
        )}
      </header>

      <AppOfflineState />
      <AppUpdateBanner />

      <main id="main-content" className="flex-1">
        <PageLoadingBoundary>
          <Outlet />
        </PageLoadingBoundary>
      </main>

      <footer className="border-t border-[#DEDEDA] bg-[#F5F4F0] text-[#555555]">
        <div className="pub-container grid gap-6 py-8 sm:grid-cols-2 lg:grid-cols-4 lg:py-10">
          <div>
            <div className="mb-3">
              <img
                src="/branding/rajforce-logo-horizontal.svg"
                alt={brandFullName}
                width={190}
                height={44}
                className="h-10 w-auto"
              />
            </div>
            <p className="text-[14px] leading-[1.6] text-[#555555]">{footerDescription}</p>
            {(supportPhone || supportEmail || officeAddress) && (
              <div className="mt-4 space-y-1 text-[14px] text-[#555555]">
                {officeAddress && <p>{officeAddress}</p>}
                {supportPhone && (
                  <p>
                    <a href={`tel:${supportPhone}`} className="hover:text-[#8B252B]">
                      {supportPhone}
                    </a>
                  </p>
                )}
                {supportEmail && (
                  <p>
                    <a href={`mailto:${supportEmail}`} className="hover:text-[#8B252B]">
                      {supportEmail}
                    </a>
                  </p>
                )}
              </div>
            )}
          </div>

          <div>
            <h2 className="mb-3 text-[15px] font-semibold text-[#222222]">Services</h2>
            <ul className="space-y-2 text-[14px]">
              <li><Link to="/services" className="hover:text-[#8B252B]">All Security Services</Link></li>
              <li><Link to="/services/corporate-office-security" className="hover:text-[#8B252B]">Corporate Security</Link></li>
              <li><Link to="/services/residential-security" className="hover:text-[#8B252B]">Residential Security</Link></li>
              <li><Link to="/services/industrial-factory-security" className="hover:text-[#8B252B]">Industrial Security</Link></li>
              <li><Link to="/services/cctv-monitoring" className="hover:text-[#8B252B]">CCTV Monitoring</Link></li>
            </ul>
          </div>

          <div>
            <h2 className="mb-3 text-[15px] font-semibold text-[#222222]">Company</h2>
            <ul className="space-y-2 text-[14px]">
              <li><Link to="/about" className="hover:text-[#8B252B]">About Us</Link></li>
              <li><Link to="/why-choose-us" className="hover:text-[#8B252B]">Why Choose RajForce</Link></li>
              <li><Link to="/industries" className="hover:text-[#8B252B]">Industries Served</Link></li>
              <li><Link to="/compliance" className="hover:text-[#8B252B]">Compliance</Link></li>
              <li><Link to="/careers" className="hover:text-[#8B252B]">Careers</Link></li>
              <li><Link to="/contact" className="hover:text-[#8B252B]">Contact Us</Link></li>
            </ul>
          </div>

          <div>
            <h2 className="mb-3 text-[15px] font-semibold text-[#222222]">Portals &amp; Legal</h2>
            <ul className="space-y-2 text-[14px]">
              <li><Link to="/request-deployment" className="hover:text-[#8B252B]">Request a Quote</Link></li>
              <li><Link to="/login/client" className="hover:text-[#8B252B]">Client Portal</Link></li>
              <li><Link to="/login/employee" className="hover:text-[#8B252B]">Employee Portal</Link></li>
              <li><Link to="/faq" className="hover:text-[#8B252B]">FAQ</Link></li>
              <li><Link to="/privacy" className="hover:text-[#8B252B]">Privacy Policy</Link></li>
              <li><Link to="/terms" className="hover:text-[#8B252B]">Terms &amp; Conditions</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-[#DEDEDA] py-4 text-center text-[13px] text-[#666666]">
          {copyrightText}
        </div>
      </footer>
      <InstallAppBanner />
    </div>
  );
}
