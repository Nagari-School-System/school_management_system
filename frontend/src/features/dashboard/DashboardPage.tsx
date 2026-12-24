import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarDays, Clock3, MapPin } from "lucide-react";
import { useAuthStore } from "../../store/auth";
import { api } from "../../services/api";
import type { Announcement, AuthenticatedUser, TimetableEntry } from "../../types";
import { RoleDashboard } from "./RoleDashboard";
import { TeacherDashboard } from "./TeacherDashboard";
import { PageLoading } from "../../components/PageLoading";

interface StudentOverview {
  student: { name: string; admission_number: string; class: string };
  attendance: { present: number; absent: number; late: number; excused: number };
}
interface Term { id: number; name: string; session: string }
interface Paper { id: number; subject: string; examination: string; exam_date: string; room: string }
interface Invoice { number: string; status: string; balance: string; due_date: string | null }
interface SeatPlan { halls: { seats: { seat_number: number | null; row: number | null; column: number | null }[] }[] }

const dateLabel = (value: string | Date) => new Intl.DateTimeFormat("en-NG", {
  day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos",
}).format(new Date(value));
const currency = (value: number) => `₦${value.toLocaleString("en-NG", { maximumFractionDigits: 0 })}`;
const lagosPart = (type: Intl.DateTimeFormatPartTypes) => new Intl.DateTimeFormat("en-NG", {
  timeZone: "Africa/Lagos", weekday: "long", hour: "numeric", hourCycle: "h23",
}).formatToParts(new Date()).find((part) => part.type === type)?.value ?? "";

export function DashboardPage() {
  const user = useAuthStore((state) => state.user);
  const [overview, setOverview] = useState<StudentOverview | null>(null);
  const [term, setTerm] = useState<Term | null>(null);
  const [lessons, setLessons] = useState<TimetableEntry[]>([]);
  const [paper, setPaper] = useState<Paper | null>(null);
  const [seat, setSeat] = useState<number | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(false);
      let failed = false;
      const noticesPromise = api.get<{ results: Announcement[] }>("/announcements/");
      if (user?.role !== "STUDENT") {
        const notices = await Promise.allSettled([noticesPromise]);
        if (cancelled) return;
        if (notices[0].status === "fulfilled") setAnnouncements(notices[0].value.data.results.slice(0, 3)); else failed = true;
        setError(failed); setLoading(false); return;
      }
      const profileIdPromise = user?.profileId ? Promise.resolve(user.profileId) : api.get<AuthenticatedUser>("/auth/me/").then(({ data }) => data.profile_id);
      const base = await Promise.allSettled([
        profileIdPromise, noticesPromise, api.get<{ results: Term[] }>("/terms/"),
        api.get<{ results: Invoice[] }>("/finance/invoices/"), api.get<{ results: Paper[] }>("/exams/papers/"),
      ]);
      if (cancelled) return;
      const [profileIdResult, noticesResult, termsResult, feesResult, papersResult] = base;
      if (profileIdResult.status === "rejected" || !profileIdResult.value) failed = true;
      if (noticesResult.status === "fulfilled") setAnnouncements(noticesResult.value.data.results.slice(0, 3)); else failed = true;
      if (feesResult.status === "fulfilled") setInvoices(feesResult.value.data.results); else failed = true;
      const currentTerm = termsResult.status === "fulfilled" ? termsResult.value.data.results[0] ?? null : null;
      setTerm(currentTerm);
      if (termsResult.status === "rejected") failed = true;
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      const upcoming = papersResult.status === "fulfilled" ? papersResult.value.data.results.filter((item) => item.exam_date >= today).sort((a, b) => a.exam_date.localeCompare(b.exam_date))[0] ?? null : null;
      setPaper(upcoming);
      if (papersResult.status === "rejected") failed = true;
      if (profileIdResult.status === "fulfilled" && profileIdResult.value) {
        const [profileResult, timetableResult] = await Promise.allSettled([
          api.get<StudentOverview>(`/students/${profileIdResult.value}/portal/`),
          currentTerm ? api.get<{ results: TimetableEntry[] }>(`/timetable/${currentTerm.id}/`) : Promise.resolve({ data: { results: [] as TimetableEntry[] } }),
        ]);
        if (cancelled) return;
        if (profileResult.status === "fulfilled") setOverview(profileResult.value.data); else failed = true;
        if (timetableResult.status === "fulfilled") setLessons(timetableResult.value.data.results); else failed = true;
        if (upcoming) {
          try { const plan = await api.get<SeatPlan>(`/scheduling/seating/${upcoming.id}/`); if (!cancelled) setSeat(plan.data.halls[0]?.seats[0]?.seat_number ?? null); }
          catch { failed = true; }
        }
      }
      if (!cancelled) { setError(failed); setLoading(false); }
    };
    void load();
    return () => { cancelled = true; };
  }, [user?.role, user?.profileId]);

  const firstName = user?.displayName.trim().split(/\s+/)[0] || "there";
  const weekday = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].indexOf(lagosPart("weekday")) + 1;
  const todayLessons = lessons.filter((lesson) => lesson.weekday === weekday);
  const orderedLessons = [...todayLessons].sort((a, b) => a.start.localeCompare(b.start));
  const nextLesson = orderedLessons[0] ?? null;
  const hour = Number(lagosPart("hour"));
  const balance = invoices.reduce((sum, invoice) => sum + Math.max(0, Number(invoice.balance) || 0), 0);
  const nextDue = invoices.filter((invoice) => Number(invoice.balance) > 0 && invoice.due_date)
    .sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""))[0]?.due_date;
  const attended = overview ? overview.attendance.present + overview.attendance.late : 0;
  const attendanceTotal = overview ? Object.values(overview.attendance).reduce((sum, count) => sum + count, 0) : 0;
  const attendanceRate = attendanceTotal ? Math.round(attended / attendanceTotal * 100) : null;

  if (user?.role === "PRINCIPAL" || user?.role === "SUPER_ADMIN" || user?.role === "ACCOUNTANT") {
    return <RoleDashboard role={user.role} />;
  }
  if (user?.role === "TEACHER") return <TeacherDashboard />;
  if (loading && user?.role === "STUDENT") return <section className="editorial-dashboard" aria-busy="true"><header className="editorial-heading"><div><p>School day</p><h2>Loading your overview</h2></div></header><PageLoading label="Loading your timetable, fees, attendance, exams, and notices" variant="detail" rows={6} /></section>;

  return <section className="editorial-dashboard">
    <header className="editorial-heading">
      <p>{new Intl.DateTimeFormat("en-NG", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" }).format(new Date())}</p>
      <h2>{user?.role === "STUDENT" ? `Good ${hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"}, ${firstName}` : `Welcome, ${firstName}`}</h2>
    </header>

    {error && <div className="notice-card notice-error" role="alert">Some school information could not be loaded. Refresh to try again.</div>}

    {user?.role === "STUDENT" && <>
      <div className="term-strip">{term ? <><div><small>Academic term</small><strong>{term.name}</strong></div><div><small>Class</small><strong>{overview?.student.class || "—"}</strong></div><div><small>Student ID</small><strong>{overview?.student.admission_number || "—"}</strong></div></> : <span>{loading ? "Loading school information…" : "No term is available"}</span>}</div>
      {nextLesson && <section className="journal-next-up" aria-label="Next lesson"><div className="journal-next-copy"><span className="journal-next-badge">Next · {nextLesson.start.slice(0, 5)} WAT</span><h3>{nextLesson.subject}</h3><p><MapPin size={14} aria-hidden="true" /> {nextLesson.room || "Room pending"} · {nextLesson.teacher}</p></div><div className="journal-next-actions"><Link className="button button-primary" to="/practice">Start quick revision <ArrowRight size={15} /></Link>{paper && <Link className="button button-secondary" to="/scheduling"><CalendarDays size={15} /> Exam details</Link>}</div></section>}
      <div className="editorial-grid student-overview-grid">
        <section className="day-section">
          <div className="editorial-panel-head"><div><span className="section-kicker">Your school day</span><h3>Today’s timetable</h3><p>{todayLessons.length} {todayLessons.length === 1 ? "lesson" : "lessons"} scheduled for {overview?.student.class || "your class"}.</p></div><Link to="/scheduling">Full weekly schedule ↗</Link></div>
          {orderedLessons.length ? <div className="journal-lesson-grid">{orderedLessons.map((lesson, index) => <article className={index === 0 ? "journal-lesson-card is-next" : "journal-lesson-card"} key={lesson.id}><div className="journal-lesson-meta"><span>{lesson.start.slice(0, 5)} – {lesson.end.slice(0, 5)}</span>{index === 0 && <span className="journal-lesson-tag"><Clock3 size={12} /> Up next</span>}</div><h4>{lesson.subject}</h4><p>{lesson.room || "Room pending"} · {lesson.teacher}</p></article>)}</div> : <p className="editorial-empty">{loading ? "Loading timetable…" : "No lessons scheduled for today."}</p>}
          <div className="journal-exam">
            <span className="section-kicker">Upcoming examination</span>
            {paper ? <><h4>{paper.subject}</h4><p>{dateLabel(paper.exam_date)} · {paper.room || "Room pending"} · Seat {seat ?? "pending"}</p></> : <p>{loading ? "Loading exams…" : "No upcoming exam is scheduled."}</p>}
          </div>
        </section>
        <div className="editorial-side">
          <section className="editorial-panel fee-panel">
            <div className="editorial-panel-head"><h3>Fee balance</h3><Link to="/finance">View fee record ↗</Link></div>
            <span className="section-kicker">Outstanding</span><strong className="balance-value">{loading ? "—" : currency(balance)}</strong>
            <p className="balance-note">{nextDue ? `Due ${dateLabel(nextDue)}` : "No outstanding invoice due date"}</p>
          </section>
          <section className="editorial-panel attendance-panel">
            <div className="editorial-panel-head"><h3>Term attendance</h3><Link to="/my-records">Records ↗</Link></div>
            <div className="attendance-number">{attendanceRate === null ? "—" : `${attendanceRate}%`}</div>
            <p>{attended} of {attendanceTotal} recorded school days</p>
            <div className="attendance-track" role="progressbar" aria-label="Attendance rate" aria-valuemin={0} aria-valuemax={100} aria-valuenow={attendanceRate ?? 0}><span style={{ width: `${attendanceRate ?? 0}%` }} /></div>
          </section>
          <section className="editorial-panel notices-panel">
            <div className="editorial-panel-head"><h3>School notices</h3><Link to="/announcements">All notices ↗</Link></div>
            {announcements.length ? announcements.map((item) => <article key={item.id} className="notice-row"><strong>{item.title}</strong><p>{item.body}</p></article>) : <p className="editorial-empty">{loading ? "Loading notices…" : "No notices have been published."}</p>}
          </section>
        </div>
      </div>
    </>}

    {user?.role !== "STUDENT" && <div className="editorial-grid staff-grid">
      <section className="editorial-panel notices-panel"><div className="editorial-panel-head"><h3>Latest notices</h3><Link to="/announcements">All notices</Link></div>{announcements.length ? announcements.map((item) => <article key={item.id} className="notice-row"><strong>{item.title}</strong><p>{item.body}</p></article>) : <p className="editorial-empty">{loading ? "Loading notices…" : "No notices have been published."}</p>}</section>
      <section className="editorial-panel staff-links"><h3>Work areas</h3>{user?.role === "HR" && <Link to="/operations">Operations</Link>}<Link to="/announcements">School notices</Link></section>
    </div>}
  </section>;
}
