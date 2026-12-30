import { ROLE_LABELS, ROLES, type Role } from "@sentricore/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, BellRing, Mail, Plus, Send } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { confirmAction } from "@/components/ui/confirm-modal";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

type SiteUpdateItem = {
  id: string;
  title: string;
  summary: string | null;
  body: string;
  category: string;
  priority: string;
  audienceMode: "all" | "roles" | "portal";
  targetRoles: string[];
  sendEmail: boolean;
  emailSentAt: string | null;
  status: "draft" | "published" | "archived";
  publishedAt: string | null;
  createdAt: string;
  readCount?: number;
};

const PORTAL_OPTIONS = [
  { value: "admin", label: "Admin Portal" },
  { value: "client", label: "Client Portal" },
  { value: "supervisor", label: "Supervisor Portal" },
  { value: "employee", label: "Employee / Guard Portal" },
];

export function SiteUpdatesPage() {
  const { can } = useAuth();
  const qc = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [form, setForm] = useState({
    title: "",
    summary: "",
    body: "",
    category: "feature" as "feature" | "security" | "policy" | "maintenance" | "operational" | "general",
    priority: "normal" as "low" | "normal" | "high" | "critical",
    audienceMode: "all" as "all" | "portal" | "roles",
    targetRoles: [] as string[],
    sendEmail: false,
    publishNow: false,
  });

  const { data, isLoading } = useQuery({
    queryKey: ["site-updates-admin", statusFilter, categoryFilter, search, page],
    queryFn: () => {
      const qs = new URLSearchParams({
        status: statusFilter,
        category: categoryFilter,
        search,
        page: String(page),
        pageSize: "25",
      });
      return api<{ items: SiteUpdateItem[]; total: number }>(`/site-updates/admin?${qs.toString()}`);
    },
  });

  const createMutation = useMutation({
    mutationFn: () => api<{ update: SiteUpdateItem; notificationsDispatched?: number }>("/site-updates/admin", {
      method: "POST",
      json: form,
    }),
    onSuccess: (res) => {
      toast.success(
        res.notificationsDispatched !== undefined
          ? `Site update published (${res.notificationsDispatched} in-app notifications queued)`
          : "Site update draft saved",
      );
      setCreateOpen(false);
      setForm({
        title: "",
        summary: "",
        body: "",
        category: "feature",
        priority: "normal",
        audienceMode: "all",
        targetRoles: [],
        sendEmail: false,
        publishNow: false,
      });
      void qc.invalidateQueries({ queryKey: ["site-updates-admin"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const publishMutation = useMutation({
    mutationFn: (input: { id: string; sendEmail: boolean }) =>
      api<{ notificationsDispatched: number; emailSummary: { sent: number; unconfigured: number; suppressed: number } }>(
        `/site-updates/admin/${input.id}/publish`,
        { method: "POST", json: { sendEmail: input.sendEmail } },
      ),
    onSuccess: (res) => {
      toast.success(
        `Published to ${res.notificationsDispatched} user(s)${
          res.emailSummary.sent > 0
            ? ` • ${res.emailSummary.sent} emails sent`
            : res.emailSummary.unconfigured > 0
              ? " • Email skipped (provider unconfigured)"
              : ""
        }`,
      );
      void qc.invalidateQueries({ queryKey: ["site-updates-admin"] });
      void qc.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => api(`/site-updates/admin/${id}/archive`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Site update archived");
      void qc.invalidateQueries({ queryKey: ["site-updates-admin"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  function toggleTarget(value: string) {
    setForm((prev) => ({
      ...prev,
      targetRoles: prev.targetRoles.includes(value)
        ? prev.targetRoles.filter((v) => v !== value)
        : [...prev.targetRoles, value],
    }));
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Site Updates"
        description="Publish product, security, and operational updates to logged-in users with optional email delivery."
        breadcrumbs={[{ label: "Communications", to: "/app/admin/communications" }, { label: "Site Updates" }]}
        actions={
          can("communications", "create") ? (
            <Button onClick={() => setCreateOpen((v) => !v)} className="gap-1.5">
              <Plus className="h-4 w-4" /> New Site Update
            </Button>
          ) : null
        }
      />

      {createOpen && (
        <Card>
          <CardTitle className="mb-3">Create Site Update</CardTitle>
          <div className="space-y-3">
            <Input
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="Update Title *"
            />
            <Input
              value={form.summary}
              onChange={(e) => setForm((f) => ({ ...f, summary: e.target.value }))}
              placeholder="Short summary for notification bell & digest (optional)"
            />
            <textarea
              rows={5}
              value={form.body}
              onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
              placeholder="Detailed update announcement *"
              className="w-full rounded-lg border border-navy/15 p-3 text-sm"
            />

            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Category</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value as typeof form.category }))}
                  className="h-10 w-full rounded-lg border border-navy/15 px-3 text-sm"
                >
                  <option value="feature">Feature Release</option>
                  <option value="operational">Operational</option>
                  <option value="security">Security</option>
                  <option value="policy">Policy</option>
                  <option value="maintenance">Maintenance</option>
                  <option value="general">General</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Priority</label>
                <select
                  value={form.priority}
                  onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value as typeof form.priority }))}
                  className="h-10 w-full rounded-lg border border-navy/15 px-3 text-sm"
                >
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Target Audience</label>
                <select
                  value={form.audienceMode}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      audienceMode: e.target.value as "all" | "portal" | "roles",
                      targetRoles: [],
                    }))
                  }
                  className="h-10 w-full rounded-lg border border-navy/15 px-3 text-sm"
                >
                  <option value="all">All Logged-In Users</option>
                  <option value="portal">Selected Portals</option>
                  <option value="roles">Selected Roles</option>
                </select>
              </div>
            </div>

            {form.audienceMode === "portal" && (
              <div className="flex flex-wrap gap-3 rounded-lg border border-navy/10 bg-slate-50 p-3 text-xs">
                {PORTAL_OPTIONS.map((p) => (
                  <label key={p.value} className="flex items-center gap-1.5 font-medium">
                    <input
                      type="checkbox"
                      checked={form.targetRoles.includes(p.value)}
                      onChange={() => toggleTarget(p.value)}
                    />
                    {p.label}
                  </label>
                ))}
              </div>
            )}

            {form.audienceMode === "roles" && (
              <div className="flex flex-wrap gap-3 rounded-lg border border-navy/10 bg-slate-50 p-3 text-xs">
                {ROLES.filter((r) => r !== "job_applicant").map((r) => (
                  <label key={r} className="flex items-center gap-1.5 font-medium">
                    <input
                      type="checkbox"
                      checked={form.targetRoles.includes(r)}
                      onChange={() => toggleTarget(r)}
                    />
                    {ROLE_LABELS[r as Role]}
                  </label>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-medium">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.sendEmail}
                  onChange={(e) => setForm((f) => ({ ...f, sendEmail: e.target.checked }))}
                />
                <Mail className="h-3.5 w-3.5 text-crimson" />
                Also dispatch Site Update Email (explicit opt-in)
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.publishNow}
                  onChange={(e) => setForm((f) => ({ ...f, publishNow: e.target.checked }))}
                />
                <BellRing className="h-3.5 w-3.5 text-crimson" />
                Publish immediately to in-app notification bell
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={createMutation.isPending || !form.title.trim() || !form.body.trim()}
                onClick={async () => {
                  if (form.publishNow) {
                    const ok = await confirmAction({
                      title: "Publish Site Update?",
                      description: form.sendEmail
                        ? "This will notify all targeted portal users in-app AND send emails to recipients."
                        : "This will notify all targeted portal users via the in-app notification bell.",
                      confirmText: "Publish Update",
                    });
                    if (!ok) return;
                  }
                  createMutation.mutate();
                }}
              >
                {form.publishNow ? "Publish Site Update" : "Save Draft"}
              </Button>
            </div>
          </div>
        </Card>
      )}

      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Published & Draft Updates</CardTitle>
          <div className="flex flex-wrap gap-2">
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search updates..."
              className="w-56"
            />
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-10 rounded-lg border border-navy/15 px-3 text-sm"
            >
              <option value="all">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="h-10 rounded-lg border border-navy/15 px-3 text-sm"
            >
              <option value="all">All Categories</option>
              <option value="feature">Feature</option>
              <option value="operational">Operational</option>
              <option value="security">Security</option>
              <option value="policy">Policy</option>
              <option value="maintenance">Maintenance</option>
              <option value="general">General</option>
            </select>
          </div>
        </div>

        {isLoading ? (
          <p className="py-6 text-center text-xs text-slategray">Loading site updates...</p>
        ) : (data?.items ?? []).length === 0 ? (
          <p className="py-6 text-center text-xs text-slategray">No site updates recorded yet.</p>
        ) : (
          <div className="space-y-3">
            {data?.items.map((item) => (
              <div key={item.id} className="rounded-lg border border-navy/10 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-navy">{item.title}</span>
                      <StatusBadge status={item.status} />
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium uppercase text-slategray">
                        {item.category} • {item.priority}
                      </span>
                    </div>
                    {item.summary && <p className="mt-1 text-xs font-medium text-slategray">{item.summary}</p>}
                    <p className="mt-1 text-xs text-navy/80">{item.body}</p>
                    <p className="mt-2 text-[11px] text-slategray">
                      Audience: {item.audienceMode === "all" ? "All Users" : `${item.audienceMode} (${item.targetRoles.join(", ")})`} •{" "}
                      Reads: {item.readCount ?? 0} • Email: {item.emailSentAt ? `Sent ${new Date(item.emailSentAt).toLocaleDateString()}` : item.sendEmail ? "Enabled on publish" : "In-app only"}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {item.status === "draft" && can("communications", "publish") && (
                      <Button
                        size="sm"
                        className="gap-1.5"
                        disabled={publishMutation.isPending}
                        onClick={async () => {
                          const ok = await confirmAction({
                            title: "Publish Site Update?",
                            description: `Publish "${item.title}" to targeted users?${
                              item.sendEmail ? " Outbound emails will also be dispatched." : ""
                            }`,
                            confirmText: "Publish",
                          });
                          if (ok) publishMutation.mutate({ id: item.id, sendEmail: item.sendEmail });
                        }}
                      >
                        <Send className="h-3.5 w-3.5" /> Publish
                      </Button>
                    )}
                    {item.status !== "archived" && can("communications", "edit") && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5"
                        disabled={archiveMutation.isPending}
                        onClick={async () => {
                          const ok = await confirmAction({
                            title: "Archive Site Update?",
                            description: `Archive "${item.title}" so it no longer highlights as active?`,
                            confirmText: "Archive",
                            variant: "warning",
                          });
                          if (ok) archiveMutation.mutate(item.id);
                        }}
                      >
                        <Archive className="h-3.5 w-3.5" /> Archive
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
