import { useQueryClient } from "@tanstack/react-query";
import { PublicButton, PublicPageHeader } from "@/components/public/PublicUI";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const industries = [
  "Residential",
  "Housing Society",
  "Corporate Office",
  "School",
  "College/University",
  "Hospital",
  "Industrial",
  "Warehouse",
  "Retail/Mall",
  "Construction",
  "Event",
];

export function RequestDeploymentPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const refCodeParam = searchParams.get("ref") || "";
  const tokenParam = searchParams.get("token") || "";
  const [step, setStep] = useState(refCodeParam && tokenParam ? 6 : 1);
  const [submitting, setSubmitting] = useState(false);
  const [restoringRef, setRestoringRef] = useState(Boolean(refCodeParam && tokenParam));
  const [form, setForm] = useState({
    industryType: searchParams.get("industry") || "",
    organizationName: "",
    contactName: "",
    contactEmail: "",
    contactPhone: "",
    locationAddress: "",
    city: "",
    state: "",
    pincode: "",
    guardsRequired: 4,
    supervisorsRequired: 1,
    genderPreference: "any",
    shiftDurationHours: 8,
    shiftType: "rotational",
    coverageNotes: "",
    startDate: "",
    contractMonths: 12,
    trainingRequirements: "",
    additionalServices: [] as string[],
    siteRequirements: "",
    accessInstructions: "",
  });
  const [result, setResult] = useState<{
    requestCode: string;
    leadCode?: string;
    id: string;
    trackingToken?: string;
    status?: string;
    organizationName?: string;
  } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!refCodeParam || !tokenParam) {
      setRestoringRef(false);
      return;
    }
    let cancelled = false;
    setRestoringRef(true);
    api<{
      request: {
        id: string;
        requestCode: string;
        leadCode?: string | null;
        status: string;
        organizationName?: string;
      };
    }>(`/deployment-requests/track?code=${encodeURIComponent(refCodeParam)}&token=${encodeURIComponent(tokenParam)}`)
      .then((res) => {
        if (cancelled) return;
        setResult({
          id: res.request.id,
          requestCode: res.request.requestCode,
          leadCode: res.request.leadCode || undefined,
          status: res.request.status,
          organizationName: res.request.organizationName,
          trackingToken: tokenParam,
        });
        setStep(6);
      })
      .catch(() => {
        if (!cancelled) {
          setStep(1);
        }
      })
      .finally(() => {
        if (!cancelled) setRestoringRef(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refCodeParam, tokenParam]);

  useEffect(() => {
    if (!user) return;
    setForm((f) => ({
      ...f,
      contactName: f.contactName || user.full_name,
      contactEmail: f.contactEmail || user.email,
    }));
  }, [user]);

  const set = (key: string, value: unknown) => {
    setError("");
    setForm((f) => ({ ...f, [key]: value }));
  };

  const setInt = (key: string, raw: string, min: number, max: number) => {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed)) {
      set(key, min);
      return;
    }
    set(key, Math.min(max, Math.max(min, parsed)));
  };

  const validateStep2 = (): string | null => {
    if (form.organizationName.trim().length < 2) return "Enter organization name (at least 2 characters).";
    if (form.contactName.trim().length < 2) return "Enter contact name (at least 2 characters).";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contactEmail.trim())) return "Enter a valid email address.";
    if (form.contactPhone.trim().length < 8) return "Enter a valid phone number (at least 8 characters).";
    if (form.locationAddress.trim().length < 5) return "Enter complete site address (at least 5 characters).";
    if (form.city.trim().length < 2) return "Enter city name (at least 2 characters).";
    if (form.state.trim().length < 2) return "Enter state name (at least 2 characters).";
    const pinLen = form.pincode.trim().length;
    if (pinLen < 4 || pinLen > 12) return "Enter a valid PIN code (4 to 12 characters).";
    return null;
  };

  const validateStep3 = (): string | null => {
    if (!Number.isInteger(form.guardsRequired) || form.guardsRequired < 0 || form.guardsRequired > 500) {
      return "Security guards count must be between 0 and 500.";
    }
    if (!Number.isInteger(form.supervisorsRequired) || form.supervisorsRequired < 0 || form.supervisorsRequired > 100) {
      return "Supervisors count must be between 0 and 100.";
    }
    if (!Number.isInteger(form.shiftDurationHours) || form.shiftDurationHours < 4 || form.shiftDurationHours > 24) {
      return "Shift duration must be between 4 and 24 hours.";
    }
    if (!Number.isInteger(form.contractMonths) || form.contractMonths < 1 || form.contractMonths > 60) {
      return "Contract duration must be between 1 and 60 months.";
    }
    return null;
  };

  const submit = async () => {
    if (submitting) return;
    setError("");
    setSubmitting(true);
    try {
      const data = await api<{
        requestCode: string;
        leadCode?: string;
        id: string;
        trackingToken?: string;
        status?: string;
      }>("/deployment-requests", {
        method: "POST",
        json: form,
      });
      toast.success(
        "Quote request submitted",
        `Reference ${data.requestCode}. Our operations and sales team will review your requirements and follow up.`,
      );
      setResult({ ...data, organizationName: form.organizationName });
      if (data.trackingToken) {
        const next = new URLSearchParams(searchParams);
        next.set("ref", data.requestCode);
        next.set("token", data.trackingToken);
        setSearchParams(next, { replace: true });
      }
      void qc.invalidateQueries({ queryKey: ["client", "deployment-requests"] });
      void qc.invalidateQueries({ queryKey: ["client", "dashboard"] });
      void qc.invalidateQueries({ queryKey: ["crm-leads"] });
      void qc.invalidateQueries({ queryKey: ["crm-deployment-requests"] });
      void qc.invalidateQueries({ queryKey: ["admin-new-enquiries-count"] });
      setStep(6);
    } catch (e: any) {
      toast.error("Failed to submit request", e.message || "Please review the form and try again.");
      setError(e.message || "Submission failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PublicPageHeader
        title="Request a Security Quote"
        subtitle="Provide your site, staffing and schedule details so our operations team can prepare an accurate proposal."
        breadcrumbs={[{ label: "Home", to: "/" }, { label: "Request a Quote" }]}
      />
      <section className="pub-section bg-white">
        <div className="pub-container max-w-4xl">
          <div className="mb-6 flex flex-wrap gap-2" aria-label="Form progress">
            {[
              { n: 1, label: "1. Industry" },
              { n: 2, label: "2. Contact & Site" },
              { n: 3, label: "3. Staffing" },
              { n: 4, label: "4. Instructions" },
              { n: 5, label: "5. Review" },
            ].map((s) => (
              <span
                key={s.n}
                className={`rounded-[4px] border px-3 py-1.5 text-[13px] font-semibold ${
                  step === s.n
                    ? "border-[#86242A] bg-[#86242A] text-white"
                    : "border-[#DEDEDA] bg-[#F5F4F0] text-[#404040]"
                }`}
              >
                {s.label}
              </span>
            ))}
          </div>

          <div className="space-y-6 rounded-[6px] border border-[#DEDEDA] bg-white p-6 md:p-8">
            {step === 1 && (
              <>
                <h2 className="pub-h3 text-[#171717]">Select property or industry type</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {industries.map((ind) => (
                    <button
                      key={ind}
                      type="button"
                      onClick={() => set("industryType", ind)}
                      className={`min-h-[48px] rounded-[4px] border px-4 py-3 text-left text-[15px] font-medium transition-colors ${
                        form.industryType === ind
                          ? "border-[#86242A] bg-[#F5F4F0] text-[#86242A]"
                          : "border-[#DEDEDA] bg-white text-[#171717] hover:border-[#86242A]"
                      }`}
                    >
                      {ind}
                    </button>
                  ))}
                </div>
                <PublicButton variant="primary" disabled={!form.industryType} onClick={() => setStep(2)}>
                  Continue
                </PublicButton>
              </>
            )}

            {step === 2 && (
              <>
                <h2 className="pub-h3 text-[#171717]">Organization &amp; location</h2>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-[#171717]">Organization *</label>
                    <Input className="h-12 rounded-[4px] border-[#DEDEDA]" placeholder="Organization name" value={form.organizationName} onChange={(e) => set("organizationName", e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-[#171717]">Contact name *</label>
                    <Input className="h-12 rounded-[4px] border-[#DEDEDA]" placeholder="Full name" value={form.contactName} onChange={(e) => set("contactName", e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-[#171717]">Email *</label>
                    <Input className="h-12 rounded-[4px] border-[#DEDEDA]" placeholder="Email" type="email" value={form.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-[#171717]">Phone *</label>
                    <Input className="h-12 rounded-[4px] border-[#DEDEDA]" placeholder="Phone number" value={form.contactPhone} onChange={(e) => set("contactPhone", e.target.value)} />
                  </div>
                  <div className="md:col-span-2">
                    <label className="mb-1.5 block text-[14px] font-medium text-[#171717]">Site address *</label>
                    <Input className="h-12 rounded-[4px] border-[#DEDEDA]" placeholder="Complete street address" value={form.locationAddress} onChange={(e) => set("locationAddress", e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-[#171717]">City *</label>
                    <Input className="h-12 rounded-[4px] border-[#DEDEDA]" placeholder="City" value={form.city} onChange={(e) => set("city", e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-[#171717]">State *</label>
                    <Input className="h-12 rounded-[4px] border-[#DEDEDA]" placeholder="State" value={form.state} onChange={(e) => set("state", e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-[#171717]">PIN code *</label>
                    <Input className="h-12 rounded-[4px] border-[#DEDEDA]" placeholder="PIN code" value={form.pincode} onChange={(e) => set("pincode", e.target.value)} />
                  </div>
                </div>
                {error && <p role="alert" className="text-[14px] font-medium text-[#B42318]">{error}</p>}
                <div className="flex flex-wrap gap-3">
                  <PublicButton variant="secondary" onClick={() => { setError(""); setStep(1); }}>Back</PublicButton>
                  <PublicButton
                    variant="primary"
                    onClick={() => {
                      const err = validateStep2();
                      if (err) {
                        setError(err);
                        return;
                      }
                      setError("");
                      setStep(3);
                    }}
                  >
                    Continue
                  </PublicButton>
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <h2 className="pub-h3 text-[#171717]">Workforce requirements</h2>
                <div className="grid gap-4 md:grid-cols-2">
                  <label className="text-[14px] font-medium text-[#171717]">
                    Security guards
                    <input className="mt-1.5 h-12 w-full rounded-[4px] border border-[#DEDEDA] px-3 text-[15px]" type="number" min={0} max={500} value={form.guardsRequired} onChange={(e) => setInt("guardsRequired", e.target.value, 0, 500)} />
                  </label>
                  <label className="text-[14px] font-medium text-[#171717]">
                    Supervisors
                    <input className="mt-1.5 h-12 w-full rounded-[4px] border border-[#DEDEDA] px-3 text-[15px]" type="number" min={0} max={100} value={form.supervisorsRequired} onChange={(e) => setInt("supervisorsRequired", e.target.value, 0, 100)} />
                  </label>
                  <label className="text-[14px] font-medium text-[#171717]">
                    Gender preference
                    <select className="mt-1.5 h-12 w-full rounded-[4px] border border-[#DEDEDA] bg-white px-3 text-[15px]" value={form.genderPreference} onChange={(e) => set("genderPreference", e.target.value)}>
                      <option value="any">Any</option>
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                      <option value="mixed">Mixed</option>
                    </select>
                  </label>
                  <label className="text-[14px] font-medium text-[#171717]">
                    Shift duration (hours)
                    <input className="mt-1.5 h-12 w-full rounded-[4px] border border-[#DEDEDA] px-3 text-[15px]" type="number" min={4} max={24} value={form.shiftDurationHours} onChange={(e) => setInt("shiftDurationHours", e.target.value, 4, 24)} />
                  </label>
                  <label className="text-[14px] font-medium text-[#171717]">
                    Shift type
                    <select className="mt-1.5 h-12 w-full rounded-[4px] border border-[#DEDEDA] bg-white px-3 text-[15px]" value={form.shiftType} onChange={(e) => set("shiftType", e.target.value)}>
                      <option value="day">Day</option>
                      <option value="night">Night</option>
                      <option value="rotational">Rotational</option>
                    </select>
                  </label>
                  <label className="text-[14px] font-medium text-[#171717]">
                    Expected start date
                    <input className="mt-1.5 h-12 w-full rounded-[4px] border border-[#DEDEDA] px-3 text-[15px]" type="date" value={form.startDate} onChange={(e) => set("startDate", e.target.value)} />
                  </label>
                  <label className="text-[14px] font-medium text-[#171717]">
                    Contract duration (months)
                    <input className="mt-1.5 h-12 w-full rounded-[4px] border border-[#DEDEDA] px-3 text-[15px]" type="number" min={1} max={60} value={form.contractMonths} onChange={(e) => setInt("contractMonths", e.target.value, 1, 60)} />
                  </label>
                  <div className="md:col-span-2">
                    <label className="mb-1.5 block text-[14px] font-medium text-[#171717]">Coverage notes</label>
                    <Textarea className="rounded-[4px] border-[#DEDEDA]" placeholder="Entry gates, patrol coverage or shift remarks" value={form.coverageNotes} onChange={(e) => set("coverageNotes", e.target.value)} />
                  </div>
                  <div className="md:col-span-2">
                    <label className="mb-1.5 block text-[14px] font-medium text-[#171717]">Training / qualification requirements</label>
                    <Textarea className="rounded-[4px] border-[#DEDEDA]" placeholder="Any specific site training or language preferences" value={form.trainingRequirements} onChange={(e) => set("trainingRequirements", e.target.value)} />
                  </div>
                </div>
                {error && <p role="alert" className="text-[14px] font-medium text-[#B42318]">{error}</p>}
                <div className="flex flex-wrap gap-3">
                  <PublicButton variant="secondary" onClick={() => { setError(""); setStep(2); }}>Back</PublicButton>
                  <PublicButton
                    variant="primary"
                    onClick={() => {
                      const err = validateStep3();
                      if (err) {
                        setError(err);
                        return;
                      }
                      setError("");
                      setStep(4);
                    }}
                  >
                    Continue
                  </PublicButton>
                </div>
              </>
            )}

            {step === 4 && (
              <>
                <h2 className="pub-h3 text-[#171717]">Site-specific requirements</h2>
                <div>
                  <label className="mb-1.5 block text-[14px] font-medium text-[#171717]">Site requirements</label>
                  <Textarea className="rounded-[4px] border-[#DEDEDA]" placeholder="Describe property layout or perimeter points" value={form.siteRequirements} onChange={(e) => set("siteRequirements", e.target.value)} />
                </div>
                <div>
                  <label className="mb-1.5 block text-[14px] font-medium text-[#171717]">Access instructions</label>
                  <Textarea className="rounded-[4px] border-[#DEDEDA]" placeholder="Contact person or gate instructions for site survey" value={form.accessInstructions} onChange={(e) => set("accessInstructions", e.target.value)} />
                </div>
                <div className="flex flex-wrap gap-3">
                  <PublicButton variant="secondary" onClick={() => setStep(3)}>Back</PublicButton>
                  <PublicButton variant="primary" onClick={() => setStep(5)}>Review request</PublicButton>
                </div>
              </>
            )}

            {step === 5 && (
              <>
                <h2 className="pub-h3 text-[#171717]">Review &amp; submit</h2>
                <dl className="grid gap-4 rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0] p-5 text-[14px] sm:grid-cols-2">
                  <div>
                    <dt className="font-semibold text-[#171717]">Industry</dt>
                    <dd className="text-[#404040]">{form.industryType || "—"}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-[#171717]">Organization &amp; Contact</dt>
                    <dd className="text-[#404040]">{form.organizationName || "—"} ({form.contactName}, {form.contactPhone})</dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-[#171717]">Site Location</dt>
                    <dd className="text-[#404040]">{[form.locationAddress, form.city, form.state, form.pincode].filter(Boolean).join(", ") || "—"}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-[#171717]">Staffing &amp; Schedule</dt>
                    <dd className="text-[#404040]">{form.guardsRequired} Guards, {form.supervisorsRequired} Supervisors · {form.shiftType} ({form.shiftDurationHours}h)</dd>
                  </div>
                </dl>
                {error && <p role="alert" className="text-[14px] font-medium text-[#B42318]">{error}</p>}
                <p className="text-[12px] leading-[1.55] text-[#595959]">
                  Submitted site and contact details are used solely to review your security deployment request and
                  prepare a proposal in accordance with our{" "}
                  <a href="/privacy" className="font-medium text-[#86242A] hover:underline">
                    Privacy Policy
                  </a>{" "}
                  and{" "}
                  <a href="/terms" className="font-medium text-[#86242A] hover:underline">
                    Terms &amp; Conditions
                  </a>
                  .
                </p>
                <div className="flex flex-wrap gap-3">
                  <PublicButton variant="secondary" onClick={() => setStep(4)}>Back</PublicButton>
                  <PublicButton
                    variant="primary"
                    isLoading={submitting}
                    loadingText="Submitting request..."
                    onClick={() => void submit()}
                  >
                    Submit request
                  </PublicButton>
                </div>
              </>
            )}

            {step === 6 && restoringRef && !result && (
              <div className="rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0] p-6">
                <p className="text-[14px] text-[#404040]">Verifying your submitted quote request...</p>
              </div>
            )}

            {step === 6 && result && (
              <div className="space-y-4 rounded-[4px] border border-[#287A45]/30 bg-[#F5F4F0] p-6">
                <h2 className="pub-h3 text-[#287A45]">Quote request submitted</h2>
                <p className="text-[15px] text-[#171717]">
                  Your request reference ID is <strong>{result.requestCode}</strong>
                  {result.leadCode ? (
                    <> (CRM reference <strong>{result.leadCode}</strong>)</>
                  ) : null}
                  .
                </p>
                <p className="text-[14px] text-[#404040]">
                  Current status: <span className="font-semibold capitalize text-[#171717]">{(result.status || "submitted").replaceAll("_", " ")}</span>.{" "}
                  Workflow stages: Submitted → Under Review → Site Survey → Quotation → Contract Approval → Deployment.
                </p>
                <p className="text-[13px] text-[#595959]">
                  Bookmark this page URL to check live request status later, or sign in to your Client Portal to view all requests in one place.
                </p>
                <div className="flex flex-wrap gap-3 pt-1">
                  {user && (
                    <Link
                      to="/app/client/deployment-requests"
                      className="inline-flex h-11 items-center rounded-[4px] bg-[#86242A] px-5 text-[14px] font-semibold text-white hover:bg-[#6D1D22]"
                    >
                      View in Client Portal
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setResult(null);
                      setSearchParams({}, { replace: true });
                      setStep(1);
                    }}
                    className="inline-flex h-11 items-center rounded-[4px] border border-[#DEDEDA] bg-white px-5 text-[14px] font-semibold text-[#171717] hover:bg-[#F5F4F0]"
                  >
                    Submit another quote request
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
