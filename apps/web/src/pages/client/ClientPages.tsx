import { useEffect, useState } from "react";
import { Card, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { formatDateTimeIST } from "@/lib/utils";
import { formatINR } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { DashboardSkeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { downloadTablePdf } from "@/lib/tablePdf";

export function ClientDashboard() {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    void api("/clients/dashboard").then(setData);
  }, []);
  if (!data) return <DashboardSkeleton metrics={4} charts={0} rows={3} />;
  const m = data.metrics;
  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl font-bold">Client overview</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Assigned personnel", m.totalAssignedPersonnel],
          ["On duty / present", m.presentEmployees],
          ["On leave", m.onApprovedLeave],
          ["Open incidents", m.openIncidents],
          ["Sites", m.activeDeploymentLocations],
          ["Attendance %", `${m.attendancePercentage}%`],
          ["Pending replacements", m.pendingReplacements],
          ["Absent", m.absentEmployees],
        ].map(([label, value]) => (
          <Card key={String(label)}>
            <p className="text-xs text-slategray">{label}</p>
            <p className="mt-2 text-2xl font-bold">{value}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function ClientWorkforce() {
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => {
    void api<{ workforce: any[] }>("/clients/workforce").then((d) => setRows(d.workforce));
  }, []);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Assigned workforce</h1>
      <p className="text-sm text-slategray">Sensitive identity, bank and salary fields are intentionally hidden.</p>
      <div className="overflow-x-auto rounded-2xl border border-navy/10 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-cloud text-left">
            <tr>
              {["Name", "ID", "Designation", "Site", "Shift", "Training", "Verification"].map((h) => (
                <th key={h} className="px-3 py-3 font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-navy/5">
                <td className="px-3 py-3">{r.full_name}</td>
                <td className="px-3 py-3">{r.employee_code}</td>
                <td className="px-3 py-3">{r.designation}</td>
                <td className="px-3 py-3">{r.site_name}</td>
                <td className="px-3 py-3">{r.shift_start}-{r.shift_end}</td>
                <td className="px-3 py-3"><Badge>{r.training_status}</Badge></td>
                <td className="px-3 py-3"><Badge>{r.verification_status}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ClientAttendance() {
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => {
    void api<{ attendance: any[] }>("/clients/attendance").then((d) => setRows(d.attendance));
  }, []);
  const exportCsv = () => {
    const header = "employee,code,site,type,recorded_at,status,late_minutes\n";
    const body = rows
      .map((r) => `${r.full_name},${r.employee_code},${r.site_name},${r.type},${r.recorded_at},${r.validation_status},${r.late_minutes}`)
      .join("\n");
    const blob = new Blob([header + body], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "attendance.csv";
    a.click();
  };
  const exportPdf = () => {
    try {
      const saved = downloadTablePdf({
        title: "Client Attendance Records",
        filtersSummary: `Records: ${rows.length}`,
        headers: ["Employee", "Code", "Site", "Type", "Recorded At", "Status", "Late (min)"],
        rows: rows.map((r) => [
          r.full_name,
          r.employee_code,
          r.site_name,
          r.type,
          r.recorded_at,
          r.validation_status,
          r.late_minutes ?? 0,
        ]),
        filename: "rajcommando-client-attendance.pdf",
      });
      toast.success("PDF downloaded", saved);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate PDF");
    }
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Attendance</h1>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={exportCsv}>Download CSV</Button>
          <Button variant="outline" onClick={exportPdf}>Download PDF</Button>
        </div>
      </div>
      <div className="space-y-2">
        {rows.map((r) => (
          <Card key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-4">
            <div>
              <p className="font-semibold">{r.full_name}</p>
              <p className="text-xs text-slategray">{r.site_name} · {r.type} · {formatDateTimeIST(r.recorded_at)}</p>
            </div>
            <Badge>{r.validation_status}</Badge>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function ClientIncidents() {
  const [rows, setRows] = useState<any[]>([]);
  const [sites, setSites] = useState<any[]>([]);
  useEffect(() => {
    void api<{ incidents: any[] }>("/incidents").then((d) => setRows(d.incidents));
    void api<{ sites: any[] }>("/clients/sites").then((d) => setSites(d.sites));
  }, []);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Incidents & complaints</h1>
      <Card>
        <CardTitle>Raise complaint</CardTitle>
        <form
          className="mt-3 space-y-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            await api("/clients/complaints", {
              method: "POST",
              json: {
                subject: fd.get("subject"),
                description: fd.get("description"),
                severity: fd.get("severity"),
                siteId: fd.get("siteId") || undefined,
              },
            });
            e.currentTarget.reset();
            alert("Complaint submitted");
          }}
        >
          <Input name="subject" placeholder="Subject" required />
          <Textarea name="description" placeholder="Description" required />
          <select name="severity" className="h-11 w-full rounded-md border px-3 text-sm">
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
          <select name="siteId" className="h-11 w-full rounded-md border px-3 text-sm">
            <option value="">Site (optional)</option>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <Button type="submit">Submit</Button>
        </form>
      </Card>
      {rows.map((r) => (
        <Card key={r.id}>
          <div className="flex items-center justify-between">
            <p className="font-semibold">{r.incident_code}</p>
            <Badge>{r.status}</Badge>
          </div>
          <p className="mt-2 text-sm text-slategray">{r.category} · {r.severity}</p>
          <p className="mt-1 text-sm">{r.description}</p>
        </Card>
      ))}
    </div>
  );
}

export function ClientBilling() {
  const [invoices, setInvoices] = useState<any[]>([]);
  useEffect(() => {
    void api<{ invoices: any[] }>("/finance/invoices").then((d) => setInvoices(d.invoices));
  }, []);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Billing & contracts</h1>
      {invoices.map((inv) => (
        <Card key={inv.id} className="flex items-center justify-between">
          <div>
            <p className="font-semibold">{inv.invoice_code}</p>
            <p className="text-sm text-slategray">Due {inv.due_date}</p>
          </div>
          <div className="text-right">
            <p className="font-bold">{formatINR(inv.amount + inv.gst_amount)}</p>
            <Badge>{inv.status}</Badge>
          </div>
        </Card>
      ))}
    </div>
  );
}

export function ClientTickets() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Support tickets</h1>
      <Card>
        <form
          className="space-y-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            await api("/clients/tickets", {
              method: "POST",
              json: { subject: fd.get("subject"), body: fd.get("body") },
            });
            alert("Ticket created");
            e.currentTarget.reset();
          }}
        >
          <Input name="subject" placeholder="Subject" required />
          <Textarea name="body" placeholder="Message" required />
          <Button type="submit">Create ticket</Button>
        </form>
      </Card>
    </div>
  );
}

export function ClientDeployments() {
  const [requests, setRequests] = useState<any[]>([]);
  useEffect(() => {
    void api<{ requests: any[] }>("/deployment-requests").then((d) => setRequests(d.requests));
  }, []);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Deployment tracking</h1>
      {requests.map((r) => (
        <Card key={r.id}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">{r.request_code}</p>
            <Badge>{r.status}</Badge>
          </div>
          <p className="mt-2 text-sm text-slategray">{r.organization_name} · {r.city}</p>
        </Card>
      ))}
    </div>
  );
}
