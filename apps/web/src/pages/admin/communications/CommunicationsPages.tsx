import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCheck, Plus } from "lucide-react";
import { useState } from "react";
import { DataTable } from "@/components/admin/DataTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export function NotificationsPage() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data, isLoading, error } = useQuery({ queryKey: ["user-notifications", user?.id], queryFn: () => api<{ notifications: any[] }>("/notifications") });
  const markAllMutation = useMutation({
    mutationFn: () => api("/notifications/read-all", { method: "POST" }),
    onSuccess: () => {
      toast.success("All notifications marked read", "Your notification history is up to date.");
      void qc.invalidateQueries({ queryKey: ["user-notifications"] });
    },
    onError: (err: Error) => toast.error("Could not mark notifications read", err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "category", header: "Category", cell: ({ row }) => <StatusBadge status="info" label={row.original.category} /> },
    { accessorKey: "title", header: "Title" },
    { accessorKey: "body", header: "Message" },
    { accessorKey: "created_at", header: "Time", cell: ({ row }) => new Date(row.original.created_at).toLocaleString() },
    { accessorKey: "read_at", header: "State", cell: ({ row }) => <StatusBadge status={row.original.read_at ? "inactive" : "active"} label={row.original.read_at ? "Read" : "Unread"} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="System and workflow event notifications."
        breadcrumbs={[{ label: "Communications" }, { label: "Notifications" }]}
        actions={<Button variant="outline" onClick={() => markAllMutation.mutate()} className="gap-1.5"><CheckCheck className="h-4 w-4" /> Mark All Read</Button>}
      />
      <DataTable data={data?.notifications ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function AnnouncementsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({ queryKey: ["comm-announcements"], queryFn: () => api<{ announcements: any[] }>("/communications/admin/announcements") });
  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/communications/admin/announcements", { method: "POST", json: body }),
    onSuccess: () => { toast.success("Announcement drafted"); setOpen(false); void qc.invalidateQueries({ queryKey: ["comm-announcements"] }); },
  });
  const publishMutation = useMutation({
    mutationFn: (id: string) => api(`/communications/admin/announcements/${id}/publish`, { method: "POST" }),
    onSuccess: () => { toast.success("Announcement published"); void qc.invalidateQueries({ queryKey: ["comm-announcements"] }); },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "title", header: "Title" },
    { accessorKey: "audience_role", header: "Audience" },
    { accessorKey: "priority", header: "Priority", cell: ({ row }) => <StatusBadge status={row.original.priority === "high" ? "warning" : "info"} label={row.original.priority} /> },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Action",
      cell: ({ row }) => row.original.status === "draft" && can("communications", "publish") ? <Button size="sm" onClick={() => publishMutation.mutate(row.original.id)}>Publish</Button> : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Announcements"
        description="Broadcast operational announcements to targeted roles."
        breadcrumbs={[{ label: "Communications", to: "/app/admin/communications" }, { label: "Announcements" }]}
        actions={can("communications", "create") ? <Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> New Announcement</Button> : null}
      />
      {open && (
        <Card>
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({ title: fd.get("title"), message: fd.get("message"), priority: fd.get("priority") });
            }}
          >
            <Input name="title" placeholder="Title *" required />
            <Input name="message" placeholder="Message *" required />
            <select name="priority" className="h-10 rounded-lg border border-navy/15 px-3 text-sm">
              <option value="normal">Normal</option>
              <option value="high">High</option>
            </select>
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Save Draft</Button>
            </div>
          </form>
        </Card>
      )}
      <DataTable data={data?.announcements ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function MessageTemplatesPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["comm-templates"], queryFn: () => api<{ templates: any[] }>("/communications/admin/templates") });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "code", header: "Code", cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span> },
    { accessorKey: "channel", header: "Channel" },
    { accessorKey: "name", header: "Template Name" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Message Templates" description="Email, SMS, WhatsApp and in-app notification templates." breadcrumbs={[{ label: "Communications", to: "/app/admin/communications" }, { label: "Templates" }]} />
      <DataTable data={data?.templates ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function DeliveryLogsPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["comm-delivery-logs"], queryFn: () => api<{ logs: any[]; notice: string }>("/communications/admin/delivery-logs") });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "channel", header: "Channel" },
    { accessorKey: "provider", header: "Provider" },
    { accessorKey: "recipient", header: "Recipient" },
    { accessorKey: "status", header: "Delivery Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    { accessorKey: "created_at", header: "Timestamp", cell: ({ row }) => new Date(row.original.created_at).toLocaleString() },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Delivery Logs" description="Outbound notification attempts across Email, SMS and WhatsApp adapters." breadcrumbs={[{ label: "Communications", to: "/app/admin/communications" }, { label: "Delivery Logs" }]} />
      {data?.notice && <Card className="border-amber-300 bg-amber-50 text-xs text-amber-900">{data.notice}</Card>}
      <DataTable data={data?.logs ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}
