import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { toast } from "@/components/ui/toast";

export function SupervisorDashboard() {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    void api("/supervisor/dashboard").then(setData);
  }, []);
  if (!data) return <p>Loading...</p>;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Field operations</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["On duty", data.metrics.onDuty],
          ["Uncovered shifts", data.metrics.uncoveredShifts],
          ["Pending leave", data.metrics.pendingLeave],
          ["Open incidents", data.metrics.openIncidents],
        ].map(([l, v]) => (
          <Card key={String(l)}>
            <p className="text-xs text-slategray">{l}</p>
            <p className="mt-2 text-2xl font-bold">{v}</p>
          </Card>
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {data.sites.map((s: any) => (
          <Card key={s.id}>
            <p className="font-semibold">{s.name}</p>
            <p className="text-sm text-slategray">{s.address}, {s.city}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function SupervisorLeaveReview() {
  const [missed, setMissed] = useState<any[]>([]);
  const [replacements, setReplacements] = useState<any[]>([]);
  const [pendingLeave, setPendingLeave] = useState<any[]>([]);
  const [suggestions, setSuggestions] = useState<Array<{ id: string; full_name: string; designation: string }>>([]);
  const refresh = async () => {
    const m = await api<{ missed: any[] }>("/attendance/missed");
    setMissed(m.missed);
    const r = await api<{ replacements: any[] }>("/replacements");
    setReplacements(r.replacements);
    const l = await api<{ requests: any[] }>("/leave/pending");
    setPendingLeave(l.requests);
  };
  useEffect(() => {
    void refresh();
  }, []);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Coverage & replacements</h1>
      <h2 className="font-semibold">Pending leave</h2>
      {pendingLeave.map((leave) => (
        <Card key={leave.id} className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-semibold">{leave.full_name}</p>
            <p className="text-xs text-slategray">
              {leave.leave_type} · {leave.start_date} → {leave.end_date}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={async () => {
                await api(`/leave/${leave.id}/review`, { method: "POST", json: { status: "approved" } });
                await refresh();
                toast.success("Leave approved");
              }}
            >
              Approve
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                await api(`/leave/${leave.id}/review`, { method: "POST", json: { status: "rejected" } });
                await refresh();
                toast.success("Leave rejected");
              }}
            >
              Reject
            </Button>
          </div>
        </Card>
      ))}
      <h2 className="font-semibold">Missed check-ins today</h2>
      {missed.map((m) => (
        <Card key={m.id} className="flex items-center justify-between gap-3">
          <div>
            <p className="font-semibold">{m.full_name}</p>
            <p className="text-xs text-slategray">{m.site_name}</p>
          </div>
          <Button
            size="sm"
            onClick={async () => {
              await api("/replacements/from-missed", {
                method: "POST",
                json: { siteId: m.site_id, shiftId: m.id, reason: "Missed shift check-in" },
              });
              await refresh();
              toast.success("Replacement requested");
            }}
          >
            Request replacement
          </Button>
        </Card>
      ))}
      <h2 className="font-semibold">Replacement queue</h2>
      {replacements.map((r) => (
        <Card key={r.id} className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center justify-between">
            <p className="font-semibold">{r.site_name}</p>
            <Badge>{r.status}</Badge>
          </div>
          <p className="mt-1 text-sm text-slategray">{r.reason}</p>
          {r.status === "open" && (
            <div className="mt-3 space-y-2">
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  const d = await api<{ suggestions: any[] }>(`/replacements/${r.id}/suggestions`);
                  setSuggestions(d.suggestions);
                  toast.info("Suggestions loaded");
                }}
              >
                Suggest eligible workers
              </Button>
              {suggestions.map((s) => (
                <div key={s.id} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
                  <span>{s.full_name} · {s.designation}</span>
                  <Button
                    size="sm"
                    onClick={async () => {
                      await api(`/replacements/${r.id}/assign`, {
                        method: "POST",
                        json: { employeeId: s.id },
                      });
                      toast.success("Employee assigned");
                      await refresh();
                    }}
                  >
                    Assign
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}

function ReplacementCard({ item, onDone }: { item: any; onDone: () => Promise<void> }) {
  const [suggestions, setSuggestions] = useState<any[]>([]);
  return (
    <Card>
      <div className="flex items-center justify-between">
        <p className="font-semibold">{item.site_name}</p>
        <Badge>{item.status}</Badge>
      </div>
      <p className="mt-1 text-sm text-slategray">{item.reason}</p>
      {item.status === "open" && (
        <div className="mt-3 space-y-2">
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              const d = await api<{ suggestions: any[] }>(`/replacements/${item.id}/suggestions`);
              setSuggestions(d.suggestions);
              toast.info("Suggestions loaded");
            }}
          >
            Suggest eligible workers
          </Button>
          {suggestions.map((s) => (
            <div key={s.id} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
              <span>{s.full_name} · {s.designation}</span>
              <Button
                size="sm"
                onClick={async () => {
                  await api(`/replacements/${item.id}/assign`, {
                    method: "POST",
                    json: { employeeId: s.id },
                  });
                  toast.success("Employee assigned");
                  await onDone();
                }}
              >
                Assign
              </Button>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

export function SupervisorInspections() {
  const [dash, setDash] = useState<any>(null);
  const [patrols, setPatrols] = useState<any>(null);
  useEffect(() => {
    void api("/supervisor/dashboard").then(setDash);
    void api("/supervisor/patrols").then(setPatrols);
  }, []);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Inspections & patrols</h1>
      <Card>
        <form
          className="space-y-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            await api("/supervisor/inspections", {
              method: "POST",
              json: {
                siteId: fd.get("siteId"),
                findings: fd.get("findings"),
                uniformCompliant: fd.get("uniform") === "on",
                equipmentCompliant: fd.get("equipment") === "on",
              },
            });
            toast.success("Inspection submitted");
            alert("Inspection submitted");
          }}
        >
          <select name="siteId" className="h-11 w-full rounded-md border px-3" required>
            {(dash?.sites || []).map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <Textarea name="findings" placeholder="Findings" required />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="uniform" defaultChecked /> Uniform compliant</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="equipment" defaultChecked /> Equipment compliant</label>
          <Button type="submit">Submit inspection</Button>
        </form>
      </Card>
      <Card>
        <p className="font-semibold">Scan patrol checkpoint</p>
        <form
          className="mt-2 flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            await api("/supervisor/patrols", {
              method: "POST",
              json: { qrToken: fd.get("qrToken"), notes: fd.get("notes") },
            });
            const p = await api("/supervisor/patrols");
            setPatrols(p);
            e.currentTarget.reset();
            toast.success("Patrol logged");
          }}
        >
          <Input name="qrToken" placeholder="Checkpoint QR (e.g. PATROL-DEMO-1)" required />
          <Input name="notes" placeholder="Notes" />
          <Button type="submit">Log</Button>
        </form>
        <div className="mt-4 space-y-2">
          {(patrols?.logs || []).slice(0, 5).map((l: any) => (
            <p key={l.id} className="text-sm text-slategray">{l.checkpoint_name} · {new Date(l.scanned_at).toLocaleString()}</p>
          ))}
        </div>
      </Card>
    </div>
  );
}

export function SupervisorIncidents() {
  const [rows, setRows] = useState<any[]>([]);
  const refresh = async () => {
    const d = await api<{ incidents: any[] }>("/incidents");
    setRows(d.incidents);
  };
  useEffect(() => {
    void refresh();
  }, []);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Incidents</h1>
      {rows.map((r) => (
        <Card key={r.id}>
          <div className="flex items-center justify-between">
            <p className="font-semibold">{r.incident_code}</p>
            <Badge>{r.status}</Badge>
          </div>
          <p className="mt-1 text-sm">{r.description}</p>
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                await api(`/incidents/${r.id}`, { method: "PATCH", json: { status: "investigating" } });
                toast.info("Incident investigation started");
                await refresh();
              }}
            >
              Investigate
            </Button>
            <Button
              size="sm"
              onClick={async () => {
                await api(`/incidents/${r.id}`, {
                  method: "PATCH",
                  json: { status: "resolved", resolutionNotes: "Resolved by supervisor" },
                });
                toast.success("Issue resolved");
                await refresh();
              }}
            >
              Resolve
            </Button>
          </div>
        </Card>
      ))}
    </div>
  );
}