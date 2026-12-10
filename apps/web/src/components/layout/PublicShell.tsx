import { PageLoadingBoundary } from "@/components/layout/PageLoadingBoundary";
import { BRAND, SERVICE_SLUGS } from "@sentricore/shared";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, LayoutDashboard, Menu, Shield, X } from "lucide-react";
import { useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { resolvePortalDestination } from "@/pages/auth/LoginPage";

const serviceLabels: Record<string, string> = {
  "residential-security": "Residential",
  "housing-society-apartment-security": "Housing Societies",
  "corporate-office-security": "Corporate Offices",
  "school-security": "Schools",
  "college-university-security": "Colleges & Universities",
  "hostel-security": "Hostels",
  "hospital-security": "Hospitals",
  "industrial-factory-security": "Industrial & Factory",
  "warehouse-logistics-security": "Warehouse & Logistics",
  "retail-shopping-mall-security": "Retail & Malls",
  "construction-site-security": "Construction Sites",
  "event-security": "Events",
  "female-security-personnel": "Female Personnel",
  "security-supervisors": "Supervisors",
  "reception-front-desk": "Reception Desk",
  "facility-management": "Facility Management",
  "housekeeping-manpower": "Housekeeping",
  "security-risk-assessments": "Risk Assessments",
  "cctv-monitoring": "CCTV Monitoring",
};

export function PublicShell() {
  const [open, setOpen] = useState(false);
  const [mega, setMega] = useState(false);
  const { user } = useAuth();
  const primaryActionTarget = user ? resolvePortalDestination(user) : "/request-deployment";
  const primaryActionLabel = user ? "Dashboard" : "Request Security";
  const { data: brandingData } = useQuery({
    queryKey: ["public-branding"],
    queryFn: () => api<{ branding: { name?: string; logoUrl?: string | null } | null }>("/public/settings/branding"),
  });
  const brandName = brandingData?.branding?.name || BRAND.name;
  const brandLogoUrl = brandingData?.branding?.logoUrl || null;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-50 border-b border-white/10 bg-navy/95 text-cloud backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4">
          <Link to="/" className="flex items-center gap-2 font-display text-lg font-bold">
            {brandLogoUrl ? (
              <img
                src={brandLogoUrl}
                alt={brandName}
                className="h-7 w-7 rounded-md bg-white object-contain p-0.5"
              />
            ) : (
              <Shield className="h-6 w-6 text-gold" />
            )}
            <span>{brandName}</span>
          </Link>
          <nav className="hidden items-center gap-6 text-sm lg:flex">
            <NavLink to="/about" className="hover:text-gold">
              About
            </NavLink>
            <div className="relative" onMouseEnter={() => setMega(true)} onMouseLeave={() => setMega(false)}>
              <button className="inline-flex items-center gap-1 hover:text-gold" type="button">
                Services <ChevronDown className="h-4 w-4" />
              </button>
              {mega && (
                <div className="absolute left-1/2 top-full z-50 w-[640px] max-w-[calc(100vw-2rem)] -translate-x-1/2 pt-3">
                  <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-navy p-4 shadow-2xl">
                    {SERVICE_SLUGS.map((slug) => (
                      <Link
                        key={slug}
                        to={`/services/${slug}`}
                        className="rounded-lg px-3 py-2 text-sm text-cloud/90 hover:bg-white/5 hover:text-gold"
                      >
                        {serviceLabels[slug]}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <NavLink to="/industries" className="hover:text-gold">
              Industries
            </NavLink>
            <NavLink to="/careers" className="hover:text-gold">
              Careers
            </NavLink>
            <NavLink to="/contact" className="hover:text-gold">
              Contact
            </NavLink>
          </nav>
          <div className="hidden items-center gap-2 lg:flex">
            <Button asChild variant="gold">
              <Link to={primaryActionTarget}>
                {user && <LayoutDashboard className="h-4 w-4" />}
                {primaryActionLabel}
              </Link>
            </Button>
          </div>
          <button className="lg:hidden" onClick={() => setOpen((v) => !v)} aria-label="Menu">
            {open ? <X /> : <Menu />}
          </button>
        </div>
        {open && (
          <div className="space-y-2 border-t border-white/10 px-4 py-4 lg:hidden">
            {[
              ["/about", "About"],
              ["/services", "Services"],
              ["/industries", "Industries"],
              ["/careers", "Careers"],
              ["/contact", "Contact"],
              [primaryActionTarget, primaryActionLabel],
            ].map(([to, label]) => (
              <Link key={to} to={to} className="block py-2" onClick={() => setOpen(false)}>
                {label}
              </Link>
            ))}
          </div>
        )}
      </header>

      <PageLoadingBoundary><Outlet /></PageLoadingBoundary>

      <footer className="border-t border-navy/10 bg-navy text-cloud">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-14 sm:grid-cols-2 md:grid-cols-4">
          <div className="md:col-span-1">
            <div className="mb-3 flex items-center gap-2 font-display text-xl font-bold">
              <Shield className="text-gold" /> SentriCore
            </div>
            <p className="text-sm text-cloud/70">{BRAND.tagline}</p>
          </div>
          <div>
            <h4 className="mb-3 font-semibold text-gold">Company</h4>
            <div className="space-y-2 text-sm text-cloud/75">
              <Link to="/about">About Us</Link>
              <br />
              <Link to="/why-choose-us">Why Choose Us</Link>
              <br />
              <Link to="/compliance">Compliance</Link>
              <br />
              <Link to="/case-studies">Case Studies</Link>
            </div>
          </div>
          <div>
            <h4 className="mb-3 font-semibold text-gold">Portals</h4>
            <div className="space-y-2 text-sm text-cloud/75">
              <Link to="/login">Portal Login</Link>
              <br />
              <Link to="/signup">Create Account</Link>
              <br />
              <Link to="/login/supervisor">Supervisor Login</Link>
              <br />
              <Link to="/login/admin">Admin Login</Link>
              <br />
              <Link to="/request-deployment">Request Deployment</Link>
            </div>
          </div>
          <div>
            <h4 className="mb-3 font-semibold text-gold">Legal</h4>
            <div className="space-y-2 text-sm text-cloud/75">
              <Link to="/privacy">Privacy Policy</Link>
              <br />
              <Link to="/terms">Terms & Conditions</Link>
              <br />
              <Link to="/faq">FAQ</Link>
              <br />
              <Link to="/blog">Security Insights</Link>
            </div>
          </div>
        </div>
        <div className="border-t border-white/10 px-4 py-4 text-center text-xs text-cloud/50">
          © {new Date().getFullYear()} {brandName}. All rights reserved.
        </div>
      </footer>

      <a
        href="https://wa.me/910000000000"
        className={cn(
          "fixed bottom-4 right-4 z-40 rounded-full bg-emerald-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-lg sm:bottom-5 sm:right-5 sm:px-4 sm:py-3 sm:text-sm",
        )}
        target="_blank"
        rel="noreferrer"
      >
        WhatsApp Inquiry
      </a>
    </div>
  );
}
