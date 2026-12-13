import { useState } from "react";
import { Link } from "react-router-dom";

export type MaintenanceInfo = {
  enabled: boolean;
  title: string;
  message: string;
  restoreAt: string | null;
  retryAfterSeconds?: number;
};

export type MaintenanceContact = {
  name?: string | null;
  logoUrl?: string | null;
  email?: string | null;
  phone?: string | null;
};

/**
 * Shown in place of the whole app while Maintenance Mode is ON (non–Super
 * Admins only — enforced again server-side). Lightweight by design: it only
 * needs the public maintenance payload, no portal APIs.
 */
export function MaintenancePage({
  maintenance,
  contact,
}: {
  maintenance: MaintenanceInfo;
  contact?: MaintenanceContact | null;
}) {
  const [logoVisible, setLogoVisible] = useState(true);
  const brandName = contact?.name?.trim() || "RajCommando";

  const restoreDate = maintenance.restoreAt ? new Date(maintenance.restoreAt) : null;
  const showRestore =
    restoreDate && !Number.isNaN(restoreDate.getTime()) && restoreDate.getTime() > Date.now()
      ? restoreDate.toLocaleString("en-IN", {
          day: "numeric",
          month: "long",
          year: "numeric",
          hour: "numeric",
          minute: "2-digit",
          timeZone: "Asia/Kolkata",
        })
      : null;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-cloud px-4 py-10">
      <section
        aria-live="polite"
        className="w-full max-w-xl rounded-xl border border-[#DEDEDA] border-t-4 border-t-[#86242A] bg-white px-6 py-10 text-center shadow-[0_8px_30px_rgba(16,24,40,0.08)] sm:px-10"
      >
        {logoVisible && (
          <img
            src={contact?.logoUrl || "/branding/rajcommando-symbol.svg"}
            alt={`${brandName} logo`}
            className="mx-auto mb-5 h-14 w-auto"
            onError={() => setLogoVisible(false)}
          />
        )}
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#8A9199]">
          {brandName}
        </p>
        <h1 className="font-display text-[28px] font-bold leading-tight text-navy">
          {maintenance.title}
        </h1>
        <div aria-hidden="true" className="mx-auto my-5 h-[3px] w-14 rounded-full bg-[#C5A45D]" />
        <p className="text-base leading-relaxed text-slategray">{maintenance.message}</p>

        {showRestore && (
          <p className="mt-5 text-sm text-navy">
            Expected restoration: <strong>{showRestore} (IST)</strong>
          </p>
        )}

        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-7 inline-flex min-h-[48px] items-center justify-center rounded-md bg-[#86242A] px-7 text-[15px] font-semibold text-white transition-colors hover:bg-[#6D1D22]"
        >
          Try Again
        </button>

        {(contact?.email || contact?.phone) && (
          <p className="mt-6 text-[13px] text-slategray">
            Need urgent assistance?{" "}
            {contact.email && (
              <a className="font-semibold text-[#86242A] hover:underline" href={`mailto:${contact.email}`}>
                {contact.email}
              </a>
            )}
            {contact.email && contact.phone && " · "}
            {contact.phone && (
              <a className="font-semibold text-[#86242A] hover:underline" href={`tel:${contact.phone}`}>
                {contact.phone}
              </a>
            )}
          </p>
        )}

        <p className="mt-8 text-xs text-[#8A9199]">
          Authorized administrator?{" "}
          <Link to="/login/admin" className="font-medium text-[#86242A] hover:underline">
            Admin sign in
          </Link>
        </p>
      </section>
    </main>
  );
}
