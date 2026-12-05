import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toast } from "@/components/ui/toast";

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
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({
    industryType: "",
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
    setError("");
    try {
      const data = await api<{ requestCode: string; id: string }>("/deployment-requests", {
        method: "POST",
        json: form,
      });
      toast.success("Request submitted successfully");
      setResult(data);
      setStep(6);
    } catch (e: any) {
      toast.error("Failed to submit request");
      setError(e.message || "Submission failed");
    }
  };

  return (
    <div>
      <section className="bg-navy px-4 py-14 text-cloud">
        <div className="mx-auto max-w-4xl">
          <h1 className="text-4xl font-bold">Request Security Deployment</h1>
          <p className="mt-3 text-cloud/75">Multi-step wizard with tracking from submission through deployment.</p>
        </div>
      </section>
      <section className="mx-auto max-w-4xl px-4 py-10">
        <div className="mb-6 flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map((s) => (
            <span key={s} className={`rounded-full px-3 py-1 text-xs font-semibold ${step === s ? "bg-royal text-white" : "bg-navy/10"}`}>
              Step {s}
            </span>
          ))}
        </div>
        <Card className="space-y-4">
          {step === 1 && (
            <>
              <h2 className="text-xl font-semibold">Select property / industry type</h2>
              <div className="grid gap-2 sm:grid-cols-2">
                {industries.map((ind) => (
                  <button
                    key={ind}
                    type="button"
                    onClick={() => set("industryType", ind)}
                    className={`rounded-xl border px-4 py-3 text-left text-sm ${form.industryType === ind ? "border-royal bg-royal/5" : "border-navy/10"}`}
                  >
                    {ind}
                  </button>
                ))}
              </div>
              <Button disabled={!form.industryType} onClick={() => setStep(2)}>Continue</Button>
            </>
          )}
          {step === 2 && (
            <>
              <h2 className="text-xl font-semibold">Organization & location</h2>
              <div className="grid gap-3 md:grid-cols-2">
                <Input placeholder="Organization" value={form.organizationName} onChange={(e) => set("organizationName", e.target.value)} />
                <Input placeholder="Contact name" value={form.contactName} onChange={(e) => set("contactName", e.target.value)} />
                <Input placeholder="Email" type="email" value={form.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} />
                <Input placeholder="Phone" value={form.contactPhone} onChange={(e) => set("contactPhone", e.target.value)} />
                <Input className="md:col-span-2" placeholder="Address" value={form.locationAddress} onChange={(e) => set("locationAddress", e.target.value)} />
                <Input placeholder="City" value={form.city} onChange={(e) => set("city", e.target.value)} />
                <Input placeholder="State" value={form.state} onChange={(e) => set("state", e.target.value)} />
                <Input placeholder="Pincode" value={form.pincode} onChange={(e) => set("pincode", e.target.value)} />
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setStep(1)}>Back</Button>
                <Button onClick={() => setStep(3)}>Continue</Button>
              </div>
            </>
          )}
          {step === 3 && (
            <>
              <h2 className="text-xl font-semibold">Workforce requirements</h2>
              <div className="grid gap-3 md:grid-cols-2">
                <label className="text-sm">Guards<input className="mt-1 w-full rounded-md border px-3 py-2" type="number" value={form.guardsRequired} onChange={(e) => set("guardsRequired", Number(e.target.value))} /></label>
                <label className="text-sm">Supervisors<input className="mt-1 w-full rounded-md border px-3 py-2" type="number" value={form.supervisorsRequired} onChange={(e) => set("supervisorsRequired", Number(e.target.value))} /></label>
                <label className="text-sm">Gender preference
                  <select className="mt-1 w-full rounded-md border px-3 py-2" value={form.genderPreference} onChange={(e) => set("genderPreference", e.target.value)}>
                    <option value="any">Any</option>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="mixed">Mixed</option>
                  </select>
                </label>
                <label className="text-sm">Shift duration (hours)<input className="mt-1 w-full rounded-md border px-3 py-2" type="number" value={form.shiftDurationHours} onChange={(e) => set("shiftDurationHours", Number(e.target.value))} /></label>
                <label className="text-sm">Shift type
                  <select className="mt-1 w-full rounded-md border px-3 py-2" value={form.shiftType} onChange={(e) => set("shiftType", e.target.value)}>
                    <option value="day">Day</option>
                    <option value="night">Night</option>
                    <option value="rotational">Rotational</option>
                  </select>
                </label>
                <label className="text-sm">Start date<input className="mt-1 w-full rounded-md border px-3 py-2" type="date" value={form.startDate} onChange={(e) => set("startDate", e.target.value)} /></label>
                <label className="text-sm">Contract months<input className="mt-1 w-full rounded-md border px-3 py-2" type="number" value={form.contractMonths} onChange={(e) => set("contractMonths", Number(e.target.value))} /></label>
                <Textarea className="md:col-span-2" placeholder="Coverage notes" value={form.coverageNotes} onChange={(e) => set("coverageNotes", e.target.value)} />
                <Textarea className="md:col-span-2" placeholder="Training / qualification requirements" value={form.trainingRequirements} onChange={(e) => set("trainingRequirements", e.target.value)} />
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setStep(2)}>Back</Button>
                <Button onClick={() => setStep(4)}>Continue</Button>
              </div>
            </>
          )}
          {step === 4 && (
            <>
              <h2 className="text-xl font-semibold">Site-specific requirements</h2>
              <Textarea placeholder="Site requirements" value={form.siteRequirements} onChange={(e) => set("siteRequirements", e.target.value)} />
              <Textarea placeholder="Access instructions" value={form.accessInstructions} onChange={(e) => set("accessInstructions", e.target.value)} />
              <p className="text-xs text-slategray">Supporting documents can be uploaded after account provisioning via secure signed URLs.</p>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setStep(3)}>Back</Button>
                <Button onClick={() => setStep(5)}>Review</Button>
              </div>
            </>
          )}
          {step === 5 && (
            <>
              <h2 className="text-xl font-semibold">Review & submit</h2>
              <pre className="overflow-auto rounded-xl bg-cloud p-4 text-xs">{JSON.stringify(form, null, 2)}</pre>
              {error && <p className="text-sm text-red-600">{error}</p>}
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setStep(4)}>Back</Button>
                <Button onClick={() => void submit()}>Submit request</Button>
              </div>
            </>
          )}
          {step === 6 && result && (
            <div>
              <h2 className="text-xl font-semibold text-emerald-700">Request submitted</h2>
              <p className="mt-2 text-sm">Your request ID is <strong>{result.requestCode}</strong>.</p>
              <p className="mt-2 text-sm text-slategray">Status workflow: Submitted → Under Review → Site Survey → Quotation Sent → Negotiation → Contract Approved → Workforce Assigned → Deployment Active.</p>
              <p className="mt-2 text-sm">Confirmation will be emailed via the configured provider.</p>
            </div>
          )}
        </Card>
      </section>
    </div>
  );
}