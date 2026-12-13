import {
  ANNOUNCEMENT_TIMEZONE,
  computeAnnouncementLifecycleStatus,
  formatIstDateTime,
  istDateTimeToUtcIso,
  utcIsoToIstParts,
} from "@sentricore/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCheck, Clock, Pencil, Plus, Power } from "lucide-react";
import { useState } from "react";
import { DataTable } from "@/components/admin/DataTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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

const emptyAnnouncementForm = () => ({
  title: "",
  message: "",
  announcementType: "notice",
  priority: "normal",
  audienceRole: "all",
  targetLocation: "all",
  ctaLabel: "",
  ctaUrl: "",
  imageUrl: "",
  startDate: "",
  startTime: "",
  endDate: "",
  endTime: "",
  status: "draft" as "draft" | "published" | "disabled",
});

const LIFECYCLE_LABELS: Record<string, { label: string; badge: string }> = {
  draft: { label: "Draft", badge: "draft" },
  scheduled: { label: "Scheduled", badge: "info" },
  live: { label: "Live", badge: "active" },
  expired: { label: "Expired", badge: "inactive" },
  disabled: { label: "Disabled", badge: "suspended" },
};

export function AnnouncementsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState(emptyAnnouncementForm);

  const { data, isLoading, error } = useQuery({
    queryKey: ["comm-announcements"],
    queryFn: () => api<{ announcements: any[] }>("/communications/admin/announcements"),
  });

  const invalidateAllAnnouncementQueries = () => {
    void qc.invalidateQueries({ queryKey: ["comm-announcements"] });
    void qc.invalidateQueries({ queryKey: ["public-announcements"] });
    void qc.invalidateQueries({ queryKey: ["client", "notifications"] });
    void qc.invalidateQueries({ queryKey: ["employee", "messages"] });
  };

  const resetForm = () => {
    setForm(emptyAnnouncementForm());
    setEditingId(null);
    setFormError("");
    setOpen(false);
  };

  const saveMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      editingId
        ? api(`/communications/admin/announcements/${editingId}`, { method: "PUT", json: payload })
        : api("/communications/admin/announcements", { method: "POST", json: payload }),
    onSuccess: (_res, vars) => {
      const actionLabel =
        vars.status === "published"
          ? "Announcement saved and scheduled/published."
          : vars.status === "disabled"
            ? "Announcement saved as disabled."
            : "Announcement draft saved.";
      toast.success(actionLabel);
      resetForm();
      invalidateAllAnnouncementQueries();
    },
    onError: (err: Error) => {
      setFormError(err.message || "Failed to save announcement.");
      toast.error("Could not save announcement", err.message);
    },
  });

  const actionMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "publish" | "disable" | "enable" }) =>
      api(`/communications/admin/announcements/${id}/${action}`, { method: "POST" }),
    onSuccess: (_res, vars) => {
      const verb = vars.action === "publish" ? "published" : vars.action === "disable" ? "disabled" : "enabled";
      toast.success(`Announcement ${verb}`);
      invalidateAllAnnouncementQueries();
    },
    onError: (err: Error) => toast.error("Action failed", err.message),
  });

  const startEdit = (row: any) => {
    const startParts = utcIsoToIstParts(row.starts_at);
    const endParts = utcIsoToIstParts(row.ends_at || row.expires_at);
    setEditingId(row.id);
    setForm({
      title: row.title || "",
      message: row.message || "",
      announcementType: row.announcement_type || "notice",
      priority: row.priority || "normal",
      audienceRole: row.audience_role || "all",
      targetLocation: row.target_location || "all",
      ctaLabel: row.cta_label || "",
      ctaUrl: row.cta_url || "",
      imageUrl: row.image_url || "",
      startDate: startParts.date,
      startTime: startParts.time,
      endDate: endParts.date,
      endTime: endParts.time,
      status:
        Number(row.is_enabled ?? 1) === 0
          ? "disabled"
          : row.status === "published"
            ? "published"
            : "draft",
    });
    setFormError("");
    setOpen(true);
  };

  const handleSubmit = (submitStatus: "draft" | "published" | "disabled") => {
    setFormError("");
    if (form.title.trim().length < 2) {
      setFormError("Please enter an announcement title (at least 2 characters).");
      return;
    }
    if (form.message.trim().length < 3) {
      setFormError("Please enter an announcement message.");
      return;
    }

    const hasStart = Boolean(form.startDate.trim());
    const hasEnd = Boolean(form.endDate.trim());
    const startsAt = hasStart ? istDateTimeToUtcIso(form.startDate, form.startTime || "00:00") : null;
    const endsAt = hasEnd ? istDateTimeToUtcIso(form.endDate, form.endTime || "23:59") : null;

    if (hasStart && !startsAt) {
      setFormError("Start date/time is invalid.");
      return;
    }
    if (hasEnd && !endsAt) {
      setFormError("End date/time is invalid.");
      return;
    }
    if (submitStatus === "published" && (!startsAt || !endsAt)) {
      setFormError("Published announcements require both Start and End dates/times (IST). Save as Draft if scheduling later.");
      return;
    }
    if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) {
      setFormError("End date and time must be strictly later than Start date and time.");
      return;
    }

    saveMutation.mutate({
      title: form.title.trim(),
      message: form.message.trim(),
      announcementType: form.announcementType,
      priority: form.priority,
      audienceRole: form.audienceRole,
      targetLocation: form.targetLocation,
      ctaLabel: form.ctaLabel.trim() || null,
      ctaUrl: form.ctaUrl.trim() || null,
      imageUrl: form.imageUrl.trim() || null,
      startsAt,
      endsAt,
      status: submitStatus,
      isEnabled: submitStatus !== "disabled",
    });
  };

  const columns: ColumnDef<any>[] = [
    {
      accessorKey: "title",
      header: "Announcement",
      cell: ({ row }) => (
        <div className="max-w-xs">
          <p className="font-semibold text-navy">{row.original.title}</p>
          <p className="truncate text-xs text-slate">{row.original.message}</p>
        </div>
      ),
    },
    {
      accessorKey: "target_location",
      header: "Target",
      cell: ({ row }) => (
        <div className="text-xs">
          <p className="font-medium capitalize text-navy">
            {String(row.original.target_location || "all").replaceAll("_", " ")}
          </p>
          <p className="capitalize text-slate">Audience: {row.original.audience_role || "all"}</p>
        </div>
      ),
    },
    {
      accessorKey: "priority",
      header: "Priority",
      cell: ({ row }) => (
        <StatusBadge
          status={row.original.priority === "urgent" ? "error" : row.original.priority === "high" ? "warning" : "info"}
          label={row.original.priority}
        />
      ),
    },
    {
      id: "schedule",
      header: "Schedule (IST)",
      cell: ({ row }) => (
        <div className="whitespace-nowrap text-xs text-slate">
          <p>Start: {formatIstDateTime(row.original.starts_at)}</p>
          <p>End: {formatIstDateTime(row.original.ends_at || row.original.expires_at)}</p>
        </div>
      ),
    },
    {
      id: "lifecycle",
      header: "Status",
      cell: ({ row }) => {
        const lc = computeAnnouncementLifecycleStatus(row.original);
        const meta = LIFECYCLE_LABELS[lc] || LIFECYCLE_LABELS.draft;
        return <StatusBadge status={meta.badge} label={meta.label} />;
      },
    },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => {
        const r = row.original;
        const lc = computeAnnouncementLifecycleStatus(r);
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            {can("communications", "edit") && (
              <Button size="sm" variant="outline" onClick={() => startEdit(r)}>
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </Button>
            )}
            {r.status === "draft" && can("communications", "publish") && (
              <Button
                size="sm"
                isLoading={actionMutation.isPending}
                onClick={() => actionMutation.mutate({ id: r.id, action: "publish" })}
              >
                Publish
              </Button>
            )}
            {r.status === "published" && can("communications", "edit") && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  actionMutation.mutate({
                    id: r.id,
                    action: lc === "disabled" ? "enable" : "disable",
                  })
                }
              >
                <Power className="h-3.5 w-3.5" />
                {lc === "disabled" ? "Enable" : "Disable"}
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Announcements"
        description="Schedule, target, and manage operational or public announcements using Asia/Kolkata (IST) timing."
        breadcrumbs={[{ label: "Communications", to: "/app/admin/communications" }, { label: "Announcements" }]}
        actions={
          can("communications", "create") ? (
            <Button
              onClick={() => {
                if (open) resetForm();
                else {
                  setEditingId(null);
                  setForm(emptyAnnouncementForm());
                  setFormError("");
                  setOpen(true);
                }
              }}
              className="gap-1.5"
            >
              <Plus className="h-4 w-4" />
              {open ? "Close Form" : "New Announcement"}
            </Button>
          ) : null
        }
      />

      {open && (
        <Card className="space-y-6 border-royal/20">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-navy/10 pb-3">
            <h2 className="text-base font-semibold text-navy">
              {editingId ? "Edit Announcement" : "Create Announcement"}
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-cloud px-3 py-1 text-xs font-medium text-slate">
              <Clock className="h-3.5 w-3.5 text-royal" />
              Timezone: {ANNOUNCEMENT_TIMEZONE} (IST, UTC+05:30)
            </span>
          </div>

          {formError && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {formError}
            </div>
          )}

          {/* 1. Basic Information */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate">1. Basic information</h3>
            <div className="grid gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy">Announcement Title *</label>
                <Input
                  placeholder="e.g. Scheduled Client Portal Maintenance"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy">Announcement Message *</label>
                <Textarea
                  rows={3}
                  placeholder="Write clear, concise details for visitors, clients, or employees..."
                  value={form.message}
                  onChange={(e) => setForm({ ...form, message: e.target.value })}
                />
              </div>
            </div>
          </div>

          {/* 2. Display Configuration */}
          <div className="space-y-3 border-t border-navy/10 pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate">2. Display configuration</h3>
            <div className="grid gap-3 md:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy">Announcement Type</label>
                <select
                  className="h-10 w-full rounded-lg border border-navy/15 bg-white px-3 text-sm"
                  value={form.announcementType}
                  onChange={(e) => setForm({ ...form, announcementType: e.target.value })}
                >
                  <option value="notice">Notice</option>
                  <option value="update">Update</option>
                  <option value="maintenance">Maintenance</option>
                  <option value="alert">Urgent Alert</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy">Priority</label>
                <select
                  className="h-10 w-full rounded-lg border border-navy/15 bg-white px-3 text-sm"
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value })}
                >
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy">Target Audience</label>
                <select
                  className="h-10 w-full rounded-lg border border-navy/15 bg-white px-3 text-sm"
                  value={form.audienceRole}
                  onChange={(e) => setForm({ ...form, audienceRole: e.target.value })}
                >
                  <option value="all">All Visitors &amp; Users</option>
                  <option value="public">Public Website Visitors</option>
                  <option value="client">Clients</option>
                  <option value="security_guard">Security Guards &amp; Employees</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy">Display Location</label>
                <select
                  className="h-10 w-full rounded-lg border border-navy/15 bg-white px-3 text-sm"
                  value={form.targetLocation}
                  onChange={(e) => setForm({ ...form, targetLocation: e.target.value })}
                >
                  <option value="all">All Supported Locations</option>
                  <option value="public_website">Public Website Banner</option>
                  <option value="client_portal">Client Portal</option>
                  <option value="employee_portal">Employee Portal</option>
                </select>
              </div>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy">Button Label (Optional)</label>
                <Input
                  placeholder="e.g. Request a Quote"
                  value={form.ctaLabel}
                  onChange={(e) => setForm({ ...form, ctaLabel: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy">Button / Link URL (Optional)</label>
                <Input
                  placeholder="e.g. /request-deployment"
                  value={form.ctaUrl}
                  onChange={(e) => setForm({ ...form, ctaUrl: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy">Image URL (Optional)</label>
                <Input
                  placeholder="/images/rajcommando/... or https://..."
                  value={form.imageUrl}
                  onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                />
              </div>
            </div>
          </div>

          {/* 3. Scheduling */}
          <div className="space-y-3 border-t border-navy/10 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate">3. Scheduling</h3>
              <p className="text-xs text-slate">
                Required before publishing. Times use <strong>Asia/Kolkata (IST)</strong> and convert to UTC automatically.
              </p>
            </div>
            <div className="grid gap-3 md:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy">Start Date (IST)</label>
                <Input
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy">Start Time (IST)</label>
                <Input
                  type="time"
                  value={form.startTime}
                  onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy">End Date (IST)</label>
                <Input
                  type="date"
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-navy">End Time (IST)</label>
                <Input
                  type="time"
                  value={form.endTime}
                  onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                />
              </div>
            </div>
          </div>

          {/* 4. Publishing */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-navy/10 pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate">4. Publishing</h3>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={resetForm}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="outline"
                isLoading={saveMutation.isPending}
                loadingText="Saving..."
                onClick={() => handleSubmit("draft")}
              >
                Save as Draft
              </Button>
              <Button
                type="button"
                isLoading={saveMutation.isPending}
                loadingText="Publishing..."
                onClick={() => handleSubmit("published")}
              >
                {editingId ? "Save & Publish" : "Publish Announcement"}
              </Button>
            </div>
          </div>
        </Card>
      )}

      <DataTable
        data={data?.announcements ?? []}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        exportFilename="rajcommando-announcements"
      />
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
