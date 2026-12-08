import { BRAND, SERVICE_SLUGS } from "@sentricore/shared";
import { motion, useInView } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  MapPinned,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";

function Counter({ value }: { value: number | string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const [n, setN] = useState(0);
  const numeric = typeof value === "number";
  useEffect(() => {
    if (!inView || !numeric) return;
    let frame = 0;
    const target = value;
    const tick = () => {
      frame += 1;
      const next = Math.min(target, Math.round((target * frame) / 40));
      setN(next);
      if (next < target) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, [inView, numeric, value]);
  return <span ref={ref}>{numeric ? n.toLocaleString("en-IN") : value}</span>;
}

export function HomePage() {
  const [cms, setCms] = useState<Record<string, any>>({});
  const [quoteStatus, setQuoteStatus] = useState("");

  useEffect(() => {
    void api<{ blocks: Record<string, any> }>("/cms/blocks")
      .then((d) => setCms(d.blocks))
      .catch(() => setCms({}));
  }, []);

  const stats = cms["home.stats"]?.items || [];
  const faqs = cms["home.faqs"]?.items || [];
  const testimonials = cms["home.testimonials"]?.items || [];

  return (
    <div>
      <section className="gradient-hero relative overflow-hidden text-cloud">
        <div className="absolute inset-0 opacity-30" style={{ backgroundImage: "url('data:image/svg+xml,%3Csvg width=\"60\" height=\"60\" viewBox=\"0 0 60 60\" xmlns=\"http://www.w3.org/2000/svg\"%3E%3Cg fill=\"none\" fill-rule=\"evenodd\"%3E%3Cg fill=\"%23ffffff\" fill-opacity=\"0.05\"%3E%3Cpath d=\"M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z\"/%3E%3C/g%3E%3C/g%3E%3C/svg%3E')" }} />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-20 lg:grid-cols-2 lg:py-28">
          <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
            <p className="mb-4 text-sm font-semibold uppercase tracking-[0.2em] text-gold">
              {BRAND.shortName} · {BRAND.tagline}
            </p>
            <h1 className="max-w-xl text-3xl font-extrabold leading-tight sm:text-4xl md:text-5xl lg:text-6xl">
              {cms["home.hero"]?.headline || BRAND.heroHeadline}
            </h1>
            <p className="mt-5 max-w-xl text-base text-cloud/80 md:text-lg">
              {cms["home.hero"]?.support || BRAND.heroSupport}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild variant="gold" size="lg">
                <Link to="/request-deployment">
                  {cms["home.hero"]?.primaryCta || "Request Security Services"} <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="border-white/30 bg-transparent text-cloud hover:bg-white/10">
                <Link to="/services">{cms["home.hero"]?.secondaryCta || "Explore Our Solutions"}</Link>
              </Button>
            </div>
            <div className="mt-8 flex flex-wrap gap-4 text-sm text-cloud/70">
              <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-gold" /> Verified workforce workflows</span>
              <span className="inline-flex items-center gap-2"><Sparkles className="h-4 w-4 text-gold" /> Real-time operations</span>
            </div>
          </motion.div>
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.7, delay: 0.1 }}
            className="relative min-h-[360px] overflow-hidden rounded-3xl border border-white/10 bg-[url('https://images.unsplash.com/photo-1582139329536-e7284fece509?auto=format&fit=crop&w=1200&q=80')] bg-cover bg-center shadow-2xl"
          >
            <div className="absolute inset-0 bg-gradient-to-t from-navy via-navy/40 to-transparent" />
            <div className="absolute bottom-0 p-6">
              <p className="font-display text-2xl font-bold">Professional protection. Operational clarity.</p>
              <p className="mt-2 text-sm text-cloud/75">{cms["home.hero"]?.imageCaption || ""}</p>
            </div>
          </motion.div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16">
        <div className="grid gap-8 lg:grid-cols-2">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-royal">Company introduction</p>
            <h2 className="mt-2 text-3xl font-bold">Security operations built for modern enterprises</h2>
            <p className="mt-4 text-slategray">
              {cms["company.about"]?.body ||
                "SentriCore unifies trained security personnel, attendance integrity, incident workflows and client transparency in one platform."}
            </p>
          </div>
          <Card className="grid gap-4 sm:grid-cols-2">
            {["Nationwide-ready architecture", "Role-based portals", "Auditable workflows", "CMS-managed public content"].map((item) => (
              <div key={item} className="flex items-start gap-2 text-sm">
                <CheckCircle2 className="mt-0.5 h-4 w-4 text-royal" /> {item}
              </div>
            ))}
          </Card>
        </div>
      </section>

      <section className="bg-white py-14">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((s: any) => (
            <Card key={s.label} className="text-center">
              <p className="font-display text-3xl font-bold text-royal">
                <Counter value={s.value} />
              </p>
              <p className="mt-2 text-sm text-slategray">{s.label}</p>
            </Card>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-3xl font-bold">Security services</h2>
            <p className="mt-2 text-slategray">Industry-ready deployments with transparent operations.</p>
          </div>
          <Button asChild variant="outline"><Link to="/services">View all</Link></Button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SERVICE_SLUGS.slice(0, 6).map((slug) => (
            <Link key={slug} to={`/services/${slug}`} className="group rounded-2xl border border-navy/10 bg-white p-5 transition hover:-translate-y-1 hover:border-royal/30 hover:shadow-lg">
              <h3 className="font-semibold capitalize group-hover:text-royal">{slug.replaceAll("-", " ")}</h3>
              <p className="mt-2 text-sm text-slategray">Overview, benefits, deployment process and quotation CTA.</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="bg-navy py-16 text-cloud">
        <div className="mx-auto max-w-7xl px-4">
          <h2 className="text-3xl font-bold">Industries we serve</h2>
          <p className="mt-2 max-w-2xl text-cloud/70">Interactive industry coverage for campuses, healthcare, industrial and commercial sites.</p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {["Corporate", "Education", "Healthcare", "Industrial", "Retail", "Residential", "Logistics", "Events"].map((ind) => (
              <Link key={ind} to="/industries" className="rounded-xl border border-white/10 bg-white/5 px-4 py-5 transition hover:bg-white/10">
                {ind}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16">
        <h2 className="text-3xl font-bold">Why choose SentriCore</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {[
            { icon: Users, title: "Workforce integrity", body: "Verified personnel records with controlled client visibility." },
            { icon: ShieldCheck, title: "Operational control", body: "Attendance, leave, replacements and incidents in one system." },
            { icon: MapPinned, title: "Site-aware security", body: "Geofenced check-ins and patrol checkpoints for authorized sites." },
          ].map((item) => (
            <Card key={item.title}>
              <item.icon className="h-6 w-6 text-royal" />
              <h3 className="mt-4 text-lg font-semibold">{item.title}</h3>
              <p className="mt-2 text-sm text-slategray">{item.body}</p>
            </Card>
          ))}
        </div>
      </section>

      <section className="bg-white py-16">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 lg:grid-cols-2">
          <div>
            <h2 className="text-3xl font-bold">Technology-enabled security operations</h2>
            <p className="mt-3 text-slategray">Portals for clients, employees, supervisors and administrators with real-time notifications and audit trails.</p>
            <Button asChild className="mt-6"><Link to="/technology">Explore technology</Link></Button>
          </div>
          <Card className="bg-gradient-to-br from-cloud to-white">
            <p className="text-sm font-semibold text-royal">Interactive client dashboard preview</p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {["On duty", "Attendance %", "Open incidents", "Sites"].map((k, i) => (
                <div key={k} className="rounded-xl border border-navy/10 bg-white p-4">
                  <p className="text-xs text-slategray">{k}</p>
                  <p className="mt-1 text-2xl font-bold text-navy">{[12, 96, 1, 3][i]}</p>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-slategray">Preview UI — live metrics unlock after client login.</p>
          </Card>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16">
        <div className="grid gap-8 lg:grid-cols-2">
          <div>
            <h2 className="text-3xl font-bold">Recruitment & training</h2>
            <ol className="mt-6 space-y-3 text-sm text-slategray">
              {["Application screening", "Verification & documentation", "Role-based training", "Deployment readiness"].map((step, i) => (
                <li key={step} className="flex gap-3"><span className="font-bold text-royal">{i + 1}.</span> {step}</li>
              ))}
            </ol>
          </div>
          <div>
            <h2 className="text-3xl font-bold">How deployment works</h2>
            <ol className="mt-6 space-y-3 text-sm text-slategray">
              {["Request submission", "Site survey", "Quotation & contract", "Workforce assignment", "Live operations"].map((step, i) => (
                <li key={step} className="flex gap-3"><span className="font-bold text-gold">{i + 1}.</span> {step}</li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section className="bg-white py-16">
        <div className="mx-auto max-w-7xl px-4">
          <h2 className="text-3xl font-bold">Verified client testimonials</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {testimonials.map((t: any) => (
              <Card key={t.name}>
                <p className="text-sm italic text-navy/80">“{t.quote}”</p>
                <p className="mt-4 text-sm font-semibold">{t.name}</p>
                <p className="text-xs text-slategray">{t.org}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16">
        <h2 className="text-3xl font-bold">Case studies</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {(cms["home.caseStudies"]?.items || []).map((item: any) => (
            <Card key={item.title}>
              {item.category && <p className="text-xs font-semibold uppercase text-royal">{item.category}</p>}
              <h3 className="mt-2 font-semibold">{item.title}</h3>
              {item.summary && <p className="mt-2 text-sm text-slategray">{item.summary}</p>}
              {item.link && <Link to={item.link} className="mt-4 inline-flex text-sm font-semibold text-royal">Read more</Link>}
            </Card>
          ))}
        </div>
      </section>

      <section className="bg-navy py-16 text-cloud">
        <div className="mx-auto max-w-7xl px-4">
          <h2 className="text-3xl font-bold">Service coverage map</h2>
          {cms["home.coverage"]?.description && (
            <p className="mt-2 text-cloud/70">{cms["home.coverage"]?.description}</p>
          )}
          <div className="mt-8 overflow-hidden rounded-3xl border border-white/10 bg-[url('https://images.unsplash.com/photo-1524661135-423995f22d0b?auto=format&fit=crop&w=1400&q=80')] bg-cover bg-center">
            {cms["home.coverage"]?.caption && (
              <div className="flex min-h-[280px] items-end bg-navy/55 p-6">
                <p className="text-sm">{cms["home.coverage"]?.caption}</p>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16">
        <h2 className="text-3xl font-bold">Frequently asked questions</h2>
        <div className="mt-6 space-y-3">
          {faqs.map((f: any) => (
            <details key={f.q} className="rounded-xl border border-navy/10 bg-white p-4">
              <summary className="cursor-pointer font-semibold">{f.q}</summary>
              <p className="mt-2 text-sm text-slategray">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="bg-white py-16">
        <div className="mx-auto max-w-3xl px-4">
          <h2 className="text-center text-3xl font-bold">Request a customized quotation</h2>
          <p className="mt-2 text-center text-slategray">Tell us about your site. Our sales team will follow up.</p>
          <form
            className="mt-8 space-y-3"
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
                  source: "quotation",
                },
              });
              setQuoteStatus("Request received. Sales has been notified.");
              e.currentTarget.reset();
            }}
          >
            <div className="grid gap-3 md:grid-cols-2">
              <Input name="name" placeholder="Full name" required />
              <Input name="email" type="email" placeholder="Work email" required />
              <Input name="phone" placeholder="Phone" required />
              <Input name="organization" placeholder="Organization" />
            </div>
            <Textarea name="message" placeholder="Describe your security requirements" required />
            <Button type="submit" className="w-full md:w-auto">Submit quotation request</Button>
            {quoteStatus && <p className="text-sm text-emerald-700">{quoteStatus}</p>}
          </form>
        </div>
      </section>
    </div>
  );
}
