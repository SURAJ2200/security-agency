import { PageLoadingBoundary } from "@/components/layout/PageLoadingBoundary";
import { AnnouncementBanner } from "@/components/public/AnnouncementBanner";
import { PublicButton, usePublicBranding, usePublicWebsite } from "@/components/public/PublicUI";
import { BRAND, SERVICE_SLUGS } from "@sentricore/shared";
import { ChevronDown, LayoutDashboard, LogOut, Menu, User, X } from "lucide-react";
import { NotificationBell } from "@/components/public/NotificationBell";
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { useAppMode } from "@/lib/app-mode-context";
import { getToken } from "@/lib/api";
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
  `whitespace-nowrap px-1.5 py-2 text-[14px] font-medium leading-[1.4] transition-colors duration-150 xl:px-2 xl:text-[15px] ${
    isActive
      ? "text-[#86242A] underline decoration-2 underline-offset-8"
      : "text-[#171717] hover:text-[#86242A]"
  }`;

// Warm only the shared public route chunk on navigation intent. React.lazy
// still owns rendering and error handling if the speculative import fails.
function warmPublicRoute(event: React.SyntheticEvent) {
  const link = event.target instanceof Element ? event.target.closest("a") : null;
  if (link && /^\/(about|services|industries|careers|contact|blog)(\/|$)/.test(link.pathname)) {
    void import("@/pages/public/StaticPages").catch(() => {});
  }
}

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
  const { user, loading: authLoading, logout } = useAuth();
  const sessionResolving = authLoading && Boolean(getToken());
  const prevPathRef = useRef(location.pathname);

  const { data: websiteData } = usePublicWebsite();
  const { data: brandingData } = usePublicBranding();

  const branding = brandingData?.branding;
  const brandFullName = branding?.legalName || branding?.name || BRAND.name;
  const supportPhone = branding?.phone || null;
  const supportEmail = branding?.email || null;
  const officeAddress = branding?.address || null;
  const workingHours = branding?.workingHours || null;
  const serviceAreas = branding?.serviceAreas || [];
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
  const portalLabel = user ? "My Portal" : "Portal Login";
  const profileTarget = user?.role
    ? user.role.startsWith("client_")
      ? "/app/client/organization"
      : user.role === "field_supervisor"
        ? "/app/supervisor/profile"
        : user.role === "security_guard" || user.role === "workforce_employee"
          ? "/app/employee/profile"
          : "/app/admin/profile"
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
    <div className="public-site flex min-h-screen flex-col bg-white text-[#404040]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-[4px] focus:bg-[#86242A] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      <header
        onPointerOver={warmPublicRoute}
        onFocus={warmPublicRoute}
        className="sticky top-0 z-50 border-b border-[#DEDEDA] bg-white"
        style={{ paddingTop: "var(--app-safe-top)" }}
      >
        <div className="pub-container flex min-h-[64px] items-center justify-between gap-2 sm:min-h-[76px] sm:gap-3 lg:gap-4">
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2 text-[#171717] sm:gap-2.5"
            aria-label="RajCommando Home"
          >
            <img
              src={BRAND.assets.logoShield}
              alt="RajCommando"
              width={36}
              height={40}
              className="aspect-[120/132] h-[30px] w-auto shrink-0 sm:h-9 lg:h-10"
            />
            <span className="whitespace-nowrap font-bold tracking-tight text-[16px] leading-none text-[#171717] sm:text-[18px] lg:text-[20px] xl:text-[22px]">
              Raj<span className="text-[#86242A]">Commando</span>
            </span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden items-center gap-1.5 lg:flex xl:gap-4">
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
                className={`inline-flex items-center gap-1 whitespace-nowrap px-1.5 py-2 text-[14px] font-medium leading-[1.4] transition-colors duration-150 xl:px-2 xl:text-[15px] ${
                  location.pathname.startsWith("/services")
                    ? "text-[#86242A] underline decoration-2 underline-offset-8"
                    : "text-[#171717] hover:text-[#86242A]"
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
                    <span className="text-[13px] font-semibold text-[#171717]">Security &amp; Facility Services</span>
                    <Link
                      to="/services"
                      onClick={() => setServicesOpen(false)}
                      className="text-[13px] font-semibold text-[#86242A] hover:underline"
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
                        className="rounded-[4px] px-2.5 py-2 text-[14px] text-[#171717] transition-colors hover:bg-[#F5F4F0] hover:text-[#86242A]"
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

          <div className="hidden shrink-0 items-center gap-1.5 lg:flex xl:gap-2">
            {user && <NotificationBell variant="header" />}
            {sessionResolving ? (
              <span
                className="inline-block h-10 w-24 animate-pulse rounded-[4px] bg-[#F5F4F0]"
                aria-hidden="true"
              />
            ) : user ? (
              <div ref={accountRef} className="relative flex items-center gap-2">
                <Link
                  to={portalTarget}
                  title="My Portal"
                  className="inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-[4px] border border-[#DEDEDA] bg-white px-3 text-[14px] font-semibold text-[#171717] transition-colors hover:border-[#86242A] hover:text-[#86242A]"
                >
                  <LayoutDashboard className="h-4 w-4 text-[#86242A]" aria-hidden="true" />
                  <span>My Portal</span>
                </Link>
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((v) => !v)}
                  aria-expanded={accountMenuOpen}
                  aria-haspopup="menu"
                  aria-label="Account menu"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[4px] border border-[#DEDEDA] px-2.5 text-[13px] font-medium text-[#171717] hover:bg-[#F5F4F0]"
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
                      <p className="truncate text-[13px] font-semibold text-[#171717]">{user.full_name}</p>
                      <p className="truncate text-[11px] text-[#6B7280]">{user.email}</p>
                    </div>
                    <Link
                      role="menuitem"
                      to={profileTarget}
                      className="mt-1 flex items-center gap-2 rounded-[4px] px-3 py-2 text-[13px] font-medium text-[#171717] hover:bg-[#F5F4F0]"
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
                className="inline-flex min-h-[42px] items-center gap-1.5 whitespace-nowrap px-2 text-[14px] font-medium text-[#171717] transition-colors hover:text-[#86242A] xl:min-h-[48px] xl:px-3 xl:text-[15px]"
              >
                <span>{portalLabel}</span>
              </Link>
            )}
            <PublicButton
              to={headerCtaTo}
              variant="primary"
              className="whitespace-nowrap min-h-[42px] px-3.5 text-[14px] xl:min-h-[48px] xl:px-5 xl:text-[15px]"
            >
              {headerCtaLabel}
            </PublicButton>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 lg:hidden">
            {sessionResolving ? (
              <span
                className="inline-block h-10 w-16 animate-pulse rounded-[4px] bg-[#F5F4F0]"
                aria-hidden="true"
              />
            ) : user ? (
              <>
                <NotificationBell variant="header" />
                <Link
                  to={portalTarget}
                  title="My Portal"
                  aria-label="My Portal"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[4px] border border-[#DEDEDA] bg-white text-[#86242A]"
                >
                  <LayoutDashboard className="h-5 w-5" aria-hidden="true" />
                </Link>
              </>
            ) : (
              <Link
                to="/login"
                className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-[4px] bg-[#86242A] px-3 text-[14px] font-semibold text-white hover:bg-[#6D1D22]"
              >
                Login
              </Link>
            )}
            <button
              type="button"
              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[4px] border border-[#DEDEDA] text-[#171717]"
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
                className="min-h-[44px] rounded-[4px] px-3 py-2.5 text-[16px] font-medium text-[#171717] hover:bg-[#F5F4F0]"
              >
                Home
              </Link>
              <Link
                to="/about"
                onClick={() => setMobileOpen(false)}
                className="min-h-[44px] rounded-[4px] px-3 py-2.5 text-[16px] font-medium text-[#171717] hover:bg-[#F5F4F0]"
              >
                About Us
              </Link>
              <div>
                <button
                  type="button"
                  aria-expanded={mobileServicesOpen}
                  onClick={() => setMobileServicesOpen((v) => !v)}
                  className="flex min-h-[44px] w-full items-center justify-between rounded-[4px] px-3 py-2.5 text-left text-[16px] font-medium text-[#171717] hover:bg-[#F5F4F0]"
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
                      className="block py-2 text-[15px] font-semibold text-[#86242A]"
                    >
                      All Services
                    </Link>
                    {serviceDropdownLinks.slice(0, 10).map((svc) => (
                      <Link
                        key={svc.slug}
                        to={`/services/${svc.slug}`}
                        onClick={() => setMobileOpen(false)}
                        className="block py-1.5 text-[14px] text-[#404040] hover:text-[#171717]"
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
                className="min-h-[44px] rounded-[4px] px-3 py-2.5 text-[16px] font-medium text-[#171717] hover:bg-[#F5F4F0]"
              >
                Industries
              </Link>
              <Link
                to="/blog"
                onClick={() => setMobileOpen(false)}
                className="min-h-[44px] rounded-[4px] px-3 py-2.5 text-[16px] font-medium text-[#171717] hover:bg-[#F5F4F0]"
              >
                Insights
              </Link>
              <Link
                to="/careers"
                onClick={() => setMobileOpen(false)}
                className="min-h-[44px] rounded-[4px] px-3 py-2.5 text-[16px] font-medium text-[#171717] hover:bg-[#F5F4F0]"
              >
                Careers
              </Link>
              <Link
                to="/contact"
                onClick={() => setMobileOpen(false)}
                className="min-h-[44px] rounded-[4px] px-3 py-2.5 text-[16px] font-medium text-[#171717] hover:bg-[#F5F4F0]"
              >
                Contact
              </Link>

              <div className="mt-3 flex flex-col gap-2 border-t border-[#DEDEDA] pt-4">
                <PublicButton to={headerCtaTo} variant="primary" className="w-full">
                  {headerCtaLabel}
                </PublicButton>
                {sessionResolving ? (
                  <div className="h-12 w-full animate-pulse rounded-[6px] bg-[#F5F4F0]" aria-hidden="true" />
                ) : user ? (
                  <>
                    <PublicButton to={portalTarget} variant="secondary" className="w-full">
                      My Portal
                    </PublicButton>
                    <PublicButton to={profileTarget} variant="secondary" className="w-full">
                      My Profile
                    </PublicButton>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        void logout().then(() => navigate("/"));
                      }}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[6px] border border-[#DEDEDA] bg-white px-4 text-[15px] font-semibold text-[#B42318]"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      Logout
                    </button>
                  </>
                ) : (
                  <>
                    <PublicButton to="/login" variant="secondary" className="w-full">
                      Login
                    </PublicButton>
                    <PublicButton to="/signup" variant="secondary" className="w-full">
                      Sign Up
                    </PublicButton>
                  </>
                )}
              </div>
            </div>
          </nav>
        )}
      </header>
      <AnnouncementBanner location="public_website" />

      <AppOfflineState />
      <AppUpdateBanner />

      <main id="main-content" className="flex-1">
        <PageLoadingBoundary reserveViewport>
          <Outlet />
        </PageLoadingBoundary>
      </main>

      <footer className="border-t border-[#DEDEDA] bg-[#F5F4F0] text-[#404040]">
        <div className="pub-container grid grid-cols-2 gap-x-4 gap-y-6 py-8 sm:gap-6 lg:grid-cols-4 lg:py-10">
          <div className="col-span-2 lg:col-span-1">
            <div className="mb-3">
              <img
                src="/branding/rajcommando-logo-horizontal.svg"
                alt={brandFullName}
                width={220}
                height={44}
                className="aspect-[220/44] h-10 w-[calc(2.5rem*220/44)]"
              />
            </div>
            <p className="text-[14px] leading-[1.6] text-[#404040]">{footerDescription}</p>
            {(supportPhone || supportEmail || officeAddress || workingHours || serviceAreas.length > 0) && (
              <address className="mt-4 not-italic space-y-1 text-[14px] text-[#404040]">
                {officeAddress && <p>{officeAddress}</p>}
                {supportPhone && (
                  <p>
                    <a href={`tel:${supportPhone}`} className="hover:text-[#86242A]">
                      {supportPhone}
                    </a>
                  </p>
                )}
                {supportEmail && (
                  <p>
                    <a href={`mailto:${supportEmail}`} className="hover:text-[#86242A]">
                      {supportEmail}
                    </a>
                  </p>
                )}
                {workingHours && <p className="text-[13px] text-[#595959]">{workingHours}</p>}
                {serviceAreas.length > 0 && (
                  <p className="text-[13px] text-[#595959]">
                    Service Areas: {serviceAreas.join(", ")}
                  </p>
                )}
              </address>
            )}
          </div>

          <div className="order-2">
            <h2 className="mb-3 text-[15px] font-semibold text-[#171717]">Services</h2>
            <ul className="space-y-2 text-[14px]">
              <li><Link to="/services" className="hover:text-[#86242A]">All Security Services</Link></li>
              <li><Link to="/services/corporate-office-security" className="hover:text-[#86242A]">Corporate Security</Link></li>
              <li><Link to="/services/residential-security" className="hover:text-[#86242A]">Residential Security</Link></li>
              <li><Link to="/services/industrial-factory-security" className="hover:text-[#86242A]">Industrial Security</Link></li>
              <li><Link to="/services/cctv-monitoring" className="hover:text-[#86242A]">CCTV Monitoring</Link></li>
            </ul>
          </div>

          <div className="col-span-2 order-4 lg:col-span-1 lg:order-3">
            <div className="grid grid-cols-2 gap-x-4 sm:gap-x-6 lg:block">
              <div>
                <h2 className="mb-3 text-[15px] font-semibold text-[#171717]">Company</h2>
                <ul className="space-y-2 text-[14px]">
                  <li><Link to="/about" className="hover:text-[#86242A]">About Us</Link></li>
                  <li><Link to="/why-choose-us" className="hover:text-[#86242A]">Why Choose RajCommando</Link></li>
                  <li><Link to="/industries" className="hover:text-[#86242A]">Industries Served</Link></li>
                </ul>
              </div>
              <div className="lg:mt-2">
                <h2 className="mb-3 text-[15px] font-semibold text-[#171717] lg:hidden">Trust &amp; Careers</h2>
                <ul className="space-y-2 text-[14px]">
                  <li><Link to="/compliance" className="hover:text-[#86242A]">Compliance</Link></li>
                  <li><Link to="/careers" className="hover:text-[#86242A]">Careers</Link></li>
                  <li><Link to="/contact" className="hover:text-[#86242A]">Contact Us</Link></li>
                </ul>
              </div>
            </div>
          </div>

          <div className="order-3 lg:order-4">
            <h2 className="mb-3 text-[15px] font-semibold text-[#171717]">Portals &amp; Legal</h2>
            <ul className="space-y-2 text-[14px]">
              <li><Link to="/request-deployment" className="hover:text-[#86242A]">Request a Quote</Link></li>
              {sessionResolving ? (
                <li className="h-5 w-24 animate-pulse rounded bg-[#EBEAE4]" aria-hidden="true" />
              ) : user ? (
                <li><Link to={portalTarget} className="font-medium text-[#86242A] hover:underline">My Portal</Link></li>
              ) : (
                <>
                  <li><Link to="/login/client" className="hover:text-[#86242A]">Client Portal</Link></li>
                  <li><Link to="/login/employee" className="hover:text-[#86242A]">Employee Portal</Link></li>
                </>
              )}
              <li><Link to="/faq" className="hover:text-[#86242A]">FAQ</Link></li>
              <li><Link to="/privacy" className="hover:text-[#86242A]">Privacy Policy</Link></li>
              <li><Link to="/terms" className="hover:text-[#86242A]">Terms &amp; Conditions</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-[#DEDEDA] py-4 text-center text-[13px] text-[#595959]">
          {copyrightText}
        </div>
      </footer>
      <InstallAppBanner />
    </div>
  );
}
