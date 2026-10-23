import { useEffect, useRef, useState, type FormEvent } from "react";
import { AxiosError } from "axios";
import { CheckCircle2, Keyboard, ScanLine, ShieldCheck, UserRound, XCircle } from "lucide-react";
import { api } from "../../services/api";
import type { ApiError, AttendanceScanResult } from "../../types";

export function ScannerPage() {
  const [token, setToken] = useState("");
  const [result, setResult] = useState<AttendanceScanResult | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const canAutoFocus = () => window.matchMedia("(pointer: fine)").matches;
  useEffect(() => { if (canAutoFocus()) inputRef.current?.focus(); }, []);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError(""); setResult(null); setSubmitting(true);
    try { const response = await api.post<AttendanceScanResult>("/attendance/scan/", { barcode_token: token.trim(), device_id: "web-station" }); setResult(response.data); setToken(""); }
    catch (err) { setError((err as AxiosError<ApiError>).response?.data?.error ?? "This barcode could not be verified. Check the token and try again."); }
    finally { setSubmitting(false); if (canAutoFocus()) inputRef.current?.focus(); }
  };
  return <section className="feature-page">
    <div className="page-intro"><span className="eyebrow">Front desk · attendance</span><h2>Barcode scanner</h2><p>Scan a school ID or type its code to verify a student or staff member.</p></div>
    <div className="scanner-grid"><div className="surface-card scanner-card"><div className="scanner-visual"><ScanLine size={36} /><span>Ready to scan</span><small>Connect a USB scanner or enter a code below.</small></div><form onSubmit={submit} className="scan-form"><label htmlFor="barcode-token">Barcode token<input id="barcode-token" ref={inputRef} value={token} onChange={(event) => setToken(event.target.value)} placeholder="SCH-…" autoComplete="off" spellCheck={false} required /></label><button className="button button-primary" type="submit" disabled={submitting || !token.trim()}>{submitting ? <><span className="spinner" /> Checking…</> : <><ScanLine size={17} /> Verify scan</>}</button></form>{error && <div className="notice-card notice-error" role="alert"><XCircle size={17} />{error}</div>}<div className="scanner-help"><Keyboard size={16} /><span>USB scanners act like keyboards. On a computer, the code field refocuses after each scan.</span></div></div><div className={result ? "verification-card surface-card verified" : "verification-card surface-card"}>{result ? <><div className="verification-icon"><CheckCircle2 size={28} /></div><span className="eyebrow">Identity verified</span><h3>{result.name}</h3><p>{result.class ?? result.department ?? "Nagari school community"}</p><div className="result-status"><strong>{result.status === "PRESENT" ? "Present" : result.status === "LATE" ? "Arrived late" : result.status}</strong><span>{result.duplicate ? "This arrival was already recorded today." : "Attendance has been recorded."}</span></div><div className="anti-fraud"><ShieldCheck size={16} /><span>Confirm the photo on the ID card at the gate.</span></div></> : <><UserRound size={40} /><h3>Awaiting scan</h3><p>The verified profile and attendance result will appear here.</p></>}</div></div>
  </section>;
}
