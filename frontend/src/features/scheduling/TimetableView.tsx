import { useEffect, useState } from "react";
import { AxiosError } from "axios";
import { CalendarRange, RefreshCcw, Sparkles } from "lucide-react";
import { api } from "../../services/api";
import { useAuthStore } from "../../store/auth";
import type { ApiError, GenerateTimetableResult, Role, TimetableEntry, TimetablePeriod } from "../../types";

interface TermOption { id: number; name: string; session: string }
interface ClassOption { id: number; name: string }

const DAY_LABELS: Record<number, string> = { 1: "Monday", 2: "Tuesday", 3: "Wednesday", 4: "Thursday", 5: "Friday" };
const SCHEDULING_ROLES: Role[] = ["SUPER_ADMIN", "PRINCIPAL"];

export function TimetableView() {
  const role = useAuthStore((state) => state.user?.role);
  const canGenerate = role ? SCHEDULING_ROLES.includes(role) : false;
  const canFilter = role === "SUPER_ADMIN" || role === "PRINCIPAL" || role === "TEACHER";

  const [terms, setTerms] = useState<TermOption[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [termId, setTermId] = useState<number | null>(null);
  const [classId, setClassId] = useState<number | "">("");
  const [teacherFilter, setTeacherFilter] = useState("");
  const [roomFilter, setRoomFilter] = useState("");
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [periods, setPeriods] = useState<TimetablePeriod[]>([]);
  const [summary, setSummary] = useState<GenerateTimetableResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    api.get<{ results: TermOption[] }>("/terms/").then((res) => {
      setTerms(res.data.results);
      if (res.data.results.length) setTermId(res.data.results[0].id);
    }).catch(() => setError("Could not load terms."));
    if (canFilter) api.get<{ results: ClassOption[] }>("/classes/").then((res) => setClasses(res.data.results)).catch(() => setError("Could not load classes."));
  }, [canFilter]);

  const loadTimetable = (currentTermId: number, currentClassId: number | "") => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (currentClassId) params.set("class", String(currentClassId));
    if (teacherFilter) params.set("teacher", teacherFilter);
    if (roomFilter) params.set("room", roomFilter);
    const query = params.toString() ? `?${params.toString()}` : "";
    return api.get<{ results: TimetableEntry[]; periods: TimetablePeriod[] }>(`/timetable/${currentTermId}/${query}`)
      .then((res) => { setEntries(res.data.results); setPeriods(res.data.periods); })
      .catch(() => setError("Could not load the timetable for this term."))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!termId) return;
    loadTimetable(termId, classId);
  }, [termId, classId, teacherFilter, roomFilter]);

  const teachers = Array.from(new Map(entries.filter((entry): entry is TimetableEntry & { teacher_id: number } => Boolean(entry.teacher_id)).map((entry) => [entry.teacher_id, entry.teacher])).entries());
  const rooms = Array.from(new Map(entries.filter((entry): entry is TimetableEntry & { room_id: number; room: string } => Boolean(entry.room_id && entry.room)).map((entry) => [entry.room_id, entry.room])).entries());

  const generate = async () => {
    if (!termId) return;
    setGenerating(true);
    setError("");
    setSummary(null);
    try {
      const response = await api.post<GenerateTimetableResult>("/scheduling/generate-timetable/", { term_id: termId });
      setSummary(response.data);
      await loadTimetable(termId, classId);
    } catch (err) {
      const message = (err as AxiosError<ApiError>).response?.data?.error;
      setError(message ?? "Could not generate a timetable with the current data.");
    } finally {
      setGenerating(false);
    }
  };

  const publish = async () => {
    if (!termId) return;
    setError("");
    try { await api.post(`/timetable/${termId}/publish/`); await loadTimetable(termId, classId); }
    catch (err) { setError((err as AxiosError<ApiError>).response?.data?.error ?? "Could not publish this timetable."); }
  };

  const cellFor = (day: number, start: string) => entries.find((e) => e.weekday === day && e.start === start);

  return <div className="scheduling-panel">
    <div className="scheduling-controls">
      <label>Term<select value={termId ?? ""} onChange={(e) => setTermId(Number(e.target.value))}>{terms.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.session}</option>)}</select></label>
      {canFilter && <label>Class<select value={classId} onChange={(e) => setClassId(e.target.value ? Number(e.target.value) : "")}><option value="">All assigned classes</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
      {canGenerate && <><label>Teacher<select value={teacherFilter} onChange={(e) => setTeacherFilter(e.target.value)}><option value="">All teachers</option>{teachers.map(([id, teacher]) => <option key={id} value={id}>{teacher}</option>)}</select></label><label>Hall<select value={roomFilter} onChange={(e) => setRoomFilter(e.target.value)}><option value="">All halls</option>{rooms.map(([id, room]) => <option key={id} value={id}>{room}</option>)}</select></label></>}
      <button type="button" className="icon-button" aria-label="Refresh timetable" onClick={() => termId && loadTimetable(termId, classId)}><RefreshCcw size={16} /></button>
      {canGenerate && <button type="button" className="button button-primary" onClick={generate} disabled={generating}><Sparkles size={16} /> {generating ? "Generating…" : "Generate timetable"}</button>}
      {canGenerate && <button type="button" className="button button-secondary" onClick={() => void publish()} disabled={!entries.length}>Publish preview</button>}
    </div>

    {error && <div className="notice-card notice-error" role="alert">{error}</div>}
    {summary && <div className="notice-card notice-success" role="status">Built {summary.entries_created} lessons across {summary.rooms_used} room(s) in {summary.solve_time_seconds}s.{summary.difficult_subject_day_clashes > 0 && ` ${summary.difficult_subject_day_clashes} difficult-subject clash(es) could not be fully spread out.`}</div>}

    {loading ? <p className="muted">Loading timetable…</p> : entries.length === 0 ? (
      <div className="empty-panel"><CalendarRange size={28} /><h3>No timetable for this class yet</h3><p>{canGenerate ? "Generate a timetable from the assigned subjects and available periods." : "An administrator will publish the timetable here."}</p></div>
    ) : (
      <div className="timetable-scroll"><table className="timetable-table"><thead><tr><th>Period</th>{Object.values(DAY_LABELS).map((d) => <th key={d}>{d}</th>)}</tr></thead><tbody>
        {periods.map((period) => period.type !== "TEACHING" ? (
          <tr key={period.id} className="timetable-break-row"><th colSpan={6}>{period.label} · {period.start.slice(0, 5)}–{period.end.slice(0, 5)}</th></tr>
        ) : <tr key={period.id}><td className="timetable-period">{period.label}<small>{period.start.slice(0, 5)}–{period.end.slice(0, 5)}</small></td>{Object.keys(DAY_LABELS).map((day) => {
          const entry = cellFor(Number(day), period.start);
          return <td key={day}>{entry ? <div className="timetable-cell"><strong>{entry.subject}</strong><small>{entry.teacher}</small>{entry.room && <span className="timetable-room">{entry.room}</span>}</div> : <span className="timetable-empty">—</span>}</td>;
        })}</tr>)}
      </tbody></table></div>
    )}
  </div>;
}
