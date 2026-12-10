import { PUBLIC_IMAGES, PublicButton, PublicPageHeader, useDocumentSeo, usePublicWebsite } from "@/components/public/PublicUI";
import { SERVICE_SLUGS } from "@sentricore/shared";
import { ArrowRight, ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";

const SERVICE_IMAGE_MAP: Record<string, string> = {
  "corporate-office-security": PUBLIC_IMAGES.services.corporate,
  "residential-security": PUBLIC_IMAGES.services.residential,
  "housing-society-apartment-security": PUBLIC_IMAGES.services.residential,
  "industrial-factory-security": PUBLIC_IMAGES.services.industrial,
  "warehouse-logistics-security": PUBLIC_IMAGES.services.industrial,
  "hospital-security": PUBLIC_IMAGES.services.healthcare,
  "retail-shopping-mall-security": PUBLIC_IMAGES.services.retail,
  "cctv-monitoring": PUBLIC_IMAGES.services.monitoring,
};

export function AboutPage() {
  const { data: websiteData } = usePublicWebsite();
  const pageItem = (websiteData?.sections?.company_page || []).find((p) => p.slug === "about");
  const leadership = websiteData?.sections?.leadership || [];
  useDocumentSeo(pageItem?.title || "About RajForce", pageItem?.summary || undefined);

  return (
    <>
      <PublicPageHeader
        title={pageItem?.title || "About RajForce"}
        subtitle={
          pageItem?.summary ||
          "RajForce Security Services — disciplined on-site personnel, structured supervision and transparent workforce operations."
        }
        breadcrumbs={[{ label: "Home", to: "/" }, { label: "About Us" }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container grid items-center gap-10 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-6">
            <h2 className="pub-h2 text-[#222222]">
              {pageItem?.data?.heading || "Accountable physical security operations"}
            </h2>
            <p className="mt-4 text-[16px] leading-[1.65] text-[#555555]">
              {pageItem?.data?.body ||
                "We plan and deliver structured security deployments for commercial offices, residential communities, healthcare facilities, educational campuses and industrial sites."}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <PublicButton to="/services" variant="primary">
                Explore Our Services
              </PublicButton>
              <PublicButton to="/contact" variant="secondary">
                Contact Our Team
              </PublicButton>
            </div>
          </div>
          <div className="min-w-0 lg:col-span-6">
            <div className="overflow-hidden rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0]">
              <img
                src={pageItem?.data?.imageUrl || PUBLIC_IMAGES.aboutBriefing.src}
                alt={pageItem?.data?.imageAlt || PUBLIC_IMAGES.aboutBriefing.alt}
                width={1000}
                height={700}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="pub-section border-t border-[#DEDEDA] bg-[#F5F4F0]">
        <div className="pub-container grid gap-6 md:grid-cols-2">
          <div className="rounded-[6px] border border-[#DEDEDA] bg-white p-6 md:p-8">
            <h3 className="pub-h3 text-[#222222]">Our Mission</h3>
            <p className="mt-3 text-[15px] leading-[1.62] text-[#555555]">
              {pageItem?.data?.mission ||
                "Deliver dependable protection and clear operational transparency for every client site, backed by documented compliance and verifiable attendance."}
            </p>
          </div>
          <div className="rounded-[6px] border border-[#DEDEDA] bg-white p-6 md:p-8">
            <h3 className="pub-h3 text-[#222222]">Our Operating Principles</h3>
            <p className="mt-3 text-[15px] leading-[1.62] text-[#555555]">
              {pageItem?.data?.principles ||
                "We avoid exaggerated claims and focus on consistent staffing, timely supervisor check-ins, clear incident escalation and responsive client support."}
            </p>
          </div>
        </div>
      </section>

      {leadership.length > 0 && (
        <section className="pub-section border-t border-[#DEDEDA] bg-white">
          <div className="pub-container">
            <h2 className="pub-h2 text-[#222222]">Leadership</h2>
            <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {leadership.map((leader) => (
                <article key={leader.id} className="rounded-[6px] border border-[#DEDEDA] bg-white p-6">
                  {leader.data?.imageUrl && (
                    <img
                      src={leader.data.imageUrl}
                      alt={leader.data?.imageAlt || leader.title}
                      width={400}
                      height={300}
                      loading="lazy"
                      className="mb-4 h-48 w-full rounded-[4px] object-cover"
                    />
                  )}
                  <h3 className="pub-card-title">{leader.title}</h3>
                  {leader.data?.designation && (
                    <p className="mt-1 text-[14px] font-medium text-[#8B252B]">{leader.data.designation}</p>
                  )}
                  {leader.summary && <p className="mt-2 text-[14px] text-[#555555]">{leader.summary}</p>}
                </article>
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}

export function ServicesIndexPage() {
  const { data: websiteData, isLoading } = usePublicWebsite();
  const cmsServices = websiteData?.sections?.service || [];
  const items =
    cmsServices.length > 0
      ? cmsServices.map((s) => ({
          slug: s.slug,
          title: s.title,
          summary: s.summary,
          imageUrl: s.data?.imageUrl || SERVICE_IMAGE_MAP[s.slug] || PUBLIC_IMAGES.services.corporate,
          imageAlt: s.data?.imageAlt || s.title,
        }))
      : SERVICE_SLUGS.map((slug) => ({
          slug,
          title: slug.replaceAll("-", " "),
          summary: null,
          imageUrl: SERVICE_IMAGE_MAP[slug] || PUBLIC_IMAGES.services.corporate,
          imageAlt: slug.replaceAll("-", " "),
        }));

  return (
    <>
      <PublicPageHeader
        title="Security & Integrated Services"
        subtitle="Dedicated guarding, supervision, front-desk support and site monitoring tailored to your property."
        breadcrumbs={[{ label: "Home", to: "/" }, { label: "Services" }]}
      />
      <section className="pub-section bg-white">
        {isLoading && cmsServices.length === 0 ? (
          <div className="pub-container text-[15px] text-[#555555]">Loading services...</div>
        ) : (
          <div className="pub-container grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((svc) => (
              <Link
                key={svc.slug}
                to={`/services/${svc.slug}`}
                className="group flex min-w-0 flex-col overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-white transition-colors duration-150 hover:border-[#8B252B]"
              >
                <img
                  src={svc.imageUrl}
                  alt={svc.imageAlt}
                  width={800}
                  height={500}
                  loading="lazy"
                  className="h-[190px] w-full object-cover"
                />
                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <h2 className="pub-card-title capitalize group-hover:text-[#8B252B]">{svc.title}</h2>
                    {svc.summary && <p className="mt-2 text-[14px] text-[#555555]">{svc.summary}</p>}
                  </div>
                  <span className="mt-3 inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#8B252B]">
                    View details <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

export function ServiceDetailPage() {
  const { slug = "" } = useParams();
  const [service, setService] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    void api<{ service: any }>(`/public/services/${slug}`)
      .then((d) => setService(d.service))
      .catch(() =>
        api<{ service: any }>(`/cms/services/${slug}`)
          .then((d) => setService(d.service))
          .catch(() => setService(null)),
      )
      .finally(() => setLoading(false));
  }, [slug]);

  useDocumentSeo(service?.title, service?.overview);

  if (loading) {
    return <div className="pub-container py-16 text-[16px] text-[#555555]">Loading service details...</div>;
  }

  if (!service) {
    return (
      <div className="pub-container py-16">
        <h1 className="pub-h2 text-[#222222]">Service details unavailable</h1>
        <p className="mt-2 text-[15px] text-[#555555]">
          This service may be unpublished or unavailable. Please browse our full services directory.
        </p>
        <div className="mt-6 flex gap-3">
          <PublicButton to="/services" variant="secondary">
            All Services
          </PublicButton>
          <PublicButton to="/request-deployment" variant="primary">
            Request a Quote
          </PublicButton>
        </div>
      </div>
    );
  }

  return (
    <>
      <PublicPageHeader
        title={service.title}
        subtitle={service.overview}
        breadcrumbs={[
          { label: "Home", to: "/" },
          { label: "Services", to: "/services" },
          { label: service.title },
        ]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container grid gap-8 lg:grid-cols-12">
          <div className="min-w-0 space-y-8 rounded-[6px] border border-[#DEDEDA] bg-white p-6 md:p-8 lg:col-span-8">
            {service.imageUrl && (
              <img
                src={service.imageUrl}
                alt={service.imageAlt || service.title}
                width={900}
                height={500}
                className="h-[260px] w-full rounded-[4px] object-cover"
              />
            )}
            {service.benefits?.length > 0 && (
              <div>
                <h2 className="pub-h3 text-[#222222]">Scope &amp; Benefits</h2>
                <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] text-[#555555]">
                  {service.benefits.map((b: string) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              </div>
            )}
            {service.responsibilities?.length > 0 && (
              <div>
                <h2 className="pub-h3 text-[#222222]">Personnel Responsibilities</h2>
                <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] text-[#555555]">
                  {service.responsibilities.map((b: string) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              </div>
            )}
            {service.process?.length > 0 && (
              <div>
                <h2 className="pub-h3 text-[#222222]">Deployment Process</h2>
                <ol className="mt-3 list-decimal space-y-2 pl-5 text-[15px] text-[#555555]">
                  {service.process.map((b: string) => (
                    <li key={b}>{b}</li>
                  ))}
                </ol>
              </div>
            )}
            {service.faqs?.length > 0 && (
              <div>
                <h2 className="pub-h3 text-[#222222]">Frequently Asked Questions</h2>
                <div className="mt-3 space-y-2">
                  {service.faqs.map((f: any) => (
                    <details key={f.q} className="rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0] p-4">
                      <summary className="cursor-pointer text-[15px] font-semibold text-[#222222]">{f.q}</summary>
                      <p className="mt-2 text-[14px] text-[#555555]">{f.a}</p>
                    </details>
                  ))}
                </div>
              </div>
            )}
          </div>

          <aside className="min-w-0 lg:col-span-4">
            <div className="rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6">
              <h2 className="pub-card-title">Request this service</h2>
              <p className="mt-2 text-[15px] text-[#555555]">
                Share your site location, shift schedule and staffing requirements for a tailored proposal.
              </p>
              <PublicButton to="/request-deployment" variant="primary" className="mt-5 w-full">
                Request a Quote
              </PublicButton>
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}

export function IndustriesPage() {
  const { slug } = useParams();
  const { data: websiteData } = usePublicWebsite();
  const cmsIndustries = websiteData?.sections?.industry || [];
  const fallbackIndustries = [
    { slug: "corporate-offices", title: "Corporate offices", summary: "Lobby access control, visitor management and after-hours floor security." },
    { slug: "education-campuses", title: "Education campuses", summary: "Gate verification, student drop-off safety and hostel access supervision." },
    { slug: "healthcare", title: "Healthcare", summary: "Calm reception support, emergency bay access control and 24-hour perimeter security." },
    { slug: "industrial-estates", title: "Industrial estates", summary: "Contractor compliance, shift-change gate control and perimeter guarding." },
    { slug: "warehousing", title: "Warehousing", summary: "Vehicle seal verification, dispatch registers and loading bay oversight." },
    { slug: "retail-malls", title: "Retail & malls", summary: "Customer assistance, loss prevention presence and parking patrols." },
    { slug: "residential-societies", title: "Residential societies", summary: "Visitor and delivery checks, gatehouse discipline and night patrols." },
    { slug: "events-venues", title: "Events & venues", summary: "Entry screening, crowd coordination and temporary event supervision." },
  ];
  const industries =
    cmsIndustries.length > 0
      ? cmsIndustries.map((i) => ({ slug: i.slug, title: i.title, summary: i.summary || "", roles: i.data?.roles || [] }))
      : fallbackIndustries.map((i) => ({ ...i, roles: [] }));

  if (slug) {
    const industry = industries.find((i) => i.slug === slug);
    return (
      <>
        <PublicPageHeader
          title={industry?.title || "Industry not found"}
          subtitle={industry ? industry.summary : "Please select an industry from our directory."}
          breadcrumbs={[
            { label: "Home", to: "/" },
            { label: "Industries", to: "/industries" },
            { label: industry?.title || "Not found" },
          ]}
        />
        <section className="pub-section bg-white">
          <div className="pub-container max-w-4xl space-y-6">
            {industry && (
              <div className="rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6 md:p-8">
                <h2 className="pub-h3 text-[#222222]">Security requirements &amp; planning</h2>
                <p className="mt-3 text-[15px] leading-[1.62] text-[#555555]">
                  Staffing levels, entry-exit access protocols, patrol routes and supervisor check-ins are planned
                  according to an on-site assessment and your operating hours.
                </p>
                {Array.isArray(industry.roles) && industry.roles.length > 0 && (
                  <ul className="mt-4 list-disc space-y-1 pl-5 text-[15px] text-[#222222]">
                    {industry.roles.map((r: string) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                )}
                <div className="mt-6 flex flex-wrap gap-3">
                  <PublicButton to={`/request-deployment?industry=${encodeURIComponent(industry.title)}`} variant="primary">
                    Request a Quote
                  </PublicButton>
                  <PublicButton to="/industries" variant="secondary">
                    All industries
                  </PublicButton>
                </div>
              </div>
            )}
            {!industry && (
              <PublicButton to="/industries" variant="secondary">
                All industries
              </PublicButton>
            )}
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <PublicPageHeader
        title="Industries We Serve"
        subtitle="Select an industry context to explore tailored guarding and operational oversight."
        breadcrumbs={[{ label: "Home", to: "/" }, { label: "Industries" }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {industries.map((ind) => (
            <Link
              key={ind.slug}
              to={`/industries/${ind.slug}`}
              className="rounded-[6px] border border-[#DEDEDA] bg-white p-6 transition-colors duration-150 hover:border-[#8B252B]"
            >
              <h2 className="pub-card-title">{ind.title}</h2>
              <p className="mt-2 text-[14px] leading-[1.58] text-[#555555]">{ind.summary}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-[14px] font-semibold text-[#8B252B]">
                Explore <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}

export function SimpleContentPage({
  title,
  subtitle,
  points,
  slug,
}: {
  title: string;
  subtitle: string;
  points: string[];
  slug?: string;
}) {
  const { data: websiteData } = usePublicWebsite();
  const targetSlug = slug || title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const pageItem = (websiteData?.sections?.company_page || []).find((p) => p.slug === targetSlug);
  const displayPoints: string[] =
    Array.isArray(pageItem?.data?.points) && pageItem.data.points.length > 0 ? pageItem.data.points : points;

  return (
    <>
      <PublicPageHeader
        title={pageItem?.title || title}
        subtitle={pageItem?.summary || subtitle}
        breadcrumbs={[{ label: "Home", to: "/" }, { label: pageItem?.title || title }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container grid gap-6 md:grid-cols-2">
          {displayPoints.map((p) => (
            <div key={p} className="rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6">
              <p className="text-[15px] leading-[1.62] text-[#222222]">{p}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

export function CareersPage() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    void api<{ jobs: any[] }>("/public/jobs")
      .then((d) => setJobs(d.jobs || []))
      .catch(() => setJobs([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <>
      <PublicPageHeader
        title="Careers at RajForce"
        subtitle="Explore current security guard, supervisor and operations opportunities."
        breadcrumbs={[{ label: "Home", to: "/" }, { label: "Careers" }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container space-y-6">
          {loading && <p className="text-[15px] text-[#555555]">Loading open positions...</p>}
          {!loading && jobs.length === 0 && (
            <div className="rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-8">
              <h2 className="pub-h3 text-[#222222]">No published openings at this moment</h2>
              <p className="mt-2 text-[15px] text-[#555555]">
                Please check back soon or reach out via our Contact page for upcoming recruitment drives.
              </p>
              <PublicButton to="/contact" variant="secondary" className="mt-5">
                Contact Recruitment
              </PublicButton>
            </div>
          )}

          {jobs.map((job) => (
            <article key={job.id} className="rounded-[6px] border border-[#DEDEDA] bg-white p-6 md:p-8">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="pub-h3 text-[#222222]">{job.title}</h2>
                <span className="text-[14px] font-medium text-[#666666]">
                  {[job.location, job.employment_type, job.vacancies ? `${job.vacancies} vacancies` : null].filter(Boolean).join(" · ")}
                </span>
              </div>
              {job.description && <p className="mt-3 text-[15px] leading-[1.6] text-[#555555]">{job.description}</p>}

              <form
                className="mt-6 grid gap-3 border-t border-[#DEDEDA] pt-5 md:grid-cols-4"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (submittingId) return;
                  setSubmittingId(job.id);
                  setMsg(null);
                  const formEl = e.currentTarget;
                  const fd = new FormData(formEl);
                  try {
                    await api(`/public/jobs/${job.id}/apply`, {
                      method: "POST",
                      json: {
                        applicantName: fd.get("applicantName"),
                        email: fd.get("email"),
                        phone: fd.get("phone"),
                      },
                    });
                    setMsg({ type: "success", text: `Application submitted for ${job.title}.` });
                    formEl.reset();
                  } catch (err: any) {
                    setMsg({ type: "error", text: err?.message || "Unable to submit application." });
                  } finally {
                    setSubmittingId(null);
                  }
                }}
              >
                <Input name="applicantName" placeholder="Full name *" required className="h-12 rounded-[4px] border-[#DEDEDA]" />
                <Input name="email" type="email" placeholder="Email address *" required className="h-12 rounded-[4px] border-[#DEDEDA]" />
                <Input name="phone" placeholder="Mobile number *" required className="h-12 rounded-[4px] border-[#DEDEDA]" />
                <PublicButton type="submit" variant="primary" disabled={submittingId === job.id}>
                  {submittingId === job.id ? "Applying..." : "Apply now"}
                </PublicButton>
              </form>
            </article>
          ))}

          {msg && (
            <p role="status" className={`text-[15px] font-medium ${msg.type === "success" ? "text-[#287A45]" : "text-[#B42318]"}`}>
              {msg.text}
            </p>
          )}
        </div>
      </section>
    </>
  );
}

export function ContactPage() {
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; text: string } | null>(null);

  return (
    <>
      <PublicPageHeader
        title="Contact Us"
        subtitle="Reach RajForce sales, operations or recruitment teams."
        breadcrumbs={[{ label: "Home", to: "/" }, { label: "Contact" }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container grid gap-10 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-5">
            <h2 className="pub-h2 text-[#222222]">How can we help?</h2>
            <p className="mt-3 text-[16px] leading-[1.62] text-[#555555]">
              Submit your inquiry and our authorized team will respond with next steps. Existing clients and employees
              can also sign in to their portals for account-specific requests.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <PublicButton to="/request-deployment" variant="secondary">
                Request a Quote
              </PublicButton>
              <PublicButton to="/login" variant="ghost">
                Portal Login →
              </PublicButton>
            </div>
          </div>

          <div className="min-w-0 lg:col-span-7">
            <form
              className="space-y-4 rounded-[6px] border border-[#DEDEDA] bg-[#F5F4F0] p-6 md:p-8"
              onSubmit={async (e) => {
                e.preventDefault();
                if (submitting) return;
                setSubmitting(true);
                setStatus(null);
                const formEl = e.currentTarget;
                const fd = new FormData(formEl);
                try {
                  await api("/leads", {
                    method: "POST",
                    json: {
                      name: fd.get("name"),
                      email: fd.get("email"),
                      phone: fd.get("phone"),
                      organization: fd.get("organization"),
                      message: fd.get("message"),
                      source: "contact",
                    },
                  });
                  setStatus({ type: "success", text: "Thank you — your message was received." });
                  formEl.reset();
                } catch (err: any) {
                  setStatus({ type: "error", text: err?.message || "Unable to send message right now." });
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="contact-name" className="mb-1.5 block text-[14px] font-medium text-[#222222]">Name *</label>
                  <Input id="contact-name" name="name" placeholder="Full name" required className="h-12 rounded-[4px] border-[#DEDEDA] bg-white" />
                </div>
                <div>
                  <label htmlFor="contact-email" className="mb-1.5 block text-[14px] font-medium text-[#222222]">Email *</label>
                  <Input id="contact-email" name="email" type="email" placeholder="Work email" required className="h-12 rounded-[4px] border-[#DEDEDA] bg-white" />
                </div>
                <div>
                  <label htmlFor="contact-phone" className="mb-1.5 block text-[14px] font-medium text-[#222222]">Phone *</label>
                  <Input id="contact-phone" name="phone" placeholder="Mobile number" required className="h-12 rounded-[4px] border-[#DEDEDA] bg-white" />
                </div>
                <div>
                  <label htmlFor="contact-org" className="mb-1.5 block text-[14px] font-medium text-[#222222]">Organization</label>
                  <Input id="contact-org" name="organization" placeholder="Company or organization" className="h-12 rounded-[4px] border-[#DEDEDA] bg-white" />
                </div>
              </div>
              <div>
                <label htmlFor="contact-message" className="mb-1.5 block text-[14px] font-medium text-[#222222]">Message *</label>
                <Textarea id="contact-message" name="message" rows={4} placeholder="How can we help?" required className="rounded-[4px] border-[#DEDEDA] bg-white" />
              </div>
              <PublicButton type="submit" variant="primary" disabled={submitting}>
                {submitting ? "Sending..." : "Send message"}
              </PublicButton>
              {status && (
                <p role="status" className={`text-[14px] font-medium ${status.type === "success" ? "text-[#287A45]" : "text-[#B42318]"}`}>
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

export function BlogPage() {
  const [posts, setPosts] = useState<any[]>([]);
  useEffect(() => {
    void api<{ posts?: any[] }>("/public/posts")
      .then((d) => setPosts(d.posts || []))
      .catch(() => setPosts([]));
  }, []);

  return (
    <>
      <PublicPageHeader
        title="Security Insights"
        subtitle="Operational guidance, compliance updates and workforce briefings."
        breadcrumbs={[{ label: "Home", to: "/" }, { label: "Security Insights" }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container">
          {posts.length > 0 ? (
            <div className="grid gap-6 md:grid-cols-2">
              {posts.map((p) => (
                <article key={p.slug} className="rounded-[6px] border border-[#DEDEDA] bg-white p-6">
                  <h2 className="pub-h3 text-[#222222]">{p.title}</h2>
                  {p.excerpt && <p className="mt-2 text-[15px] text-[#555555]">{p.excerpt}</p>}
                  <Link className="mt-4 inline-flex items-center gap-1 text-[14px] font-semibold text-[#8B252B] hover:underline" to={`/blog/${p.slug}`}>
                    Read article <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </article>
              ))}
            </div>
          ) : (
            <p className="text-[15px] text-[#555555]">No published articles available yet.</p>
          )}
        </div>
      </section>
    </>
  );
}

export function BlogPostPage() {
  const { slug } = useParams();
  const [post, setPost] = useState<any>(null);
  useEffect(() => {
    if (!slug) return;
    void api<{ post: any }>(`/public/posts/${slug}`)
      .then((d) => setPost(d.post))
      .catch(() => setPost(null));
  }, [slug]);

  return (
    <>
      <PublicPageHeader
        title={post?.title || slug?.replaceAll("-", " ") || "Article"}
        subtitle={post?.excerpt || ""}
        breadcrumbs={[
          { label: "Home", to: "/" },
          { label: "Insights", to: "/blog" },
          { label: post?.title || "Article" },
        ]}
      />
      {post?.body && (
        <section className="pub-section bg-white">
          <div className="pub-container max-w-3xl">
            <p className="whitespace-pre-wrap text-[16px] leading-[1.7] text-[#555555]">{post.body}</p>
          </div>
        </section>
      )}
    </>
  );
}

export function LegalPage({ kind }: { kind: "privacy" | "terms" }) {
  const title = kind === "privacy" ? "Privacy Policy" : "Terms & Conditions";
  const [pageData, setPageData] = useState<any>(null);
  useEffect(() => {
    void api<{ page: any }>(`/public/pages/${kind}`)
      .then((d) => setPageData(d.page))
      .catch(() => setPageData(null));
  }, [kind]);

  return (
    <>
      <PublicPageHeader
        title={pageData?.title || title}
        subtitle={pageData?.summary || "Policies governing use of the RajForce platform and services."}
        breadcrumbs={[{ label: "Home", to: "/" }, { label: title }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container max-w-3xl space-y-4 text-[16px] leading-[1.65] text-[#555555]">
          {pageData?.body ? (
            <p className="whitespace-pre-wrap">{pageData.body}</p>
          ) : (
            <p>
              This policy document is pending authorized legal review and publication in Website CMS.
            </p>
          )}
        </div>
      </section>
    </>
  );
}

export function FaqPage() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const { data: websiteData } = usePublicWebsite();
  const cmsFaqs = (websiteData?.sections?.faq || []).map((f) => [f.title, f.summary || f.data?.body || ""] as const);
  const items =
    cmsFaqs.length > 0
      ? cmsFaqs
      : [
          [
            "Do you guarantee emergency response?",
            "Emergency alerts notify designated staff and supervisors immediately. Public emergency services are not auto-contacted unless explicitly integrated.",
          ],
          [
            "Can clients see salary details?",
            "No. Client portals expose non-sensitive operational workforce and attendance information only.",
          ],
          [
            "Is offline attendance accepted immediately?",
            "Offline queues sync when connectivity returns and remain unverified until server validation succeeds.",
          ],
        ];

  return (
    <>
      <PublicPageHeader
        title="Frequently Asked Questions"
        subtitle="Operational and commercial answers for prospective clients and applicants."
        breadcrumbs={[{ label: "Home", to: "/" }, { label: "FAQ" }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container max-w-3xl">
          <div className="divide-y divide-[#DEDEDA] border-y border-[#DEDEDA]">
            {items.map(([q, a], idx) => {
              const isOpen = openIdx === idx;
              return (
                <div key={q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenIdx(isOpen ? null : idx)}
                    className="flex min-h-[56px] w-full items-center justify-between gap-4 py-4 text-left text-[16px] font-semibold text-[#222222] hover:text-[#8B252B]"
                  >
                    <span>{q}</span>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-[#666666] transition-transform ${
                        isOpen ? "rotate-180 text-[#8B252B]" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && <p className="pb-5 text-[15px] leading-[1.6] text-[#555555]">{a}</p>}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}
