import { useEffect, useState } from "react";
import { ArrowRight, BookOpenCheck, CalendarDays, CheckCircle2, ClipboardCheck, Clock3, ScanLine } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../../services/api";
import { PageLoading } from "../../components/PageLoading";
import { useAuthStore } from "../../store/auth";
import type { Announcement, TimetableEntry } from "../../types";

interface Term { id: number; name: string }
interface AttendanceRow { id: number; student: string; admission_number: string; status: string; date: string; notes: string }
interface Assessment { id: number; title: string; subject: string; class_name: string; term: string; date: string | null }

const lagosDate = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const dayNumber = () => ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].indexOf(new Intl.DateTimeFormat("en-NG", { timeZone: "Africa/Lagos", weekday: "long" }).format(new Date())) + 1;
const showDate = (date: string) => new Intl.DateTimeFormat("en-NG", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" }).format(new Date(date));

export function TeacherDashboard() {
  const name = useAuthStore((state) => state.user?.displayName.trim().split(/\s+/)[0] || "there");
  const [term, setTerm] = useState<Term | null>(null);
  const [lessons, setLessons] = useState<TimetableEntry[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [notices, setNotices] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true); setError("");
    const results = await Promise.allSettled([
      api.get<{ results: Term[] }>("/terms/"),
      api.get<{ results: AttendanceRow[] }>(`/attendance/review/?date=${lagosDate()}`),
      api.get<{ results: Assessment[] }>("/academics/assessments/"),
      api.get<{ results: Announcement[] }>("/announcements/"),
    ]);
    const [termResult, attendanceResult, assessmentResult, noticeResult] = results;
    const currentTerm = termResult.status === "fulfilled" ? termResult.value.data.results[0] ?? null : null;
    setTerm(currentTerm);
    if (attendanceResult.status === "fulfilled") setAttendance(attendanceResult.value.data.results);
    if (assessmentResult.status === "fulfilled") setAssessments(assessmentResult.value.data.results);
    if (noticeResult.status === "fulfilled") setNotices(noticeResult.value.data.results.slice(0, 2));
    if (currentTerm) {
      try { setLessons((await api.get<{ results: TimetableEntry[] }>(`/timetable/${currentTerm.id}/`)).data.results); }
      catch { setLessons([]); }
    } else setLessons([]);
    if (results.every((result) => result.status === "rejected")) setError("Your teaching overview could not load. Check the connection and retry.");
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);

  const todayLessons = lessons.filter((lesson) => lesson.weekday === dayNumber()).sort((a, b) => a.start.localeCompare(b.start));
  const present = attendance.filter((row) => row.status === "PRESENT").length;
  const late = attendance.filter((row) => row.status === "LATE").length;
  const absent = attendance.filter((row) => row.status === "ABSENT").length;

  return <section className="teacher-home">
    <header className="teacher-home-heading"><div><span className="section-kicker">Teaching day{term ? ` · ${term.name}` : ""}</span><h2>Good morning, {name}</h2><p>{todayLessons.length} lesson{todayLessons.length === 1 ? "" : "s"} on today’s timetable. Review attendance and upcoming assessments for your assigned classes.</p></div><div className="teacher-home-actions"><Link className="button button-primary" to="/attendance/scanner"><ScanLine size={16} /> Take roll call</Link><Link className="button button-secondary" to="/academics"><BookOpenCheck size={16} /> Enter scores</Link></div></header>
    {error && <div className="notice-card notice-error" role="alert">{error} <button className="text-button" onClick={() => void load()}>Retry</button></div>}
    {loading && <PageLoading label="Loading your classes and teaching day" variant="detail" rows={4} />}
    {!loading && <>
      <section className="teacher-home-section"><div className="teacher-section-heading"><div><span className="section-kicker">Today</span><h3>Teaching timetable</h3></div><span>{new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeZone: "Africa/Lagos" }).format(new Date())} · WAT</span></div>
        {todayLessons.length ? <div className="teacher-lesson-grid">{todayLessons.map((lesson, index) => <article className={index === 0 ? "teacher-lesson-card teacher-lesson-featured" : "teacher-lesson-card"} key={lesson.id}><div className="teacher-lesson-meta"><span><Clock3 size={14} /> {lesson.start.slice(0, 5)}–{lesson.end.slice(0, 5)}</span>{index === 0 && <span className="teacher-status">First up</span>}</div><h4>{lesson.class} — {lesson.subject}</h4><p>{lesson.room || "Room pending"}</p><div className="teacher-lesson-footer"><span>{lesson.published === false ? "Draft timetable" : "Published timetable"}</span><Link to="/scheduling" aria-label={`Open schedule for ${lesson.class} ${lesson.subject}`}><ArrowRight size={16} /></Link></div></article>)}</div> : <div className="teacher-empty"><CalendarDays size={20} /><span>No lessons are scheduled for today.</span><Link to="/scheduling">View timetable</Link></div>}
      </section>
      <div className="teacher-work-grid">
        <section className="teacher-home-section teacher-roll-card"><div className="teacher-section-heading"><div><span className="section-kicker">Attendance</span><h3>Today’s roll call</h3></div><Link to="/attendance/review">Review records <ArrowRight size={14} /></Link></div><div className="teacher-roll-metrics"><div><strong>{present}</strong><span>Present</span></div><div><strong>{late}</strong><span>Late</span></div><div><strong>{absent}</strong><span>Absent</span></div></div>{attendance.length ? <div className="teacher-roll-list">{attendance.slice(0, 5).map((row) => <div key={row.id}><span>{row.student}<small>{row.admission_number}</small></span><b className={`status-badge status-${row.status.toLowerCase()}`}>{row.status}</b></div>)}</div> : <p className="quiet-state">No attendance records are recorded today.</p>}<Link className="teacher-card-action" to="/attendance/scanner"><ScanLine size={15} /> Open attendance scanner</Link></section>
        <section className="teacher-home-section teacher-grade-card"><div className="teacher-section-heading"><div><span className="section-kicker">Assessment & gradebook</span><h3>Class assessments</h3></div><Link to="/academics">Open gradebook <ArrowRight size={14} /></Link></div><p className="teacher-private-note"><CheckCircle2 size={15} /> Draft scores stay private until an authorized release.</p>{assessments.length ? <div className="teacher-assessment-list">{assessments.slice(0, 5).map((item) => <article key={item.id}><div><strong>{item.class_name} · {item.subject}</strong><span>{item.title} · {item.term}{item.date ? ` · ${showDate(item.date)}` : ""}</span></div><Link to="/academics" aria-label={`Enter scores for ${item.title}`}><ClipboardCheck size={16} /></Link></article>)}</div> : <p className="quiet-state">No assessment is assigned to your account yet.</p>}<Link className="teacher-card-action" to="/practice/question-bank"><BookOpenCheck size={15} /> Prepare approved practice material</Link></section>
      </div>
      {notices.length > 0 && <section className="teacher-home-section teacher-notices"><div className="teacher-section-heading"><div><span className="section-kicker">School community</span><h3>Latest notices</h3></div><Link to="/announcements">All notices <ArrowRight size={14} /></Link></div><div className="teacher-notice-grid">{notices.map((item) => <article key={item.id}><strong>{item.title}</strong><p>{item.body}</p></article>)}</div></section>}
    </>}
  </section>;
}
