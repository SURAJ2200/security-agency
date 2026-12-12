import { cn } from "@/lib/utils";

const STATUS_STYLES: Record<string, string> = {
  active: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
  approved: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
  verified: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
  paid: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
  resolved: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
  published: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
  accepted: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
  pending: "bg-amber-500/15 text-amber-700 border-amber-500/30",
  under_review: "bg-amber-500/15 text-amber-700 border-amber-500/30",
  draft: "bg-slate-500/15 text-slate-600 border-slate-500/30",
  inactive: "bg-slate-500/15 text-slate-600 border-slate-500/30",
  archived: "bg-slate-500/15 text-slate-600 border-slate-500/30",
  suspended: "bg-rose-500/15 text-rose-700 border-rose-500/30",
  rejected: "bg-rose-500/15 text-rose-700 border-rose-500/30",
  revoked: "bg-rose-500/15 text-rose-700 border-rose-500/30",
  critical: "bg-rose-500/15 text-rose-700 border-rose-500/30",
  warning: "bg-amber-500/15 text-amber-700 border-amber-500/30",
  info: "bg-royal/15 text-royal border-royal/30",
  new: "bg-sky-500/15 text-sky-700 border-sky-500/30",
  assigned: "bg-indigo-500/15 text-indigo-700 border-indigo-500/30",
  contacted: "bg-cyan-500/15 text-cyan-700 border-cyan-500/30",
  qualified: "bg-teal-500/15 text-teal-700 border-teal-500/30",
  survey_scheduled: "bg-blue-500/15 text-blue-700 border-blue-500/30",
  survey_completed: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
  quotation_sent: "bg-violet-500/15 text-violet-700 border-violet-500/30",
  negotiation: "bg-amber-500/15 text-amber-700 border-amber-500/30",
  follow_up: "bg-orange-500/15 text-orange-700 border-orange-500/30",
  on_hold: "bg-slate-500/15 text-slate-700 border-slate-500/30",
  won: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
  lost: "bg-rose-500/15 text-rose-700 border-rose-500/30",
  scheduled: "bg-blue-500/15 text-blue-700 border-blue-500/30",
  in_progress: "bg-amber-500/15 text-amber-700 border-amber-500/30",
  completed: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
  site_survey: "bg-indigo-500/15 text-indigo-700 border-indigo-500/30",
  survey_approved: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
  changes_requested: "bg-orange-500/15 text-orange-700 border-orange-500/30",
  sent: "bg-blue-500/15 text-blue-700 border-blue-500/30",
  revised: "bg-violet-500/15 text-violet-700 border-violet-500/30",
  expired: "bg-slate-500/15 text-slate-600 border-slate-500/30",
  superseded: "bg-slate-400/15 text-slate-500 border-slate-400/30",
  pending_approval: "bg-amber-500/15 text-amber-700 border-amber-500/30",
  sent_for_signature: "bg-indigo-500/15 text-indigo-700 border-indigo-500/30",
  partially_signed: "bg-cyan-500/15 text-cyan-700 border-cyan-500/30",
  signed: "bg-teal-500/15 text-teal-700 border-teal-500/30",
  terminated: "bg-rose-500/15 text-rose-700 border-rose-500/30",
  cancelled: "bg-slate-500/15 text-slate-600 border-slate-500/30",
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const key = status.toLowerCase();
  const style = STATUS_STYLES[key] || "bg-slate-500/10 text-slate-700 border-slate-300";
  return (
    <span
      className={cn(
        "inline-flex items-center rounded border px-2 py-0.5 text-xs font-semibold capitalize",
        style,
      )}
    >
      {(label || status).replaceAll("_", " ")}
    </span>
  );
}
