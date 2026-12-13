import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, UserCheck } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { DataTable } from "@/components/admin/DataTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Textarea } from "@/components/ui/textarea";
import type { JobListing } from "@sentricore/shared";

const JobDetails = lazy(() => import("@/components/public/JobDetails"));
type JobDraft = JobListing & { id?: string };

export function JobListingsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<JobDraft | null>(null);
  const refreshJobs = () => {
    void qc.invalidateQueries({ queryKey: ["recruitment-jobs"] });
    void qc.invalidateQueries({ queryKey: ["public-live", "/public/jobs"] });
  };

  const { data, isLoading, error } = useQuery({
    queryKey: ["recruitment-jobs"],
    queryFn: () => api<{ jobs: any[] }>("/recruitment/jobs"),
  });

  const saveMutation = useMutation({
    mutationFn: ({ id, title, location, designation, vacancies, salary_range, description, qualifications }: JobDraft) =>
      api(id ? `/recruitment/jobs/${id}` : "/recruitment/jobs", {
        method: id ? "PUT" : "POST",
        json: { title, location, designation, vacancies, salary_range, description, qualifications },
      }),
    onSuccess: (_, job) => {
      toast.success(job.id ? "Job listing updated" : "Job listing created");
      setDraft(null);
      refreshJobs();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const toggleMutation = useMutation({
    mutationFn: (id: string) => api(`/recruitment/jobs/${id}/toggle-publish`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Publish status updated");
      refreshJobs();
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "job_code", header: "Job ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.job_code || row.original.id.slice(0, 8)}</span> },
    { accessorKey: "title", header: "Title" },
    { accessorKey: "designation", header: "Designation", cell: ({ row }) => row.original.designation || "Not specified" },
    { accessorKey: "location", header: "Location" },
    { accessorKey: "vacancies", header: "Vacancies", cell: ({ row }) => row.original.vacancies ?? "Not specified" },
    { accessorKey: "applicant_count", header: "Applicants" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => (
        <div className="flex gap-2">
          {can("recruitment", "edit") && (
            <Button size="sm" variant="outline" disabled={!!draft} onClick={() => {
              setDraft(row.original);
              document.getElementById("job-listings")?.scrollIntoView({ block: "start" });
            }}>Edit</Button>
          )}
          {can("recruitment", "publish") && (
            <Button size="sm" variant="outline" onClick={() => toggleMutation.mutate(row.original.id)}>
              {row.original.published === 1 ? "Close" : "Publish"}
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div id="job-listings" className="space-y-6">
      <PageHeader
        title="Job Listings"
        description="Manage security & operations vacancies and public career postings."
        breadcrumbs={[{ label: "Recruitment" }, { label: "Job Listings" }]}
        actions={
          can("recruitment", "create") ? (
            <Button disabled={!!draft} onClick={() => setDraft({ title: "", location: "", description: "" })} className="gap-1.5">
              <Plus className="h-4 w-4" /> Post Job
            </Button>
          ) : null
        }
      />

      {draft && (
        <Card>
          <CardTitle className="mb-4">{draft.id ? "Edit Job Listing" : "Create Job Listing"}</CardTitle>
          <form
            className="grid gap-4 md:grid-cols-3"
            onSubmit={e => {
              e.preventDefault();
              if (!saveMutation.isPending) saveMutation.mutate(draft);
            }}
          >
            <Input label="Job title" name="title" required value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} />
            <Input label="Designation" name="designation" value={draft.designation ?? ""} onChange={e => setDraft({ ...draft, designation: e.target.value })} />
            <Input label="Location" name="location" required value={draft.location} onChange={e => setDraft({ ...draft, location: e.target.value })} />
            <Input label="Vacancies" name="vacancies" type="number" min={1} value={draft.vacancies ?? ""}
              onChange={e => setDraft({ ...draft, vacancies: e.target.value ? Number(e.target.value) : null })} />
            <Input label="Salary range" name="salary_range" value={draft.salary_range ?? ""} onChange={e => setDraft({ ...draft, salary_range: e.target.value })} />
            <Textarea label="Job description (Markdown)" name="description" required rows={12} containerClassName="col-span-full"
              value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })} aria-describedby="job-format" />
            <p id="job-format" className="col-span-full text-sm leading-relaxed">
              Use a blank line between paragraphs, ## for headings, **bold** for emphasis and - or 1. at the start of each list item.
              Add Job type:, Experience: and Shift: on separate lines to include these details in the summary.
            </p>
            <Textarea label="Qualifications (optional)" name="qualifications" containerClassName="col-span-full"
              value={draft.qualifications ?? ""} onChange={e => setDraft({ ...draft, qualifications: e.target.value })} />
            <div className="col-span-full min-w-0 rounded-md border bg-white p-4">
              <h3 className="mb-3 text-sm font-semibold text-[#595959]">Public listing preview</h3>
              <Suspense fallback={null}><JobDetails job={draft} /></Suspense>
            </div>
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={saveMutation.isPending} onClick={() => setDraft(null)}>Cancel</Button>
              <Button type="submit" disabled={saveMutation.isPending}>{draft.id ? "Save changes" : "Publish Vacancy"}</Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable data={data?.jobs ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function ApplicationsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["recruitment-applications"],
    queryFn: () => api<{ applications: any[] }>("/recruitment/applications"),
  });
  const { data: jobsData } = useQuery({ enabled: open,
    queryKey: ["recruitment-jobs"],
    queryFn: () => api<{ jobs: any[] }>("/recruitment/jobs"),
  });

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/recruitment/applications", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Application registered");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["recruitment-applications"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const stageMutation = useMutation({
    mutationFn: ({ id, stage }: { id: string; stage: string }) =>
      api(`/recruitment/applications/${id}/stage`, { method: "POST", json: { stage } }),
    onSuccess: () => {
      toast.success("Candidate stage updated");
      void qc.invalidateQueries({ queryKey: ["recruitment-applications"] });
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "applicant_code", header: "Applicant ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.applicant_code || row.original.id.slice(0, 8)}</span> },
    {
      accessorKey: "applicant_name",
      header: "Candidate",
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.applicant_name}</p>
          <p className="text-xs text-slategray">{row.original.email} · {row.original.phone}</p>
        </div>
      ),
    },
    { accessorKey: "job_title", header: "Position" },
    { accessorKey: "source", header: "Source", cell: ({ row }) => row.original.source || "website" },
    { accessorKey: "stage", header: "Stage", cell: ({ row }) => <StatusBadge status={row.original.stage || row.original.status} /> },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) =>
        can("recruitment", "edit") && !row.original.converted_employee_id ? (
          <select
            aria-label="Update candidate stage"
            value={row.original.stage || "applied"}
            onChange={(e) => stageMutation.mutate({ id: row.original.id, stage: e.target.value })}
            className="h-8 rounded border border-navy/15 px-2 text-xs"
          >
            {["applied", "screening", "shortlisted", "interview_scheduled", "interviewed", "selected", "verification", "onboarding", "hired", "rejected"].map((st) => (
              <option key={st} value={st}>{st.replaceAll("_", " ")}</option>
            ))}
          </select>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Applications"
        description="Register and track job applicants across all open vacancies."
        breadcrumbs={[{ label: "Recruitment", to: "/app/admin/recruitment" }, { label: "Applications" }]}
        actions={
          can("recruitment", "create") ? (
            <Button onClick={() => setOpen((v) => !v)} className="gap-1.5">
              <Plus className="h-4 w-4" /> Register Applicant
            </Button>
          ) : null
        }
      />

      {open && (
        <Card>
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({
                jobListingId: fd.get("jobListingId"),
                applicantName: fd.get("applicantName"),
                email: fd.get("email"),
                phone: fd.get("phone"),
                experienceYears: Number(fd.get("experienceYears") || 0),
                qualifications: fd.get("qualifications") || undefined,
              });
            }}
          >
            <select name="jobListingId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Select Job Vacancy *</option>
              {(jobsData?.jobs ?? []).map((j) => (
                <option key={j.id} value={j.id}>{j.title} ({j.location})</option>
              ))}
            </select>
            <Input name="applicantName" placeholder="Applicant Full Name *" required />
            <Input name="email" type="email" placeholder="Email *" required />
            <Input name="phone" placeholder="Phone *" required />
            <Input name="experienceYears" type="number" min={0} placeholder="Experience (Years)" />
            <Input name="qualifications" placeholder="Qualifications" />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Save Application</Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable data={data?.applications ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function CandidatePipelinePage() {
  const { data } = useQuery({
    queryKey: ["recruitment-applications"],
    queryFn: () => api<{ applications: any[] }>("/recruitment/applications"),
  });
  const apps = data?.applications ?? [];
  const stages = ["applied", "screening", "shortlisted", "interview_scheduled", "selected", "hired", "rejected"];

  return (
    <div className="space-y-6">
      <PageHeader title="Candidate Pipeline" description="Stage-by-stage recruitment funnel." breadcrumbs={[{ label: "Recruitment", to: "/app/admin/recruitment" }, { label: "Candidate Pipeline" }]} />
      <div className="grid gap-4 md:grid-cols-4">
        {stages.map((st) => {
          const list = apps.filter((a) => (a.stage || "applied") === st);
          return (
            <Card key={st} className="space-y-2">
              <div className="flex items-center justify-between border-b border-navy/10 pb-2">
                <span className="text-xs font-bold uppercase">{st.replaceAll("_", " ")}</span>
                <span className="rounded-full bg-royal/10 px-2 py-0.5 text-xs font-bold text-royal">{list.length}</span>
              </div>
              {list.length === 0 ? (
                <p className="text-xs text-slategray">No candidates</p>
              ) : (
                list.map((a) => (
                  <div key={a.id} className="rounded-lg border border-navy/10 p-2 text-xs">
                    <p className="font-semibold">{a.applicant_name}</p>
                    <p className="text-slategray">{a.job_title}</p>
                  </div>
                ))
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}

export function InterviewsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["recruitment-interviews"],
    queryFn: () => api<{ interviews: any[] }>("/recruitment/interviews"),
  });
  const { data: appsData } = useQuery({ enabled: open,
    queryKey: ["recruitment-applications"],
    queryFn: () => api<{ applications: any[] }>("/recruitment/applications"),
  });

  const scheduleMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/recruitment/interviews", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Interview scheduled");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["recruitment-interviews"] });
    },
  });

  const resultMutation = useMutation({
    mutationFn: ({ id, result }: { id: string; result: "passed" | "failed" }) =>
      api(`/recruitment/interviews/${id}/result`, { method: "POST", json: { result, score: result === "passed" ? 85 : 40 } }),
    onSuccess: () => {
      toast.success("Interview result recorded");
      void qc.invalidateQueries({ queryKey: ["recruitment-interviews"] });
      void qc.invalidateQueries({ queryKey: ["recruitment-applications"] });
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "applicant_name", header: "Candidate" },
    { accessorKey: "job_title", header: "Position" },
    { accessorKey: "scheduled_at", header: "Date/Time", cell: ({ row }) => new Date(row.original.scheduled_at).toLocaleString() },
    { accessorKey: "interview_type", header: "Type" },
    { accessorKey: "result", header: "Result", cell: ({ row }) => <StatusBadge status={row.original.result} /> },
    {
      id: "actions",
      header: "Record Result",
      cell: ({ row }) =>
        row.original.result === "pending" && can("recruitment", "edit") ? (
          <div className="flex gap-1">
            <Button size="sm" onClick={() => resultMutation.mutate({ id: row.original.id, result: "passed" })}>Pass</Button>
            <Button size="sm" variant="outline" onClick={() => resultMutation.mutate({ id: row.original.id, result: "failed" })}>Fail</Button>
          </div>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Interviews"
        description="Schedule candidate assessments and record interview outcomes."
        breadcrumbs={[{ label: "Recruitment", to: "/app/admin/recruitment" }, { label: "Interviews" }]}
        actions={
          can("recruitment", "create") ? (
            <Button onClick={() => setOpen((v) => !v)} className="gap-1.5">
              <Plus className="h-4 w-4" /> Schedule Interview
            </Button>
          ) : null
        }
      />

      {open && (
        <Card>
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              scheduleMutation.mutate({
                applicationId: fd.get("applicationId"),
                scheduledAt: fd.get("scheduledAt"),
                location: fd.get("location"),
              });
            }}
          >
            <select name="applicationId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Select Candidate *</option>
              {(appsData?.applications ?? []).map((a) => (
                <option key={a.id} value={a.id}>{a.applicant_name} — {a.job_title}</option>
              ))}
            </select>
            <Input name="scheduledAt" type="datetime-local" required />
            <Input name="location" placeholder="Location / Branch Office" defaultValue="Branch HQ" />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Schedule</Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable data={data?.interviews ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function OnboardingPage() {
  const { can } = useAuth();
  const qc = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ["recruitment-applications"],
    queryFn: () => api<{ applications: any[] }>("/recruitment/applications"),
  });

  const convertMutation = useMutation({
    mutationFn: (id: string) => api(`/recruitment/applications/${id}/convert-to-employee`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Candidate converted to Employee record");
      void qc.invalidateQueries({ queryKey: ["recruitment-applications"] });
      void qc.invalidateQueries({ queryKey: ["admin-employees"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const selected = (data?.applications ?? []).filter((a) =>
    ["selected", "verification", "onboarding", "hired"].includes(a.stage || a.status),
  );

  const columns: ColumnDef<any>[] = [
    { accessorKey: "applicant_name", header: "Candidate" },
    { accessorKey: "job_title", header: "Role" },
    { accessorKey: "stage", header: "Stage", cell: ({ row }) => <StatusBadge status={row.original.stage || row.original.status} /> },
    {
      id: "actions",
      header: "Onboarding",
      cell: ({ row }) =>
        !row.original.converted_employee_id && can("employees", "create") ? (
          <Button size="sm" onClick={() => convertMutation.mutate(row.original.id)} className="gap-1">
            <UserCheck className="h-3.5 w-3.5" /> Convert to Employee
          </Button>
        ) : (
          <span className="text-xs font-medium text-emerald-700">Employee Created</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Candidate Onboarding" description="Convert selected candidates into verified employee records without duplication." breadcrumbs={[{ label: "Recruitment", to: "/app/admin/recruitment" }, { label: "Onboarding" }]} />
      <DataTable data={selected} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}
