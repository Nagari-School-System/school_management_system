import { useEffect, useState } from "react";
import { Check, RefreshCw } from "lucide-react";
import { api } from "../../services/api";
import { PageLoading } from "../../components/PageLoading";

interface AttendanceRow { id: number; student: string; admission_number: string; date: string; status: string; method: string; notes: string; recorded_by: string | null }
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export function AttendanceReviewPage() {
  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [status, setStatus] = useState("");
  const [date, setDate] = useState("");
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<number | null>(null);

  const load = async () => {
    setLoading(true); setError("");
    try {
      const params: Record<string, string> = {};
      if (status) params.status = status;
      if (date) params.date = date;
      const { data } = await api.get<{ results: AttendanceRow[] }>("/attendance/review/", { params });
      setRows(data.results);
      setNotes(Object.fromEntries(data.results.map((row) => [row.id, row.notes])));
    } catch (err) {
      setError((err as { response?: { data?: { error?: string } } }).response?.data?.error ?? "Attendance records could not be loaded.");
    } finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [status, date]);

  const save = async (row: AttendanceRow) => {
    setSavingId(row.id); setSuccess(""); setError("");
    try {
      await api.post("/attendance/review/", { record_id: row.id, status: row.status, notes: notes[row.id] ?? "" });
      setSuccess(`Attendance note saved for ${row.student}.`);
      await load();
    } catch (err) {
      setError((err as { response?: { data?: { error?: string } } }).response?.data?.error ?? "The attendance correction could not be saved. Review the record and retry.");
    } finally { setSavingId(null); }
  };

  return <section className="feature-page">
    <div className="page-intro"><span className="eyebrow">Staff review · attendance</span><h2>Attendance review</h2><p>Reconcile scanner events, record absence reasons, and keep a traceable staff approval.</p></div>
    <div className="surface-card review-toolbar">
      <label htmlFor="review-date">Date<input id="review-date" type="date" max={today()} value={date} onChange={(event) => setDate(event.target.value)} /></label>
      <label htmlFor="review-status">Status<select id="review-status" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option><option value="PRESENT">Present</option><option value="LATE">Late</option><option value="ABSENT">Absent</option><option value="EXCUSED">Excused</option></select></label>
      <button className="button button-secondary" type="button" onClick={() => void load()} disabled={loading}><RefreshCw size={15} /> Refresh</button>
    </div>
    {error && <div className="notice-card notice-error" role="alert">{error} <button className="text-button" onClick={() => void load()}><RefreshCw size={14} /> Retry</button></div>}
    {success && <div className="notice-card notice-success" role="status"><Check size={16} />{success}</div>}
    {loading && <PageLoading label="Loading attendance records" variant="table" rows={6} />}
    {!loading && <div className="surface-card table-wrap attendance-review-table">
      <table><thead><tr><th>Student</th><th>Date</th><th>Status</th><th>Method</th><th>Recorded by</th><th>Absence reason / note</th><th>Review</th></tr></thead>
        <tbody>
          {rows.map((row) => <tr key={row.id}>
            <td data-label="Student"><strong>{row.student}</strong><small>{row.admission_number}</small></td>
            <td data-label="Date">{row.date}</td>
            <td data-label="Status"><span className={`status-badge status-${row.status.toLowerCase()}`}>{row.status}</span></td>
            <td data-label="Collection method">{row.method}</td>
            <td data-label="Recorded by">{row.recorded_by || "—"}</td>
            <td data-label="Absence reason / note"><input aria-label={`Note for ${row.student}`} maxLength={255} className="text-input" value={notes[row.id] ?? ""} onChange={(event) => setNotes((old) => ({ ...old, [row.id]: event.target.value }))} placeholder={row.status === "ABSENT" ? "Reason" : "Optional note"} /></td>
            <td data-label="Review"><button className="button button-secondary" type="button" disabled={savingId === row.id} onClick={() => void save(row)}>{savingId === row.id ? "Saving…" : <><Check size={15} /> Save</>}</button></td>
          </tr>)}
          {!rows.length && <tr><td className="attendance-table-empty" colSpan={7}>No attendance records match these filters.</td></tr>}
        </tbody>
      </table>
    </div>}
  </section>;
}
