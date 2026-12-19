import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquare, Send } from "lucide-react";
import { api } from "@/lib/api";
import { broadcastNotificationsChanged } from "@/lib/user-notifications";
import { toast } from "@/components/ui/toast";

 type Enquiry = {
  id: string;
  lead_code?: string;
  name: string;
  email: string;
  organization?: string;
  industry?: string;
  service_requirement?: string;
  message?: string;
  status: string;
  created_at: string;
  updated_at?: string;
  responded_at?: string;
  customer_unread?: number;
};

type Message = {
  id: string;
  sender_type: "customer" | "admin";
  message: string;
  created_at: string;
};

export function ClientEnquiriesPage() {
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState(searchParams.get("lead") || "");
  const [reply, setReply] = useState("");

  const enquiriesQuery = useQuery({
    queryKey: ["client-enquiries"],
    queryFn: () => api<{ enquiries: Enquiry[] }>("/leads/my"),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    const id = searchParams.get("lead");
    if (id) setSelectedId(id);
  }, [searchParams]);

  useEffect(() => {
    if (!selectedId && enquiriesQuery.data?.enquiries?.length) {
      setSelectedId(enquiriesQuery.data.enquiries[0].id);
    }
  }, [selectedId, enquiriesQuery.data]);

  const conversationQuery = useQuery({
    queryKey: ["client-enquiry-conversation", selectedId],
    queryFn: () => api<{ enquiry: Enquiry; messages: Message[] }>(`/leads/my/${selectedId}`),
    enabled: Boolean(selectedId),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    if (!selectedId) return;
    api(`/leads/my/${selectedId}/messages/read`, { method: "POST" }).then(() => {
      broadcastNotificationsChanged();
      void qc.invalidateQueries({ queryKey: ["user-notifications"] });
      void qc.invalidateQueries({ queryKey: ["client-enquiries"] });
    }).catch(() => undefined);
  }, [selectedId, conversationQuery.dataUpdatedAt, qc]);

  const replyMutation = useMutation({
    mutationFn: (message: string) => {
      const key = `customer-enquiry-${selectedId}-${crypto.randomUUID()}`;
      return api(`/leads/my/${selectedId}/messages`, {
        method: "POST",
        json: { message },
        headers: { "Idempotency-Key": key },
      });
    },
    onSuccess: () => {
      setReply("");
      toast.success("Reply sent", "The assigned enquiry team has been notified.");
      void qc.invalidateQueries({ queryKey: ["client-enquiry-conversation", selectedId] });
      void qc.invalidateQueries({ queryKey: ["client-enquiries"] });
    },
    onError: (err: any) => toast.error("Reply could not be sent", err?.message || "Please try again."),
  });

  const enquiries = enquiriesQuery.data?.enquiries || [];
  const conversation = conversationQuery.data;

  return (
    <div className="grid min-h-[520px] gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <section className="rounded-xl border border-slate-200 bg-white p-3">
        <h1 className="mb-3 flex items-center gap-2 px-1 text-lg font-semibold text-navy"><MessageSquare className="h-5 w-5 text-[#86242A]" /> My Enquiries</h1>
        <div className="space-y-2">
          {enquiries.map((enquiry) => (
            <button
              key={enquiry.id}
              type="button"
              onClick={() => {
                setSelectedId(enquiry.id);
                setSearchParams({ lead: enquiry.id });
              }}
              className={`w-full rounded-lg border p-3 text-left transition ${selectedId === enquiry.id ? "border-[#86242A] bg-[#86242A]/5" : "border-slate-200 hover:border-slate-300"}`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-navy">{enquiry.lead_code || "Enquiry"}</p>
                {Number(enquiry.customer_unread || 0) > 0 && <span className="h-2.5 w-2.5 rounded-full bg-[#86242A]" aria-label="Unread response" />}
              </div>
              <p className="mt-1 line-clamp-2 text-xs text-slategray">{enquiry.service_requirement || enquiry.message || "Security enquiry"}</p>
              <div className="mt-2 flex justify-between text-[10px] text-slategray"><span>{enquiry.status.replaceAll("_", " ")}</span><span>{new Date(enquiry.created_at).toLocaleDateString("en-IN")}</span></div>
            </button>
          ))}
          {!enquiries.length && <p className="p-4 text-sm text-slategray">No enquiries are linked to your account.</p>}
        </div>
      </section>

      <section className="flex min-h-[520px] flex-col rounded-xl border border-slate-200 bg-white">
        {conversation?.enquiry ? (
          <>
            <header className="border-b border-slate-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#86242A]">{conversation.enquiry.lead_code || "Enquiry"}</p>
                  <h2 className="mt-1 font-semibold text-navy">{conversation.enquiry.service_requirement || conversation.enquiry.industry || "Security Enquiry"}</h2>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slategray">{conversation.enquiry.status.replaceAll("_", " ")}</span>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm text-slategray">Original message: {conversation.enquiry.message || "No original message recorded."}</p>
              <p className="mt-1 text-[11px] text-slategray">Submitted {new Date(conversation.enquiry.created_at).toLocaleString("en-IN")}</p>
            </header>

            <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/60 p-4">
              {conversation.messages.map((message) => (
                <div key={message.id} className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm ${message.sender_type === "customer" ? "ml-auto bg-[#86242A] text-white" : "mr-auto border border-slate-200 bg-white text-navy"}`}>
                  <p className="whitespace-pre-wrap break-words">{message.message}</p>
                  <p className={`mt-1 text-[10px] ${message.sender_type === "customer" ? "text-white/75" : "text-slategray"}`}>
                    {message.sender_type === "customer" ? "You" : "RajCommando"} · {new Date(message.created_at).toLocaleString("en-IN")}
                  </p>
                </div>
              ))}
              {!conversation.messages.length && <p className="text-sm text-slategray">No messages yet.</p>}
            </div>

            {conversation.enquiry.status !== "won" && conversation.enquiry.status !== "lost" ? (
              <form className="border-t border-slate-200 p-4" onSubmit={(event) => { event.preventDefault(); if (reply.trim()) replyMutation.mutate(reply.trim()); }}>
                <label className="mb-1.5 block text-xs font-semibold text-navy">Reply to RajCommando</label>
                <div className="flex gap-2">
                  <textarea
                    className="min-h-20 flex-1 resize-y rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#86242A]"
                    value={reply}
                    maxLength={4000}
                    onChange={(event) => setReply(event.target.value)}
                    placeholder="Write your response..."
                    disabled={replyMutation.isPending}
                  />
                  <button type="submit" className="inline-flex h-10 items-center gap-2 self-end rounded-lg bg-[#86242A] px-4 text-sm font-semibold text-white disabled:opacity-50" disabled={replyMutation.isPending || !reply.trim()}>
                    <Send className="h-4 w-4" /> {replyMutation.isPending ? "Sending" : "Send"}
                  </button>
                </div>
              </form>
            ) : (
              <p className="border-t border-slate-200 p-4 text-sm text-slategray">This enquiry is closed. Further replies are disabled.</p>
            )}
          </>
        ) : (
          <div className="m-auto p-8 text-center text-sm text-slategray">Select an enquiry to view the conversation.</div>
        )}
      </section>
    </div>
  );
}
