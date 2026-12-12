import { useEffect, useRef, useState } from "react";
import { recoverDuty, type OfflineDuty } from "@/lib/offline-duty";
import { Button } from "@/components/ui/button";
export function OfflineAttendanceRecovery() {
  const [duty, setDuty] = useState<OfflineDuty | null>(null);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    let alive = true;
    void recoverDuty().then(value => { if (alive) { setDuty(value); setReady(true); } });
    const reconnect = () => window.location.reload();
    window.addEventListener("online", reconnect);
    window.addEventListener("storage", reconnect);
    return () => { alive = false; window.removeEventListener("online", reconnect); window.removeEventListener("storage", reconnect); };
  }, []);
  async function record() {
    if (lock.current || !duty || navigator.onLine) return;
    lock.current = true; setBusy(true);
    try {
      const verified = await recoverDuty();
      if (!verified || verified.accountId !== duty.accountId) throw new Error("Offline access expired. Reconnect to continue.");
      const recordedAt = new Date().toISOString();
      const gps = await new Promise<Record<string, number>>(resolve => {
        if (!navigator.geolocation) return resolve({});
        navigator.geolocation.getCurrentPosition(p => resolve({latitude:p.coords.latitude,longitude:p.coords.longitude,accuracyMeters:p.coords.accuracy}), () => resolve({}), {timeout:7000,maximumAge:10000,enableHighAccuracy:true});
      });
      if (!(await recoverDuty()) || navigator.onLine) throw new Error("Connection or session changed. Reload and retry.");
      const key = `sentricore_emp_offline_att:${duty.accountId}`;
      const queue = JSON.parse(localStorage.getItem(key) || "[]");
      const last = queue.filter((item: any) => item.siteId === duty.siteId).at(-1);
      const state = last ? (last.type === "check_in" ? "checked_in" : "completed") : duty.state;
      if (state === "completed") { setDuty({...duty,state}); return; }
      const type = state === "checked_in" ? "check_out" : "check_in";
      queue.push({clientSyncId:crypto.randomUUID(),siteId:duty.siteId,type,offlineRecordedAt:recordedAt,...gps});
      localStorage.setItem(key, JSON.stringify(queue));
      setDuty({...duty,state:type === "check_in" ? "checked_in" : "completed"});
      setMessage("Saved on this device. Reconnect and synchronize for server review.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to save attendance"); }
    finally { lock.current = false; setBusy(false); }
  }
  return <main className="mx-auto max-w-md space-y-4 p-6"><h1 className="text-xl font-bold">Offline attendance</h1><p>Only local attendance recording is available. Server authorization and verification require reconnection.</p>{!ready ? <p>Checking saved duty…</p> : !duty ? <p>No valid saved duty. Reconnect and sign in.</p> : <><p>{duty.siteName}</p><Button disabled={busy || duty.state === "completed"} onClick={() => void record()}>{busy ? "Saving…" : duty.state === "completed" ? "Duty completed" : duty.state === "checked_in" ? "END DUTY" : "START DUTY"}</Button></>}<p role="status">{message}</p><Button variant="outline" onClick={() => window.location.reload()}>Retry connection</Button></main>;
}
