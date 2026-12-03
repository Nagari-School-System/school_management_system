import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuthStore } from "../../store/auth";
import { api } from "../../services/api";
import type { Announcement, AuthenticatedUser, TimetableEntry } from "../../types";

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
      try {
        const noticesPromise = api.get<{ results: Announcement[] }>("/announcements/");
        if (user?.role !== "STUDENT") {
          const notices = await noticesPromise;
          if (!cancelled) setAnnouncements(notices.data.results.slice(0, 3));
          return;
        }
        const profileIdPromise = user.profileId
          ? Promise.resolve(user.profileId)
          : api.get<AuthenticatedUser>("/auth/me/").then(({ data }) => data.profile_id);
        const [profileId, notices, terms, fees, papers] = await Promise.all([
          profileIdPromise,
          noticesPromise,
          api.get<{ results: Term[] }>("/terms/"),
          api.get<{ results: Invoice[] }>("/finance/invoices/"),
          api.get<{ results: Paper[] }>("/exams/papers/"),
        ]);
        if (!profileId) throw new Error("Student profile is missing");
        const currentTerm = terms.data.results[0] ?? null;
        const upcoming = papers.data.results
          .filter((item) => item.exam_date >= new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()))
          .sort((a, b) => a.exam_date.localeCompare(b.exam_date))[0] ?? null;
        const [profile, timetable, plan] = await Promise.all([
          api.get<StudentOverview>(`/students/${profileId}/portal/`),
          currentTerm ? api.get<{ results: TimetableEntry[] }>(`/timetable/${currentTerm.id}/`) : Promise.resolve(null),
          upcoming ? api.get<SeatPlan>(`/scheduling/seating/${upcoming.id}/`) : Promise.resolve(null),
        ]);
        if (cancelled) return;
        setAnnouncements(notices.data.results.slice(0, 3));
        setOverview(profile.data);
        setInvoices(fees.data.results);
        setTerm(currentTerm);
        setLessons(timetable?.data.results ?? []);
        setPaper(upcoming);
        setSeat(plan?.data.halls[0]?.seats[0]?.seat_number ?? null);
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [user?.role, user?.profileId]);

  const firstName = user?.displayName.trim().split(/\s+/)[0] || "there";
  const weekday = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].indexOf(lagosPart("weekday")) + 1;
  const todayLessons = lessons.filter((lesson) => lesson.weekday === weekday);
  const hour = Number(lagosPart("hour"));
  const balance = invoices.reduce((sum, invoice) => sum + Math.max(0, Number(invoice.balance) || 0), 0);
  const nextDue = invoices.filter((invoice) => Number(invoice.balance) > 0 && invoice.due_date)
    .sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""))[0]?.due_date;
  const attended = overview ? overview.attendance.present + overview.attendance.late : 0;
  const attendanceTotal = overview ? Object.values(overview.attendance).reduce((sum, count) => sum + count, 0) : 0;
  const attendanceRate = attendanceTotal ? Math.round(attended / attendanceTotal * 100) : null;

  return <section className="editorial-dashboard">
    <header className="editorial-heading">
      <p>{new Intl.DateTimeFormat("en-NG", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" }).format(new Date())}</p>
      <h2>{user?.role === "STUDENT" ? `Good ${hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"}, ${firstName}` : `Welcome, ${firstName}`}</h2>
    </header>

    {error && <div className="notice-card notice-error" role="alert">Some school information could not be loaded. Refresh to try again.</div>}

    {user?.role === "STUDENT" && <>
      <div className="term-strip">{term ? <><div><small>Current term</small><strong>{term.name}</strong><em>Your school day, at a glance</em></div><div><small>Class</small><strong>{overview?.student.class}</strong></div><div><small>Student ID</small><strong>{overview?.student.admission_number}</strong></div></> : <span>{loading ? "Loading school information…" : "No term is available"}</span>}</div>
      <div className="editorial-grid">
        <section className="day-section">
          <div className="editorial-panel-head"><div><span className="section-kicker">01 / YOUR DAY</span><h3>Today’s timetable</h3></div><Link to="/scheduling">Full timetable <span aria-hidden="true">↗</span></Link></div>
          {todayLessons.length ? <ol className="day-timeline">{todayLessons.map((lesson) => <li key={lesson.id}><span className="lesson-time">{lesson.start.slice(0, 5)}<small>{lesson.end.slice(0, 5)}</small></span><span className="lesson-detail"><strong>{lesson.subject}</strong><small>{lesson.room ?? "Room pending"} <span aria-hidden="true">·</span> {lesson.teacher}</small></span></li>)}</ol> : <p className="editorial-empty">{loading ? "Loading timetable…" : "No lessons scheduled for today."}</p>}
          <p className="day-footnote">{todayLessons.length} {todayLessons.length === 1 ? "lesson" : "lessons"} on today’s schedule</p>
        </section>
        <div className="editorial-side">
          <section className="editorial-panel">
            <div className="editorial-panel-head"><div><span className="section-kicker">02 / COMING UP</span><h3>Next exam</h3></div><Link to="/scheduling">Details ↗</Link></div>
            {paper ? <dl className="fact-list"><div><dt>Subject</dt><dd>{paper.subject}</dd></div><div><dt>Date</dt><dd>{dateLabel(paper.exam_date)}</dd></div><div><dt>Room</dt><dd>{paper.room}</dd></div><div><dt>Seat</dt><dd>{seat ?? "Pending"}</dd></div></dl> : <p className="editorial-empty">{loading ? "Loading exams…" : "No upcoming exam is scheduled."}</p>}
          </section>
          <section className="editorial-panel">
            <div className="editorial-panel-head"><div><span className="section-kicker">03 / ACCOUNT</span><h3>Fee balance</h3></div><Link to="/finance">Invoices ↗</Link></div>
            <strong className="balance-value">{loading ? "—" : currency(balance)}</strong>
            <p className="balance-note">{nextDue ? `Next due ${dateLabel(nextDue)}` : "No outstanding invoice due date"}</p>
          </section>
        </div>
        <section className="editorial-panel notices-panel">
          <div className="editorial-panel-head"><div><span className="section-kicker">04 / SCHOOL BULLETIN</span><h3>Latest notices</h3></div><Link to="/announcements">All notices ↗</Link></div>
          {announcements.length ? announcements.map((item) => <article key={item.id} className="notice-row"><strong>{item.title}</strong><p>{item.body}</p></article>) : <p className="editorial-empty">{loading ? "Loading notices…" : "No notices have been published."}</p>}
        </section>
        <section className="editorial-panel attendance-panel">
          <div className="editorial-panel-head"><div><span className="section-kicker">05 / THIS TERM</span><h3>Attendance</h3></div><Link to="/my-records">My records ↗</Link></div>
          <div className="attendance-number">{attendanceRate === null ? "—" : `${attendanceRate}%`}</div>
          <p>{attended} of {attendanceTotal} recorded school days</p>
          <div className="attendance-track" role="progressbar" aria-label="Attendance rate" aria-valuemin={0} aria-valuemax={100} aria-valuenow={attendanceRate ?? 0}><span style={{ width: `${attendanceRate ?? 0}%` }} /></div>
        </section>
      </div>
    </>}

    {user?.role !== "STUDENT" && <div className="editorial-grid staff-grid">
      <section className="editorial-panel notices-panel"><div className="editorial-panel-head"><h3>Latest notices</h3><Link to="/announcements">All notices</Link></div>{announcements.length ? announcements.map((item) => <article key={item.id} className="notice-row"><strong>{item.title}</strong><p>{item.body}</p></article>) : <p className="editorial-empty">{loading ? "Loading notices…" : "No notices have been published."}</p>}</section>
      <section className="editorial-panel staff-links"><h3>Work areas</h3>{user?.role === "SUPER_ADMIN" && <a href={`${(import.meta.env.VITE_API_URL ?? "/api").replace(/\/api\/?$/, "")}/admin/`} target="_blank" rel="noreferrer">Admin console</a>}{["SUPER_ADMIN", "PRINCIPAL", "TEACHER"].includes(user?.role ?? "") && <Link to="/academics">Academics and grades</Link>}{["SUPER_ADMIN", "PRINCIPAL", "ACCOUNTANT"].includes(user?.role ?? "") && <Link to="/finance">Fees and invoices</Link>}<Link to="/announcements">School notices</Link></section>
    </div>}
  </section>;
}
