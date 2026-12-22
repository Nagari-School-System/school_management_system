import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { StaffQueue } from "./StaffQueue";
import { Empty, Notice, Register } from "../../design/Controls";
import "./overview.css";
import { Link, Navigate } from "react-router-dom";
import { useAuthStore } from "../../store/auth";
import { api } from "../../services/api";
import type {
  Announcement,
  AuthenticatedUser,
  TimetableEntry,
} from "../../types";

interface StudentOverview {
  student: { name: string; admission_number: string; class: string };
  attendance: {
    present: number;
    absent: number;
    late: number;
    excused: number;
  };
}
interface Term {
  id: number;
  name: string;
  session: string;
}
interface Paper {
  id: number;
  subject: string;
  examination: string;
  exam_date: string;
  room: string;
}
interface Invoice {
  number: string;
  status: string;
  balance: string;
  due_date: string | null;
}
interface SeatPlan {
  halls: {
    seats: {
      seat_number: number | null;
      row: number | null;
      column: number | null;
    }[];
  }[];
}

const dateLabel = (value: string | Date) =>
  new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Lagos",
  }).format(new Date(value));
const currency = (value: number) =>
  `₦${value.toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;
const lagosPart = (type: Intl.DateTimeFormatPartTypes) =>
  new Intl.DateTimeFormat("en-NG", {
    timeZone: "Africa/Lagos",
    weekday: "long",
    hour: "numeric",
    hourCycle: "h23",
  })
    .formatToParts(new Date())
    .find((part) => part.type === type)?.value ?? "";

export function DashboardPage() {
  const user = useAuthStore((state) => state.user);
  const [overview, setOverview] = useState<StudentOverview | null>(null);
  const [term, setTerm] = useState<Term | null>(null);
  const [lessons, setLessons] = useState<TimetableEntry[]>([]);
  const [paper, setPaper] = useState<Paper | null>(null);
  const [seat, setSeat] = useState<number | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(false);
      try {
        const noticesPromise = api.get<{ results: Announcement[] }>(
          "/announcements/",
        );
        if (user?.role !== "STUDENT") {
          const attempts = useQuery({
    queryKey:["practice-resume"], enabled:learner, staleTime:0, retry:false,
    queryFn:async()=> (await api.get<{results:{id:number;title:string;status:string}[]}>("/practice/attempts/")).data.results
      .find(item=>item.status==="IN_PROGRESS") ?? null
  });
  const [now,setNow]=useState(()=>new Date());
  useEffect(()=>{
    const timer=setInterval(()=>setNow(new Date()),30000);
    return ()=>clearInterval(timer);
  },[]);
  const clock = new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Lagos",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(now);
  const next = [...todayLessons].sort((a,b)=>a.start.localeCompare(b.start)).find(row=>row.end.slice(0,5)>clock);
  const notices = await noticesPromise;
          if (!cancelled) setAnnouncements(notices.data.results.slice(0, 3));
          return;
        }
        const profileIdPromise = user.profileId
          ? Promise.resolve(user.profileId)
          : api
              .get<AuthenticatedUser>("/auth/me/")
              .then(({ data }) => data.profile_id);
        const [profileId, notices, terms, fees, papers] = await Promise.all([
          profileIdPromise,
          noticesPromise,
          api.get<{ results: Term[] }>("/terms/"),
          api.get<{ results: Invoice[] }>("/finance/invoices/"),
          api.get<{ results: Paper[] }>("/exams/papers/"),
        ]);
        if (!profileId) throw new Error("Student profile is missing");
        const currentTerm = terms.data.results[0] ?? null;
        const upcoming =
          papers.data.results
            .filter(
              (item) =>
                item.exam_date >=
                new Intl.DateTimeFormat("en-CA", {
                  timeZone: "Africa/Lagos",
                  year: "numeric",
                  month: "2-digit",
                  day: "2-digit",
                }).format(new Date()),
            )
            .sort((a, b) => a.exam_date.localeCompare(b.exam_date))[0] ?? null;
        const [profile, timetable, plan] = await Promise.all([
          api.get<StudentOverview>(`/students/${profileId}/portal/`),
          currentTerm
            ? api.get<{ results: TimetableEntry[] }>(
                `/timetable/${currentTerm.id}/`,
              )
            : Promise.resolve(null),
          upcoming
            ? api.get<SeatPlan>(`/scheduling/seating/${upcoming.id}/`)
            : Promise.resolve(null),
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
    return () => {
      cancelled = true;
    };
  }, [user?.role, user?.profileId, retry]);

  const firstName = user?.displayName.trim().split(/\s+/)[0] || "there";
  const weekday =
    [
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
      "Sunday",
    ].indexOf(lagosPart("weekday")) + 1;
  const todayLessons = lessons.filter((lesson) => lesson.weekday === weekday);
  const hour = Number(lagosPart("hour"));
  const balance = invoices.reduce(
    (sum, invoice) => sum + Math.max(0, Number(invoice.balance) || 0),
    0,
  );
  const nextDue = invoices
    .filter((invoice) => Number(invoice.balance) > 0 && invoice.due_date)
    .sort((a, b) =>
      (a.due_date ?? "").localeCompare(b.due_date ?? ""),
    )[0]?.due_date;
  const attended = overview
    ? overview.attendance.present + overview.attendance.late
    : 0;
  const attendanceTotal = overview
    ? Object.values(overview.attendance).reduce((sum, count) => sum + count, 0)
    : 0;
  const attendanceRate = attendanceTotal
    ? Math.round((attended / attendanceTotal) * 100)
    : null;

  const learner = user?.role === "STUDENT";
  const attempts = useQuery({
    queryKey:["practice-resume"], enabled:learner, staleTime:0, retry:false,
    queryFn:async()=> (await api.get<{results:{id:number;title:string;status:string}[]}>("/practice/attempts/")).data.results
      .find(item=>item.status==="IN_PROGRESS") ?? null
  });
  const [now,setNow]=useState(()=>new Date());
  useEffect(()=>{
    const timer=setInterval(()=>setNow(new Date()),30000);
    return ()=>clearInterval(timer);
  },[]);
  const clock = new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Lagos",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(now);
  const next = [...todayLessons].sort((a,b)=>a.start.localeCompare(b.start)).find(row=>row.end.slice(0,5)>clock);
  const notices = (
    <section className="ng-notices">
      <div className="ng-row">
        <h3>School notices</h3>
        <Link to="/announcements">
          All notices <ArrowUpRight size={16} />
        </Link>
      </div>
      {announcements.length ? (
        announcements.map((item) => (
          <article key={item.id}>
            <strong>{item.title}</strong>
            <p>{item.body}</p>
          </article>
        ))
      ) : (
        <Empty>
          {loading ? "Loading notices…" : "No notices have been published."}
        </Empty>
      )}
    </section>
  );

  if(user?.role==="PARENT")return <Navigate to="/parent-portal" replace/>;
  return (
    <section className="ng-overview">
      <header className="ng-greeting">
        <div>
          <p>
            {new Intl.DateTimeFormat("en-NG", {
              dateStyle: "full",
              timeZone: "Africa/Lagos",
            }).format(new Date())}
          </p>
          <h2>
            {learner
              ? `Good ${hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"}`
              : "Welcome back"}
            , {firstName}
          </h2>
          {learner && term && (
            <dl>
              {[
                ["Term", term.name],
                ["Class", overview?.student.class],
                ["ID", overview?.student.admission_number],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value || "—"}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        <img src="/courtyard.svg" alt="" width="800" height="450" />
      </header>
      {error && learner ? (
        <Notice error>
          School information unavailable. <button onClick={()=>setRetry(retry+1)}>Retry</button>
        </Notice>
      ) : learner ? (
        <div className="ng-columns">
          <section>
            {next ? <div className="ng-next">
              <h3>{next.start.slice(0,5)<=clock?"In class now":"Next lesson"}</h3>
              <strong>{next.subject}</strong>
              <p>{next.start.slice(0,5)} – {next.end.slice(0,5)}, {next.room || "Room pending"}</p>
            </div> : todayLessons.length>0 && <Empty>Lessons have finished for today.</Empty>}
            <Link to={attempts.data?`/practice?resume=${attempts.data.id}`:"/practice"}>
              {attempts.data?"Resume "+attempts.data.title:"Browse practice sets"} <ArrowUpRight size={16}/>
            </Link>
            <div className="ng-row">
              <h3>Today’s lessons</h3>
              <Link to="/scheduling">
                Full week <ArrowUpRight size={16} />
              </Link>
            </div>
            {todayLessons.length ? (
              <Register caption="Today’s timetable">
                <thead>
                  <tr>
                    <th scope="col">Time</th>
                    <th scope="col">Subject</th>
                    <th scope="col">Room</th>
                    <th scope="col">Teacher</th>
                  </tr>
                </thead>
                <tbody>
                  {todayLessons.map((lesson) => (
                    <tr key={lesson.id}>
                      <td>
                        {lesson.start.slice(0, 5)} – {lesson.end.slice(0, 5)}
                      </td>
                      <td>
                        <strong>{lesson.subject}</strong>
                        <small>
                          {lesson.room ?? "Room pending"}, {lesson.teacher}
                        </small>
                      </td>
                      <td>{lesson.room ?? "Pending"}</td>
                      <td>{lesson.teacher}</td>
                    </tr>
                  ))}
                </tbody>
              </Register>
            ) : (
              <Empty>
                {loading
                  ? "Loading timetable…"
                  : term
                    ? "No lessons scheduled for today."
                    : "No term is available."}
              </Empty>
            )}
            <h3>Next exam</h3>
            {paper ? (
              <p>
                <strong>{paper.subject}</strong>
                <br />
                {dateLabel(paper.exam_date)}, {paper.room || "Room pending"},
                seat {seat ?? "pending"}
              </p>
            ) : (
              <Empty>
                {loading ? "Loading exams…" : "No upcoming exam is scheduled."}
              </Empty>
            )}
            {notices}
          </section>
          <aside className="ng-summary">
            <div className="ng-row">
              <h3>Attendance</h3>
              <Link to="/my-records">
                Records <ArrowUpRight size={16} />
              </Link>
            </div>
            <strong>
              {attendanceRate === null ? "—" : `${attendanceRate}%`}
            </strong>
            <p>
              {loading
                ? "Loading…"
                : `${attended} of ${attendanceTotal} recorded days`}
            </p>
            {attendanceRate !== null && (
              <progress
                aria-label="Term attendance"
                max="100"
                value={attendanceRate}
              />
            )}
            <div className="ng-row">
              <h3>Fee balance</h3>
              <Link to="/finance">
                Fees <ArrowUpRight size={16} />
              </Link>
            </div>
            <strong>{loading ? "—" : currency(balance)}</strong>
            <p>
              {loading
                ? "Loading…"
                : nextDue
                  ? `Due ${dateLabel(nextDue)}`
                  : "No outstanding invoice due date"}
            </p>
          </aside>
        </div>
      ) : (
        <div className="ng-columns">
          {user && <StaffQueue role={user.role} />}
          {error ? (
            <Notice error>School notices could not be loaded. <button onClick={() => setRetry(retry+1)}>Retry notices</button></Notice>
          ) : notices}
        </div>
      )}
    </section>
  );
}
