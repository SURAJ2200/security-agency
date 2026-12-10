import { SERVICE_SLUGS } from "@sentricore/shared";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";

function PageHero({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <section className="bg-navy px-4 py-16 text-cloud">
      <div className="mx-auto max-w-7xl">
        <h1 className="text-4xl font-bold">{title}</h1>
        <p className="mt-3 max-w-3xl text-cloud/75">{subtitle}</p>
      </div>
    </section>
  );
}

export function AboutPage() {
  return (
    <>
      <PageHero title="About Us" subtitle="SentriCore Security & Integrated Services — professional security operations with modern workforce technology." />
      <section className="mx-auto max-w-7xl space-y-6 px-4 py-14">
        <p className="text-slategray">We design secure, auditable deployments for enterprises, institutions and communities with portals for clients, field teams and administrators.</p>
        <Card>
          <h2 className="text-xl font-semibold">Mission</h2>
          <p className="mt-2 text-sm text-slategray">Deliver trustworthy protection with operational transparency — without inventing unverified awards or client logos.</p>
        </Card>
      </section>
    </>
  );
}

export function ServicesIndexPage() {
  return (
    <>
      <PageHero title="Our Services" subtitle="Dedicated service lines for residential, institutional, industrial and commercial security needs." />
      <section className="mx-auto grid max-w-7xl gap-4 px-4 py-14 sm:grid-cols-2 lg:grid-cols-3">
        {SERVICE_SLUGS.map((slug) => (
          <Link key={slug} to={`/services/${slug}`} className="rounded-2xl border border-navy/10 bg-white p-5 hover:border-royal/40">
            <h3 className="font-semibold capitalize">{slug.replaceAll("-", " ")}</h3>
          </Link>
        ))}
      </section>
    </>
  );
}

export function ServiceDetailPage() {
  const { slug = "" } = useParams();
  const [service, setService] = useState<any>(null);
  useEffect(() => {
    void api<{ service: any }>(`/cms/services/${slug}`).then((d) => setService(d.service)).catch(() => setService(null));
  }, [slug]);
  if (!service) return <div className="p-10">Loading service...</div>;
  return (
    <>
      <PageHero title={service.title} subtitle={service.overview} />
      <section className="mx-auto grid max-w-7xl gap-6 px-4 py-14 lg:grid-cols-3">
        <Card className="lg:col-span-2 space-y-6">
          <div>
            <h2 className="text-xl font-semibold">Benefits</h2>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slategray">{service.benefits?.map((b: string) => <li key={b}>{b}</li>)}</ul>
          </div>
          <div>
            <h2 className="text-xl font-semibold">Responsibilities</h2>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slategray">{service.responsibilities?.map((b: string) => <li key={b}>{b}</li>)}</ul>
          </div>
          <div>
            <h2 className="text-xl font-semibold">Deployment process</h2>
            <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-slategray">{service.process?.map((b: string) => <li key={b}>{b}</li>)}</ol>
          </div>
          <div>
            <h2 className="text-xl font-semibold">FAQs</h2>
            {service.faqs?.map((f: any) => (
              <details key={f.q} className="mt-2 rounded-lg border border-navy/10 p-3">
                <summary className="font-medium">{f.q}</summary>
                <p className="mt-2 text-sm text-slategray">{f.a}</p>
              </details>
            ))}
          </div>
        </Card>
        <Card>
          <h3 className="font-semibold">Need this service?</h3>
          <p className="mt-2 text-sm text-slategray">Submit a deployment request for a tailored quotation.</p>
          <Button asChild className="mt-4 w-full"><Link to="/request-deployment">Request quotation</Link></Button>
        </Card>
      </section>
    </>
  );
}

export function IndustriesPage() {
  const { slug } = useParams();
  const industries = ["Corporate offices", "Education campuses", "Healthcare", "Industrial estates", "Warehousing", "Retail & malls", "Residential societies", "Events & venues"];
  const industrySlug = (name: string) =>
    name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, "");

  if (slug) {
    const industry = industries.find(i => industrySlug(i) === slug);

    return (
      <>
        <PageHero title={industry || "Industry not found"}
          subtitle={industry ? "Security solutions tailored to your site." : ""} />
        <section className="mx-auto max-w-4xl space-y-4 px-4 py-14">
          {industry && (
            <Card>
              <h3 className="font-semibold">Security requirements</h3>
              <p className="mt-2 text-sm text-slategray">
                Staffing, access control, patrols and reporting are planned
                according to site survey and operational requirements.
              </p>
              <Link className="mt-4 inline-block text-royal"
                to="/request-deployment">Request security services</Link>
            </Card>
          )}
          <Link className="text-royal" to="/industries">All industries</Link>
        </section>
      </>
    );
  }

  return (
    <>
      <PageHero title="Industries We Serve" subtitle="Select an industry context to explore relevant security postures." />
      <section className="mx-auto grid max-w-7xl gap-4 px-4 py-14 sm:grid-cols-2 lg:grid-cols-4">
        {industries.map((i) => <Card key={i} className="hover:border-royal/30"><h3 className="font-semibold"><Link to={`/industries/${industrySlug(i)}`}>{i}</Link></h3><p className="mt-2 text-sm text-slategray">Tailored SOPs, staffing mixes and reporting.</p></Card>)}
      </section>
    </>
  );
}

export function SimpleContentPage({ title, subtitle, points }: { title: string; subtitle: string; points: string[] }) {
  return (
    <>
      <PageHero title={title} subtitle={subtitle} />
      <section className="mx-auto max-w-7xl px-4 py-14">
        <div className="grid gap-4 md:grid-cols-2">
          {points.map((p) => <Card key={p}><p className="text-sm text-slategray">{p}</p></Card>)}
        </div>
      </section>
    </>
  );
}

export function CareersPage() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    void api<{ jobs: any[] }>("/public/jobs").then((d) => setJobs(d.jobs));
  }, []);
  return (
    <>
      <PageHero title="Careers" subtitle="Explore current opportunities with SentriCore." />
      <section className="mx-auto max-w-7xl space-y-4 px-4 py-14">
        {jobs.map((job) => (
          <Card key={job.id}>
            <h3 className="font-semibold">{job.title}</h3>
            <p className="text-sm text-slategray">{job.location}</p>
            <p className="mt-2 text-sm">{job.description}</p>
            <form
              className="mt-4 grid gap-2 md:grid-cols-4"
              onSubmit={async (e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                await api(`/public/jobs/${job.id}/apply`, {
                  method: "POST",
                  json: {
                    applicantName: fd.get("applicantName"),
                    email: fd.get("email"),
                    phone: fd.get("phone"),
                  },
                });
                setMsg("Application submitted.");
                e.currentTarget.reset();
              }}
            >
              <Input name="applicantName" placeholder="Name" required />
              <Input name="email" type="email" placeholder="Email" required />
              <Input name="phone" placeholder="Phone" required />
              <Button type="submit">Apply</Button>
            </form>
          </Card>
        ))}
        {msg && <p className="text-sm text-emerald-700">{msg}</p>}
      </section>
    </>
  );
}

export function ContactPage() {
  const [status, setStatus] = useState("");
  return (
    <>
      <PageHero title="Contact Us" subtitle="Reach SentriCore sales and operations." />
      <section className="mx-auto max-w-3xl px-4 py-14">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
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
            setStatus("Thanks — your message was received.");
            e.currentTarget.reset();
          }}
        >
          <Input name="name" placeholder="Name" required />
          <Input name="email" type="email" placeholder="Email" required />
          <Input name="phone" placeholder="Phone" required />
          <Input name="organization" placeholder="Organization" />
          <Textarea name="message" placeholder="How can we help?" required />
          <Button type="submit">Send message</Button>
        </form>
        {status && <p className="mt-3 text-sm text-emerald-700">{status}</p>}
      </section>
    </>
  );
}

export function BlogPage() {
  const [posts, setPosts] = useState<any[]>([]);
  useEffect(() => {
    void api<{ posts?: any[] }>("/cms/posts")
      .then((d) => setPosts(d.posts || []))
      .catch(() => setPosts([]));
  }, []);

  return (
    <>
      <PageHero title="Blog & Security Insights" subtitle="Security operations, compliance and workforce insights." />
      {posts.length > 0 && (
        <section className="mx-auto grid max-w-7xl gap-4 px-4 py-14 md:grid-cols-2">
          {posts.map((p) => (
            <Card key={p.slug}>
              <h3 className="text-xl font-semibold">{p.title}</h3>
              {p.excerpt && <p className="mt-2 text-sm text-slategray">{p.excerpt}</p>}
              <Link className="mt-4 inline-block text-sm font-semibold text-royal" to={`/blog/${p.slug}`}>Read</Link>
            </Card>
          ))}
        </section>
      )}
    </>
  );
}

export function BlogPostPage() {
  const { slug } = useParams();
  const [post, setPost] = useState<any>(null);
  useEffect(() => {
    if (!slug) return;
    void api<{ post: any }>(`/cms/posts/${slug}`)
      .then((d) => setPost(d.post))
      .catch(() => setPost(null));
  }, [slug]);

  return (
    <>
      <PageHero title={post?.title || slug?.replaceAll("-", " ") || "Article"} subtitle={post?.excerpt || ""} />
      {post?.body && (
        <section className="mx-auto max-w-3xl px-4 py-14 prose">
          <p className="text-slategray whitespace-pre-wrap">{post.body}</p>
        </section>
      )}
    </>
  );
}

export function LegalPage({ kind }: { kind: "privacy" | "terms" }) {
  return (
    <>
      <PageHero
        title={kind === "privacy" ? "Privacy Policy" : "Terms & Conditions"}
        subtitle="Policies governing use of the SentriCore platform and services."
      />
      <section className="mx-auto max-w-3xl space-y-4 px-4 py-14 text-sm text-slategray">
        <p>SentriCore processes account, operational and attendance data for legitimate workforce management purposes.</p>
        <p>Sensitive identity documents are stored only when necessary and access is role-restricted. Location data is limited to authorized attendance/on-duty operations.</p>
      </section>
    </>
  );
}

export function FaqPage() {
  return (
    <>
      <PageHero title="Frequently Asked Questions" subtitle="Operational and commercial FAQs." />
      <section className="mx-auto max-w-3xl space-y-3 px-4 py-14">
        {[
          ["Do you guarantee emergency response?", "Emergency alerts notify designated staff. Public emergency services are not auto-contacted unless integrated."],
          ["Can clients see salary details?", "No. Client portals expose non-sensitive operational workforce information only."],
          ["Is offline attendance accepted immediately?", "Offline queues sync later and remain unverified until server validation succeeds."],
        ].map(([q, a]) => (
          <details key={q} className="rounded-xl border border-navy/10 bg-white p-4">
            <summary className="font-semibold">{q}</summary>
            <p className="mt-2 text-sm text-slategray">{a}</p>
          </details>
        ))}
      </section>
    </>
  );
}
