import { useEffect, useState } from "react";
import { AxiosError } from "axios";
import { CalendarRange, Check, LockKeyhole, RefreshCcw, Sparkles, X } from "lucide-react";
import { api } from "../../services/api";
import { PageLoading } from "../../components/PageLoading";
import { useAuthStore } from "../../store/auth";
import type { ApiError, GenerateTimetableResult, Role, TimetableEntry, TimetablePeriod } from "../../types";

interface TermOption { id: number; name: string; session: string }
interface ClassOption { id: number; name: string }
interface RoomOption { id: number; name: string }
interface PreviewEntry { id: number; weekday: number; period: string | null; subject: string; class: string; teacher: string; room: string | null; locked: boolean; published: boolean; version: number }

const DAY_LABELS: Record<number, string> = { 1: "Monday", 2: "Tuesday", 3: "Wednesday", 4: "Thursday", 5: "Friday" };
const SCHEDULING_ROLES: Role[] = ["SUPER_ADMIN", "PRINCIPAL"];

export function TimetableView() {
  const role = useAuthStore((state) => state.user?.role);
  const canGenerate = role ? SCHEDULING_ROLES.includes(role) : false;
  const canFilter = role === "SUPER_ADMIN" || role === "PRINCIPAL" || role === "TEACHER";

  const [terms, setTerms] = useState<TermOption[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [availableRooms, setAvailableRooms] = useState<RoomOption[]>([]);
  const [termId, setTermId] = useState<number | null>(null);
  const [classId, setClassId] = useState<number | "">("");
  const [teacherFilter, setTeacherFilter] = useState("");
  const [roomFilter, setRoomFilter] = useState("");
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [periods, setPeriods] = useState<TimetablePeriod[]>([]);
  const [summary, setSummary] = useState<GenerateTimetableResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [editing, setEditing] = useState<TimetableEntry | null>(null);
  const [editDay, setEditDay] = useState(1);
  const [editPeriod, setEditPeriod] = useState("");
  const [editRoom, setEditRoom] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [previewEntries, setPreviewEntries] = useState<PreviewEntry[] | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  useEffect(() => {
    api.get<{ results: TermOption[] }>("/terms/").then((res) => {
      setTerms(res.data.results);
      if (res.data.results.length) setTermId(res.data.results[0].id);
      else setLoading(false);
    }).catch(() => { setError("Could not load terms."); setLoading(false); });
    if (canFilter) api.get<{ results: ClassOption[] }>("/classes/").then((res) => setClasses(res.data.results)).catch(() => setError("Could not load classes."));
    if (canGenerate) api.get<{ results: RoomOption[] }>("/rooms/").then((res) => setAvailableRooms(res.data.results)).catch(() => setError("Could not load rooms."));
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
    if (!window.confirm("Publish this timetable version? Students and parents will see the published schedule.")) return;
    setError("");
    try { await api.post(`/timetable/${termId}/publish/`); setPreviewEntries(null); await loadTimetable(termId, classId); }
    catch (err) { setError((err as AxiosError<ApiError>).response?.data?.error ?? "Could not publish this timetable."); }
  };

  const beginEdit = (entry: TimetableEntry) => {
    setEditing(entry); setEditDay(entry.weekday);
    setEditPeriod(String(periods.find((item) => item.start.slice(0, 5) === entry.start.slice(0, 5))?.id ?? ""));
    setEditRoom(entry.room_id ? String(entry.room_id) : ""); setError("");
  };
  const saveEdit = async () => {
    if (!editing || !editPeriod) return;
    setSavingEdit(true); setError("");
    try {
      await api.patch(`/timetable/entries/${editing.id}/`, { weekday: editDay, period_id: Number(editPeriod), room_id: editRoom ? Number(editRoom) : null, updated_at: editing.updated_at });
      setEditing(null); await loadTimetable(termId!, classId);
    } catch (err) {
      const failure = err as AxiosError<ApiError>;
      setError(failure.response?.status === 409 ? `${failure.response.data?.error ?? "This timetable entry conflicts with another booking."} Reload the schedule to review the current version.` : failure.response?.data?.error ?? "The lesson could not be saved.");
    } finally { setSavingEdit(false); }
  };
  const openPreview = async () => {
    if (!termId) return;
    setPreviewLoading(true); setError("");
    try { const response = await api.get<{ entries: PreviewEntry[] }>(`/timetable/${termId}/preview/`); setPreviewEntries(response.data.entries); }
    catch (err) { setError((err as AxiosError<ApiError>).response?.data?.error ?? "Could not load the publication preview."); }
    finally { setPreviewLoading(false); }
  };

  return <div className="scheduling-panel">
    <div className="scheduling-controls">
      <label>Term<select value={termId ?? ""} onChange={(e) => setTermId(Number(e.target.value))}>{terms.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.session}</option>)}</select></label>
      {canFilter && <label>Class<select value={classId} onChange={(e) => setClassId(e.target.value ? Number(e.target.value) : "")}><option value="">All assigned classes</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
      {canGenerate && <><label>Teacher<select value={teacherFilter} onChange={(e) => setTeacherFilter(e.target.value)}><option value="">All teachers</option>{teachers.map(([id, teacher]) => <option key={id} value={id}>{teacher}</option>)}</select></label><label>Hall<select value={roomFilter} onChange={(e) => setRoomFilter(e.target.value)}><option value="">All halls</option>{rooms.map(([id, room]) => <option key={id} value={id}>{room}</option>)}</select></label></>}
      <button type="button" className="icon-button" aria-label="Refresh timetable" onClick={() => termId && loadTimetable(termId, classId)}><RefreshCcw size={16} /></button>
      {canGenerate && <button type="button" className="button button-primary" onClick={generate} disabled={generating}><Sparkles size={16} /> {generating ? "Generating…" : "Generate timetable"}</button>}
      {canGenerate && <button type="button" className="button button-secondary" onClick={() => void openPreview()} disabled={!entries.length || previewLoading}>{previewLoading ? "Preparing preview…" : "Review & publish"}</button>}
    </div>

    {error && <div className="notice-card notice-error" role="alert">{error} <button className="text-button" type="button" onClick={() => termId && void loadTimetable(termId, classId)}>Retry</button></div>}
    {summary && <div className="notice-card notice-success" role="status">Built {summary.entries_created} lessons across {summary.rooms_used} room(s) in {summary.solve_time_seconds}s.{summary.difficult_subject_day_clashes > 0 && ` ${summary.difficult_subject_day_clashes} difficult-subject clash(es) could not be fully spread out.`}</div>}

    {loading ? <PageLoading label="Loading timetable" variant="table" rows={6} /> : entries.length === 0 ? (
      <div className="empty-panel"><CalendarRange size={28} /><h3>No timetable for this class yet</h3><p>{canGenerate ? "Generate a timetable from the assigned subjects and available periods." : "An administrator will publish the timetable here."}</p></div>
    ) : (
      <div className="timetable-bento" aria-label="Weekly timetable">
        {Object.entries(DAY_LABELS).map(([day, label], index) => {
          const dayEntries = entries.filter((entry) => entry.weekday === Number(day)).sort((a, b) => a.start.localeCompare(b.start));
          const breaks = periods.filter((period) => period.type !== "TEACHING");
          return <section className={`timetable-day-card${index === 0 ? " timetable-day-featured" : ""}`} key={day} aria-labelledby={`timetable-day-${day}`}>
            <header><div><span className="section-kicker">Day {index + 1}</span><h3 id={`timetable-day-${day}`}>{label}</h3></div><span className="day-lesson-count">{dayEntries.length} lesson{dayEntries.length === 1 ? "" : "s"}</span></header>
            {dayEntries.length ? <div className="timetable-day-lessons">{dayEntries.map((entry) => <article className="timetable-bento-lesson" key={entry.id}>
              <div className="timetable-bento-time">{entry.start.slice(0, 5)}–{entry.end.slice(0, 5)}</div>
              <div className="timetable-bento-detail"><strong>{entry.subject}</strong><span>{entry.teacher}</span><small>{entry.class}{entry.room ? ` · ${entry.room}` : " · Room pending"}</small></div>
              <div className="timetable-bento-actions">{entry.locked && <span className="status-badge status-locked"><LockKeyhole size={12} /> Locked</span>}{canGenerate && <button type="button" className="timetable-edit-button" disabled={entry.locked} onClick={() => beginEdit(entry)}>{entry.locked ? "Locked" : "Edit"}</button>}</div>
            </article>)}</div> : <p className="timetable-day-empty">No lessons are scheduled.</p>}
            {breaks.length > 0 && <div className="timetable-breaks">{breaks.map((period) => <span key={period.id}>{period.label} · {period.start.slice(0, 5)}–{period.end.slice(0, 5)}</span>)}</div>}
          </section>;
        })}
      </div>
    )}
    {editing && <div className="dialog-backdrop" role="presentation"><section className="surface-card schedule-edit-dialog" role="dialog" aria-modal="true" aria-labelledby="schedule-edit-title"><header><div><span className="section-kicker">{editing.class} · {editing.subject}</span><h3 id="schedule-edit-title">Edit lesson time and room</h3></div><button type="button" className="icon-button" aria-label="Close edit lesson" onClick={() => setEditing(null)}><X size={18} /></button></header><label>Weekday<select value={editDay} onChange={(event) => setEditDay(Number(event.target.value))}>{Object.entries(DAY_LABELS).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label><label>Period<select value={editPeriod} onChange={(event) => setEditPeriod(event.target.value)}>{periods.filter((period) => period.type === "TEACHING").map((period) => <option value={period.id} key={period.id}>{period.label} · {period.start.slice(0, 5)}–{period.end.slice(0, 5)}</option>)}</select></label><label>Room<select value={editRoom} onChange={(event) => setEditRoom(event.target.value)}><option value="">No room assigned</option>{availableRooms.map((room) => <option value={room.id} key={room.id}>{room.name}</option>)}</select></label><p className="field-hint">Teacher, class and room conflicts are checked when saving. A conflict keeps this lesson unpublished until resolved.</p>{error && <div className="notice-card notice-error" role="alert">{error}</div>}<footer><button type="button" className="button button-secondary" onClick={() => setEditing(null)}>Cancel</button><button type="button" className="button button-primary" disabled={savingEdit || !editPeriod} onClick={() => void saveEdit()}>{savingEdit ? "Saving…" : <><Check size={15} /> Save lesson</>}</button></footer></section></div>}
    {previewEntries && <div className="dialog-backdrop" role="presentation"><section className="surface-card schedule-preview-dialog" role="dialog" aria-modal="true" aria-labelledby="schedule-preview-title"><header><div><span className="section-kicker">Publication preview</span><h3 id="schedule-preview-title">Review timetable changes</h3></div><button type="button" className="icon-button" aria-label="Close publication preview" onClick={() => setPreviewEntries(null)}><X size={18} /></button></header><p>{previewEntries.length} lesson entries will be included. Draft changes become visible to students and parents after publishing.</p><div className="schedule-preview-list">{previewEntries.slice(0, 12).map((entry) => <div className="compact-row" key={entry.id}><span>{entry.subject} · {entry.class}<small>{DAY_LABELS[entry.weekday]} · {entry.period} · {entry.teacher}{entry.room ? ` · ${entry.room}` : ""}</small></span><strong>{entry.locked ? "Locked" : entry.published ? "Published" : "Draft"} · v{entry.version}</strong></div>)}</div><footer><button type="button" className="button button-secondary" onClick={() => setPreviewEntries(null)}>Continue editing</button><button type="button" className="button button-primary" onClick={() => void publish()}><Check size={15} /> Publish version</button></footer></section></div>}
  </div>;
}
