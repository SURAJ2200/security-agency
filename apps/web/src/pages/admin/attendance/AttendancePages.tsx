import { AttendanceLocation } from "@/components/admin/AttendanceLocation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Lock, Plus, Unlock } from "lucide-react";
import { useState } from "react";
import { DataTable } from "@/components/admin/DataTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export function LiveAttendancePage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [review, setReview] = useState<any>(null);
  const [remarks, setRemarks] = useState("");

  const reviewMutation = useMutation({
    mutationFn: (decision: string) =>
      api(`/attendance/admin/records/${review.id}/review`, {
        method: "POST",
        json: { decision, remarks }
      }),
    onSuccess: () => {
      toast.success("Attendance reviewed successfully");
      setReview(null);
      setRemarks("");
      void qc.invalidateQueries({
        predicate: ({ queryKey }) => {
          const key = String(queryKey[0] ?? "");
          return key.startsWith("attendance-") ||
            key.includes("dashboard") ||
            key.includes("timesheet") ||
            key.includes("live-operations");
        },
      });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ["attendance-live"],
    queryFn: () => api<{ summary: any; records: any[] }>("/attendance/admin/live"),
  });

  const s = data?.summary ?? {};
  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "site_name", header: "Site" },
    { accessorKey: "type", header: "Event", cell: ({ row }) => <span className="capitalize">{row.original.type.replace("_", " ")}</span> },
    { accessorKey: "recorded_at", header: "Timestamp", cell: ({ row }) => new Date(row.original.recorded_at).toLocaleString() },
    { accessorKey: "source", header: "Source", cell: ({ row }) => <StatusBadge status={row.original.source === "admin_manual" ? "warning" : "info"} label={row.original.source} /> },
    {
      id: "location",
      header: "GPS Location",
      cell: ({ row }) => <AttendanceLocation record={row.original} />,
    },
    { accessorKey: "validation_status", header: "Verification", cell: ({ row }) => <StatusBadge status={row.original.validation_status} /> },
    {
      id: "review",
      header: "Actions",
      cell: ({ row }) => (
        <Button size="sm" variant="outline"
          className="cursor-pointer"
          onClick={() => {
            setReview(row.original);
            setRemarks("");
          }}>
          Review
        </Button>
      )
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Live Attendance" description="Real-time check-in/check-out stream with verification source." breadcrumbs={[{ label: "Attendance" }, { label: "Live Attendance" }]} />
      <div className="grid gap-4 sm:grid-cols-4">
        <Card><p className="text-xs text-slategray">Scheduled Today</p><p className="mt-1 text-2xl font-bold">{s.scheduled ?? 0}</p></Card>
        <Card><p className="text-xs text-slategray">Checked In</p><p className="mt-1 text-2xl font-bold text-emerald-600">{s.checkedIn ?? 0}</p></Card>
        <Card><p className="text-xs text-slategray">Pending Verification</p><p className="mt-1 text-2xl font-bold text-amber-600">{s.pendingVerification ?? 0}</p></Card>
        <Card><p className="text-xs text-slategray">Admin Manual Entries</p><p className="mt-1 text-2xl font-bold">{s.manualEntries ?? 0}</p></Card>
      </div>
      {review && (
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <CardTitle>Attendance Review</CardTitle>
            <Button variant="outline" onClick={() => setReview(null)}>
              Close
            </Button>
          </div>

          <p className="font-semibold">
            {review.full_name} — {review.employee_code}
          </p>

          <p>{review.site_name}</p>
          <p>{new Date(review.recorded_at).toLocaleString()}</p>
          <StatusBadge status={review.validation_status} />

          <AttendanceLocation record={review} />

          <p>QR: {review.qr_verified ? "Verified" : "Not verified"}</p>
          <p>{review.notes || "No additional notes"}</p>

          {review.verified_by_name && (
            <p>Reviewed by: {review.verified_by_name}</p>
          )}

          {review.verification_remarks && (
            <p>Remarks: {review.verification_remarks}</p>
          )}

          {can("attendance", "approve") &&
            ["pending", "needs_review", "pending_verification"]
              .includes(review.validation_status) && (
            <div className="space-y-3">
              <textarea
                className="w-full rounded-lg border p-3 text-sm"
                placeholder="Optional for approval, required for rejection"
                value={remarks}
                onChange={e => setRemarks(e.target.value)}
              />
              <div className="flex gap-3">
                <Button
                  className="cursor-pointer bg-green-700 text-white"
                  disabled={reviewMutation.isPending}
                  onClick={() => reviewMutation.mutate("approved")}>
                  Approve
                </Button>
                <Button
                  className="cursor-pointer bg-red-600 text-white"
                  disabled={!remarks.trim() || reviewMutation.isPending}
                  onClick={() => reviewMutation.mutate("rejected")}>
                  Reject
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      <DataTable data={data?.records ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function DailyAttendancePage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["attendance-daily", date],
    queryFn: () => api<{ records: any[] }>(`/attendance/admin/daily?date=${date}`),
  });
  const { data: empData } = useQuery({ queryKey: ["admin-employees", "active"], queryFn: () => api<{ employees: any[] }>("/employees/admin?status=active"), enabled: open });
  const { data: siteData } = useQuery({ queryKey: ["admin-client-sites"], queryFn: () => api<{ sites: any[] }>("/clients/admin/all-sites"), enabled: open });

  const manualMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/attendance/admin/manual", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Manual attendance recorded (labeled admin_manual)");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["attendance-daily"] });
      void qc.invalidateQueries({ queryKey: ["attendance-live"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "site_name", header: "Site" },
    { accessorKey: "type", header: "Type" },
    { accessorKey: "source", header: "Source", cell: ({ row }) => <StatusBadge status={row.original.source === "admin_manual" ? "warning" : "info"} label={row.original.source} /> },
    { accessorKey: "validation_status", header: "Verification", cell: ({ row }) => <StatusBadge status={row.original.validation_status} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daily Attendance"
        description="View daily attendance logs or record authorized manual attendance with reason."
        breadcrumbs={[{ label: "Attendance", to: "/app/admin/attendance" }, { label: "Daily Attendance" }]}
        actions={
          can("attendance", "create") ? (
            <Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> Manual Entry</Button>
          ) : null
        }
      />

      {open && (
        <Card>
          <CardTitle className="mb-3">Record Manual Attendance (Admin Override)</CardTitle>
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              manualMutation.mutate({
                employeeId: fd.get("employeeId"),
                siteId: fd.get("siteId"),
                type: fd.get("type"),
                date: fd.get("date"),
                time: fd.get("time"),
                reason: fd.get("reason"),
              });
            }}
          >
            <select name="employeeId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Employee *</option>
              {(empData?.employees ?? []).map((e) => <option key={e.id} value={e.id}>{e.employee_code} — {e.full_name}</option>)}
            </select>
            <select name="siteId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Site *</option>
              {(siteData?.sites ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select name="type" className="h-10 rounded-lg border border-navy/15 px-3 text-sm">
              <option value="check_in">Check In</option>
              <option value="check_out">Check Out</option>
            </select>
            <Input name="date" type="date" defaultValue={date} required />
            <Input name="time" type="time" defaultValue="08:00" required />
            <Input name="reason" placeholder="Mandatory Reason *" required />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Record</Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable
        data={data?.records ?? []}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        toolbarExtra={<Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-9 w-40" />}
      />
    </div>
  );
}

export function MonthlyAttendancePage() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const { data, isLoading, error } = useQuery({
    queryKey: ["attendance-monthly", month],
    queryFn: () => api<{ summary: any[] }>(`/attendance/admin/monthly?month=${month}`),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "designation", header: "Designation" },
    { accessorKey: "present_days", header: "Present Days" },
    { accessorKey: "overtime_minutes", header: "Overtime (min)" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Monthly Attendance" description="Employee-wise monthly payable attendance summary." breadcrumbs={[{ label: "Attendance", to: "/app/admin/attendance" }, { label: "Monthly" }]} />
      <DataTable
        data={data?.summary ?? []}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        exportFilename={`attendance-${month}.csv`}
        toolbarExtra={<Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="h-9 w-40" />}
      />
    </div>
  );
}

export function AttendanceCorrectionsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["attendance-corrections"],
    queryFn: () => api<{ corrections: any[] }>("/attendance/admin/corrections"),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "approved" | "rejected" }) =>
      api(`/attendance/admin/corrections/${id}/review`, { method: "POST", json: { status } }),
    onSuccess: () => {
      toast.success("Correction reviewed");
      void qc.invalidateQueries({ queryKey: ["attendance-corrections"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "shift_date", header: "Date" },
    { accessorKey: "proposed_status", header: "Proposed" },
    { accessorKey: "reason", header: "Reason" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Review",
      cell: ({ row }) =>
        row.original.status === "pending" && can("attendance", "approve") ? (
          <div className="flex gap-1">
            <Button size="sm" onClick={() => reviewMutation.mutate({ id: row.original.id, status: "approved" })}>Approve</Button>
            <Button size="sm" variant="outline" onClick={() => reviewMutation.mutate({ id: row.original.id, status: "rejected" })}>Reject</Button>
          </div>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Attendance Corrections" description="Review and approve attendance correction requests with full audit trail." breadcrumbs={[{ label: "Attendance", to: "/app/admin/attendance" }, { label: "Corrections" }]} />
      <DataTable data={data?.corrections ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function OvertimePage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["attendance-overtime"],
    queryFn: () => api<{ overtime: any[] }>("/attendance/admin/overtime"),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "approved" | "rejected" }) =>
      api(`/attendance/admin/overtime/${id}/review`, { method: "POST", json: { status } }),
    onSuccess: () => {
      toast.success("Overtime reviewed");
      void qc.invalidateQueries({ queryKey: ["attendance-overtime"] });
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "shift_date", header: "Date" },
    { accessorKey: "requested_hours", header: "Requested Hrs" },
    { accessorKey: "approved_hours", header: "Approved Hrs" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Action",
      cell: ({ row }) =>
        row.original.status === "pending" && can("attendance", "approve") ? (
          <Button size="sm" onClick={() => reviewMutation.mutate({ id: row.original.id, status: "approved" })}>Approve</Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Overtime Management" description="Review and approve overtime hours for payroll." breadcrumbs={[{ label: "Attendance", to: "/app/admin/attendance" }, { label: "Overtime" }]} />
      <DataTable data={data?.overtime ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function AttendanceFinalizationPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [periodMonth, setPeriodMonth] = useState(new Date().toISOString().slice(0, 7));

  const { data, isLoading, error } = useQuery({
    queryKey: ["attendance-periods"],
    queryFn: () => api<{ periods: any[] }>("/attendance/admin/periods"),
  });

  const finalizeMutation = useMutation({
    mutationFn: (month: string) => api("/attendance/admin/periods/finalize", { method: "POST", json: { periodMonth: month } }),
    onSuccess: () => {
      toast.success("Attendance period finalized and locked for payroll");
      void qc.invalidateQueries({ queryKey: ["attendance-periods"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const reopenMutation = useMutation({
    mutationFn: (month: string) => api("/attendance/admin/periods/reopen", { method: "POST", json: { periodMonth: month, reason: "HR authorized adjustment" } }),
    onSuccess: () => {
      toast.success("Period reopened");
      void qc.invalidateQueries({ queryKey: ["attendance-periods"] });
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "period_month", header: "Period" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    { accessorKey: "finalized_by_name", header: "Finalized By", cell: ({ row }) => row.original.finalized_by_name || "—" },
    { accessorKey: "finalized_at", header: "Finalized At", cell: ({ row }) => row.original.finalized_at ? new Date(row.original.finalized_at).toLocaleString() : "—" },
    {
      id: "actions",
      header: "Action",
      cell: ({ row }) =>
        row.original.status === "finalized" && can("attendance", "reopen") ? (
          <Button size="sm" variant="outline" onClick={() => reopenMutation.mutate(row.original.period_month)} className="gap-1">
            <Unlock className="h-3.5 w-3.5" /> Reopen
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Attendance Finalization" description="Lock monthly attendance periods as approved input for payroll and billing." breadcrumbs={[{ label: "Attendance", to: "/app/admin/attendance" }, { label: "Finalization" }]} />
      {can("attendance", "finalize") && (
        <Card className="flex flex-wrap items-center gap-3">
          <Input type="month" value={periodMonth} onChange={(e) => setPeriodMonth(e.target.value)} className="w-44" />
          <Button onClick={() => finalizeMutation.mutate(periodMonth)} disabled={finalizeMutation.isPending} className="gap-1.5">
            <Lock className="h-4 w-4" /> Finalize Period
          </Button>
        </Card>
      )}
      <DataTable data={data?.periods ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}
