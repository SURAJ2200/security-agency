import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck, HelpCircle, LifeBuoy, Megaphone, MessageSquare } from "lucide-react";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { useClientPortal } from "@/components/layout/ClientLayout";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ListSkeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";

function buildParams(selectedClientId?: string | null) {
  return selectedClientId ? `?clientId=${encodeURIComponent(selectedClientId)}` : "";
}

// ─── Module 16: Support, Complaints & Help Center ────────────────────────────

export function ClientSupportPage() {
  const { selectedClientId, selectedSiteId, session } = useClientPortal();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"tickets" | "complaints" | "help">("tickets");
  const [showNew, setShowNew] = useState<"ticket" | "complaint" | null>(null);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [form, setForm] = useState({
    siteId: "",
    subject: "",
    description: "",
    severity: "medium",
  });

  const { data, isLoading } = useQuery({
    queryKey: ["client", "support", selectedClientId],
    queryFn: () => api<{ complaints: any[]; tickets: any[] }>(`/client/support${buildParams(selectedClientId)}`),
    enabled: Boolean(selectedClientId),
  });

  const { data: threadData } = useQuery({
    queryKey: ["client", "ticket-thread", selectedTicketId, selectedClientId],
    queryFn: () => api<{ ticket: any; messages: any[] }>(`/client/tickets/${selectedTicketId}/messages${buildParams(selectedClientId)}`),
    enabled: Boolean(selectedTicketId && selectedClientId),
  });

  const createTicket = useMutation({
    mutationFn: () =>
      api(`/client/tickets${buildParams(selectedClientId)}`, {
        method: "POST",
        body: JSON.stringify({ subject: form.subject, body: form.description }),
      }),
    onSuccess: () => {
      toast.success("Support ticket created");
      setShowNew(null);
      setForm({ siteId: "", subject: "", description: "", severity: "medium" });
      qc.invalidateQueries({ queryKey: ["client", "support"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createComplaint = useMutation({
    mutationFn: () =>
      api(`/client/complaints${buildParams(selectedClientId)}`, {
        method: "POST",
        body: JSON.stringify({
          siteId: form.siteId || (selectedSiteId !== "all" ? selectedSiteId : null),
          subject: form.subject,
          description: form.description,
          severity: form.severity,
        }),
      }),
    onSuccess: () => {
      toast.success("Complaint logged with RajCommando Operations");
      setShowNew(null);
      setTab("complaints");
      setForm({ siteId: "", subject: "", description: "", severity: "medium" });
      qc.invalidateQueries({ queryKey: ["client", "support"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const sendReply = useMutation({
    mutationFn: () =>
      api(`/client/tickets/${selectedTicketId}/messages${buildParams(selectedClientId)}`, {
        method: "POST",
        body: JSON.stringify({ message: reply }),
      }),
    onSuccess: () => {
      toast.success("Reply sent");
      setReply("");
      qc.invalidateQueries({ queryKey: ["client", "ticket-thread", selectedTicketId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <ListSkeleton rows={5} withAction />;
  const tickets = data?.tickets || [];
  const complaints = data?.complaints || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Support & Help Center"
        description="Raise support tickets, log service complaints, and communicate with RajCommando Operations."
        actions={
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setShowNew("complaint")}>
              Log Complaint
            </Button>
            <Button size="sm" onClick={() => setShowNew("ticket")}>
              <LifeBuoy className="h-4 w-4" />
              New Support Ticket
            </Button>
          </div>
        }
      />

      {showNew && (
        <Card className="space-y-3 border-royal/30 bg-royal/5">
          <CardTitle>{showNew === "ticket" ? "Create Support Ticket" : "Log Service Complaint"}</CardTitle>
          <div className="grid gap-3 md:grid-cols-2">
            <Input
              placeholder="Subject *"
              value={form.subject}
              onChange={(e) => setForm({ ...form, subject: e.target.value })}
            />
            {showNew === "complaint" && (
              <div className="flex gap-2">
                <select
                  className="h-11 flex-1 rounded-md border border-navy/15 bg-white px-3 text-sm"
                  value={form.siteId || (selectedSiteId !== "all" ? selectedSiteId : "")}
                  onChange={(e) => setForm({ ...form, siteId: e.target.value })}
                >
                  <option value="">All / General</option>
                  {(session?.sites || []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <select
                  className="h-11 rounded-md border border-navy/15 bg-white px-3 text-sm"
                  value={form.severity}
                  onChange={(e) => setForm({ ...form, severity: e.target.value })}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
            )}
          </div>
          <Input
            placeholder="Describe your request or issue..."
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setShowNew(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!form.subject.trim() || form.description.trim().length < 4}
              onClick={() => (showNew === "ticket" ? createTicket.mutate() : createComplaint.mutate())}
            >
              Submit
            </Button>
          </div>
        </Card>
      )}

      <div className="flex gap-2">
        <Button size="sm" variant={tab === "tickets" ? "default" : "outline"} onClick={() => setTab("tickets")}>
          Support Tickets ({tickets.length})
        </Button>
        <Button size="sm" variant={tab === "complaints" ? "default" : "outline"} onClick={() => setTab("complaints")}>
          Complaints ({complaints.length})
        </Button>
        <Button size="sm" variant={tab === "help" ? "default" : "outline"} onClick={() => setTab("help")}>
          <HelpCircle className="h-4 w-4" />
          Help Center & FAQs
        </Button>
      </div>

      {tab === "tickets" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="divide-y divide-navy/10 p-0">
            {tickets.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedTicketId(t.id)}
                className={`flex w-full items-center justify-between px-4 py-3 text-left hover:bg-cloud ${
                  selectedTicketId === t.id ? "bg-royal/5" : ""
                }`}
              >
                <div>
                  <p className="font-medium text-navy">{t.subject}</p>
                  <p className="line-clamp-1 text-xs text-slate">{t.body}</p>
                </div>
                <StatusBadge status={t.status} />
              </button>
            ))}
            {tickets.length === 0 && <p className="p-6 text-center text-sm text-slate">No support tickets yet.</p>}
          </Card>

          <Card className="space-y-3">
            {selectedTicketId && threadData?.ticket ? (
              <>
                <div className="flex items-center justify-between">
                  <CardTitle>{threadData.ticket.subject}</CardTitle>
                  <StatusBadge status={threadData.ticket.status} />
                </div>
                <p className="rounded-lg bg-cloud p-3 text-sm text-navy">{threadData.ticket.body}</p>
                <div className="max-h-60 space-y-2 overflow-y-auto">
                  {(threadData.messages || []).map((m) => (
                    <div key={m.id} className="rounded-lg border border-navy/10 p-2.5 text-sm">
                      <div className="flex justify-between text-xs text-slate">
                        <span className="font-semibold text-navy">{m.sender_name || "RajCommando Support"}</span>
                        <span>{m.created_at}</span>
                      </div>
                      <p className="mt-1 text-navy">{m.message}</p>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Input placeholder="Write a reply..." value={reply} onChange={(e) => setReply(e.target.value)} />
                  <Button size="sm" disabled={!reply.trim() || sendReply.isPending} onClick={() => sendReply.mutate()}>
                    <MessageSquare className="h-4 w-4" />
                    Send
                  </Button>
                </div>
              </>
            ) : (
              <p className="py-12 text-center text-sm text-slate">Select a ticket to view conversation messages.</p>
            )}
          </Card>
        </div>
      )}

      {tab === "complaints" && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-navy/10 bg-cloud text-xs uppercase text-slate">
              <tr>
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3">Site</th>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy/10">
              {complaints.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-navy">{c.subject}</div>
                    <div className="text-xs text-slate">{c.description}</div>
                  </td>
                  <td className="px-4 py-3 text-slate">{c.site_name || "General"}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={c.severity} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={c.status} />
                  </td>
                  <td className="px-4 py-3 text-xs text-slate">{c.created_at}</td>
                </tr>
              ))}
              {complaints.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate">
                    No complaints logged.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      )}

      {tab === "help" && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="space-y-2">
            <CardTitle>Emergency Escalation SLA</CardTitle>
            <p className="text-sm text-slate">
              Emergency SOS alerts triggered from Incidents & Emergencies are routed immediately to the 24x7 Operations Control Desk.
            </p>
          </Card>
          <Card className="space-y-2">
            <CardTitle>Payment Verification Process</CardTitle>
            <p className="text-sm text-slate">
              Manual NEFT/RTGS/UPI payment proofs remain in Pending Verification until reconciled by RajCommando Finance.
            </p>
          </Card>
        </div>
      )}
    </div>
  );
}

// ─── Module 19: Notifications & Announcements ────────────────────────────────

export function ClientNotificationsPage() {
  const { selectedClientId } = useClientPortal();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["client", "notifications", selectedClientId],
    queryFn: () =>
      api<{ notifications: any[]; announcements: any[]; unreadCount: number; nextBoundaryAt?: string | null }>(
        `/client/notifications${buildParams(selectedClientId)}`,
      ),
    enabled: Boolean(selectedClientId),
    refetchInterval: 45_000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (!data?.nextBoundaryAt) return;
    const ms = Date.parse(data.nextBoundaryAt) - Date.now();
    if (!Number.isFinite(ms) || ms > 3_600_000) return;
    const timer = window.setTimeout(() => {
      void qc.invalidateQueries({ queryKey: ["client", "notifications"] });
    }, Math.max(500, ms + 250));
    return () => window.clearTimeout(timer);
  }, [data?.nextBoundaryAt, qc]);

  const markRead = useMutation({
    mutationFn: (nid: string) =>
      api(`/client/notifications/${nid}/read${buildParams(selectedClientId)}`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["client", "notifications"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <ListSkeleton rows={5} withAction />;
  const notifications = data?.notifications || [];
  const announcements = data?.announcements || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications & Announcements"
        description="Stay updated on deployment approvals, quotation updates, billing reminders, and agency announcements."
        actions={
          (data?.unreadCount || 0) > 0 ? (
            <Button size="sm" variant="outline" onClick={() => markRead.mutate("all")}>
              <CheckCheck className="h-4 w-4" />
              Mark All Read ({data?.unreadCount})
            </Button>
          ) : null
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-3">
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-royal" />
            Account Notifications
          </CardTitle>
          <div className="divide-y divide-navy/10">
            {notifications.map((n) => (
              <div key={n.id} className="flex items-start justify-between gap-3 py-3">
                <div>
                  <p className={`text-sm ${n.read_at ? "text-slate" : "font-semibold text-navy"}`}>{n.title}</p>
                  <p className="text-xs text-slate">{n.body}</p>
                  <p className="mt-1 text-[11px] text-slate/80">{n.created_at}</p>
                </div>
                {!n.read_at && (
                  <Button size="sm" variant="ghost" onClick={() => markRead.mutate(n.id)}>
                    Mark Read
                  </Button>
                )}
              </div>
            ))}
            {notifications.length === 0 && <p className="py-6 text-center text-sm text-slate">No notifications.</p>}
          </div>
        </Card>

        <Card className="space-y-3">
          <CardTitle className="flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-royal" />
            RajCommando Announcements
          </CardTitle>
          <div className="divide-y divide-navy/10">
            {announcements.map((a) => (
              <div key={a.id} className="py-3">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-navy">{a.title}</p>
                  <StatusBadge status={a.priority} />
                </div>
                <p className="mt-1 text-sm text-slate">{a.message}</p>
                <p className="mt-1 text-[11px] text-slate">{a.published_at || a.created_at}</p>
              </div>
            ))}
            {announcements.length === 0 && (
              <p className="py-6 text-center text-sm text-slate">No active announcements.</p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
