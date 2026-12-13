import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Printer } from "lucide-react";
import { DataTable } from "@/components/admin/DataTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { api, getFriendlyErrorMessage } from "@/lib/api";

export function ReportViewPage({
  reportType,
  title,
  description,
}: {
  reportType: "attendance" | "deployments" | "employees" | "clients" | "financial" | "branches";
  title: string;
  description: string;
}) {
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["admin-report", reportType],
    queryFn: () => api<{ rows: Array<Record<string, unknown>> }>(`/reports/admin/data?type=${reportType}`),
  });

  const rows = data?.rows ?? [];
  const keys = rows[0] ? Object.keys(rows[0]) : [];
  const columns: ColumnDef<Record<string, unknown>>[] = keys.map((k) => ({
    accessorKey: k,
    header: k.replaceAll("_", " ").toUpperCase(),
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        description={description}
        breadcrumbs={[{ label: "Reports & Analytics", to: "/app/admin/reports" }, { label: title }]}
        actions={
          <Button variant="outline" onClick={() => window.print()} className="gap-1.5">
            <Printer className="h-4 w-4" /> Print / Save PDF
          </Button>
        }
      />
      <DataTable
        data={rows}
        columns={columns}
        loading={isLoading}
        fetching={isFetching}
        error={error ? getFriendlyErrorMessage(error) : null}
        onRetry={() => void refetch()}
        exportFilename={`sentricore-${reportType}-report.csv`}
      />
    </div>
  );
}

export function ExportHistoryPage() {
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["admin-export-history"],
    queryFn: () => api<{ exports: any[] }>("/reports/admin/exports"),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "report_name", header: "Report" },
    { accessorKey: "requested_by_name", header: "Requested By", cell: ({ row }) => row.original.requested_by_name || "Admin" },
    { accessorKey: "format", header: "Format", cell: ({ row }) => <span className="uppercase">{row.original.format}</span> },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    { accessorKey: "created_at", header: "Timestamp", cell: ({ row }) => new Date(row.original.created_at).toLocaleString() },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Export History" description="Audit log of authorized report exports." breadcrumbs={[{ label: "Reports & Analytics", to: "/app/admin/reports" }, { label: "Export History" }]} />
      <DataTable
        data={data?.exports ?? []}
        columns={columns}
        loading={isLoading}
        fetching={isFetching}
        error={error ? getFriendlyErrorMessage(error) : null}
        onRetry={() => void refetch()}
      />
    </div>
  );
}
