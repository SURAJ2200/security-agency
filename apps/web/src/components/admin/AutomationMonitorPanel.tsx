import { DataTable } from "@/components/admin/DataTable";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Clock, Play, RefreshCw, RotateCcw, Save, ShieldAlert } from "lucide-react";
import { useEffect, useState } from "react";

export function AutomationMonitorPanel({ scope = "production" }: { scope?: "production" | "test" }) {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";
  const qc = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ["payroll-automation-settings"],
    queryFn: () =>
      api<{
        settings: any;
        nextScheduledExecution: string | null;
        lastExecution: any | null;
        lastSuccessfulExecution: any | null;
        runs: any[];
        pendingOutboxNotifications: number;
      }>("/payroll/admin/automation/settings"),
  });

  const [form, setForm] = useState({
    automationEnabled: false,
    morningEnabled: true,
    morningTime: "09:30",
    nightEnabled: true,
    nightTime: "23:30",
    timezone: "Asia/Kolkata",
    monthEndPreviewDaysBefore: 1,
    verificationCutoffHours: 24,
    offlineGraceMinutes: 120,
    autoFinalizationEnabled: false,
    autoPayrollEnabled: false,
    maxRetries: 3,
    retryDelaySeconds: 60,
    catchUpLimitDays: 7,
    processProductionScope: true,
    processTestScope: false,
  });

  useEffect(() => {
    const s = data?.settings;
    if (!s) return;
    setForm({
      automationEnabled: Boolean(s.automation_enabled),
      morningEnabled: Boolean(s.morning_enabled),
      morningTime: s.morning_time || "09:30",
      nightEnabled: Boolean(s.night_enabled),
      nightTime: s.night_time || "23:30",
      timezone: s.timezone || "Asia/Kolkata",
      monthEndPreviewDaysBefore: Number(s.month_end_preview_days_before ?? 1),
      verificationCutoffHours: Number(s.verification_cutoff_hours ?? 24),
      offlineGraceMinutes: Number(s.offline_grace_minutes ?? 120),
      autoFinalizationEnabled: Boolean(s.auto_finalization_enabled),
      autoPayrollEnabled: Boolean(s.auto_payroll_enabled),
      maxRetries: Number(s.max_retries ?? 3),
      retryDelaySeconds: Number(s.retry_delay_seconds ?? 60),
      catchUpLimitDays: Number(s.catch_up_limit_days ?? 7),
      processProductionScope: Boolean(s.process_production_scope),
      processTestScope: Boolean(s.process_test_scope),
    });
  }, [data?.settings]);

  const [scheduleWarning, setScheduleWarning] = useState<string | null>(null);

  const saveMutation = useMutation({
    mutationFn: () =>
      api<{ ok: boolean; schedulerSyncWarning?: string | null }>("/payroll/admin/automation/settings", {
        method: "PUT",
        json: form,
      }),
    onSuccess: (res) => {
      setScheduleWarning(res.schedulerSyncWarning ?? null);
      if (res.schedulerSyncWarning) {
        toast.warning(res.schedulerSyncWarning);
      } else {
        toast.success("Cron & automation settings updated and audited");
      }
      void qc.invalidateQueries({ queryKey: ["payroll-automation-settings"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const dryRunMutation = useMutation({
    mutationFn: () =>
      api<{ runId: string; status: string; summary: any }>("/payroll/admin/automation/dry-run", {
        method: "POST",
        json: { jobType: "preview", scope },
      }),
    onSuccess: (res) => {
      toast.success(`Dry-run completed (${res.status}): Readiness ${res.summary?.readiness?.readinessPercentage ?? 0}%`);
      void qc.invalidateQueries({ queryKey: ["payroll-automation-settings"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const runNowMutation = useMutation({
    mutationFn: (jobType: "morning" | "night") =>
      api<{ runId: string; status: string }>("/payroll/admin/automation/run-now", {
        method: "POST",
        json: { jobType, scope },
      }),
    onSuccess: (res) => {
      toast.success(`Manual execution finished: ${res.status} (${res.runId})`);
      void qc.invalidateQueries({ queryKey: ["payroll-automation-settings"] });
      void qc.invalidateQueries({ queryKey: ["attendance-periods"] });
      void qc.invalidateQueries({ queryKey: ["payroll-runs"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const retryMutation = useMutation({
    mutationFn: (runId: string) => api(`/payroll/admin/automation/runs/${runId}/retry`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Retry execution triggered");
      void qc.invalidateQueries({ queryKey: ["payroll-automation-settings"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "job_type", header: "Job Type", cell: ({ row }) => <span className="font-medium capitalize">{row.original.job_type}</span> },
    { accessorKey: "execution_source", header: "Source" },
    { accessorKey: "data_scope", header: "Scope", cell: ({ row }) => <StatusBadge status={row.original.data_scope} /> },
    { accessorKey: "period_month", header: "Period" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    { accessorKey: "records_processed", header: "Processed" },
    { accessorKey: "records_failed", header: "Failed" },
    {
      accessorKey: "started_at",
      header: "Started At",
      cell: ({ row }) => new Date(row.original.started_at).toLocaleString(),
    },
    {
      id: "actions",
      header: "Recovery",
      cell: ({ row }) =>
        isSuperAdmin && ["failed", "timed_out"].includes(row.original.status) ? (
          <Button size="sm" variant="outline" onClick={() => retryMutation.mutate(row.original.id)} className="gap-1">
            <RotateCcw className="h-3.5 w-3.5" /> Retry
          </Button>
        ) : row.original.error_details ? (
          <span className="text-xs text-red-600">{row.original.error_details}</span>
        ) : null,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs text-slategray">Automation Status</p>
          <div className="mt-1.5 flex items-center gap-2">
            <StatusBadge status={form.automationEnabled ? "active" : "paused"} />
            <span className="text-xs text-slategray">{form.timezone}</span>
          </div>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slategray">Next Scheduled Run</p>
          <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-navy">
            <Clock className="h-4 w-4 text-slategray" />
            {data?.nextScheduledExecution || "Automation Paused"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slategray">Last Successful Run</p>
          <p className="mt-1 text-sm font-semibold text-emerald-700">
            {data?.lastSuccessfulExecution
              ? `${data.lastSuccessfulExecution.job_type} (${new Date(data.lastSuccessfulExecution.started_at).toLocaleString()})`
              : "None yet"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slategray">Pending Outbox Alerts</p>
          <p className="mt-1 text-xl font-bold text-navy">{data?.pendingOutboxNotifications ?? 0}</p>
        </Card>
      </div>

      <Card className="space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-navy">Configurable Morning &amp; Night Cron Schedule</h3>
            <p className="text-xs text-slategray">
              Default schedule runs twice daily in Asia/Kolkata (09:30 AM Morning [0 4 * * * UTC] &amp; 11:30 PM Night [0 18 * * * UTC]). Custom timings require /api/cron/dispatch.
            </p>
            {scheduleWarning && (
              <p className="mt-1 rounded bg-amber-50 px-2 py-1 text-xs text-amber-800 border border-amber-200">
                {scheduleWarning}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => dryRunMutation.mutate()} disabled={dryRunMutation.isPending} className="gap-1">
              <RefreshCw className="h-3.5 w-3.5" /> Dry-Run Preview
            </Button>
            {isSuperAdmin && (
              <>
                <Button size="sm" variant="outline" onClick={() => runNowMutation.mutate("morning")} disabled={runNowMutation.isPending} className="gap-1">
                  <Play className="h-3.5 w-3.5" /> Run Morning Now
                </Button>
                <Button size="sm" onClick={() => runNowMutation.mutate("night")} disabled={runNowMutation.isPending} className="gap-1">
                  <Play className="h-3.5 w-3.5" /> Run Night Now
                </Button>
              </>
            )}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-2.5 text-sm">
            <input type="checkbox" checked={form.automationEnabled} disabled={!isSuperAdmin} onChange={(e) => setForm((p) => ({ ...p, automationEnabled: e.target.checked }))} />
            Automation Enabled
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-2.5 text-sm">
            <input type="checkbox" checked={form.morningEnabled} disabled={!isSuperAdmin} onChange={(e) => setForm((p) => ({ ...p, morningEnabled: e.target.checked }))} />
            Morning Job Enabled
          </label>
          <Input label="Morning Execution Time" type="time" value={form.morningTime} disabled={!isSuperAdmin} onChange={(e) => setForm((p) => ({ ...p, morningTime: e.target.value }))} />
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-2.5 text-sm">
            <input type="checkbox" checked={form.nightEnabled} disabled={!isSuperAdmin} onChange={(e) => setForm((p) => ({ ...p, nightEnabled: e.target.checked }))} />
            Night Job Enabled
          </label>
          <Input label="Night Execution Time" type="time" value={form.nightTime} disabled={!isSuperAdmin} onChange={(e) => setForm((p) => ({ ...p, nightTime: e.target.value }))} />
          <Input label="Timezone (IANA)" value={form.timezone} disabled={!isSuperAdmin} onChange={(e) => setForm((p) => ({ ...p, timezone: e.target.value }))} />
          <Input label="Month-End Preview (days before)" type="number" value={form.monthEndPreviewDaysBefore} disabled={!isSuperAdmin} onChange={(e) => setForm((p) => ({ ...p, monthEndPreviewDaysBefore: Number(e.target.value) }))} />
          <Input label="Offline Sync Grace (min)" type="number" value={form.offlineGraceMinutes} disabled={!isSuperAdmin} onChange={(e) => setForm((p) => ({ ...p, offlineGraceMinutes: Number(e.target.value) }))} />
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-2.5 text-sm">
            <input type="checkbox" checked={form.autoFinalizationEnabled} disabled={!isSuperAdmin} onChange={(e) => setForm((p) => ({ ...p, autoFinalizationEnabled: e.target.checked }))} />
            Auto Finalization
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-2.5 text-sm">
            <input type="checkbox" checked={form.autoPayrollEnabled} disabled={!isSuperAdmin} onChange={(e) => setForm((p) => ({ ...p, autoPayrollEnabled: e.target.checked }))} />
            Auto Draft Payroll
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-2.5 text-sm">
            <input type="checkbox" checked={form.processProductionScope} disabled={!isSuperAdmin} onChange={(e) => setForm((p) => ({ ...p, processProductionScope: e.target.checked }))} />
            Process Production Scope
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 p-2.5 text-sm">
            <input type="checkbox" checked={form.processTestScope} disabled={!isSuperAdmin} onChange={(e) => setForm((p) => ({ ...p, processTestScope: e.target.checked }))} />
            Process Isolated Test Scope
          </label>
        </div>

        {isSuperAdmin ? (
          <div className="flex justify-end">
            <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending} className="gap-1.5">
              <Save className="h-4 w-4" /> Save Automation Settings
            </Button>
          </div>
        ) : (
          <p className="flex items-center gap-1.5 text-xs text-amber-700">
            <ShieldAlert className="h-4 w-4" /> Only Super Admins may modify scheduler execution settings.
          </p>
        )}
      </Card>

      <DataTable
        data={data?.runs ?? []}
        columns={columns}
        loading={isLoading}
        error={error ? (error as Error).message : null}
        exportFilename="sentricore-cron-history.csv"
      />
    </div>
  );
}
