import { PublicPhoto } from "@/components/ui/ResponsiveImage";
import { photoProps, photoSizes } from "@sentricore/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePublicLiveQuery } from "@/lib/public-live-query";
import { PUBLIC_IMAGES, PublicButton, PublicPageHeader, usePublicBranding, usePublicWebsite } from "@/components/public/PublicUI";
import { useSeoMeta } from "@/components/seo/SeoHead";
import { PUBLIC_INDUSTRY_CATALOG, recommendedServiceTitle, findIndustryProfile } from "@/data/publicIndustryCatalog";
import {
  CAREERS_EXPECTATIONS,
  CAREERS_FAQS,
  COMPLIANCE_SECTIONS,
  type ContentSectionBlock,
  FAQ_CATEGORIES,
  type LegalSection,
  PRIVACY_POLICY_META,
  PRIVACY_POLICY_SECTIONS,
  TECHNOLOGY_SECTIONS,
  TERMS_META,
  TERMS_SECTIONS,
  TRAINING_RECRUITMENT_SECTIONS,
  WHY_CHOOSE_US_SECTIONS,
} from "@/data/publicCompanyPages";
import { PUBLIC_INSIGHTS_CATALOG, findInsightArticle } from "@/data/publicInsightsCatalog";
import { getServiceContentProfile } from "@/data/publicServiceCatalog";
import {
  calculateReadingStats,
  extractTocHeadings,
  resolveBlogImageUrl,
  stripMarkdownForExcerpt,
} from "@/lib/blog-utils";
import { getCanonicalSiteOrigin } from "@/lib/seo";
import {
  buildArticleSchema,
  buildBreadcrumbListSchema,
  buildFaqPageSchema,
  buildOrganizationSchema,
  buildServiceSchema,
} from "@/lib/structured-data";
import { SERVICE_SLUGS } from "@sentricore/shared";
import { ArrowLeft, ArrowRight, Calendar, Check, CheckCircle2, ChevronDown, Clock, Search, Share2 } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api, getFriendlyErrorMessage, getToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { resolvePortalDestination } from "@/pages/auth/LoginPage";
import { ResponsiveImage } from "@/components/ui/ResponsiveImage";
import {
  ArticleSkeleton,
  CardSkeleton,
  ListSkeleton,
  PageSkeleton,
  TextSkeleton,
  UpdatingIndicator,
} from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";

export function ContactPage() {
  const { user, loading: authLoading } = useAuth();
  const { data: brandingData } = usePublicBranding();
  const branding = brandingData?.branding;
  const sessionResolving = authLoading && Boolean(getToken());
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const origin = getCanonicalSiteOrigin();
  const city = branding?.city?.trim();
  const hasNapDetails = Boolean(
    branding?.address ||
      branding?.phone ||
      branding?.email ||
      branding?.workingHours ||
      (branding?.serviceAreas && branding.serviceAreas.length > 0),
  );

  useSeoMeta({
    title: city
      ? `Contact RajCommando Security Services in ${city}`
      : "Contact Us | RajCommando Security Services",
    description: `Contact RajCommando Security Services${city ? ` in ${city}` : ""} for trained security guards, site assessments, commercial and residential guarding proposals, or recruitment inquiries.`,
    path: "/contact",
    imageUrl: PUBLIC_IMAGES.clientMeeting.src,
    imageAlt: PUBLIC_IMAGES.clientMeeting.alt,
    structuredData: [
      buildOrganizationSchema(branding, origin),
      buildBreadcrumbListSchema([{ name: "Home", path: "/" }, { name: "Contact" }], origin),
    ],
  });

  return (
    <>
      <PublicPageHeader
        title="Contact Us"
        subtitle="Reach RajCommando sales, operations or recruitment teams."
        breadcrumbs={[{ label: "Home", to: "/" }, { label: "Contact" }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container grid gap-10 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-5">
            <h2 className="pub-h2 text-[#171717]">How can we help?</h2>
            <p className="mt-2 text-[15px] leading-[1.6] text-[#404040]">
              Submit your inquiry for security deployment proposals, site assessments, existing client support or
              recruitment coordination. Share your site city, preferred shift coverage and contact number.
            </p>
            {hasNapDetails && (
              <address className="mt-4 not-italic rounded-[6px] border border-[#DEDEDA] bg-white p-4 space-y-1.5 text-[14px] text-[#404040]">
                <p className="text-[13px] font-semibold uppercase tracking-wide text-[#86242A]">
                  {branding?.legalName || branding?.name || "RajCommando Security Services"}
                </p>
                {branding?.address && <p>{branding.address}</p>}
                {branding?.phone && (
                  <p>
                    Phone:{" "}
                    <a href={`tel:${branding.phone}`} className="font-medium text-[#171717] hover:text-[#86242A]">
                      {branding.phone}
                    </a>
                  </p>
                )}
                {branding?.email && (
                  <p>
                    Email:{" "}
                    <a href={`mailto:${branding.email}`} className="font-medium text-[#171717] hover:text-[#86242A]">
                      {branding.email}
                    </a>
                  </p>
                )}
                {branding?.workingHours && <p>Hours: {branding.workingHours}</p>}
                {branding?.serviceAreas && branding.serviceAreas.length > 0 && (
                  <p>Service Areas: {branding.serviceAreas.join(", ")}</p>
                )}
                {branding?.mapUrl && (
                  <p>
                    <a
                      href={branding.mapUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[#86242A] hover:underline"
                    >
                      View Location Map →
                    </a>
                  </p>
                )}
              </address>
            )}
            <div className="mt-4 rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-4">
              <p className="text-[12px] font-semibold uppercase tracking-wide text-[#86242A]">
                Before You Contact Us
              </p>
              <ul className="mt-2 space-y-1 text-[14px] text-[#404040]">
                <li>• Property type (office, society, warehouse, factory, hospital or campus)</li>
                <li>• Site city, locality and number of entry gates or posts</li>
                <li>• Preferred shift timings (daytime, night or 24x7 rotational coverage)</li>
              </ul>
            </div>
            <div className="mt-4 overflow-hidden rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0]">
              <PublicPhoto
                src={PUBLIC_IMAGES.clientMeeting.src}
                alt={PUBLIC_IMAGES.clientMeeting.alt}
                width={800}
                height={550}
                {...photoProps(PUBLIC_IMAGES.clientMeeting.src, photoSizes.panel)}
                loading="lazy"
                className="aspect-[16/9] w-full object-cover object-top"
              />
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              <PublicButton to="/request-deployment" variant="secondary">
                Request a Quote
              </PublicButton>
              {!sessionResolving && (
                <PublicButton to={user ? resolvePortalDestination(user) : "/login"} variant="ghost">
                  {user ? "My Portal →" : "Portal Login →"}
                </PublicButton>
              )}
            </div>
          </div>

          <div className="min-w-0 lg:col-span-7">
            <form
              className="space-y-4 rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-5 md:p-6"
              onSubmit={async (e) => {
                e.preventDefault();
                if (submitting) return;
                const formEl = e.currentTarget;
                const fd = new FormData(formEl);
                const name = String(fd.get("name") || "").trim();
                const email = String(fd.get("email") || "").trim();
                const phone = String(fd.get("phone") || "").trim();
                const organization = String(fd.get("organization") || "").trim();
                const enquiryType = String(fd.get("enquiryType") || "General Enquiry").trim();
                const siteLocation = String(fd.get("siteLocation") || "").trim();
                const rawMessage = String(fd.get("message") || "").trim();

                if (name.length < 2) {
                  setStatus({ type: "error", text: "Please enter your full name (at least 2 characters)." });
                  toast.warning("Check your details", "Please enter your full name (at least 2 characters).");
                  return;
                }
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                  setStatus({ type: "error", text: "Please enter a valid email address." });
                  toast.warning("Check your details", "Please enter a valid email address.");
                  return;
                }
                if (phone.length < 8) {
                  setStatus({ type: "error", text: "Please enter a valid phone number (at least 8 digits)." });
                  toast.warning("Check your details", "Please enter a valid phone number (at least 8 digits).");
                  return;
                }
                if (rawMessage.length < 10) {
                  setStatus({ type: "error", text: "Please enter your message or requirements (at least 10 characters)." });
                  toast.warning("Check your details", "Please enter your message or requirements (at least 10 characters).");
                  return;
                }

                const metaLine = [
                  enquiryType ? `Enquiry Type: ${enquiryType}` : null,
                  siteLocation ? `Site Location: ${siteLocation}` : null,
                ]
                  .filter(Boolean)
                  .join(" | ");
                const message = metaLine ? `[${metaLine}]\n${rawMessage}` : rawMessage;

                setSubmitting(true);
                setStatus(null);
                try {
                  await api("/leads", {
                    method: "POST",
                    json: {
                      name,
                      email,
                      phone,
                      ...(organization.length >= 2 ? { organization } : {}),
                      message,
                      source: "contact",
                    },
                  });
                  setStatus(null);
                  toast.success(
                    "Enquiry sent",
                    "Thank you for contacting RajCommando Security Services. Our team will review your requirements and contact you.",
                  );
                  formEl.reset();
                } catch (err: any) {
                  const message = err?.message || "Unable to send message right now. Your entered details have been preserved.";
                  setStatus({ type: "error", text: message });
                  toast.error("Unable to send enquiry", message);
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <Input id="contact-name" name="name" label="Full name" placeholder="Your full name" required minLength={2} className="h-11 rounded-[4px] border-[#DEDEDA] bg-white" />
                <Input id="contact-email" name="email" type="email" label="Work email" placeholder="name@company.com" required className="h-11 rounded-[4px] border-[#DEDEDA] bg-white" />
                <Input id="contact-phone" name="phone" label="Phone number" placeholder="+91 98XXXXXXXX" required minLength={8} className="h-11 rounded-[4px] border-[#DEDEDA] bg-white" />
                <Input id="contact-org" name="organization" label="Organization" placeholder="Company or society name" className="h-11 rounded-[4px] border-[#DEDEDA] bg-white" />
                <NativeSelect
                  id="contact-type"
                  name="enquiryType"
                  label="Enquiry type"
                  defaultValue="General Enquiry"
                  className="h-11 rounded-[4px] border-[#DEDEDA] bg-white"
                >
                  <option value="General Enquiry">General Enquiry</option>
                  <option value="Corporate Office Security">Corporate Office Security</option>
                  <option value="Residential & Society Security">Residential &amp; Society Security</option>
                  <option value="Industrial & Factory Security">Industrial &amp; Factory Security</option>
                  <option value="Warehouse & Logistics Security">Warehouse &amp; Logistics Security</option>
                  <option value="Healthcare & Hospital Security">Healthcare &amp; Hospital Security</option>
                  <option value="CCTV & Site Monitoring">CCTV &amp; Site Monitoring</option>
                  <option value="Careers / Recruitment">Careers / Recruitment</option>
                </NativeSelect>
                <Input id="contact-location" name="siteLocation" label="Site city / location" placeholder="Enter your city and locality" className="h-11 rounded-[4px] border-[#DEDEDA] bg-white" />
              </div>
              <Textarea id="contact-message" name="message" label="Message" rows={4} placeholder="Share your security requirements, shift timings or questions" required minLength={10} className="rounded-[4px] border-[#DEDEDA] bg-white" />
              <PublicButton
                type="submit"
                variant="primary"
                isLoading={submitting}
                loadingText="Sending message..."
                className="w-full sm:w-auto"
              >
                Send message
              </PublicButton>
              <p className="text-[12px] leading-[1.55] text-[#595959]">
                Information submitted here is used only to respond to your enquiry or recruitment request in line with
                our{" "}
                <Link to="/privacy" className="font-medium text-[#86242A] hover:underline">
                  Privacy Policy
                </Link>{" "}
                and{" "}
                <Link to="/terms" className="font-medium text-[#86242A] hover:underline">
                  Terms &amp; Conditions
                </Link>
                .
              </p>
              {status?.type === "error" && (
                <p role="alert" className="text-[14px] font-medium text-[#B42318]">
                  {status.text}
                </p>
              )}
            </form>
          </div>
        </div>
      </section>
    </>
  );
}
