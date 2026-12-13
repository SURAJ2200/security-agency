import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DashboardSkeleton, ListSkeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { formatINR } from "@/lib/utils";
import { toast } from "@/components/ui/toast";

export function AdminDashboard() {
  const [data, setData] = useState<any>(null);
  const [kpis, setKpis] = useState<any>(null);
  useEffect(() => {
    void api("/admin/dashboard").then(setData);
    void api("/reports/kpis").then(setKpis);
  }, []);
  if (!data) return <DashboardSkeleton metrics={4} charts={2} rows={0} />;
  const m = data.metrics;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Command center</h1>
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        {Object.entries(m).map(([k, v]) => (
          <Card key={k}>
            <p className="text-xs capitalize text-slategray">{k.replace(/([A-Z])/g, " $1")}</p>
            <p className="mt-2 text-2xl font-bold">
              {typeof v === "number" && k.toLowerCase().includes("revenue")
                ? formatINR(v as number)
                : typeof v === "number" && k.toLowerCase().includes("outstanding")
                  ? formatINR(v as number)
                  : String(v)}
            </p>
          </Card>
        ))}
      </div>
      {kpis && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardTitle>Attendance trend (14 days)</CardTitle>
            <div className="mt-4 h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={kpis.attendanceTrend}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="day" hide />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Line type="monotone" dataKey="checkins" stroke="#86242A" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card>
            <CardTitle>Revenue by month</CardTitle>
            <div className="mt-4 h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={kpis.revenue}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="month" />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="total" fill="#C5A45D" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

export function AdminCrm() {
  const [leads, setLeads] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);

  const refresh = async () => {
    const [l, r, e] = await Promise.all([
      api<{ leads: any[] }>("/leads"),
      api<{ requests: any[] }>("/deployment-requests"),
      api<{ employees: any[] }>("/employees"),
    ]);
    setLeads(l.leads);
    setRequests(r.requests);
    setEmployees(e.employees);
  };

  useEffect(() => {
    void refresh();
  }, []);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">CRM & deployments</h1>
      <Card>
        <CardTitle>Leads</CardTitle>
        <div className="mt-3 space-y-2">
          {leads.slice(0, 8).map((lead) => (
            <div key={lead.id} className="rounded-lg border px-3 py-2 text-sm">
              <strong>{lead.name}</strong> · {lead.email} · {lead.source}
            </div>
          ))}
        </div>
      </Card>
      <Card>
        <CardTitle>Deployment requests</CardTitle>
        <div className="mt-3 space-y-3">
          {requests.map((req) => (
            <div key={req.id} className="rounded-xl border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">{req.request_code}</p>
                <Badge>{req.status}</Badge>
              </div>
              <p className="text-sm text-slategray">
                {req.organization_name} · {req.city} · Guards {req.guards_required}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    await api(`/deployment-requests/${req.id}/status`, {
                      method: "PATCH",
                      json: { status: "under_review" },
                    });
                    await refresh();
                  }}
                >
                  Mark under review
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    await api("/crm/site-surveys", {
                      method: "POST",
                      json: {
                        deploymentRequestId: req.id,
                        scheduledAt: new Date(Date.now() + 86400000).toISOString(),
                      },
                    });
                    toast.success("Site survey scheduled", "The survey has been added to operations.");
                    await refresh();
                  }}
                >
                  Schedule survey
                </Button>
                <Button
                  size="sm"
                  onClick={async () => {
                    const quote = await api<{ id: string }>("/crm/quotations", {
                      method: "POST",
                      json: {
                        deploymentRequestId: req.id,
                        amount: req.amount,
                        validUntil: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
                        notes: "",
                        lineItems: [],
                      },
                    });
                    // Global notification used for quotation success.
                    toast.success("Quotation created", `Quotation ${quote.id} was created successfully.`);
                    await refresh();
                  }}
                >
                  Send quotation
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Card>
      <Card>
        <CardTitle>Quotations → Contract → Assign</CardTitle>
        <div className="mt-3 space-y-3">
          {requests.map((q) => (
            <div key={q.id} className="rounded-xl border p-3">
              <p className="font-semibold">
                {q.quote_code} · {formatINR(q.amount)}
              </p>
              <p className="text-sm text-slategray">
                {q.request_code} · {q.organization_name}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={async () => {
                    const contract = await api<any>("/crm/contracts/approve", {
                      method: "POST",
                      json: { quotationId: q.id },
                    });
                    const guard = employees.find((e) => e.designation?.toLowerCase().includes("guard")) || employees[0];
                    if (guard) {
                      await api("/crm/assign-workforce", {
                        method: "POST",
                        json: {
                          contractId: contract.contractId,
                          siteId: contract.siteId,
                          employeeId: guard.id,
                          deploymentRequestId: q.deployment_request_id,
                        },
                      });
                    }
                    // Global notification used for contract success.
                    toast.success("Contract approved", `Contract ${contract.contractCode} was approved and workforce assigned.`);
                    await refresh();
                  }}
                >
                  Approve contract & assign
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

export function AdminEmployees() {
  const [employees, setEmployees] = useState<any[]>([]);
  useEffect(() => {
    void api<{ employees: any[] }>("/employees").then((d) => setEmployees(d.employees));
  }, []);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Employee management</h1>
      <div className="overflow-x-auto rounded-2xl border bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-cloud text-left">
            <tr>
              {["Code", "Name", "Designation", "Status", "Training", "Verification"].map((h) => (
                <th key={h} className="px-3 py-3">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {employees.map((e) => (
              <tr key={e.id} className="border-t">
                <td className="px-3 py-3">{e.employee_code}</td>
                <td className="px-3 py-3">{e.full_name}</td>
                <td className="px-3 py-3">{e.designation}</td>
                <td className="px-3 py-3">{e.status}</td>
                <td className="px-3 py-3">{e.training_status}</td>
                <td className="px-3 py-3">{e.verification_status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminPayroll() {
  const [runs, setRuns] = useState<any[]>([]);
  const [payslips, setPayslips] = useState<any[]>([]);
  const refresh = async () => {
    const d = await api<{ runs: any[] }>("/payroll");
    setRuns(d.runs);
  };
  useEffect(() => {
    void refresh();
  }, []);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Payroll</h1>
        <Button
          onClick={async () => {
            await api("/payroll/run", { method: "POST", json: {} });
            await refresh();
          }}
        >
          Generate draft payroll
        </Button>
      </div>
      {runs.map((r) => (
        <Card key={r.id}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold">{r.period_month}</p>
              <p className="text-sm text-slategray">
                {formatINR(r.total_amount)} · {r.status}
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  const d = await api<{ payslips: any[] }>(`/payroll/${r.id}/payslips`);
                  setPayslips(d.payslips);
                }}
              >
                View payslips
              </Button>
              {r.status === "draft" && (
                <Button
                  size="sm"
                  onClick={async () => {
                    await api(`/payroll/${r.id}/approve`, { method: "POST" });
                    await refresh();
                  }}
                >
                  Finance approve
                </Button>
              )}
            </div>
          </div>
        </Card>
      ))}
      {payslips.length > 0 && (
        <Card>
          <CardTitle>Payslips</CardTitle>
          <div className="mt-3 space-y-2">
            {payslips.map((p) => (
              <div key={p.id} className="flex justify-between text-sm">
                <span>
                  {p.full_name} ({p.employee_code})
                </span>
                <span>
                  Net {formatINR(p.net)} · EPF {formatINR(p.epf)} · ESI {formatINR(p.esi)}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

export function AdminFinance() {
  const [summary, setSummary] = useState<any>(null);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [clients, setClients] = useState<any>(null);
  const refresh = async () => {
    setSummary(await api("/finance/summary"));
    setInvoices((await api<{ invoices: any[] }>("/finance/invoices")).invoices);
    setClients(await api("/admin/dashboard"));
  };
  useEffect(() => {
    void refresh();
  }, []);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Finance</h1>
      {summary && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <p className="text-xs text-slategray">Monthly revenue</p>
            <p className="text-2xl font-bold">{formatINR(summary.monthlyRevenue)}</p>
          </Card>
          <Card>
            <p className="text-xs text-slategray">Outstanding</p>
            <p className="text-2xl font-bold">{formatINR(summary.outstandingInvoices)}</p>
          </Card>
          <Card>
            <p className="text-xs text-slategray">Upcoming renewals</p>
            <p className="text-2xl font-bold">{summary.upcomingRenewals}</p>
          </Card>
        </div>
      )}
      <Card>
        <CardTitle>Issue invoice</CardTitle>
        <form
          className="mt-3 grid gap-2 md:grid-cols-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const dash = await api<any>("/clients/dashboard?clientId=unused").catch(() => null);
            // Get client id from existing invoice or deployment
            const existingClient =
              invoices[0]?.client_id ||
              (await api<{ requests: any[] }>("/deployment-requests")).requests.find((r) => r.client_id)?.client_id;
            if (!existingClient) {
              alert("No client available yet");
              return;
            }
            await api("/finance/invoices", {
              method: "POST",
              json: {
                clientId: existingClient,
                amount: Number(fd.get("amount")),
                dueDate: fd.get("dueDate"),
                periodMonth: fd.get("periodMonth"),
              },
            });
            void dash;
            void clients;
            await refresh();
            e.currentTarget.reset();
          }}
        >
          <Input name="amount" type="number" placeholder="Amount" required />
          <Input name="dueDate" type="date" required />
          <Input name="periodMonth" placeholder="YYYY-MM" required />
          <Button type="submit">Create</Button>
        </form>
      </Card>
      {invoices.map((inv) => (
        <Card key={inv.id} className="flex items-center justify-between">
          <div>
            <p className="font-semibold">{inv.invoice_code}</p>
            <p className="text-sm text-slategray">
              {formatINR(inv.amount + inv.gst_amount)} incl. GST
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge>{inv.status}</Badge>
            {inv.status !== "paid" && (
              <Button
                size="sm"
                onClick={async () => {
                  await api("/finance/payments", {
                    method: "POST",
                    json: { invoiceId: inv.id, amount: inv.amount + inv.gst_amount },
                  });
                  await refresh();
                }}
              >
                Record payment
              </Button>
            )}
          </div>
        </Card>
      ))}
    </div>
  );
}

export function AdminInventory() {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    void api("/admin/inventory").then(setData);
  }, []);
  if (!data) return <ListSkeleton rows={5} />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Inventory</h1>
      {data.items.map((item: any) => (
        <Card key={item.id} className="flex justify-between">
          <div>
            <p className="font-semibold">{item.name}</p>
            <p className="text-sm text-slategray">
              {item.sku} · {item.category}
            </p>
          </div>
          <p className="text-xl font-bold">{item.quantity}</p>
        </Card>
      ))}
    </div>
  );
}

export function AdminRecruitment() {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    void api("/admin/jobs").then(setData);
  }, []);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Recruitment</h1>
      <Card>
        <form
          className="grid gap-2 md:grid-cols-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            await api("/admin/jobs", {
              method: "POST",
              json: {
                title: fd.get("title"),
                location: fd.get("location"),
                description: fd.get("description"),
              },
            });
            setData(await api("/admin/jobs"));
            e.currentTarget.reset();
          }}
        >
          <Input name="title" placeholder="Job title" required />
          <Input name="location" placeholder="Location" required />
          <Input name="description" placeholder="Description" required />
          <Button type="submit">Create listing</Button>
        </form>
      </Card>
      {(data?.jobs || []).map((j: any) => (
        <Card key={j.id}>
          <p className="font-semibold">{j.title}</p>
          <p className="text-sm text-slategray">{j.location}</p>
        </Card>
      ))}
      <Card>
        <CardTitle>Applications</CardTitle>
        <div className="mt-2 space-y-2">
          {(data?.applications || []).map((a: any) => (
            <p key={a.id} className="text-sm">
              {a.applicant_name} → {a.title} · {a.status}
            </p>
          ))}
        </div>
      </Card>
    </div>
  );
}

export function AdminCompliance() {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    void api("/admin/compliance").then(setData);
  }, []);
  if (!data) return <ListSkeleton rows={5} />;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Compliance</h1>
      <p className="text-sm text-amber-800">{data.notice}</p>
      {data.records.map((r: any) => (
        <Card key={r.id}>
          <p className="font-semibold">{r.title}</p>
          <p className="text-sm text-slategray">
            {r.category} · {r.state_code} · Expires {r.expires_at}
          </p>
        </Card>
      ))}
    </div>
  );
}

export function AdminCms() {
  const [blocks, setBlocks] = useState<Record<string, any>>({});
  const [key, setKey] = useState("home.stats");
  const [json, setJson] = useState("");
  useEffect(() => {
    void api<{ blocks: Record<string, any> }>("/cms/blocks").then((d) => {
      setBlocks(d.blocks);
      setJson(JSON.stringify(d.blocks["home.stats"] || {}, null, 2));
    });
  }, []);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">CMS</h1>
      <select
        className="h-11 rounded-md border px-3"
        value={key}
        onChange={(e) => {
          setKey(e.target.value);
          setJson(JSON.stringify(blocks[e.target.value] || {}, null, 2));
        }}
      >
        {Object.keys(blocks).map((k) => (
          <option key={k} value={k}>
            {k}
          </option>
        ))}
      </select>
      <Textarea className="min-h-64 font-mono text-xs" value={json} onChange={(e) => setJson(e.target.value)} />
      <Button
        onClick={async () => {
          await api(`/cms/blocks/${encodeURIComponent(key)}`, {
            method: "PUT",
            json: { content: JSON.parse(json), published: true },
          });
          alert("CMS block updated");
        }}
      >
        Save block
      </Button>
    </div>
  );
}
