import { useQuery } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useSeoMeta } from "@/components/seo/SeoHead";
import { ButtonLoader } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { publicLiveOptions } from "@/lib/public-live-query";
import type { PublicBranding } from "@/lib/seo";
import { cn } from "@/lib/utils";

export type PublicCmsItem = {
  id: string;
  sectionType: string;
  slug: string;
  title: string;
  summary: string | null;
  isDemo: boolean;
  displayOrder: number;
  publishedAt?: string | null;
  data: Record<string, any>;
};

export function usePublicWebsite() {
  return useQuery({
    queryKey: ["public-website"],
    queryFn: () =>
      api<{ sections: Record<string, PublicCmsItem[]>; managedSections?: string[] }>("/public/website"),
    ...publicLiveOptions,
    retry: 1,
  });
}

export function usePublicBranding() {
  return useQuery({
    queryKey: ["public-branding"],
    ...publicLiveOptions,
    queryFn: () => api<{ branding: PublicBranding | null }>("/public/settings/branding"),
    retry: 1,
  });
}

export function useDocumentSeo(title?: string, description?: string) {
  useSeoMeta({ title, description });
}

export const PUBLIC_IMAGES = {
  heroSecurity: {
    src: "/images/rajcommando/01-hero-security-team.webp",
    alt: "RajCommando uniformed Indian security team stationed at a corporate office entrance",
  },
  professionalGuard: {
    src: "/images/rajcommando/02-professional-security-guard.webp",
    alt: "Uniformed Indian private security guard standing alert on duty",
  },
  training: {
    src: "/images/rajcommando/03-security-guard-training.webp",
    alt: "Security personnel attending classroom safety and protocol training",
  },
  morningParade: {
    src: "/images/rajcommando/04-morning-parade.webp",
    alt: "Disciplined morning parade and inspection of uniformed security personnel",
  },
  aboutBriefing: {
    src: "/images/rajcommando/05-supervisor-team-briefing.webp",
    alt: "Field supervisor conducting a daily shift briefing with uniformed security guards",
  },
  managementMeeting: {
    src: "/images/rajcommando/06-security-management-meeting.webp",
    alt: "Security operations and management team reviewing site deployment plans",
  },
  clientMeeting: {
    src: "/images/rajcommando/07-client-meeting.webp",
    alt: "RajCommando operations representative consulting with a corporate client",
  },
  services: {
    corporate: "/images/rajcommando/09-corporate-security.webp",
    residential: "/images/rajcommando/11-residential-security.webp",
    industrial: "/images/rajcommando/10-industrial-security.webp",
    warehouse: "/images/rajcommando/12-warehouse-security.webp",
    healthcare: "/images/rajcommando/02-professional-security-guard.webp",
    retail: "/images/rajcommando/02-professional-security-guard.webp",
    monitoring: "/images/rajcommando/08-cctv-monitoring.webp",
  },
} as const;

export function PublicButton({
  to,
  children,
  variant = "primary",
  className,
  type = "button",
  disabled,
  isLoading = false,
  loadingText,
  onClick,
}: {
  to?: string;
  children: ReactNode;
  variant?: "primary" | "secondary" | "ghost";
  className?: string;
  type?: "button" | "submit" | "reset";
  disabled?: boolean;
  isLoading?: boolean;
  loadingText?: string;
  onClick?: () => void;
}) {
  const blocked = Boolean(disabled || isLoading);
  const base =
    "inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[4px] px-5 py-2.5 text-[15px] font-semibold leading-[1.4] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2";
  const variants = {
    primary:
      "bg-[#86242A] text-white hover:bg-[#6D1D22] disabled:cursor-not-allowed disabled:opacity-50",
    secondary:
      "border border-[#DEDEDA] bg-white text-[#222222] hover:bg-[#F5F4F0] disabled:cursor-not-allowed disabled:opacity-50",
    ghost:
      "text-[#86242A] hover:bg-[#F5F4F0] px-3 disabled:cursor-not-allowed disabled:opacity-50",
  };
  const cls = cn(base, variants[variant], className);

  if (to) {
    return (
      <Link to={to} className={cls}>
        {children}
      </Link>
    );
  }
  return (
    <button
      type={type}
      disabled={blocked}
      aria-busy={isLoading || undefined}
      onClick={(e) => {
        if (blocked) {
          e.preventDefault();
          return;
        }
        onClick?.();
      }}
      className={cls}
    >
      {isLoading ? <ButtonLoader label={loadingText || "Submitting..."} /> : children}
    </button>
  );
}

export function PublicPageHeader({
  title,
  subtitle,
  breadcrumbs,
}: {
  title: string;
  subtitle: string;
  breadcrumbs?: Array<{ label: string; to?: string }>;
}) {
  return (
    <section className="border-b border-[#DEDEDA] bg-[#F5F4F0] py-5 md:py-7">
      <div className="pub-container">
        {breadcrumbs && breadcrumbs.length > 0 && (
          <nav aria-label="Breadcrumb" className="mb-2 flex flex-wrap items-center gap-2 text-[14px] font-medium text-[#595959]">
            {breadcrumbs.map((b, idx) => (
              <span key={b.label} className="inline-flex items-center gap-2">
                {idx > 0 && <span aria-hidden="true">/</span>}
                {b.to ? (
                  <Link to={b.to} className="hover:text-[#86242A]">
                    {b.label}
                  </Link>
                ) : (
                  <span className="text-[#171717]">{b.label}</span>
                )}
              </span>
            ))}
          </nav>
        )}
        <h1 className="pub-h1 max-w-3xl text-[#171717]">{title}</h1>
        {subtitle && (
          <p className="mt-2.5 max-w-[68ch] text-[16px] leading-[1.65] text-[#404040] sm:text-[17px]">
            {subtitle}
          </p>
        )}
      </div>
    </section>
  );
}
