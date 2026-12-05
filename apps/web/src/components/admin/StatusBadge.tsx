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
  quotation_sent: "bg-violet-500/15 text-violet-700 border-violet-500/30",
  negotiation: "bg-amber-500/15 text-amber-700 border-amber-500/30",
  follow_up: "bg-orange-500/15 text-orange-700 border-orange-500/30",
  won: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
  lost: "bg-rose-500/15 text-rose-700 border-rose-500/30",
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const key = status.toLowerCase();
  const style = STATUS_STYLES[key] || "bg-slate-500/10 text-slate-700 border-slate-300";
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize",
        style,
      )}
    >
      {(label || status).replaceAll("_", " ")}
    </span>
  );
}
