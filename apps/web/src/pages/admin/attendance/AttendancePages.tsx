import { AttendanceLocation } from "@/components/admin/AttendanceLocation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCircle2, Lock, MapPin, Plus, RefreshCw, Unlock, XCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { DataTable } from "@/components/admin/DataTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ListSkeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { confirmAction } from "@/components/ui/confirm-modal";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTimeIST, todayIST } from "@/lib/utils";

function formatHoursFromMinutes(mins: number | null | undefined): string {
  if (mins === null || mins === undefined) return "—";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

function GpsMapLink({ lat, lng, accuracy, label }: { lat?: number | null; lng?: number | null; accuracy?: number | null; label: string }) {
  if (lat == null || lng == null) return <span className="text-[11px] text-slategray">{label}: No GPS</span>;
  return (
    <a
      href={`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 text-[11px] font-medium text-royal hover:underline"
    >
      <MapPin className="h-3 w-3" />
      {label}: {Number(lat).toFixed(4)}, {Number(lng).toFixed(4)}
      {accuracy != null ? ` (±${Math.round(accuracy)}m)` : ""}
    </a>
  );
}

export function ConsolidatedAttendancePage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<"today" | "pending" | "outstanding" | "approved" | "rejected" | "incomplete" | "corrections" | "historical">("today");
  const [date, setDate] = useState(() => todayIST());
  const [allDates, setAllDates] = useState(false);
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [clientId, setClientId] = useState(searchParams.get("clientId") || "");
  const [siteId, setSiteId] = useState(searchParams.get("siteId") || "");
  const [supervisorId, setSupervisorId] = useState("");
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [reviewModal, setReviewModal] = useState<{ ids: string[]; decision: "approved" | "rejected"; label: string; flaggedReasons?: string[] } | null>(null);
  const [reviewReason, setReviewReason] = useState("");

  const { data: clientsData } = useQuery({
    queryKey: ["att-clients-filter"],
    queryFn: () => api<{ clients: any[] }>("/clients/admin"),
  });
  const { data: sitesData } = useQuery({
    queryKey: ["att-sites-filter"],
    queryFn: () => api<{ sites: any[] }>("/clients/admin/all-sites"),
  });

  const effectiveApiTab = tab === "historical" ? "all" : tab;
  const { data, isLoading, error } = useQuery({
    queryKey: ["attendance-consolidated", effectiveApiTab, date, allDates, flaggedOnly, clientId, siteId, supervisorId, employeeSearch, page, pageSize],
    enabled: tab !== "corrections",
    queryFn: () => {
      const qs = new URLSearchParams();
      qs.set("tab", effectiveApiTab);
      if (allDates) qs.set("allDates", "true");
      else if (tab === "today") qs.set("date", date);
      else if (tab !== "pending" && tab !== "outstanding" && date) qs.set("date", date);
      if (flaggedOnly) qs.set("flagged", "true");
      if (clientId) qs.set("clientId", clientId);
      if (siteId) qs.set("siteId", siteId);
      if (supervisorId) qs.set("supervisorId", supervisorId);
      if (employeeSearch.trim()) qs.set("search", employeeSearch.trim());
      qs.set("page", String(page));
      qs.set("pageSize", String(pageSize));
      return api<{
        sessions: any[];
        today: string;
        outstandingPendingCount?: number;
        pagination?: { total: number; page: number; pageSize: number; totalPages: number; hasMore: boolean };
      }>(`/attendance/admin/consolidated?${qs.toString()}`);
    },
  });

  const invalidateAtt = async () => {
    await qc.invalidateQueries({
      predicate: ({ queryKey }) => {
        const k = String(queryKey[0] ?? "");
        return k.startsWith("attendance-") || k.includes("dashboard") || k.includes("supervisor");
      },
    });
  };

  const singleReviewMut = useMutation({
    mutationFn: ({ id, decision, remarks }: { id: string; decision: "approved" | "rejected"; remarks?: string }) =>
      api(`/attendance/admin/records/${id}/review`, { method: "POST", json: { decision, remarks } }),
    onSuccess: () => {
      toast.success("Attendance decision saved");
      setReviewModal(null);
      setReviewReason("");
      void invalidateAtt();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const bulkReviewMut = useMutation({
    mutationFn: ({ ids, decision, remarks }: { ids: string[]; decision: "approved" | "rejected"; remarks?: string }) =>
      api<any>(`/attendance/admin/records/bulk-review`, { method: "POST", json: { ids, decision, remarks } }),
    onSuccess: (res) => {
      toast.success(`Processed ${res?.processed?.length ?? 0} record(s)${res?.skipped?.length ? ` (${res.skipped.length} skipped)` : ""}`);
      setSelectedIds([]);
      setReviewModal(null);
      setReviewReason("");
      void invalidateAtt();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const sessions = useMemo(() => data?.sessions || [], [data?.sessions]);
  const paginationMeta = data?.pagination;
  const outstandingPendingCount = Number(data?.outstandingPendingCount || 0);

  const supervisorOptions = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of data?.sessions || []) {
      if (s.supervisor_id && s.supervisor_name) m.set(s.supervisor_id, s.supervisor_name);
    }
    return Array.from(m.entries());
  }, [data?.sessions]);

  const eligibleForBulk = useMemo(
    () =>
      sessions
        .filter(
          (s) =>
            !s.is_incomplete &&
            ["pending", "needs_review", "pending_verification"].includes(s.validation_status),
        )
        .map((s) => s.id),
    [sessions],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 border-b border-navy/10 pb-2">
        {(
          [
            { id: "today", label: "Today's Attendance" },
            { id: "pending", label: `Pending Verification${outstandingPendingCount > 0 ? ` (${outstandingPendingCount})` : ""}` },
            { id: "outstanding", label: `Outstanding Requests (${outstandingPendingCount})` },
            { id: "approved", label: "Approved" },
            { id: "rejected", label: "Rejected" },
            { id: "incomplete", label: "Incomplete (Missing Out)" },
            { id: "corrections", label: "Corrections" },
            { id: "historical", label: "Historical" },
          ] as const
        ).map((t) => (
          <Button
            key={t.id}
            size="sm"
            variant={tab === t.id ? "default" : "outline"}
            onClick={() => {
              setTab(t.id);
              setPage(1);
              setSelectedIds([]);
              if (t.id === "outstanding" || t.id === "historical") setAllDates(true);
              if (t.id === "today") setAllDates(false);
            }}
          >
            {t.label}
          </Button>
        ))}
      </div>

      {tab === "corrections" ? (
        <AttendanceCorrectionsPage />
      ) : (
        <>
          <Card className="space-y-2 p-3">
            <div className="grid gap-2 md:grid-cols-6">
              <Input
                type="date"
                disabled={allDates}
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setPage(1);
                }}
                className="h-9"
              />
              <select
                className="h-9 rounded-lg border border-navy/15 bg-white px-2.5 text-sm"
                value={clientId}
                onChange={(e) => {
                  setClientId(e.target.value);
                  setSiteId("");
                  setPage(1);
                }}
              >
                <option value="">All Clients</option>
                {(clientsData?.clients || []).map((cl) => (
                  <option key={cl.id} value={cl.id}>{cl.name}</option>
                ))}
              </select>
              <select
                className="h-9 rounded-lg border border-navy/15 bg-white px-2.5 text-sm"
                value={siteId}
                onChange={(e) => {
                  setSiteId(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Sites</option>
                {(sitesData?.sites || [])
                  .filter((s) => !clientId || s.client_id === clientId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
              </select>
              <select
                className="h-9 rounded-lg border border-navy/15 bg-white px-2.5 text-sm"
                value={supervisorId}
                onChange={(e) => {
                  setSupervisorId(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Supervisors</option>
                {supervisorOptions.map(([id, name]) => (
                  <option key={id} value={id}>{name}</option>
                ))}
              </select>
              <Input
                placeholder="Search guard name or ID..."
                value={employeeSearch}
                onChange={(e) => {
                  setEmployeeSearch(e.target.value);
                  setPage(1);
                }}
                className="h-9"
              />
              <div className="flex items-center gap-2 text-xs">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-navy">
                  <input
                    type="checkbox"
                    checked={allDates}
                    onChange={(e) => {
                      setAllDates(e.target.checked);
                      setPage(1);
                    }}
                  />
                  All Dates
                </label>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setDate(todayIST());
                    setAllDates(false);
                    setFlaggedOnly(false);
                    setClientId("");
                    setSiteId("");
                    setSupervisorId("");
                    setEmployeeSearch("");
                    setPage(1);
                  }}
                >
                  Clear
                </Button>
              </div>
            </div>
          </Card>

          {can("attendance", "approve") && eligibleForBulk.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-navy/10 bg-slate-50 px-3 py-2 text-xs">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={selectedIds.length > 0 && selectedIds.length === eligibleForBulk.length}
                  onChange={(e) => setSelectedIds(e.target.checked ? eligibleForBulk : [])}
                />
                <span>
                  {selectedIds.length} selected of {eligibleForBulk.length} eligible record(s)
                </span>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  className="bg-emerald-700 text-white hover:bg-emerald-800"
                  disabled={!selectedIds.length || bulkReviewMut.isPending}
                  onClick={() => {
                    const selectedFlagged = sessions.filter((s) => selectedIds.includes(s.id) && s.is_flagged_exception);
                    if (selectedFlagged.length > 0) {
                      setReviewModal({
                        ids: selectedIds,
                        decision: "approved",
                        label: `${selectedIds.length} selected record(s) (${selectedFlagged.length} flagged)`,
                        flaggedReasons: Array.from(new Set(selectedFlagged.flatMap((s) => s.flag_reasons || []))),
                      });
                    } else {
                      bulkReviewMut.mutate({ ids: selectedIds, decision: "approved" });
                    }
                  }}
                >
                  Approve Selected ({selectedIds.length})
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={!selectedIds.length || bulkReviewMut.isPending}
                  onClick={() => setReviewModal({ ids: selectedIds, decision: "rejected", label: `${selectedIds.length} selected record(s)` })}
                >
                  Reject Selected ({selectedIds.length})
                </Button>
              </div>
            </div>
          )}

          {reviewModal && (
            <Card className={`space-y-3 p-4 ${reviewModal.decision === "rejected" ? "border-rose-300 bg-rose-50" : "border-amber-300 bg-amber-50"}`}>
              <div className="flex items-center justify-between">
                <p className={`text-sm font-bold ${reviewModal.decision === "rejected" ? "text-rose-900" : "text-amber-900"}`}>
                  {reviewModal.decision === "rejected" ? "Reject Attendance" : "Reason Required for Flagged Approval"}: {reviewModal.label}
                </p>
                <Button size="sm" variant="ghost" onClick={() => setReviewModal(null)}>Cancel</Button>
              </div>
              {reviewModal.flaggedReasons && reviewModal.flaggedReasons.length > 0 && (
                <p className="text-xs text-amber-800">Exceptions: {reviewModal.flaggedReasons.join(" · ")}</p>
              )}
              <Input
                value={reviewReason}
                onChange={(e) => setReviewReason(e.target.value)}
                placeholder="Enter mandatory verification reason / audit remarks (min 3 chars) *"
                className="bg-white"
              />
              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant={reviewModal.decision === "rejected" ? "danger" : "default"}
                  disabled={reviewReason.trim().length < 3 || singleReviewMut.isPending || bulkReviewMut.isPending}
                  onClick={() => {
                    if (reviewModal.ids.length === 1) {
                      singleReviewMut.mutate({ id: reviewModal.ids[0], decision: reviewModal.decision, remarks: reviewReason.trim() });
                    } else {
                      bulkReviewMut.mutate({ ids: reviewModal.ids, decision: reviewModal.decision, remarks: reviewReason.trim() });
                    }
                  }}
                >
                  {reviewModal.decision === "rejected" ? "Confirm Rejection" : "Confirm Approval with Reason"}
                </Button>
              </div>
            </Card>
          )}

          {isLoading ? (
            <ListSkeleton rows={5} />
          ) : error ? (
            <Card className="border-rose-300 bg-rose-50 p-4 text-rose-700">{(error as Error).message}</Card>
          ) : sessions.length === 0 ? (
            <Card className="p-8 text-center text-sm text-slategray">
              No attendance records found for the current tab and filters.
            </Card>
          ) : (
            <Card className="overflow-x-auto p-0">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-navy/10 bg-slate-50 uppercase text-slategray">
                  <tr>
                    <th className="px-3 py-3 w-8"></th>
                    <th className="px-3 py-3">Employee</th>
                    <th className="px-3 py-3">Client / Site / Supervisor</th>
                    <th className="px-3 py-3">Scheduled Shift</th>
                    <th className="px-3 py-3">Check-In &amp; Check-Out</th>
                    <th className="px-3 py-3">GPS Evidence</th>
                    <th className="px-3 py-3">Worked / Short / OT</th>
                    <th className="px-3 py-3">Verification</th>
                    <th className="px-3 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy/10">
                  {sessions.map((s) => {
                    const isPending = ["pending", "needs_review", "pending_verification"].includes(s.validation_status);
                    const canSelect = isPending && !s.is_incomplete;
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/60">
                        <td className="px-3 py-3">
                          {canSelect && (
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(s.id)}
                              onChange={(e) =>
                                setSelectedIds((prev) =>
                                  e.target.checked ? [...prev, s.id] : prev.filter((x) => x !== s.id),
                                )
                              }
                            />
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2">
                            {s.photo_url ? (
                              <img src={s.photo_url} alt="" className="h-8 w-8 rounded-full object-cover" />
                            ) : (
                              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-navy/10 font-bold text-navy">
                                {String(s.full_name || "EM").slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div>
                              <p className="font-semibold text-navy">{s.full_name}</p>
                              <p className="font-mono text-[11px] text-slategray">{s.employee_code}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-semibold text-navy">{s.client_name}</p>
                          <p className="text-slategray">{s.site_name}</p>
                          <p className="text-[11px] text-slategray">Sup: {s.supervisor_name || "Admin-managed"}</p>
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-medium text-navy">{s.shift_name || "Duty"}</p>
                          <p className="font-mono">{s.scheduled_start_time && s.scheduled_end_time ? `${s.scheduled_start_time}–${s.scheduled_end_time}` : "—"}</p>
                          <p className="text-[11px] text-slategray">Plan: {formatHoursFromMinutes(s.scheduled_work_minutes)}</p>
                        </td>
                        <td className="px-3 py-3 font-mono text-[11px]">
                          <p>In: {s.check_in_at ? formatDateTimeIST(s.check_in_at) : "—"}</p>
                          <p>
                            Out:{" "}
                            {s.check_out_at ? (
                              formatDateTimeIST(s.check_out_at)
                            ) : s.operational_status === "on_duty" || s.operational_status === "awaiting_checkout" ? (
                              <span className="font-sans font-semibold text-royal">{s.operational_label || "On Duty"}</span>
                            ) : (
                              <span className="font-sans font-semibold text-rose-600">{s.operational_label || "Missing Checkout"}</span>
                            )}
                          </p>
                        </td>
                        <td className="px-3 py-3 space-y-1">
                          <div><GpsMapLink lat={s.check_in_lat} lng={s.check_in_lng} accuracy={s.check_in_accuracy} label="In" /></div>
                          {s.check_out_id && (
                            <div><GpsMapLink lat={s.check_out_lat} lng={s.check_out_lng} accuracy={s.check_out_accuracy} label="Out" /></div>
                          )}
                        </td>
                        <td className="px-3 py-3 font-mono">
                          <p className="font-semibold text-navy">Worked: {formatHoursFromMinutes(s.actual_work_minutes)}</p>
                          <p className="text-amber-700">Short: {formatHoursFromMinutes(s.short_minutes)}</p>
                          <p className="text-emerald-700">OT: {formatHoursFromMinutes(s.potential_overtime_minutes)}</p>
                        </td>
                        <td className="px-3 py-3 space-y-1">
                          <StatusBadge status={s.is_incomplete ? "warning" : s.validation_status} label={s.is_incomplete ? (s.operational_label || "Incomplete") : (s.operational_label || s.validation_status)} />
                          {s.is_flagged_exception && <Badge variant="warning">Flagged Exception</Badge>}
                          {s.source === "offline_sync" && <Badge variant="warning">Offline Sync</Badge>}
                          {s.verification_remarks && <p className="max-w-[160px] truncate text-[11px] text-slategray" title={s.verification_remarks}>{s.verification_remarks}</p>}
                          {s.verified_by_name && <p className="text-[10px] text-slategray">By: {s.verified_by_name}</p>}
                        </td>
                        <td className="px-3 py-3">
                          {can("attendance", "approve") && isPending ? (
                            <div className="flex flex-col gap-1">
                              <Button
                                size="sm"
                                className="h-7 bg-emerald-700 px-2 text-xs text-white hover:bg-emerald-800"
                                disabled={s.is_incomplete || singleReviewMut.isPending}
                                title={s.is_incomplete ? "Cannot approve when check-out is missing" : "Approve attendance"}
                                onClick={() => {
                                  if (s.is_flagged_exception) {
                                    setReviewModal({
                                      ids: [s.id],
                                      decision: "approved",
                                      label: `${s.full_name} (${s.duty_date})`,
                                      flaggedReasons: s.flag_reasons || [],
                                    });
                                  } else {
                                    singleReviewMut.mutate({ id: s.id, decision: "approved" });
                                  }
                                }}
                              >
                                <CheckCircle2 className="mr-1 h-3 w-3" /> Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 border-rose-300 px-2 text-xs text-rose-700 hover:bg-rose-50"
                                disabled={singleReviewMut.isPending}
                                onClick={() => setReviewModal({ ids: [s.id], decision: "rejected", label: `${s.full_name} (${s.duty_date})`, flaggedReasons: s.flag_reasons || [] })}
                              >
                                <XCircle className="mr-1 h-3 w-3" /> Reject
                              </Button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slategray">Reviewed</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {paginationMeta && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-navy/10 bg-slate-50/70 px-4 py-2.5 text-xs text-slategray">
                  <span>
                    Showing {paginationMeta.total === 0 ? 0 : (paginationMeta.page - 1) * paginationMeta.pageSize + 1}–{Math.min(paginationMeta.total, paginationMeta.page * paginationMeta.pageSize)} of {paginationMeta.total} records
                  </span>
                  <div className="flex items-center gap-2">
                    <select
                      className="h-7 rounded border border-navy/15 bg-white px-1.5 text-xs"
                      value={pageSize}
                      onChange={(e) => {
                        setPageSize(Number(e.target.value));
                        setPage(1);
                      }}
                    >
                      {[10, 25, 50, 100].map((sz) => (
                        <option key={sz} value={sz}>{sz} / page</option>
                      ))}
                    </select>
                    <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</Button>
                    <Button size="sm" variant="outline" disabled={!paginationMeta.hasMore} onClick={() => setPage((p) => p + 1)}>Next</Button>
                  </div>
                </div>
              )}
            </Card>
          )}
        </>
      )}
    </div>
  );
}

export function LiveAttendancePage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [review, setReview] = useState<any>(null);
  const [remarks, setRemarks] = useState("");

  const reviewMutation = useMutation({
    mutationFn: (decision: string) =>
      api(`/attendance/admin/records/${review.id}/review`, {
        method: "POST",
        json: { decision, remarks }
      }),
    onSuccess: () => {
      toast.success("Attendance reviewed successfully");
      setReview(null);
      setRemarks("");
      void qc.invalidateQueries({
        predicate: ({ queryKey }) => {
          const key = String(queryKey[0] ?? "");
          return key.startsWith("attendance-") ||
            key.includes("dashboard") ||
            key.includes("timesheet") ||
            key.includes("live-operations");
        },
      });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ["attendance-live"],
    queryFn: () => api<{ summary: any; records: any[] }>("/attendance/admin/live"),
  });

  const s = data?.summary ?? {};
  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "site_name", header: "Site" },
    { accessorKey: "type", header: "Event", cell: ({ row }) => <span className="capitalize">{row.original.type.replace("_", " ")}</span> },
    { accessorKey: "recorded_at", header: "Timestamp", cell: ({ row }) => formatDateTimeIST(row.original.recorded_at) },
    { accessorKey: "source", header: "Source", cell: ({ row }) => <StatusBadge status={row.original.source === "admin_manual" ? "warning" : "info"} label={row.original.source} /> },
    {
      id: "location",
      header: "GPS Location",
      cell: ({ row }) => <AttendanceLocation record={row.original} />,
    },
    { accessorKey: "validation_status", header: "Verification", cell: ({ row }) => <StatusBadge status={row.original.validation_status} /> },
    {
      id: "review",
      header: "Actions",
      cell: ({ row }) => (
        <Button size="sm" variant="outline"
          className="cursor-pointer"
          onClick={() => {
            setReview(row.original);
            setRemarks("");
          }}>
          Review
        </Button>
      )
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Live Attendance" description="Real-time check-in/check-out stream with verification source." breadcrumbs={[{ label: "Attendance" }, { label: "Live Attendance" }]} />
      <div className="grid gap-4 sm:grid-cols-4">
        <Card><p className="text-xs text-slategray">Scheduled Today</p><p className="mt-1 text-2xl font-bold">{s.scheduled ?? 0}</p></Card>
        <Card><p className="text-xs text-slategray">Checked In</p><p className="mt-1 text-2xl font-bold text-emerald-600">{s.checkedIn ?? 0}</p></Card>
        <Card><p className="text-xs text-slategray">Pending Verification</p><p className="mt-1 text-2xl font-bold text-amber-600">{s.pendingVerification ?? 0}</p></Card>
        <Card><p className="text-xs text-slategray">Admin Manual Entries</p><p className="mt-1 text-2xl font-bold">{s.manualEntries ?? 0}</p></Card>
      </div>
      {review && (
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <CardTitle>Attendance Review</CardTitle>
            <Button variant="outline" onClick={() => setReview(null)}>
              Close
            </Button>
          </div>

          <p className="font-semibold">
            {review.full_name} — {review.employee_code}
          </p>

          <p>{review.site_name}</p>
          <p>{formatDateTimeIST(review.recorded_at)}</p>
          <StatusBadge status={review.validation_status} />

          <AttendanceLocation record={review} />

          <p>QR: {review.qr_verified ? "Verified" : "Not verified"}</p>
          <p>{review.notes || "No additional notes"}</p>

          {review.verified_by_name && (
            <p>Reviewed by: {review.verified_by_name}</p>
          )}

          {review.verification_remarks && (
            <p>Remarks: {review.verification_remarks}</p>
          )}

          {can("attendance", "approve") &&
            ["pending", "needs_review", "pending_verification"]
              .includes(review.validation_status) && (
            <div className="space-y-3">
              <textarea
                className="w-full rounded-lg border p-3 text-sm"
                placeholder="Optional for approval, required for rejection"
                value={remarks}
                onChange={e => setRemarks(e.target.value)}
              />
              <div className="flex gap-3">
                <Button
                  className="cursor-pointer bg-green-700 text-white"
                  disabled={reviewMutation.isPending}
                  onClick={() => reviewMutation.mutate("approved")}>
                  Approve
                </Button>
                <Button
                  className="cursor-pointer bg-red-600 text-white"
                  disabled={!remarks.trim() || reviewMutation.isPending}
                  onClick={() => reviewMutation.mutate("rejected")}>
                  Reject
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      <DataTable data={data?.records ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function DailyAttendancePage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [open, setOpen] = useState(false);
  const [manualType, setManualType] = useState<"check_in" | "check_out" | "both">("check_in");

  const { data, isLoading, error } = useQuery({
    queryKey: ["attendance-daily", date],
    queryFn: () => api<{ records: any[] }>(`/attendance/admin/daily?date=${date}`),
  });
  const { data: empData } = useQuery({ queryKey: ["admin-employees", "active"], queryFn: () => api<{ employees: any[] }>("/employees/admin?status=active"), enabled: open });
  const { data: siteData } = useQuery({ queryKey: ["admin-client-sites"], queryFn: () => api<{ sites: any[] }>("/clients/admin/all-sites"), enabled: open });

  const manualMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/attendance/admin/manual", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Manual attendance recorded and queued for timesheet calculation");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["attendance-daily"] });
      void qc.invalidateQueries({ queryKey: ["attendance-live"] });
      void qc.invalidateQueries({ queryKey: ["attendance-consolidated"] });
      void qc.invalidateQueries({ queryKey: ["daily-timesheets"] });
      void qc.invalidateQueries({ queryKey: ["attendance-monthly"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "site_name", header: "Site" },
    { accessorKey: "type", header: "Type" },
    { accessorKey: "source", header: "Source", cell: ({ row }) => <StatusBadge status={row.original.source === "admin_manual" ? "warning" : "info"} label={row.original.source} /> },
    { accessorKey: "validation_status", header: "Verification", cell: ({ row }) => <StatusBadge status={row.original.validation_status} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daily Attendance"
        description="View daily attendance logs or record authorized manual attendance with reason."
        breadcrumbs={[{ label: "Attendance", to: "/app/admin/attendance" }, { label: "Daily Attendance" }]}
        actions={
          can("attendance", "create") ? (
            <Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> Manual Entry</Button>
          ) : null
        }
      />

      {open && (
        <Card>
          <CardTitle className="mb-3">Record Manual Attendance (Admin Override)</CardTitle>
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              manualMutation.mutate({
                employeeId: fd.get("employeeId"),
                siteId: fd.get("siteId"),
                type: manualType,
                date: fd.get("date"),
                time: fd.get("time"),
                checkOutDate: manualType === "both" ? fd.get("checkOutDate") : undefined,
                checkOutTime: manualType === "both" ? fd.get("checkOutTime") : undefined,
                reason: fd.get("reason"),
              });
            }}
          >
            <select name="employeeId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Employee *</option>
              {(empData?.employees ?? []).map((e) => <option key={e.id} value={e.id}>{e.employee_code} — {e.full_name}</option>)}
            </select>
            <select name="siteId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Site *</option>
              {(siteData?.sites ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select
              name="type"
              value={manualType}
              onChange={(e) => setManualType(e.target.value as any)}
              className="h-10 rounded-lg border border-navy/15 px-3 text-sm"
            >
              <option value="check_in">Check In</option>
              <option value="check_out">Check Out</option>
              <option value="both">Both Punches (Full Shift)</option>
            </select>
            <Input name="date" type="date" label={manualType === "both" ? "Check-In Date *" : "Duty Date *"} defaultValue={date} required />
            <Input name="time" type="time" label={manualType === "both" ? "Check-In Time (IST) *" : "Time (IST) *"} defaultValue="08:00" required />
            {manualType === "both" && (
              <>
                <Input name="checkOutDate" type="date" label="Check-Out Date *" defaultValue={date} required />
                <Input name="checkOutTime" type="time" label="Check-Out Time (IST) *" defaultValue="20:00" required />
              </>
            )}
            <Input name="reason" label="Mandatory Reason *" placeholder="Confirmed logbook / supervisor verification..." required />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={manualMutation.isPending}>Record</Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable
        data={data?.records ?? []}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        toolbarExtra={<Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-9 w-40" />}
      />
    </div>
  );
}

export function DailyTimesheetsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [scope, setScope] = useState<"production" | "test">("production");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("");

  const { data, isLoading, error } = useQuery({
    queryKey: ["daily-timesheets", month, scope, statusFilter, dateFilter],
    queryFn: () => {
      const qs = new URLSearchParams({ month, scope, status: statusFilter });
      if (dateFilter) qs.set("date", dateFilter);
      return api<{
        timesheets: any[];
        totals: {
          scheduledPayableMinutes: number;
          actualWorkingMinutes: number;
          payrollEligibleMinutes: number;
          provisionalMinutes: number;
          shortMinutes: number;
          approvedOvertimeMinutes: number;
          exceptionCount: number;
        };
      }>(`/attendance/admin/timesheets?${qs.toString()}`);
    },
  });

  const recalcMutation = useMutation({
    mutationFn: () =>
      api("/attendance/admin/timesheets/recalculate", {
        method: "POST",
        json: { periodMonth: month, scope },
      }),
    onSuccess: () => {
      toast.success("Daily timesheets and monthly aggregation recalculated");
      void qc.invalidateQueries({ queryKey: ["daily-timesheets"] });
      void qc.invalidateQueries({ queryKey: ["attendance-monthly"] });
      void qc.invalidateQueries({ queryKey: ["attendance-readiness"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "duty_date", header: "Duty Date" },
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    {
      accessorKey: "full_name",
      header: "Employee",
      cell: ({ row }) => (
        <div>
          <p className="font-medium text-navy">{row.original.full_name}</p>
          <p className="text-[11px] text-slategray">{row.original.client_name || "—"} • {row.original.site_name || "—"}</p>
        </div>
      ),
    },
    {
      id: "shift",
      header: "Shift",
      cell: ({ row }) => (
        <span className="text-xs text-slategray">
          {row.original.shift_name || "Shift"} ({row.original.start_time || "--"}–{row.original.end_time || "--"})
        </span>
      ),
    },
    { accessorKey: "scheduled_payable_minutes", header: "Sched Hrs", cell: ({ row }) => formatHoursFromMinutes(row.original.scheduled_payable_minutes) },
    { accessorKey: "actual_working_minutes", header: "Actual Hrs", cell: ({ row }) => formatHoursFromMinutes(row.original.actual_working_minutes) },
    {
      accessorKey: "regular_payable_minutes",
      header: "Verified Payable",
      cell: ({ row }) =>
        row.original.payroll_eligible === 1
          ? formatHoursFromMinutes(row.original.regular_payable_minutes)
          : <span className="text-xs text-amber-700">0h (Provisional)</span>,
    },
    { accessorKey: "short_minutes", header: "Short", cell: ({ row }) => <span className={row.original.short_minutes > 0 ? "text-amber-700 font-medium" : "text-slategray"}>{formatHoursFromMinutes(row.original.short_minutes)}</span> },
    { accessorKey: "approved_overtime_minutes", header: "Appv OT", cell: ({ row }) => formatHoursFromMinutes(row.original.approved_overtime_minutes) },
    { accessorKey: "attendance_status", header: "Attendance", cell: ({ row }) => <StatusBadge status={row.original.attendance_status} /> },
    {
      accessorKey: "payroll_eligible",
      header: "Payroll Eligible",
      cell: ({ row }) =>
        row.original.payroll_eligible === 1 ? (
          <Badge variant="success">Verified Eligible</Badge>
        ) : (
          <Badge variant="warning">Provisional{row.original.exception_code ? ` (${row.original.exception_code})` : ""}</Badge>
        ),
    },
  ];

  const totals = data?.totals;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Shift-Wise Daily Timesheets"
        description="Automated shift-wise timesheets separating verified payroll-eligible hours from provisional or exception entries."
        breadcrumbs={[{ label: "Attendance", to: "/app/admin/attendance" }, { label: "Daily Timesheets" }]}
        actions={
          can("attendance", "edit") ? (
            <Button size="sm" onClick={() => recalcMutation.mutate()} disabled={recalcMutation.isPending} className="gap-1.5">
              <RefreshCw className="h-3.5 w-3.5" /> Recalculate Timesheets
            </Button>
          ) : null
        }
      />

      {totals && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Card className="p-3">
            <p className="text-xs text-slategray">Scheduled Payable</p>
            <p className="text-lg font-bold text-navy">{formatHoursFromMinutes(totals.scheduledPayableMinutes)}</p>
          </Card>
          <Card className="p-3">
            <p className="text-xs text-slategray">Verified Payroll-Eligible</p>
            <p className="text-lg font-bold text-emerald-700">{formatHoursFromMinutes(totals.payrollEligibleMinutes)}</p>
          </Card>
          <Card className="p-3">
            <p className="text-xs text-slategray">Provisional (Unverified)</p>
            <p className="text-lg font-bold text-amber-700">{formatHoursFromMinutes(totals.provisionalMinutes)}</p>
          </Card>
          <Card className="p-3">
            <p className="text-xs text-slategray">Approved Overtime</p>
            <p className="text-lg font-bold text-navy">{formatHoursFromMinutes(totals.approvedOvertimeMinutes)}</p>
          </Card>
          <Card className="p-3">
            <p className="text-xs text-slategray">Unresolved Exceptions</p>
            <p className="text-lg font-bold text-red-700">{totals.exceptionCount}</p>
          </Card>
        </div>
      )}

      <DataTable
        data={data?.timesheets ?? []}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        exportFilename={`daily-timesheets-${month}-${scope}.csv`}
        toolbarExtra={
          <div className="flex flex-wrap items-center gap-2">
            <select value={scope} onChange={(e) => setScope(e.target.value as any)} className="h-9 rounded-lg border border-navy/15 px-2.5 text-xs">
              <option value="production">Production Scope</option>
              <option value="test">Test Scope (Isolated)</option>
            </select>
            <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="h-9 w-36" />
            <Input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} className="h-9 w-36" />
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 rounded-lg border border-navy/15 px-2.5 text-xs">
              <option value="all">All Statuses</option>
              <option value="present">Present</option>
              <option value="partial_attendance">Partial</option>
              <option value="absent">Absent</option>
              <option value="pending_verification">Pending Verification</option>
              <option value="missing_check_out">Missing Check-out</option>
              <option value="rejected">Rejected</option>
              <option value="approved_paid_leave">Paid Leave</option>
            </select>
          </div>
        }
      />
    </div>
  );
}

export function MonthlyAttendancePage() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [scope, setScope] = useState<"production" | "test">("production");
  const { data, isLoading, error } = useQuery({
    queryKey: ["attendance-monthly", month, scope],
    queryFn: () => api<{ summaries: any[] }>(`/attendance/admin/monthly-summaries?month=${month}&scope=${scope}`),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "scheduled_shifts", header: "Shifts" },
    { accessorKey: "verified_present_days", header: "Present Days" },
    { accessorKey: "absent_days", header: "Absent" },
    { accessorKey: "paid_leave_days", header: "Paid Leave" },
    { accessorKey: "verified_regular_payable_minutes", header: "Payable Hrs", cell: ({ row }) => formatHoursFromMinutes(row.original.verified_regular_payable_minutes) },
    { accessorKey: "short_minutes", header: "Short Hrs", cell: ({ row }) => formatHoursFromMinutes(row.original.short_minutes) },
    { accessorKey: "approved_overtime_minutes", header: "Overtime", cell: ({ row }) => formatHoursFromMinutes(row.original.approved_overtime_minutes) },
    { accessorKey: "readiness_status", header: "Readiness", cell: ({ row }) => <StatusBadge status={row.original.readiness_status} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Monthly Attendance Aggregation" description="Employee-wise monthly payable summary across all shifts, leaves, holidays and short hours." breadcrumbs={[{ label: "Attendance", to: "/app/admin/attendance" }, { label: "Monthly" }]} />
      <DataTable
        data={data?.summaries ?? []}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        exportFilename={`attendance-monthly-${month}-${scope}.csv`}
        toolbarExtra={
          <div className="flex flex-wrap items-center gap-2">
            <select value={scope} onChange={(e) => setScope(e.target.value as any)} className="h-9 rounded-lg border border-navy/15 px-2.5 text-xs">
              <option value="production">Production Scope</option>
              <option value="test">Test Scope</option>
            </select>
            <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="h-9 w-40" />
          </div>
        }
      />
    </div>
  );
}

export function AttendanceCorrectionsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [reviewNotes, setReviewNotes] = useState("");
  const { data, isLoading, error } = useQuery({
    queryKey: ["attendance-corrections"],
    queryFn: () => api<{ corrections: any[] }>("/attendance/admin/corrections"),
  });
  const { data: manualReqsData } = useQuery({
    queryKey: ["operations-manual-attendance"],
    queryFn: () => api<{ requests: any[] }>("/operations/admin/manual-attendance"),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "approved" | "rejected" }) =>
      api(`/attendance/admin/corrections/${id}/review`, { method: "POST", json: { status } }),
    onSuccess: () => {
      toast.success("Correction reviewed");
      void qc.invalidateQueries({ queryKey: ["attendance-corrections"] });
      void qc.invalidateQueries({ queryKey: ["daily-timesheets"] });
      void qc.invalidateQueries({ queryKey: ["attendance-monthly"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const manualReviewMut = useMutation({
    mutationFn: ({ id, status, notes }: { id: string; status: "approved" | "rejected"; notes?: string }) =>
      api(`/operations/admin/manual-attendance/${id}/review`, { method: "POST", json: { status, notes } }),
    onSuccess: () => {
      toast.success("Manual attendance decision saved");
      setReviewNotes("");
      void qc.invalidateQueries({ queryKey: ["operations-manual-attendance"] });
      void qc.invalidateQueries({ queryKey: ["daily-timesheets"] });
      void qc.invalidateQueries({ queryKey: ["attendance-monthly"] });
      void qc.invalidateQueries({ queryKey: ["attendance-consolidated"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const pendingManualReqs = (manualReqsData?.requests || []).filter((r) => r.status === "pending");

  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "shift_date", header: "Date" },
    { accessorKey: "proposed_status", header: "Proposed" },
    {
      id: "evidence",
      header: "Confirmed Timestamps",
      cell: ({ row }) => (
        <span className="text-xs text-slategray">
          {row.original.proposed_check_in_at || row.original.proposed_check_out_at
            ? `${row.original.proposed_check_in_at ? new Date(row.original.proposed_check_in_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"} → ${row.original.proposed_check_out_at ? new Date(row.original.proposed_check_out_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}`
            : "None"}
        </span>
      ),
    },
    { accessorKey: "reason", header: "Reason" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Review",
      cell: ({ row }) =>
        row.original.status === "pending" && can("attendance", "approve") ? (
          <div className="flex gap-1">
            <Button size="sm" onClick={() => reviewMutation.mutate({ id: row.original.id, status: "approved" })}>Approve</Button>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                const ok = await confirmAction({
                  title: "Reject Attendance Correction",
                  description: "Reject this attendance correction request?",
                  confirmText: "Reject",
                  variant: "danger",
                });
                if (ok) reviewMutation.mutate({ id: row.original.id, status: "rejected" });
              }}
            >
              Reject
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Attendance Corrections & Manual Requests" description="Review supervisor manual attendance submissions and historical correction requests with full audit trail." breadcrumbs={[{ label: "Attendance", to: "/app/admin/attendance" }, { label: "Corrections" }]} />
      {pendingManualReqs.length > 0 && (
        <Card className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-sm">Supervisor Manual Attendance Requests ({pendingManualReqs.length} Pending)</CardTitle>
            <Input
              placeholder="Optional review notes for approval/rejection..."
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              className="h-8 w-72"
            />
          </div>
          <div className="divide-y text-sm">
            {pendingManualReqs.map((mr) => (
              <div key={mr.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="font-semibold text-navy">
                    {mr.full_name} ({mr.employee_code}) • {mr.site_name} • {mr.type}
                  </p>
                  <p className="text-xs text-slategray">
                    Duty Date: {mr.duty_date || String(mr.reported_at || "").slice(0, 10)}
                    {mr.shift_name ? ` • ${mr.shift_name} (${mr.shift_start}–${mr.shift_end})` : ""} • Time: {mr.reported_at}
                  </p>
                  <p className="text-xs text-slategray">Reason: {mr.reason} — {mr.notes}</p>
                </div>
                {can("attendance", "approve") && (
                  <div className="flex gap-1.5">
                    <Button size="sm" disabled={manualReviewMut.isPending} onClick={() => manualReviewMut.mutate({ id: mr.id, status: "approved", notes: reviewNotes || undefined })}>Approve</Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={manualReviewMut.isPending}
                      onClick={async () => {
                        const ok = await confirmAction({
                          title: "Reject Manual Attendance Request",
                          description: `Reject manual ${mr.type} request for ${mr.full_name} (${mr.duty_date || String(mr.reported_at || "").slice(0, 10)})?`,
                          confirmText: "Reject Request",
                          variant: "danger",
                        });
                        if (ok) manualReviewMut.mutate({ id: mr.id, status: "rejected", notes: reviewNotes || "Rejected by Operations" });
                      }}
                    >
                      Reject
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}
      <DataTable data={data?.corrections ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function OvertimePage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["attendance-overtime"],
    queryFn: () => api<{ overtime: any[] }>("/attendance/admin/overtime"),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "approved" | "rejected" }) =>
      api(`/attendance/admin/overtime/${id}/review`, { method: "POST", json: { status } }),
    onSuccess: () => {
      toast.success("Overtime reviewed");
      void qc.invalidateQueries({ queryKey: ["attendance-overtime"] });
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "shift_date", header: "Date" },
    { accessorKey: "requested_hours", header: "Requested Hrs" },
    { accessorKey: "approved_hours", header: "Approved Hrs" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Action",
      cell: ({ row }) =>
        row.original.status === "pending" && can("attendance", "approve") ? (
          <Button size="sm" onClick={() => reviewMutation.mutate({ id: row.original.id, status: "approved" })}>Approve</Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Overtime Management" description="Review and approve overtime hours for payroll." breadcrumbs={[{ label: "Attendance", to: "/app/admin/attendance" }, { label: "Overtime" }]} />
      <DataTable data={data?.overtime ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function AttendanceFinalizationPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [periodMonth, setPeriodMonth] = useState(new Date().toISOString().slice(0, 7));
  const [scope, setScope] = useState<"production" | "test">("production");

  const { data, isLoading, error } = useQuery({
    queryKey: ["attendance-periods", scope],
    queryFn: () => api<{ periods: any[] }>(`/attendance/admin/periods?scope=${scope}`),
  });

  const { data: readinessData, refetch: refetchReadiness } = useQuery({
    queryKey: ["attendance-readiness", periodMonth, scope],
    queryFn: () => api<{ readiness: any }>(`/attendance/admin/periods/readiness?month=${periodMonth}&scope=${scope}`),
  });

  const finalizeMutation = useMutation({
    mutationFn: (month: string) =>
      api("/attendance/admin/periods/finalize", { method: "POST", json: { periodMonth: month, scope } }),
    onSuccess: () => {
      toast.success("Attendance period finalized and locked for payroll");
      void qc.invalidateQueries({ queryKey: ["attendance-periods"] });
      void qc.invalidateQueries({ queryKey: ["attendance-readiness"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const reopenMutation = useMutation({
    mutationFn: (month: string) =>
      api("/attendance/admin/periods/reopen", { method: "POST", json: { periodMonth: month, scope, reason: "HR authorized adjustment" } }),
    onSuccess: () => {
      toast.success("Period reopened");
      void qc.invalidateQueries({ queryKey: ["attendance-periods"] });
      void qc.invalidateQueries({ queryKey: ["attendance-readiness"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "period_month", header: "Period" },
    { accessorKey: "data_scope", header: "Scope", cell: ({ row }) => <StatusBadge status={row.original.data_scope || "production"} /> },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    { accessorKey: "finalized_by_name", header: "Finalized By", cell: ({ row }) => row.original.finalized_by_name || "—" },
    { accessorKey: "finalized_at", header: "Finalized At", cell: ({ row }) => row.original.finalized_at ? formatDateTimeIST(row.original.finalized_at) : "—" },
    {
      id: "actions",
      header: "Action",
      cell: ({ row }) =>
        row.original.status === "finalized" && can("attendance", "reopen") ? (
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              const ok = await confirmAction({
                title: "Reopen Finalized Period",
                description: `Reopen attendance period ${row.original.period_month} (${row.original.data_scope || "production"})? This unlocks attendance edits before payroll.`,
                confirmText: "Reopen Period",
                variant: "warning",
              });
              if (ok) reopenMutation.mutate(row.original.period_month);
            }}
            className="gap-1"
          >
            <Unlock className="h-3.5 w-3.5" /> Reopen
          </Button>
        ) : null,
    },
  ];

  const r = readinessData?.readiness;

  return (
    <div className="space-y-6">
      <PageHeader title="Attendance Finalization" description="Verify period readiness blockers and lock monthly attendance snapshots for canonical payroll generation." breadcrumbs={[{ label: "Attendance", to: "/app/admin/attendance" }, { label: "Finalization" }]} />
      {can("attendance", "finalize") && (
        <Card className="space-y-4 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <select value={scope} onChange={(e) => setScope(e.target.value as any)} className="h-10 rounded-lg border border-navy/15 px-3 text-sm">
              <option value="production">Production Scope</option>
              <option value="test">Test Scope (Isolated)</option>
            </select>
            <Input type="month" value={periodMonth} onChange={(e) => setPeriodMonth(e.target.value)} className="w-44" />
            <Button variant="outline" onClick={() => void refetchReadiness()} className="gap-1.5">
              <RefreshCw className="h-4 w-4" /> Refresh Readiness
            </Button>
            <Button
              onClick={async () => {
                const ok = await confirmAction({
                  title: "Finalize Attendance Period",
                  description: `Finalize and lock ${periodMonth} (${scope} scope) for canonical payroll generation?`,
                  confirmText: "Finalize & Lock",
                  variant: "warning",
                });
                if (ok) finalizeMutation.mutate(periodMonth);
              }}
              disabled={finalizeMutation.isPending || (r && !r.isReadyForFinalization)}
              className="gap-1.5"
            >
              <Lock className="h-4 w-4" /> Finalize Period
            </Button>
          </div>
          {r && (
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-navy">
                  Period Readiness ({r.periodMonth} • {r.dataScope}): {r.readinessPercentage}% ({r.readyEmployees}/{r.employeesEvaluated} employees ready)
                </span>
                <StatusBadge status={r.isReadyForFinalization ? "ready" : "blocked"} />
              </div>
              {r.blockers?.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-red-700">
                  {r.blockers.map((b: any) => (
                    <li key={b.code}>{b.message}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </Card>
      )}
      <DataTable data={data?.periods ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}
