import { PublicButton, PublicPageHeader } from "@/components/public/PublicUI";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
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
  const [searchParams] = useSearchParams();
  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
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
  const [result, setResult] = useState<{ requestCode: string; id: string } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    setForm((f) => ({
      ...f,
      contactName: f.contactName || user.full_name,
      contactEmail: f.contactEmail || user.email,
    }));
  }, [user]);

  const set = (key: string, value: unknown) => setForm((f) => ({ ...f, [key]: value }));

  const submit = async () => {
    if (submitting) return;
    setError("");
    setSubmitting(true);
    try {
      const data = await api<{ requestCode: string; id: string }>("/deployment-requests", {
        method: "POST",
        json: form,
      });
      toast.success("Deployment request submitted", `Reference ${data.requestCode}. Our operations team will review it and follow up.`);
      setResult(data);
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
                    : "border-[#DEDEDA] bg-[#F5F4F0] text-[#555555]"
                }`}
              >
                {s.label}
              </span>
            ))}
          </div>

          <div className="space-y-6 rounded-[6px] border border-[#DEDEDA] bg-white p-6 md:p-8">
            {step === 1 && (
              <>
                <h2 className="pub-h3 text-[#222222]">Select property or industry type</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {industries.map((ind) => (
                    <button
                      key={ind}
                      type="button"
                      onClick={() => set("industryType", ind)}
                      className={`min-h-[48px] rounded-[4px] border px-4 py-3 text-left text-[15px] font-medium transition-colors ${
                        form.industryType === ind
                          ? "border-[#86242A] bg-[#F5F4F0] text-[#86242A]"
                          : "border-[#DEDEDA] bg-white text-[#222222] hover:border-[#86242A]"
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
                <h2 className="pub-h3 text-[#222222]">Organization &amp; location</h2>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-[#222222]">Organization</label>
                    <Input className="h-12 rounded-[4px] border-[#DEDEDA]" placeholder="Organization name" value={form.organizationName} onChange={(e) => set("organizationName", e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-[#222222]">Contact name *</label>
                    <Input className="h-12 rounded-[4px] border-[#DEDEDA]" placeholder="Full name" value={form.contactName} onChange={(e) => set("contactName", e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-[#222222]">Email *</label>
                    <Input className="h-12 rounded-[4px] border-[#DEDEDA]" placeholder="Email" type="email" value={form.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-[#222222]">Phone *</label>
                    <Input className="h-12 rounded-[4px] border-[#DEDEDA]" placeholder="Phone number" value={form.contactPhone} onChange={(e) => set("contactPhone", e.target.value)} />
                  </div>
                  <div className="md:col-span-2">
                    <label className="mb-1.5 block text-[14px] font-medium text-[#222222]">Site address *</label>
                    <Input className="h-12 rounded-[4px] border-[#DEDEDA]" placeholder="Complete street address" value={form.locationAddress} onChange={(e) => set("locationAddress", e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-[#222222]">City *</label>
                    <Input className="h-12 rounded-[4px] border-[#DEDEDA]" placeholder="City" value={form.city} onChange={(e) => set("city", e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-[#222222]">State *</label>
                    <Input className="h-12 rounded-[4px] border-[#DEDEDA]" placeholder="State" value={form.state} onChange={(e) => set("state", e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[14px] font-medium text-[#222222]">PIN code *</label>
                    <Input className="h-12 rounded-[4px] border-[#DEDEDA]" placeholder="PIN code" value={form.pincode} onChange={(e) => set("pincode", e.target.value)} />
                  </div>
                </div>
                <div className="flex flex-wrap gap-3">
                  <PublicButton variant="secondary" onClick={() => setStep(1)}>Back</PublicButton>
                  <PublicButton variant="primary" onClick={() => setStep(3)}>Continue</PublicButton>
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <h2 className="pub-h3 text-[#222222]">Workforce requirements</h2>
                <div className="grid gap-4 md:grid-cols-2">
                  <label className="text-[14px] font-medium text-[#222222]">
                    Security guards
                    <input className="mt-1.5 h-12 w-full rounded-[4px] border border-[#DEDEDA] px-3 text-[15px]" type="number" min={0} value={form.guardsRequired} onChange={(e) => set("guardsRequired", Number(e.target.value))} />
                  </label>
                  <label className="text-[14px] font-medium text-[#222222]">
                    Supervisors
                    <input className="mt-1.5 h-12 w-full rounded-[4px] border border-[#DEDEDA] px-3 text-[15px]" type="number" min={0} value={form.supervisorsRequired} onChange={(e) => set("supervisorsRequired", Number(e.target.value))} />
                  </label>
                  <label className="text-[14px] font-medium text-[#222222]">
                    Gender preference
                    <select className="mt-1.5 h-12 w-full rounded-[4px] border border-[#DEDEDA] bg-white px-3 text-[15px]" value={form.genderPreference} onChange={(e) => set("genderPreference", e.target.value)}>
                      <option value="any">Any</option>
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                      <option value="mixed">Mixed</option>
                    </select>
                  </label>
                  <label className="text-[14px] font-medium text-[#222222]">
                    Shift duration (hours)
                    <input className="mt-1.5 h-12 w-full rounded-[4px] border border-[#DEDEDA] px-3 text-[15px]" type="number" min={4} max={24} value={form.shiftDurationHours} onChange={(e) => set("shiftDurationHours", Number(e.target.value))} />
                  </label>
                  <label className="text-[14px] font-medium text-[#222222]">
                    Shift type
                    <select className="mt-1.5 h-12 w-full rounded-[4px] border border-[#DEDEDA] bg-white px-3 text-[15px]" value={form.shiftType} onChange={(e) => set("shiftType", e.target.value)}>
                      <option value="day">Day</option>
                      <option value="night">Night</option>
                      <option value="rotational">Rotational</option>
                    </select>
                  </label>
                  <label className="text-[14px] font-medium text-[#222222]">
                    Expected start date
                    <input className="mt-1.5 h-12 w-full rounded-[4px] border border-[#DEDEDA] px-3 text-[15px]" type="date" value={form.startDate} onChange={(e) => set("startDate", e.target.value)} />
                  </label>
                  <label className="text-[14px] font-medium text-[#222222]">
                    Contract duration (months)
                    <input className="mt-1.5 h-12 w-full rounded-[4px] border border-[#DEDEDA] px-3 text-[15px]" type="number" min={1} value={form.contractMonths} onChange={(e) => set("contractMonths", Number(e.target.value))} />
                  </label>
                  <div className="md:col-span-2">
                    <label className="mb-1.5 block text-[14px] font-medium text-[#222222]">Coverage notes</label>
                    <Textarea className="rounded-[4px] border-[#DEDEDA]" placeholder="Entry gates, patrol coverage or shift remarks" value={form.coverageNotes} onChange={(e) => set("coverageNotes", e.target.value)} />
                  </div>
                  <div className="md:col-span-2">
                    <label className="mb-1.5 block text-[14px] font-medium text-[#222222]">Training / qualification requirements</label>
                    <Textarea className="rounded-[4px] border-[#DEDEDA]" placeholder="Any specific site training or language preferences" value={form.trainingRequirements} onChange={(e) => set("trainingRequirements", e.target.value)} />
                  </div>
                </div>
                <div className="flex flex-wrap gap-3">
                  <PublicButton variant="secondary" onClick={() => setStep(2)}>Back</PublicButton>
                  <PublicButton variant="primary" onClick={() => setStep(4)}>Continue</PublicButton>
                </div>
              </>
            )}

            {step === 4 && (
              <>
                <h2 className="pub-h3 text-[#222222]">Site-specific requirements</h2>
                <div>
                  <label className="mb-1.5 block text-[14px] font-medium text-[#222222]">Site requirements</label>
                  <Textarea className="rounded-[4px] border-[#DEDEDA]" placeholder="Describe property layout or perimeter points" value={form.siteRequirements} onChange={(e) => set("siteRequirements", e.target.value)} />
                </div>
                <div>
                  <label className="mb-1.5 block text-[14px] font-medium text-[#222222]">Access instructions</label>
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
                <h2 className="pub-h3 text-[#222222]">Review &amp; submit</h2>
                <dl className="grid gap-4 rounded-[4px] border border-[#DEDEDA] bg-[#F5F4F0] p-5 text-[14px] sm:grid-cols-2">
                  <div>
                    <dt className="font-semibold text-[#222222]">Industry</dt>
                    <dd className="text-[#555555]">{form.industryType || "—"}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-[#222222]">Organization &amp; Contact</dt>
                    <dd className="text-[#555555]">{form.organizationName || "—"} ({form.contactName}, {form.contactPhone})</dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-[#222222]">Site Location</dt>
                    <dd className="text-[#555555]">{[form.locationAddress, form.city, form.state, form.pincode].filter(Boolean).join(", ") || "—"}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-[#222222]">Staffing &amp; Schedule</dt>
                    <dd className="text-[#555555]">{form.guardsRequired} Guards, {form.supervisorsRequired} Supervisors · {form.shiftType} ({form.shiftDurationHours}h)</dd>
                  </div>
                </dl>
                {error && <p role="alert" className="text-[14px] font-medium text-[#B42318]">{error}</p>}
                <p className="text-[12px] leading-[1.55] text-[#666666]">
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

            {step === 6 && result && (
              <div className="rounded-[4px] border border-[#287A45]/30 bg-[#F5F4F0] p-6">
                <h2 className="pub-h3 text-[#287A45]">Request submitted</h2>
                <p className="mt-2 text-[15px] text-[#222222]">
                  Your request reference ID is <strong>{result.requestCode}</strong>.
                </p>
                <p className="mt-2 text-[14px] text-[#555555]">
                  Workflow stages: Submitted → Under Review → Site Survey → Quotation → Contract Approval → Deployment.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
