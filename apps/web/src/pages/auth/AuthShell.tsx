import { CheckCircle2, Lock, Shield, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

type AuthShellProps = {
  badge: string;
  headline: string;
  subtitle: string;
  children: ReactNode;
};

export function AuthShell({ badge, headline, subtitle, children }: AuthShellProps) {
  return (
    <div className="min-h-[calc(100vh-73px)] bg-cloud">
      <div className="mx-auto grid min-h-[calc(100vh-73px)] max-w-7xl lg:grid-cols-12">
        <aside className="relative hidden flex-col justify-between overflow-hidden bg-navy p-10 text-cloud lg:col-span-5 lg:flex xl:p-12">
          <div
            className="pointer-events-none absolute inset-0 opacity-20"
            style={{
              backgroundImage:
                "radial-gradient(circle at 20% 20%, rgba(212,175,55,0.28), transparent 45%), radial-gradient(circle at 80% 80%, rgba(30,86,217,0.35), transparent 50%)",
            }}
          />

          <div className="relative space-y-6">
            <img
              src="/branding/rajcommando-logo-dark.svg"
              alt="RajCommando Security Services"
              width={220}
              height={44}
              className="h-10 w-auto"
            />
            <span className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-white/5 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-gold">
              <Shield className="h-3.5 w-3.5" />
              {badge}
            </span>

            <div className="space-y-3">
              <h2 className="font-display text-3xl font-bold leading-tight text-white">
                {headline}
              </h2>
              <p className="text-sm leading-relaxed text-slate-300">{subtitle}</p>
            </div>

            <div className="space-y-3 pt-4">
              {[
                {
                  title: "Unified Role-Based Access",
                  desc: "Single secure identity gateway routing Employee, Supervisor, Client, and Command portals.",
                },
                {
                  title: "Verified Workforce Operations",
                  desc: "Geofenced attendance, live patrol checkpoints, inspections, and incident governance.",
                },
                {
                  title: "Tenant & Site Isolation",
                  desc: "Strict PostgreSQL-backed branch, department, and client-site access boundaries.",
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3.5"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                  <div>
                    <p className="text-sm font-semibold text-white">{item.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-300">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="relative flex items-center justify-between border-t border-white/10 pt-6 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 text-gold" />
              Encrypted scrypt & session governance
            </span>
            <span className="inline-flex items-center gap-1 text-cloud/80">
              <ShieldCheck className="h-3.5 w-3.5 text-royal" />
              RajCommando Security Services
            </span>
          </div>
        </aside>

        <main className="flex items-center justify-center px-4 py-8 sm:px-6 lg:col-span-7 lg:px-10 lg:py-12">
          <div className="w-full max-w-xl">
            <div className="mb-5 flex items-center justify-between lg:hidden">
              <span className="inline-flex items-center gap-2 rounded-full bg-navy px-3 py-1 text-xs font-semibold text-gold">
                <Shield className="h-3.5 w-3.5" />
                {badge}
              </span>
              <Link to="/" className="text-xs font-semibold text-royal hover:underline">
                Back to website
              </Link>
            </div>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
