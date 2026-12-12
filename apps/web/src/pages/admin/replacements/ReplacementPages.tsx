import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { UserCheck } from "lucide-react";
import { useState } from "react";
import { DataTable } from "@/components/admin/DataTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";

export function ReplacementRequestsPage() {
  const qc = useQueryClient();
  const [selectedReq, setSelectedReq] = useState<any | null>(null);
  const [suggestions, setSuggestions] = useState<any[]>([]);

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-replacements"],
    queryFn: () => api<{ replacements: any[] }>("/replacements"),
  });

  const loadSuggestions = async (req: any) => {
    setSelectedReq(req);
    const d = await api<{ suggestions: any[] }>(`/replacements/${req.id}/suggestions`);
    setSuggestions(d.suggestions);
  };

  const assignMutation = useMutation({
    mutationFn: ({ id, employeeId }: { id: string; employeeId: string }) =>
      api(`/replacements/${id}/assign`, { method: "POST", json: { employeeId } }),
    onSuccess: () => {
      toast.success("Replacement assigned transactionally");
      setSelectedReq(null);
      setSuggestions([]);
      void qc.invalidateQueries({ queryKey: ["admin-replacements"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "site_name", header: "Site" },
    { accessorKey: "reason", header: "Reason" },
    { accessorKey: "suggested_name", header: "Assigned Replacement", cell: ({ row }) => row.original.suggested_name || "—" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Action",
      cell: ({ row }) =>
        row.original.status === "open" ? (
          <Button size="sm" variant="outline" onClick={() => loadSuggestions(row.original)}>Find Eligible Guard</Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Replacement Requests" description="Resolve uncovered shifts and leave gaps with eligible replacement personnel." breadcrumbs={[{ label: "Replacement Management" }, { label: "Requests" }]} />
      {selectedReq && (
        <Card>
          <CardTitle className="mb-3">Eligible Candidates for {selectedReq.site_name}</CardTitle>
          <div className="space-y-2">
            {suggestions.length === 0 ? (
              <p className="text-sm text-slategray">No eligible candidates available.</p>
            ) : (
              suggestions.map((s) => (
                <div key={s.id} className="flex items-center justify-between rounded-lg border border-navy/10 px-3 py-2 text-sm">
                  <span>{s.full_name} · {s.designation}</span>
                  <Button size="sm" onClick={() => assignMutation.mutate({ id: selectedReq.id, employeeId: s.id })}>
                    <UserCheck className="mr-1 h-3.5 w-3.5" /> Assign
                  </Button>
                </div>
              ))
            )}
          </div>
        </Card>
      )}
      <DataTable data={data?.replacements ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function AvailableReplacementWorkforcePage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["workforce-availability"],
    queryFn: () => api<{ workforce: any[] }>("/deployments/availability"),
  });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "designation", header: "Designation" },
    { accessorKey: "verification_status", header: "Verification", cell: ({ row }) => <StatusBadge status={row.original.verification_status} /> },
    { accessorKey: "active_assignments", header: "Active Sites" },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Available Workforce" description="Eligible personnel pool for immediate replacement assignments." breadcrumbs={[{ label: "Replacement Management", to: "/app/admin/replacements" }, { label: "Available Workforce" }]} />
      <DataTable data={data?.workforce ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function ReplacementApprovalPage() {
  return <ReplacementRequestsPage />;
}

export function ReplacementHistoryPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-replacements"],
    queryFn: () => api<{ replacements: any[] }>("/replacements"),
  });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "site_name", header: "Site" },
    { accessorKey: "reason", header: "Reason" },
    { accessorKey: "suggested_name", header: "Replacement Guard", cell: ({ row }) => row.original.suggested_name || "—" },
    { accessorKey: "status", header: "Outcome", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Replacement History" description="Historical log of all completed and open replacement assignments." breadcrumbs={[{ label: "Replacement Management", to: "/app/admin/replacements" }, { label: "History" }]} />
      <DataTable data={(data?.replacements ?? []).filter((r) => r.status !== "open")} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}
