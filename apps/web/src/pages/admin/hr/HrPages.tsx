import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus } from "lucide-react";
import { useState } from "react";
import { DataTable } from "@/components/admin/DataTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { confirmAction } from "@/components/ui/confirm-modal";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export function LeaveRequestsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({ queryKey: ["hr-leave-requests"], queryFn: () => api<{ requests: any[] }>("/hr/admin/leave-requests") });
  const { data: empData } = useQuery({ enabled: open, queryKey: ["admin-employees", "active"], queryFn: () => api<{ employees: any[] }>("/employees/admin?status=active") });
  const { data: typesData } = useQuery({ enabled: open, queryKey: ["hr-leave-policies"], queryFn: () => api<{ policies: any[] }>("/hr/admin/leave-policies") });

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/hr/admin/leave-requests", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Leave request recorded");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["hr-leave-requests"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "approved" | "rejected" }) =>
      api(`/leave/${id}/review`, { method: "POST", json: { status } }),
    onSuccess: () => {
      toast.success("Leave reviewed; balances and replacement needs updated");
      void qc.invalidateQueries({ queryKey: ["hr-leave-requests"] });
      void qc.invalidateQueries({ queryKey: ["hr-leave-balances"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "leave_type", header: "Leave Type" },
    { accessorKey: "start_date", header: "Period", cell: ({ row }) => `${row.original.start_date} → ${row.original.end_date}` },
    { accessorKey: "reason", header: "Reason" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Review",
      cell: ({ row }) =>
        row.original.status === "pending" && can("hr", "approve") ? (
          <div className="flex gap-1">
            <Button size="sm" onClick={() => reviewMutation.mutate({ id: row.original.id, status: "approved" })}>Approve</Button>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                const ok = await confirmAction({
                  title: "Reject Leave Request",
                  description: `Reject ${row.original.leave_type} leave request for ${row.original.full_name} (${row.original.start_date} → ${row.original.end_date})?`,
                  confirmText: "Reject Leave",
                  variant: "danger",
                });
                if (ok) reviewMutation.mutate({ id: row.original.id, status: "rejected" });
              }}
            >
              Reject
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leave Requests"
        description="Manage employee leave requests, approvals and automatic replacement triggers."
        breadcrumbs={[{ label: "HR & Leave" }, { label: "Leave Requests" }]}
        actions={
          can("hr", "create") ? (
            <Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> Record Leave</Button>
          ) : null
        }
      />

      {open && (
        <Card>
          <form
            className="grid gap-3 md:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({
                employeeId: fd.get("employeeId"),
                leaveTypeId: fd.get("leaveTypeId"),
                startDate: fd.get("startDate"),
                endDate: fd.get("endDate"),
                reason: fd.get("reason"),
              });
            }}
          >
            <select name="employeeId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Employee *</option>
              {(empData?.employees ?? []).map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
            </select>
            <select name="leaveTypeId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Leave Type *</option>
              {(typesData?.policies ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <Input name="startDate" type="date" required />
            <Input name="endDate" type="date" required />
            <Input name="reason" placeholder="Reason *" className="md:col-span-3" required />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Submit</Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable data={data?.requests ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function LeaveBalancesPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["hr-leave-balances"], queryFn: () => api<{ balances: any[] }>("/hr/admin/leave-balances") });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "leave_type", header: "Leave Type" },
    { accessorKey: "balance_days", header: "Remaining Balance (Days)" },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Leave Balances" description="Employee leave balances updated transactionally on approval." breadcrumbs={[{ label: "HR & Leave", to: "/app/admin/hr" }, { label: "Balances" }]} />
      <DataTable data={data?.balances ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function LeavePoliciesPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["hr-leave-policies"], queryFn: () => api<{ policies: any[] }>("/hr/admin/leave-policies") });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "code", header: "Code", cell: ({ row }) => <span className="font-mono text-xs font-semibold">{row.original.code}</span> },
    { accessorKey: "name", header: "Leave Type" },
    { accessorKey: "annual_quota", header: "Annual Quota (Days)" },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Leave Policies" description="Configured leave types and annual entitlements." breadcrumbs={[{ label: "HR & Leave", to: "/app/admin/hr" }, { label: "Policies" }]} />
      <DataTable data={data?.policies ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function HolidayCalendarPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({ queryKey: ["hr-holidays"], queryFn: () => api<{ holidays: any[] }>("/hr/admin/holidays") });
  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/hr/admin/holidays", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Holiday added");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["hr-holidays"] });
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "holiday_date", header: "Date" },
    { accessorKey: "name", header: "Holiday Name" },
    { accessorKey: "holiday_type", header: "Type", cell: ({ row }) => <StatusBadge status="info" label={row.original.holiday_type} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Holiday Calendar"
        description="National, state and branch-specific holidays."
        breadcrumbs={[{ label: "HR & Leave", to: "/app/admin/hr" }, { label: "Holiday Calendar" }]}
        actions={can("hr", "create") ? <Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> Add Holiday</Button> : null}
      />
      {open && (
        <Card>
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({ name: fd.get("name"), holidayDate: fd.get("holidayDate"), holidayType: fd.get("holidayType") });
            }}
          >
            <Input name="name" placeholder="Holiday Name *" required />
            <Input name="holidayDate" type="date" required />
            <select name="holidayType" className="h-10 rounded-lg border border-navy/15 px-3 text-sm">
              <option value="national">National</option>
              <option value="state">State</option>
              <option value="branch">Branch</option>
            </select>
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        </Card>
      )}
      <DataTable data={data?.holidays ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function GrievancesPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["hr-grievances"], queryFn: () => api<{ grievances: any[] }>("/hr/admin/grievances") });

  const resolveMutation = useMutation({
    mutationFn: (id: string) => api(`/hr/admin/grievances/${id}/resolve`, { method: "POST", json: { resolution: "Resolved by HR" } }),
    onSuccess: () => {
      toast.success("Grievance resolved");
      void qc.invalidateQueries({ queryKey: ["hr-grievances"] });
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "grievance_code", header: "ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.grievance_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "category", header: "Category" },
    { accessorKey: "description", header: "Details" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Action",
      cell: ({ row }) =>
        row.original.status !== "resolved" && can("hr", "manage_confidential") ? (
          <Button size="sm" onClick={() => resolveMutation.mutate(row.original.id)}>Resolve</Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Employee Grievances" description="Confidential grievance handling restricted to authorized HR personnel." breadcrumbs={[{ label: "HR & Leave", to: "/app/admin/hr" }, { label: "Grievances" }]} />
      <DataTable data={data?.grievances ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}
