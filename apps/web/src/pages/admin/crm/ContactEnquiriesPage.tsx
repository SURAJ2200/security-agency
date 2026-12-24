import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { toast } from "@/components/ui/toast";
import { promptAction } from "@/components/ui/confirm-modal";
import { api } from "@/lib/api";
import { downloadTablePdf } from "@/lib/tablePdf";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Download,
  Eye,
  FileText,
  Mail,
  MessageSquare,
  Phone,
  Search,
  UserCheck,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";

type EnquiryRow = {
  id: string;
  lead_code?: string;
  name: string;
  email: string;
  phone: string;
  organization?: string | null;
  industry?: string | null;
  service_requirement?: string | null;
  location?: string | null;
  message?: string | null;
  source: string;
  status: string;
  assigned_to?: string | null;
  assigned_name?: string | null;
  created_at: string;
  updated_at?: string;
};

type Executive = {
  id: string;
  full_name: string;
  email: string;
  role: string;
};

type LeadNote = {
  id: string;
  note: string;
  created_at: string;
  author_name?: string;
};

type ConversationMessage = {
  id: string;
  lead_id: string;
  sender_user_id?: string | null;
  sender_type: "customer" | "admin";
  sender_name?: string;
  message: string;
  read_at?: string | null;
  created_at: string;
};

const ENQUIRY_SOURCES = new Set(["contact", "quotation", "whatsapp", "careers"]);

function parseEnquiryMeta(message?: string | null): {
  enquiryType: string | null;
  siteLocation: string | null;
  body: string;
} {
  if (!message) return { enquiryType: null, siteLocation: null, body: "" };
  const match = /^\[([^\]]+)\]\n([\s\S]*)$/.exec(message);
  if (!match) return { enquiryType: null, siteLocation: null, body: message };
  const header = match[1];
  const typeMatch = /Enquiry Type:\s*([^|]+)/i.exec(header);
  const locMatch = /Site Location:\s*([^|]+)/i.exec(header);
  return {
    enquiryType: typeMatch ? typeMatch[1].trim() : null,
    siteLocation: locMatch ? locMatch[1].trim() : null,
    body: match[2].trim(),
  };
}

function isInProgressStatus(status: string): boolean {
  return ["assigned", "contacted", "qualified", "survey_scheduled", "survey_completed", "proposal", "quotation_sent", "negotiation", "follow_up", "on_hold"].includes(status);
}

function isResolvedStatus(status: string): boolean {
  return status === "won" || status === "lost";
}

export function ContactEnquiriesPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("contact");
  const [dateFilter, setDateFilter] = useState("");
  const [page, setPage] = useState(1);
  const [selectedEnquiry, setSelectedEnquiry] = useState<EnquiryRow | null>(null);
  const [noteText, setNoteText] = useState("");
  const [replyText, setReplyText] = useState("");
  const pageSize = 15;

  const { data, isLoading } = useQuery({
    queryKey: ["admin-contact-enquiries"],
    queryFn: () => api<{ leads: EnquiryRow[] }>("/leads"),
  });

  const { data: execData } = useQuery({
    queryKey: ["lead-executives"],
    queryFn: () => api<{ executives: Executive[] }>("/leads/executives"),
  });

  const { data: followupsData } = useQuery({
    queryKey: ["enquiry-followups", selectedEnquiry?.id],
    queryFn: () => api<{ notes: LeadNote[] }>(`/leads/${selectedEnquiry!.id}/notes`),
    enabled: Boolean(selectedEnquiry?.id),
  });

  const { data: conversationData } = useQuery({
    queryKey: ["enquiry-conversation", selectedEnquiry?.id],
    queryFn: () => api<{ messages: ConversationMessage[] }>(`/leads/${selectedEnquiry!.id}/messages`),
    enabled: Boolean(selectedEnquiry?.id),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  const assignMutation = useMutation({
    mutationFn: ({ id, assignedTo }: { id: string; assignedTo: string }) =>
      api(`/leads/${id}/assign`, { method: "POST", json: { assignedTo } }),
    onSuccess: (_res, vars) => {
      toast.success("Enquiry assigned", "The assigned staff member will receive a notification.");
      void qc.invalidateQueries({ queryKey: ["admin-contact-enquiries"] });
      void qc.invalidateQueries({ queryKey: ["admin-new-enquiries-count"] });
      if (selectedEnquiry?.id === vars.id) {
        const exec = execData?.executives.find((e) => e.id === vars.assignedTo);
        setSelectedEnquiry((prev) =>
          prev
            ? {
                ...prev,
                assigned_to: vars.assignedTo,
                assigned_name: exec?.full_name || prev.assigned_name,
                status: prev.status === "new" ? "assigned" : prev.status,
              }
            : null,
        );
      }
    },
    onError: (err: any) => toast.error("Assignment failed", err?.message || "Please try again."),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status, lostReason }: { id: string; status: string; lostReason?: string }) =>
      api(`/leads/${id}/status`, { method: "POST", json: { status, lostReason } }),
    onSuccess: (_res, vars) => {
      toast.success("Enquiry status updated", `Status changed to ${vars.status.replaceAll("_", " ")}.`);
      void qc.invalidateQueries({ queryKey: ["admin-contact-enquiries"] });
      void qc.invalidateQueries({ queryKey: ["admin-new-enquiries-count"] });
      if (selectedEnquiry?.id === vars.id) {
        setSelectedEnquiry((prev) => (prev ? { ...prev, status: vars.status } : null));
      }
    },
    onError: (err: any) => toast.error("Status update failed", err?.message || "Please try again."),
  });

  const addNoteMutation = useMutation({
    mutationFn: ({ leadId, notes }: { leadId: string; notes: string }) =>
      api(`/leads/${leadId}/notes`, {
        method: "POST",
        json: { note: notes },
      }),
    onSuccess: () => {
      toast.success("Follow-up note saved", "The note is now visible in the enquiry history.");
      setNoteText("");
      void qc.invalidateQueries({ queryKey: ["enquiry-followups", selectedEnquiry?.id] });
    },
    onError: (err: any) => toast.error("Note could not be saved", err?.message || "Your entered note has been preserved."),
  });

  const sendReplyMutation = useMutation({
    mutationFn: ({ leadId, message }: { leadId: string; message: string }) => {
      const key = `admin-enquiry-${leadId}-${crypto.randomUUID()}`;
      return api(`/leads/${leadId}/messages`, {
        method: "POST",
        json: { message },
        headers: { "Idempotency-Key": key },
      });
    },
    onSuccess: () => {
      toast.success("Reply sent", "The customer-facing response has been saved and notifications were updated.");
      setReplyText("");
      void qc.invalidateQueries({ queryKey: ["enquiry-conversation", selectedEnquiry?.id] });
      void qc.invalidateQueries({ queryKey: ["admin-contact-enquiries"] });
    },
    onError: (err: any) => toast.error("Reply could not be sent", err?.message || "Please try again."),
  });

  const allWebsiteEnquiries = useMemo(
    () => (data?.leads || []).filter((l) => ENQUIRY_SOURCES.has(l.source)),
    [data?.leads],
  );

  const stats = useMemo(() => {
    const base = sourceFilter === "all" ? allWebsiteEnquiries : allWebsiteEnquiries.filter((e) => e.source === sourceFilter);
    return {
      total: base.length,
      newCount: base.filter((e) => e.status === "new").length,
      inProgress: base.filter((e) => isInProgressStatus(e.status)).length,
      resolved: base.filter((e) => isResolvedStatus(e.status)).length,
    };
  }, [allWebsiteEnquiries, sourceFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allWebsiteEnquiries.filter((e) => {
      if (sourceFilter !== "all" && e.source !== sourceFilter) return false;
      if (statusFilter !== "all" && e.status !== statusFilter) return false;
      if (dateFilter && !String(e.created_at || "").startsWith(dateFilter)) return false;
      if (!q) return true;
      return (
        e.name?.toLowerCase().includes(q) ||
        e.email?.toLowerCase().includes(q) ||
        e.phone?.toLowerCase().includes(q) ||
        (e.organization || "").toLowerCase().includes(q) ||
        (e.message || "").toLowerCase().includes(q) ||
        (e.lead_code || "").toLowerCase().includes(q)
      );
    });
  }, [allWebsiteEnquiries, sourceFilter, statusFilter, dateFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const exportCsv = () => {
    const headers = ["Ref", "Name", "Email", "Phone", "Organization", "Source", "Status", "Assigned", "Created At", "Message"];
    const escape = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = filtered.map((e) =>
      [e.lead_code || e.id, e.name, e.email, e.phone, e.organization || "", e.source, e.status, e.assigned_name || "", e.created_at, e.message || ""]
        .map(escape)
        .join(","),
    );
    const blob = new Blob([[headers.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rajcommando-enquiries-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPdf = () => {
    try {
      const headers = ["Ref", "Name", "Email", "Phone", "Organization", "Source", "Status", "Assigned", "Created At", "Message"];
      const rows = filtered.map((e) => [
        e.lead_code || e.id,
        e.name,
        e.email,
        e.phone,
        e.organization || "",
        e.source,
        e.status,
        e.assigned_name || "",
        e.created_at,
        e.message || "",
      ]);
      const saved = downloadTablePdf({
        title: "Contact & Quote Enquiries Report",
        filtersSummary: `Source: ${sourceFilter} | Status: ${statusFilter}${dateFilter ? ` | Date: ${dateFilter}` : ""}${search ? ` | Search: "${search}"` : ""}`,
        headers,
        rows,
        filename: `rajcommando-enquiries-${new Date().toISOString().slice(0, 10)}.pdf`,
      });
      toast.success("PDF downloaded", saved);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate PDF");
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Contact Enquiries"
        description="Review website Contact Us and quotation enquiries, assign staff and log follow-up notes."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={exportCsv} disabled={filtered.length === 0}>
              <Download className="mr-1.5 h-4 w-4" />
              Download CSV
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={exportPdf}>
              <FileText className="mr-1.5 h-4 w-4" />
              Download PDF
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        {[
          { label: "Total Enquiries", value: stats.total },
          { label: "New Enquiries", value: stats.newCount },
          { label: "In Progress", value: stats.inProgress },
          { label: "Resolved", value: stats.resolved },
        ].map((k) => (
          <Card key={k.label} className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slategray">{k.label}</p>
            <p className="mt-1 text-2xl font-semibold text-navy">{k.value}</p>
          </Card>
        ))}
      </div>

      <Card className="p-4">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-[26px] z-10 h-4 w-4 text-slategray" />
            <Input
              label="Search enquiries"
              placeholder="Name, email, phone or organization..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <NativeSelect
            label="Source"
            aria-label="Filter by source"
            value={sourceFilter}
            onChange={(e) => {
              setSourceFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="contact">Contact Us Form</option>
            <option value="quotation">Homepage Quote</option>
            <option value="all">All Website Enquiries</option>
          </NativeSelect>
          <div className="flex gap-2">
            <NativeSelect
              label="Status"
              aria-label="Filter by status"
              containerClassName="flex-1"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Statuses</option>
              <option value="new">New</option>
              <option value="assigned">Assigned</option>
              <option value="contacted">Contacted / Reviewed</option>
              <option value="qualified">Qualified</option>
              <option value="follow_up">Follow-up</option>
              <option value="won">Resolved (Won)</option>
              <option value="lost">Closed (Lost)</option>
            </NativeSelect>
            <Input
              type="date"
              label="Date"
              aria-label="Filter by date"
              containerClassName="w-36"
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-slategray">Loading enquiries...</div>
        ) : paged.length === 0 ? (
          <div className="p-8 text-center text-sm text-slategray">No enquiries match the selected filters.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slategray">
                <tr>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Enquiry Details</th>
                  <th className="px-4 py-3">Submitted</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Assigned</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {paged.map((row) => {
                  const parsed = parseEnquiryMeta(row.message);
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-navy">{row.name}</p>
                        {row.organization && <p className="text-xs text-slategray">{row.organization}</p>}
                        {row.lead_code && <p className="text-[11px] text-slategray">{row.lead_code}</p>}
                      </td>
                      <td className="px-4 py-3 text-xs text-slategray">
                        <p>{row.email}</p>
                        <p>{row.phone}</p>
                      </td>
                      <td className="max-w-xs px-4 py-3 text-xs text-navy">
                        {parsed.enquiryType && (
                          <span className="mb-1 inline-block rounded bg-slate-100 px-2 py-0.5 font-medium text-navy">
                            {parsed.enquiryType}
                          </span>
                        )}
                        <p className="line-clamp-2 text-slategray">{parsed.body || row.message || "—"}</p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slategray">
                        {row.created_at ? new Date(row.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={row.status} />
                      </td>
                      <td className="px-4 py-3 text-xs text-navy">{row.assigned_name || "Unassigned"}</td>
                      <td className="px-4 py-3 text-right">
                        <Button type="button" size="sm" variant="outline" onClick={() => setSelectedEnquiry(row)}>
                          <Eye className="mr-1 h-3.5 w-3.5" />
                          View
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slategray">
            <span>
              Page {page} of {totalPages} ({filtered.length} enquiries)
            </span>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>

      {selectedEnquiry && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" role="dialog" aria-modal="true" aria-label="Enquiry details">
          <div className="flex h-full w-full max-w-lg flex-col overflow-y-auto bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#86242A]">
                  {selectedEnquiry.lead_code || "Enquiry"} · {selectedEnquiry.source}
                </p>
                <h2 className="mt-1 text-xl font-semibold text-navy">{selectedEnquiry.name}</h2>
                {selectedEnquiry.organization && <p className="text-sm text-slategray">{selectedEnquiry.organization}</p>}
              </div>
              <button type="button" onClick={() => setSelectedEnquiry(null)} aria-label="Close details" className="rounded p-1.5 text-slategray hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>

            {(() => {
              const parsed = parseEnquiryMeta(selectedEnquiry.message);
              return (
                <div className="mt-5 space-y-5 text-sm">
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`mailto:${selectedEnquiry.email}`}
                      className="inline-flex items-center gap-1.5 rounded border border-slate-200 px-3 py-1.5 text-xs font-medium text-navy hover:bg-slate-50"
                    >
                      <Mail className="h-3.5 w-3.5 text-[#86242A]" />
                      {selectedEnquiry.email}
                    </a>
                    <a
                      href={`tel:${selectedEnquiry.phone}`}
                      className="inline-flex items-center gap-1.5 rounded border border-slate-200 px-3 py-1.5 text-xs font-medium text-navy hover:bg-slate-50"
                    >
                      <Phone className="h-3.5 w-3.5 text-[#86242A]" />
                      {selectedEnquiry.phone}
                    </a>
                  </div>

                  {(parsed.enquiryType || parsed.siteLocation || selectedEnquiry.industry || selectedEnquiry.location) && (
                    <div className="grid gap-3 rounded border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-2">
                      {(parsed.enquiryType || selectedEnquiry.service_requirement) && (
                        <div>
                          <p className="font-semibold text-slategray">Enquiry Type / Service</p>
                          <p className="mt-0.5 text-navy">{parsed.enquiryType || selectedEnquiry.service_requirement}</p>
                        </div>
                      )}
                      {(parsed.siteLocation || selectedEnquiry.location) && (
                        <div>
                          <p className="font-semibold text-slategray">Site Location</p>
                          <p className="mt-0.5 text-navy">{parsed.siteLocation || selectedEnquiry.location}</p>
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slategray">Customer Message</p>
                    <p className="mt-1.5 whitespace-pre-wrap rounded border border-slate-200 bg-slate-50 p-3.5 text-sm leading-relaxed text-navy">
                      {parsed.body || selectedEnquiry.message || "No message provided."}
                    </p>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-navy">Enquiry Status</label>
                      <select
                        className="h-10 w-full rounded border border-slate-200 bg-white px-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-60"
                        value={selectedEnquiry.status}
                        disabled={statusMutation.isPending}
                        onChange={async (e) => {
                          const nextStatus = e.target.value;
                          if (nextStatus === "lost") {
                            const reason = await promptAction({
                              title: "Mark Enquiry as Lost",
                              description: "Provide the reason for closing this enquiry as lost.",
                              inputLabel: "Lost Reason",
                              placeholder: "Reason for closing as lost...",
                              variant: "warning",
                              confirmText: "Close as Lost",
                            });
                            if (!reason?.trim()) return;
                            statusMutation.mutate({ id: selectedEnquiry.id, status: nextStatus, lostReason: reason.trim() });
                          } else {
                            statusMutation.mutate({ id: selectedEnquiry.id, status: nextStatus });
                          }
                        }}
                      >
                        <option value="new">New</option>
                        <option value="assigned">Assigned</option>
                        <option value="contacted">Contacted / Reviewed</option>
                        <option value="qualified">Qualified</option>
                        <option value="follow_up">Follow-up</option>
                        <option value="won">Resolved (Won)</option>
                        <option value="lost">Closed (Lost)</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-navy">
                        <UserCheck className="h-3.5 w-3.5" /> Assign Staff
                      </label>
                      <select
                        className="h-10 w-full rounded border border-slate-200 bg-white px-2.5 text-sm"
                        value={selectedEnquiry.assigned_to || ""}
                        disabled={assignMutation.isPending}
                        onChange={(e) => {
                          if (e.target.value) assignMutation.mutate({ id: selectedEnquiry.id, assignedTo: e.target.value });
                        }}
                      >
                        <option value="">Unassigned</option>
                        {(execData?.executives || []).map((ex) => (
                          <option key={ex.id} value={ex.id}>
                            {ex.full_name} ({ex.role.replaceAll("_", " ")})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {selectedEnquiry.status === "new" && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => statusMutation.mutate({ id: selectedEnquiry.id, status: "contacted" })}
                      disabled={statusMutation.isPending}
                    >
                      {statusMutation.isPending ? "Updating..." : "Mark as Reviewed / Contacted"}
                    </Button>
                  )}

                  <div className="border-t border-slate-200 pt-4">
                    <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slategray">
                      <MessageSquare className="h-3.5 w-3.5" /> Internal Follow-up Notes
                    </p>
                    <form
                      className="flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!noteText.trim()) return;
                        addNoteMutation.mutate({ leadId: selectedEnquiry.id, notes: noteText.trim() });
                      }}
                    >
                      <Input
                        placeholder="Add follow-up note..."
                        value={noteText}
                        onChange={(e) => setNoteText(e.target.value)}
                        disabled={addNoteMutation.isPending}
                      />
                      <Button type="submit" size="sm" disabled={addNoteMutation.isPending || !noteText.trim()}>
                        {addNoteMutation.isPending ? "Saving..." : "Save"}
                      </Button>
                    </form>
                    <div className="mt-3 space-y-2">
                      {(followupsData?.notes || []).map((f) => (
                        <div key={f.id} className="rounded border border-slate-200 bg-slate-50 p-2.5 text-xs">
                          <p className="text-navy">{f.note}</p>
                          <p className="mt-1 text-[11px] text-slategray">
                            {f.author_name || "Staff"} · {new Date(f.created_at).toLocaleString("en-IN")}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="border-t border-slate-200 pt-4">
                    <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slategray">
                      <MessageSquare className="h-3.5 w-3.5" /> Customer Conversation
                    </p>
                    <div className="max-h-72 space-y-2 overflow-y-auto rounded border border-slate-200 bg-slate-50 p-3">
                      {(conversationData?.messages || []).map((message) => (
                        <div
                          key={message.id}
                          className={`max-w-[88%] rounded-lg p-3 text-sm ${message.sender_type === "admin" ? "ml-auto bg-[#86242A] text-white" : "mr-auto bg-white text-navy border border-slate-200"}`}
                        >
                          <p className="whitespace-pre-wrap break-words">{message.message}</p>
                          <p className={`mt-1 text-[10px] ${message.sender_type === "admin" ? "text-white/75" : "text-slategray"}`}>
                            {message.sender_type === "admin" ? message.sender_name || "Administrator" : "Customer"} · {new Date(message.created_at).toLocaleString("en-IN")}
                          </p>
                        </div>
                      ))}
                      {!conversationData?.messages?.length && (
                        <p className="text-xs text-slategray">No customer-facing replies yet.</p>
                      )}
                    </div>

                    <form
                      className="mt-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const message = replyText.trim();
                        if (!message) return;
                        sendReplyMutation.mutate({ leadId: selectedEnquiry.id, message });
                      }}
                    >
                      <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slategray">Reply to Customer</label>
                      <textarea
                        className="min-h-24 w-full resize-y rounded border border-slate-200 px-3 py-2 text-sm text-navy outline-none focus:border-[#86242A]"
                        placeholder="Write a customer-visible response..."
                        value={replyText}
                        maxLength={4000}
                        onChange={(e) => setReplyText(e.target.value)}
                        disabled={sendReplyMutation.isPending}
                      />
                      <div className="mt-2 flex items-center justify-between gap-3">
                        <p className="text-[11px] text-slategray">This response will be visible to the customer and generate an in-app notification if a verified account is linked.</p>
                        <Button type="submit" size="sm" disabled={sendReplyMutation.isPending || !replyText.trim()}>
                          {sendReplyMutation.isPending ? "Sending..." : "Send Reply"}
                        </Button>
                      </div>
                    </form>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
