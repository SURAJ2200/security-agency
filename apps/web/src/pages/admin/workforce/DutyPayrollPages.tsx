import { AutomationMonitorPanel } from "@/components/admin/AutomationMonitorPanel";
import { EmbeddedSection, PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  AttendanceCorrectionsPage,
  AttendanceFinalizationPage,
  ConsolidatedAttendancePage,
  DailyAttendancePage,
  DailyTimesheetsPage,
  LiveAttendancePage,
  MonthlyAttendancePage,
  OvertimePage,
} from "@/pages/admin/attendance/AttendancePages";
import {
  PayrollApprovalPage,
  PayrollRunsPage,
  PayslipsPage,
  SalaryAdjustmentsPage,
  SalaryPaymentRecordsPage,
  SalaryStructuresPage,
  StatutoryComponentsPage,
} from "@/pages/admin/payroll/PayrollPages";
import {
  DutyRosterPage,
  ShiftAssignmentsPage,
  ShiftChangesPage,
  ShiftTemplatesPage,
  UncoveredShiftsPage,
} from "@/pages/admin/rosters/RosterPages";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { useState } from "react";

function SubTabBar<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: ReadonlyArray<{ id: T; label: string }>;
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3" role="tablist">
      {tabs.map((t) => (
        <Button
          key={t.id}
          type="button"
          size="sm"
          role="tab"
          aria-selected={active === t.id}
          variant={active === t.id ? "default" : "outline"}
          onClick={() => onChange(t.id)}
        >
          {t.label}
        </Button>
      ))}
    </div>
  );
}

export function ShiftRosterPage() {
  const [sub, setSub] = useState<"duty" | "templates" | "assignments" | "uncovered" | "changes">("duty");
  return (
    <div className="space-y-5">
      <PageHeader
        title="Shift & Roster"
        description="Manage shift templates, duty rosters, guard assignments, uncovered shifts and shift changes."
        breadcrumbs={[{ label: "Duty & Payroll" }, { label: "Shift & Roster" }]}
      />
      <SubTabBar
        active={sub}
        onChange={setSub}
        tabs={[
          { id: "duty", label: "Duty Roster" },
          { id: "templates", label: "Shift Templates" },
          { id: "assignments", label: "Shift Assignments" },
          { id: "uncovered", label: "Uncovered Shifts" },
          { id: "changes", label: "Shift Changes" },
        ]}
      />
      <EmbeddedSection>
        {sub === "duty" && <DutyRosterPage />}
        {sub === "templates" && <ShiftTemplatesPage />}
        {sub === "assignments" && <ShiftAssignmentsPage />}
        {sub === "uncovered" && <UncoveredShiftsPage />}
        {sub === "changes" && <ShiftChangesPage />}
      </EmbeddedSection>
    </div>
  );
}

export function AttendanceMonitorPage() {
  const [sub, setSub] = useState<"consolidated" | "live" | "daily">("consolidated");
  return (
    <div className="space-y-5">
      <PageHeader
        title="Attendance"
        description="Consolidated attendance verification, GPS evidence, actual/short/overtime hours, rejections and manual overrides."
        breadcrumbs={[{ label: "Duty & Payroll" }, { label: "Attendance" }]}
      />
      <SubTabBar
        active={sub}
        onChange={setSub}
        tabs={[
          { id: "consolidated", label: "Attendance Verification" },
          { id: "live", label: "Live Stream" },
          { id: "daily", label: "Daily & Manual Entry" },
        ]}
      />
      <EmbeddedSection>
        {sub === "consolidated" && <ConsolidatedAttendancePage />}
        {sub === "live" && <LiveAttendancePage />}
        {sub === "daily" && <DailyAttendancePage />}
      </EmbeddedSection>
    </div>
  );
}

export function TimesheetsPage() {
  const { can } = useAuth();
  const [sub, setSub] = useState<"daily" | "monthly" | "overtime" | "corrections" | "leave">("daily");
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));

  const { data: leaveData, isLoading: leaveLoading } = useQuery({
    queryKey: ["duty-leave-summary"],
    queryFn: () => api<{ requests?: any[]; leaves?: any[] }>("/leave"),
    enabled: can("attendance", "view") && sub === "leave",
  });

  const leaveRows = (leaveData?.requests || leaveData?.leaves || []).filter((l) => {
    const start = String(l.start_date || l.from_date || "");
    return !month || !start || start.startsWith(month);
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Timesheets"
        description="Shift-wise daily timesheets, monthly attendance aggregation, overtime, corrections and leave summaries."
        breadcrumbs={[{ label: "Duty & Payroll" }, { label: "Timesheets" }]}
      />
      <SubTabBar
        active={sub}
        onChange={setSub}
        tabs={[
          { id: "daily", label: "Daily Shift Timesheets" },
          { id: "monthly", label: "Monthly Aggregation" },
          { id: "overtime", label: "Overtime" },
          { id: "corrections", label: "Attendance Corrections" },
          { id: "leave", label: "Leave Summary" },
        ]}
      />
      <EmbeddedSection>
        {sub === "daily" && <DailyTimesheetsPage />}
        {sub === "monthly" && <MonthlyAttendancePage />}
        {sub === "overtime" && <OvertimePage />}
        {sub === "corrections" && <AttendanceCorrectionsPage />}
      </EmbeddedSection>
      {sub === "leave" && (
        <Card className="space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-semibold text-navy">Leave Summary</h3>
            <Input
              type="month"
              label="Filter Month"
              containerClassName="w-44"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
          </div>
          {leaveLoading ? (
            <p className="text-sm text-slategray">Loading leave records...</p>
          ) : leaveRows.length === 0 ? (
            <p className="text-sm text-slategray">No leave requests recorded for {month}.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slategray">
                  <tr>
                    <th className="px-3 py-2">Employee</th>
                    <th className="px-3 py-2">Leave Type</th>
                    <th className="px-3 py-2">Dates</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {leaveRows.map((l: any) => (
                    <tr key={l.id}>
                      <td className="px-3 py-2 font-medium text-navy">
                        {l.employee_name || l.full_name || l.employee_id}
                      </td>
                      <td className="px-3 py-2 text-slategray">{l.leave_type || l.type || "Leave"}</td>
                      <td className="px-3 py-2 text-slategray">
                        {l.start_date || l.from_date} → {l.end_date || l.to_date}
                      </td>
                      <td className="px-3 py-2">
                        <StatusBadge status={l.status || "pending"} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

export function FinalizationPage() {
  const { can } = useAuth();
  const [sub, setSub] = useState<"finalization" | "automation">("finalization");
  const [month] = useState(() => new Date().toISOString().slice(0, 7));

  const { data: liveData } = useQuery({
    queryKey: ["attendance-live"],
    queryFn: () => api<{ summary: { pendingVerification?: number } }>("/attendance/admin/live"),
    enabled: can("attendance", "view"),
  });
  const { data: correctionsData } = useQuery({
    queryKey: ["attendance-corrections"],
    queryFn: () => api<{ corrections: any[] }>("/attendance/admin/corrections"),
    enabled: can("attendance", "view"),
  });
  const { data: overtimeData } = useQuery({
    queryKey: ["attendance-overtime"],
    queryFn: () => api<{ overtime: any[] }>("/attendance/admin/overtime"),
    enabled: can("attendance", "view"),
  });
  const { data: periodsData } = useQuery({
    queryKey: ["attendance-periods"],
    queryFn: () => api<{ periods: Array<{ period_month: string; status: string }> }>("/attendance/admin/periods"),
    enabled: can("attendance", "view"),
  });

  const pendingVerification = liveData?.summary?.pendingVerification ?? 0;
  const pendingCorrections = (correctionsData?.corrections || []).filter((c) => c.status === "pending").length;
  const pendingOvertime = (overtimeData?.overtime || []).filter((o) => o.status === "pending").length;
  const currentPeriod = (periodsData?.periods || []).find((p) => p.period_month === month);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Attendance Finalization & Automation"
        description="Review readiness blockers, lock monthly attendance periods, and monitor automated morning/night cron schedules."
        breadcrumbs={[{ label: "Duty & Payroll" }, { label: "Attendance Finalization" }]}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-slategray">Pending Attendance Verification</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{pendingVerification}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slategray">Pending Corrections &amp; Overtime</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{pendingCorrections + pendingOvertime}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slategray">Current Period ({month})</p>
          <div className="mt-1.5 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#86242A]" />
            <StatusBadge status={currentPeriod?.status || "open"} />
          </div>
        </Card>
      </div>
      <SubTabBar
        active={sub}
        onChange={setSub}
        tabs={[
          { id: "finalization", label: "Period Readiness & Finalization" },
          { id: "automation", label: "Cron & Automation Monitor" },
        ]}
      />
      <EmbeddedSection>
        {sub === "finalization" ? <AttendanceFinalizationPage /> : <AutomationMonitorPanel />}
      </EmbeddedSection>
    </div>
  );
}

export function PayrollManagementPage() {
  const [sub, setSub] = useState<"runs" | "structures" | "adjustments" | "statutory" | "approval">("runs");
  return (
    <div className="space-y-5">
      <PageHeader
        title="Payroll"
        description="Configure salary structures, generate payroll runs, manage adjustments, statutory components and approvals."
        breadcrumbs={[{ label: "Duty & Payroll" }, { label: "Payroll" }]}
      />
      <SubTabBar
        active={sub}
        onChange={setSub}
        tabs={[
          { id: "runs", label: "Payroll Runs" },
          { id: "structures", label: "Salary Structures" },
          { id: "adjustments", label: "Salary Adjustments" },
          { id: "statutory", label: "Statutory Components" },
          { id: "approval", label: "Payroll Approval" },
        ]}
      />
      <EmbeddedSection>
        {sub === "runs" && <PayrollRunsPage />}
        {sub === "structures" && <SalaryStructuresPage />}
        {sub === "adjustments" && <SalaryAdjustmentsPage />}
        {sub === "statutory" && <StatutoryComponentsPage />}
        {sub === "approval" && <PayrollApprovalPage />}
      </EmbeddedSection>
    </div>
  );
}

export function SalaryPaymentsPage() {
  const [sub, setSub] = useState<"payslips" | "records">("payslips");
  return (
    <div className="space-y-5">
      <PageHeader
        title="Salary Payments"
        description="View generated employee payslips and record salary disbursement transactions."
        breadcrumbs={[{ label: "Duty & Payroll" }, { label: "Salary Payments" }]}
      />
      <SubTabBar
        active={sub}
        onChange={setSub}
        tabs={[
          { id: "payslips", label: "Payslips" },
          { id: "records", label: "Salary Payment Records" },
        ]}
      />
      <EmbeddedSection>
        {sub === "payslips" && <PayslipsPage />}
        {sub === "records" && <SalaryPaymentRecordsPage />}
      </EmbeddedSection>
    </div>
  );
}
