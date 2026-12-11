import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  AttendanceCorrectionsPage,
  AttendanceFinalizationPage,
  DailyAttendancePage,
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
import {
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Lock,
  RefreshCw,
  Wallet,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";

type TabId = "roster" | "attendance" | "timesheet" | "finalization" | "payroll" | "payment";

const TABS: Array<{
  id: TabId;
  label: string;
  module: "rosters" | "attendance" | "payroll";
  icon: typeof CalendarClock;
}> = [
  { id: "roster", label: "Shift & Roster", module: "rosters", icon: CalendarClock },
  { id: "attendance", label: "Attendance", module: "attendance", icon: CalendarCheck },
  { id: "timesheet", label: "Timesheet", module: "attendance", icon: ClipboardCheck },
  { id: "finalization", label: "Finalization", module: "attendance", icon: Lock },
  { id: "payroll", label: "Payroll", module: "payroll", icon: Wallet },
  { id: "payment", label: "Salary Payment", module: "payroll", icon: CreditCard },
];

export function WorkforceOperationsPage() {
  const { can } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  // Shared filters preserved across tab switches
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [branchId, setBranchId] = useState("all");
  const [clientId, setClientId] = useState("all");
  const [siteId, setSiteId] = useState("all");
  const [employeeQuery, setEmployeeQuery] = useState("");

  // Sub-section state per tab
  const [rosterSub, setRosterSub] = useState<"duty" | "templates" | "assignments" | "uncovered" | "changes">("duty");
  const [attSub, setAttSub] = useState<"live" | "daily">("live");
  const [tsSub, setTsSub] = useState<"monthly" | "overtime" | "corrections" | "leave">("monthly");
  const [payrollSub, setPayrollSub] = useState<"runs" | "structures" | "adjustments" | "statutory" | "approval">("runs");
  const [paymentSub, setPaymentSub] = useState<"payslips" | "records">("payslips");

  const visibleTabs = useMemo(
    () => TABS.filter((t) => can(t.module, "view")),
    [can],
  );

  const requestedTab = (searchParams.get("tab") as TabId | null) || "roster";
  const activeTab: TabId = visibleTabs.some((t) => t.id === requestedTab)
    ? requestedTab
    : visibleTabs[0]?.id || "roster";

  const setActiveTab = (tab: TabId) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", tab);
    setSearchParams(next, { replace: true });
  };

  // Dynamic filter options & workflow status
  const { data: branchesData } = useQuery({
    queryKey: ["wo-branches"],
    queryFn: () => api<{ branches: Array<{ id: string; name: string }> }>("/organization/branches"),
  });
  const { data: clientsData } = useQuery({
    queryKey: ["wo-clients"],
    queryFn: () => api<{ clients: Array<{ id: string; company_name?: string; name?: string }> }>("/clients"),
  });
  const { data: sitesData } = useQuery({
    queryKey: ["wo-sites"],
    queryFn: () => api<{ sites: Array<{ id: string; name: string; client_id?: string }> }>("/clients/sites"),
  });

  const { data: periodsData, refetch: refetchPeriods } = useQuery({
    queryKey: ["attendance-periods"],
    queryFn: () => api<{ periods: Array<{ period_month: string; status: string }> }>("/attendance/admin/periods"),
    enabled: can("attendance", "view"),
  });
  const { data: runsData } = useQuery({
    queryKey: ["payroll-runs"],
    queryFn: () => api<{ runs: Array<{ id: string; period_month: string; status: string }> }>("/payroll"),
    enabled: can("payroll", "view"),
  });
  const { data: liveData } = useQuery({
    queryKey: ["attendance-live"],
    queryFn: () => api<{ summary: { pendingVerification?: number }; records: any[] }>("/attendance/admin/live"),
    enabled: can("attendance", "view"),
  });
  const { data: correctionsData } = useQuery({
    queryKey: ["attendance-corrections"],
    queryFn: () => api<{ corrections: any[] }>("/attendance/admin/corrections"),
    enabled: can("attendance", "view"),
  });
  const { data: overtimeData } = useQuery({
    queryKey: ["attendance-overtime"],
    queryFn: () => api<{ records: any[] }>("/attendance/admin/overtime"),
    enabled: can("attendance", "view"),
  });
  const { data: leaveData } = useQuery({
    queryKey: ["wo-leave-summary"],
    queryFn: () => api<{ requests?: any[]; leaves?: any[] }>("/leave"),
    enabled: can("attendance", "view") && activeTab === "timesheet" && tsSub === "leave",
  });

  const activePeriod = (periodsData?.periods || []).find((p) => p.period_month === month);
  const activeRun = (runsData?.runs || []).find((r) => r.period_month === month);
  const pendingVerification = liveData?.summary?.pendingVerification ?? 0;
  const pendingCorrections = (correctionsData?.corrections || []).filter((c) => c.status === "pending").length;
  const pendingOvertime = (overtimeData?.records || []).filter((o) => o.status === "pending").length;
  const totalExceptions = pendingVerification + pendingCorrections + pendingOvertime;

  const filteredSites = (sitesData?.sites || []).filter(
    (s) => clientId === "all" || s.client_id === clientId,
  );
  const leaveRows = (leaveData?.requests || leaveData?.leaves || []).filter((l) => {
    const start = String(l.start_date || l.from_date || "");
    return !month || !start || start.startsWith(month);
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Workforce Operations"
        description="Unified shift planning, attendance verification, timesheet review, period finalization, payroll and salary disbursement."
        actions={
          <Button type="button" variant="outline" size="sm" onClick={() => void refetchPeriods()}>
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            Refresh Status
          </Button>
        }
      />

      {/* Shared Dynamic Filters + Workflow Status Strip */}
      <Card className="space-y-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Input
            type="month"
            label="Period Month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
          <NativeSelect
            label="Branch"
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
          >
            <option value="all">All Branches</option>
            {(branchesData?.branches || []).map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect
            label="Client"
            value={clientId}
            onChange={(e) => {
              setClientId(e.target.value);
              setSiteId("all");
            }}
          >
            <option value="all">All Clients</option>
            {(clientsData?.clients || []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.company_name || c.name || c.id}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect
            label="Site"
            value={siteId}
            onChange={(e) => setSiteId(e.target.value)}
          >
            <option value="all">All Sites</option>
            {filteredSites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </NativeSelect>
          <Input
            label="Employee Search"
            placeholder="Name or code..."
            value={employeeQuery}
            onChange={(e) => setEmployeeQuery(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-navy">Workflow Status ({month}):</span>
            <span className="inline-flex items-center gap-1.5">
              Attendance Period:
              <StatusBadge status={activePeriod?.status || "open"} />
            </span>
            <span className="inline-flex items-center gap-1.5">
              Payroll Run:
              <StatusBadge status={activeRun?.status || "not_started"} />
            </span>
            <span className="inline-flex items-center gap-1.5 text-slategray">
              Pending Exceptions:
              <strong className={totalExceptions > 0 ? "text-amber-700" : "text-emerald-700"}>
                {totalExceptions}
              </strong>
            </span>
          </div>
          <span className="text-slategray">
            Shift Planning → Attendance → Verification → Timesheet → Finalization → Payroll → Salary Payment
          </span>
        </div>
      </Card>

      {/* Six Unified Tabs */}
      <div
        role="tablist"
        aria-label="Workforce Operations workflow tabs"
        className="flex gap-1.5 overflow-x-auto border-b border-slate-200 pb-2"
      >
        {visibleTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors ${
                isActive
                  ? "border-[#8B252B] bg-[#8B252B] text-white"
                  : "border-slate-200 bg-white text-navy hover:border-[#8B252B] hover:text-[#8B252B]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Shift & Roster */}
      {activeTab === "roster" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: "duty", label: "Duty Roster" },
                { id: "templates", label: "Shift Templates" },
                { id: "assignments", label: "Shift Assignments" },
                { id: "uncovered", label: "Uncovered Shifts" },
                { id: "changes", label: "Shift Changes" },
              ] as const
            ).map((sub) => (
              <Button
                key={sub.id}
                type="button"
                size="sm"
                variant={rosterSub === sub.id ? "default" : "outline"}
                onClick={() => setRosterSub(sub.id)}
              >
                {sub.label}
              </Button>
            ))}
          </div>
          {rosterSub === "duty" && <DutyRosterPage />}
          {rosterSub === "templates" && <ShiftTemplatesPage />}
          {rosterSub === "assignments" && <ShiftAssignmentsPage />}
          {rosterSub === "uncovered" && <UncoveredShiftsPage />}
          {rosterSub === "changes" && <ShiftChangesPage />}
        </div>
      )}

      {/* Tab 2: Attendance */}
      {activeTab === "attendance" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant={attSub === "live" ? "default" : "outline"}
              onClick={() => setAttSub("live")}
            >
              Live Attendance &amp; Verification
            </Button>
            <Button
              type="button"
              size="sm"
              variant={attSub === "daily" ? "default" : "outline"}
              onClick={() => setAttSub("daily")}
            >
              Daily Attendance &amp; Manual Entry
            </Button>
          </div>
          {attSub === "live" && <LiveAttendancePage />}
          {attSub === "daily" && <DailyAttendancePage />}
        </div>
      )}

      {/* Tab 3: Timesheet */}
      {activeTab === "timesheet" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: "monthly", label: "Monthly Attendance & Hours" },
                { id: "overtime", label: "Overtime" },
                { id: "corrections", label: "Attendance Corrections" },
                { id: "leave", label: "Leave Summary" },
              ] as const
            ).map((sub) => (
              <Button
                key={sub.id}
                type="button"
                size="sm"
                variant={tsSub === sub.id ? "default" : "outline"}
                onClick={() => setTsSub(sub.id)}
              >
                {sub.label}
              </Button>
            ))}
          </div>
          {tsSub === "monthly" && <MonthlyAttendancePage />}
          {tsSub === "overtime" && <OvertimePage />}
          {tsSub === "corrections" && <AttendanceCorrectionsPage />}
          {tsSub === "leave" && (
            <Card className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-base font-semibold text-navy">Leave Summary ({month})</h3>
                <span className="text-xs text-slategray">{leaveRows.length} records</span>
              </div>
              {leaveRows.length === 0 ? (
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
                          <td className="px-3 py-2 font-medium text-navy">{l.employee_name || l.full_name || l.employee_id}</td>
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
      )}

      {/* Tab 4: Finalization */}
      {activeTab === "finalization" && (
        <div className="space-y-4">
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
              <p className="text-xs text-slategray">Period Lock ({month})</p>
              <div className="mt-1.5 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#8B252B]" />
                <StatusBadge status={activePeriod?.status || "open"} />
              </div>
            </Card>
          </div>
          <AttendanceFinalizationPage />
        </div>
      )}

      {/* Tab 5: Payroll */}
      {activeTab === "payroll" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: "runs", label: "Payroll Runs" },
                { id: "structures", label: "Salary Structures" },
                { id: "adjustments", label: "Salary Adjustments" },
                { id: "statutory", label: "Statutory Components" },
                { id: "approval", label: "Payroll Approval" },
              ] as const
            ).map((sub) => (
              <Button
                key={sub.id}
                type="button"
                size="sm"
                variant={payrollSub === sub.id ? "default" : "outline"}
                onClick={() => setPayrollSub(sub.id)}
              >
                {sub.label}
              </Button>
            ))}
          </div>
          {payrollSub === "runs" && <PayrollRunsPage />}
          {payrollSub === "structures" && <SalaryStructuresPage />}
          {payrollSub === "adjustments" && <SalaryAdjustmentsPage />}
          {payrollSub === "statutory" && <StatutoryComponentsPage />}
          {payrollSub === "approval" && <PayrollApprovalPage />}
        </div>
      )}

      {/* Tab 6: Salary Payment */}
      {activeTab === "payment" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant={paymentSub === "payslips" ? "default" : "outline"}
              onClick={() => setPaymentSub("payslips")}
            >
              Payslips
            </Button>
            <Button
              type="button"
              size="sm"
              variant={paymentSub === "records" ? "default" : "outline"}
              onClick={() => setPaymentSub("records")}
            >
              Salary Payment Records
            </Button>
          </div>
          {paymentSub === "payslips" && <PayslipsPage />}
          {paymentSub === "records" && <SalaryPaymentRecordsPage />}
        </div>
      )}
    </div>
  );
}
