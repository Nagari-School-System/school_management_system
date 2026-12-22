import { useEffect, useRef, useState, type FormEvent } from "react";
import { AxiosError } from "axios";
import { CheckCircle2, Keyboard, ScanLine, ShieldCheck, UserRound, XCircle } from "lucide-react";
import { api } from "../../services/api";
import type { ApiError, AttendanceScanResult } from "../../types";

import { useAuthStore } from "../../store/auth";

type Arrival = { event_id: string; occurred: string; device_id: string; barcode_token: string };
const send = (event: Arrival) => api.post<AttendanceScanResult>("/attendance/scan/", event);
function queue(key: string): Arrival[] {
  const records: Arrival[] = JSON.parse(sessionStorage.getItem(key) || "[]");
  const live = records.filter(item => Date.now() - Date.parse(item.occurred) < 43200000);
  sessionStorage.setItem(key, JSON.stringify(live));
  return live;
}

export function ScannerPage() {
  const [token, setToken] = useState("");
  const [result, setResult] = useState<AttendanceScanResult | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const operator = useAuthStore(state => state.user?.username);
  const key = "arrivals:" + operator;
  const [pending, setPending] = useState(() => queue(key).length);
  const sync = async () => {
    setSubmitting(true);
    setError("");
    try {
      for (const item of queue(key)) {
        try {
          await send(item);
          sessionStorage.setItem(key, JSON.stringify(queue(key).filter(row => row.event_id !== item.event_id)));
        } catch { setError("Some arrivals need review or a connection. Retry before closing this tab."); }
      }
    } finally { setPending(queue(key).length); setSubmitting(false); }
  };
  const inputRef = useRef<HTMLInputElement>(null);
  const canAutoFocus = () => window.matchMedia("(pointer: fine)").matches;
  useEffect(() => { if (canAutoFocus()) inputRef.current?.focus(); }, []);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError(""); setResult(null); setSubmitting(true);
    const device = sessionStorage.getItem("station") || crypto.randomUUID();
    sessionStorage.setItem("station", device);
    const item = { event_id: crypto.randomUUID(), device_id: device, barcode_token: token.trim(), occurred: new Date().toISOString() };
    try { const response = await send(item); setResult(response.data); setToken(""); }
    catch (err) {
      const response = (err as AxiosError<ApiError>).response;
      if (response) setError(response.data?.error ?? "Review this scan.");
      else if (import.meta.env.VITE_OFFLINE_ARRIVALS !== "1") setError("Connect to the network to record this arrival.");
      else {
        const items = [...queue(key), item];
        sessionStorage.setItem(key, JSON.stringify(items));
        setPending(items.length);
        setToken("");
      }
    }
    finally { setSubmitting(false); if (canAutoFocus()) inputRef.current?.focus(); }
  };
  return <section className="feature-page">
    <div className="page-intro"><span className="eyebrow">Front desk · attendance</span><h2>Barcode scanner</h2><p>Scan a school ID or type its code to verify a student or staff member.</p></div>
    {pending > 0 && <p role="status">{pending} unsynced arrivals. Retry within 12 hours before closing this tab. <button type="button" disabled={submitting} onClick={sync}>Retry arrivals</button></p>}
    <div className="scanner-grid"><div className="surface-card scanner-card"><div className="scanner-visual"><ScanLine size={36} /><span>Ready to scan</span><small>Connect a USB scanner or enter a code below.</small></div><form onSubmit={submit} className="scan-form"><label htmlFor="barcode-token">Barcode token<input id="barcode-token" ref={inputRef} value={token} onChange={(event) => setToken(event.target.value)} placeholder="SCH-…" autoComplete="off" spellCheck={false} required /></label><button className="button button-primary" type="submit" disabled={submitting || !token.trim()}>{submitting ? <><span className="spinner" /> Checking…</> : <><ScanLine size={17} /> Verify scan</>}</button></form>{error && <div className="notice-card notice-error" role="alert"><XCircle size={17} />{error}</div>}<div className="scanner-help"><Keyboard size={16} /><span>USB scanners act like keyboards. On a computer, the code field refocuses after each scan.</span></div></div><div className={result ? "verification-card surface-card verified" : "verification-card surface-card"}>{result ? <><div className="verification-icon"><CheckCircle2 size={28} /></div><span className="eyebrow">Identity verified</span><h3>{result.name}</h3><p>{result.class ?? result.department ?? "Nagari school community"}</p><div className="result-status"><strong>{result.status === "PRESENT" ? "Present" : result.status === "LATE" ? "Arrived late" : result.status}</strong><span>{result.duplicate ? "This arrival was already recorded today." : "Attendance has been recorded."}</span></div><div className="anti-fraud"><ShieldCheck size={16} /><span>Confirm the photo on the ID card at the gate.</span></div></> : <><UserRound size={40} /><h3>Awaiting scan</h3><p>The verified profile and attendance result will appear here.</p></>}</div></div>
  </section>;
}
