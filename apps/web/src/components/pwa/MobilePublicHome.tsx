import { photoProps } from "@sentricore/shared";
import { publicLiveOptions } from "@/lib/public-live-query";
import { PUBLIC_IMAGES, usePublicWebsite } from "@/components/public/PublicUI";
import { api } from "@/lib/api";
import { BRAND } from "@sentricore/shared";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Briefcase, FileText, LifeBuoy, LogIn, Mail, Phone, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

function ServiceThumb({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0] text-[#86242A]">
        <ShieldCheck className="h-6 w-6" aria-hidden="true" />
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      width={64}
      height={64}
      {...photoProps(src, "56px")}
      onError={() => setFailed(true)}
      className="h-14 w-14 shrink-0 rounded-[4px] bg-white object-contain p-0.5"
    />
  );
}

export function MobilePublicHome() {
  const { data: websiteData } = usePublicWebsite();
  const { data: brandingData } = useQuery({
    queryKey: ["public-branding"],
    ...publicLiveOptions,
    queryFn: () =>
      api<{ branding: { phone?: string | null; email?: string | null } | null }>(
        "/public/settings/branding",
      ),
  });
  const sections = websiteData?.sections || {};
  const branding = brandingData?.branding;
  const hero = (sections.homepage || []).find((i) => i.slug === "hero");
  const announcements = (sections.announcement || sections.homepage || []).filter(
    (i) => i.data?.isAnnouncement === true || i.slug === "announcement",
  );
  const featuredServices = (sections.service || []).slice(0, 4);

  return (
    <div className="space-y-6 px-4 py-5">
      <section className="rounded-[10px] border border-[#DEDEDA] bg-[#F5F4F0] p-4">
        <h2 className="text-[22px] font-semibold leading-[1.2] text-[#222222]">
          {hero?.title || "Protecting people. Securing businesses."}
        </h2>
        <p className="mt-2 text-[14px] leading-[1.55] text-[#555555]">
          {hero?.summary || BRAND.tagline}
        </p>
        <div className="mt-4 flex flex-col gap-2.5">
          <Link
            to={hero?.data?.primaryCtaTo || "/request-deployment"}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[6px] bg-[#86242A] px-4 text-[15px] font-semibold text-white hover:bg-[#6D1D22]"
          >
            <span>{hero?.data?.primaryCtaLabel || "Request a Quote"}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            to="/login"
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[6px] border border-[#DEDEDA] bg-white px-4 text-[15px] font-semibold text-[#222222] hover:bg-[#F5F4F0]"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            <span>Portal Sign In</span>
          </Link>
        </div>
      </section>

      {announcements.length > 0 && (
        <section aria-label="Announcements" className="rounded-[8px] border border-[#DEDEDA] bg-white p-3.5">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-[#86242A]">
            Notice
          </p>
          <p className="mt-1 text-[14px] font-semibold text-[#222222]">{announcements[0].title}</p>
          {announcements[0].summary && (
            <p className="mt-0.5 text-[13px] text-[#555555]">{announcements[0].summary}</p>
          )}
        </section>
      )}

      <section aria-label="Quick actions" className="grid grid-cols-2 gap-3">
        {[
          { label: "Services", to: "/services", icon: ShieldCheck },
          { label: "Request Quote", to: "/request-deployment", icon: FileText },
          { label: "Careers", to: "/careers", icon: Briefcase },
          { label: "Support", to: "/contact", icon: LifeBuoy },
        ].map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className="flex min-h-[76px] flex-col justify-between rounded-[8px] border border-[#DEDEDA] bg-white p-3.5 text-[14px] font-semibold text-[#222222] active:bg-[#F5F4F0]"
          >
            <item.icon className="h-5 w-5 text-[#86242A]" aria-hidden="true" />
            <span>{item.label}</span>
          </Link>
        ))}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[18px] font-semibold text-[#222222]">Security Services</h3>
          <Link to="/services" className="text-[13px] font-semibold text-[#86242A]">
            View all
          </Link>
        </div>
        <div className="space-y-2.5">
          {(featuredServices.length > 0
            ? featuredServices
            : [
                { slug: "corporate-office-security", title: "Corporate Office Security", summary: "Front-desk access control & lobby guarding." },
                { slug: "residential-security", title: "Residential Security", summary: "Gate control and perimeter patrols." },
                { slug: "industrial-factory-security", title: "Industrial Security", summary: "Plant gate control and material checks." },
              ]
          ).map((svc: any) => (
            <Link
              key={svc.slug}
              to={`/services/${svc.slug}`}
              className="flex items-center gap-3 rounded-[8px] border border-[#DEDEDA] bg-white p-3 active:bg-[#F5F4F0]"
            >
              <ServiceThumb
                src={svc.data?.imageUrl || PUBLIC_IMAGES.services.corporate}
                alt={svc.title}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold text-[#222222]">{svc.title}</p>
                {svc.summary && <p className="line-clamp-2 text-[13px] text-[#555555]">{svc.summary}</p>}
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-[#666666]" aria-hidden="true" />
            </Link>
          ))}
        </div>
      </section>

      {(branding?.phone || branding?.email) && (
        <section aria-label="Support contact" className="rounded-[8px] border border-[#DEDEDA] bg-[#F5F4F0] p-4">
          <p className="text-[14px] font-semibold text-[#222222]">Need immediate assistance?</p>
          <div className="mt-2.5 flex flex-col gap-2 text-[13px] text-[#555555]">
            {branding.phone && (
              <a
                href={`tel:${branding.phone}`}
                className="inline-flex min-h-[40px] items-center gap-2 font-medium text-[#222222] hover:text-[#86242A]"
              >
                <Phone className="h-4 w-4 text-[#86242A]" aria-hidden="true" />
                <span>{branding.phone}</span>
              </a>
            )}
            {branding.email && (
              <a
                href={`mailto:${branding.email}`}
                className="inline-flex min-h-[40px] items-center gap-2 font-medium text-[#222222] hover:text-[#86242A]"
              >
                <Mail className="h-4 w-4 text-[#86242A]" aria-hidden="true" />
                <span>{branding.email}</span>
              </a>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
