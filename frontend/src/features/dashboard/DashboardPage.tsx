import { useEffect, useState } from "react";
import { ArrowUpRight, BookOpen, CalendarDays, CreditCard, Megaphone } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuthStore } from "../../store/auth";
import { roleLabels } from "../../config/roles";
import { api } from "../../services/api";
import type { Announcement, AuthenticatedUser } from "../../types";

interface StudentOverview {
  student: { name: string; admission_number: string; class: string };
  attendance: { present: number; absent: number; late: number; excused: number };
  invoices: { number: string; total: string; status: string }[];
}

const links = [
  { to: "/my-records", title: "My records", description: "Attendance, results, library & transport", icon: BookOpen, roles: ["STUDENT"] },
  { to: "/scheduling", title: "Timetable & exams", description: "Lessons and exam seating", icon: CalendarDays, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER", "STUDENT", "PARENT"] },
  { to: "/finance", title: "Fees & invoices", description: "Issued and recorded payments", icon: CreditCard, roles: ["SUPER_ADMIN", "PRINCIPAL", "ACCOUNTANT", "STUDENT", "PARENT"] },
  { to: "/announcements", title: "Announcements", description: "Published school notices", icon: Megaphone, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER", "ACCOUNTANT", "HR", "STUDENT", "PARENT"] },
];

export function DashboardPage() {
  const user = useAuthStore((state) => state.user);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [overview, setOverview] = useState<StudentOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    setLoading(true);
    const requests: Promise<unknown>[] = [api.get<{ results: Announcement[] }>("/announcements/").then(({ data }) => setAnnouncements(data.results.slice(0, 3)))];
    if (user?.role === "STUDENT") {
      requests.push((user.profileId ? Promise.resolve(user.profileId) : api.get<AuthenticatedUser>("/auth/me/").then(({ data }) => data.profile_id))
        .then((profileId) => profileId ? api.get<StudentOverview>(`/students/${profileId}/portal/`).then(({ data }) => setOverview(data)) : undefined));
    }
    Promise.all(requests).catch(() => setError(true)).finally(() => setLoading(false));
  }, [user?.role, user?.profileId]);

  const date = new Intl.DateTimeFormat("en-NG", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
  const firstName = user?.displayName.trim().split(/\s+/)[0] || "there";
  const attendanceTotal = overview ? Object.values(overview.attendance).reduce((sum, count) => sum + count, 0) : 0;

  return <section className="dashboard-page clean-dashboard">
    <header className="dashboard-heading"><div><p className="dashboard-date">{date}</p><h2>Welcome, {firstName}</h2><p>{overview ? `${overview.student.class} · ${overview.student.admission_number}` : user ? roleLabels[user.role] : "School portal"}</p></div></header>

    {user?.role === "STUDENT" && <div className="student-summary" aria-label="Student summary">
      <div><span>Class</span><strong>{overview?.student.class ?? (loading ? "Loading…" : "—")}</strong></div>
      <div><span>Days present</span><strong>{overview ? `${overview.attendance.present} / ${attendanceTotal}` : (loading ? "Loading…" : "—")}</strong></div>
      <div><span>Invoices</span><strong>{overview?.invoices.length ?? (loading ? "Loading…" : "—")}</strong></div>
    </div>}
    {error && <p className="notice-card notice-error" role="alert">Some school information could not be loaded. Refresh this page to try again.</p>}

    <div className="dashboard-main-grid">
      <section className="surface-card clean-updates"><div className="section-title-row"><h3>Latest announcements</h3><Link className="subtle-link" to="/announcements">View all <ArrowUpRight size={15} /></Link></div>
        {loading && <p className="quiet-state">Loading announcements…</p>}
        {!loading && announcements.length === 0 && <p className="quiet-state">No announcements have been published.</p>}
        {announcements.map((item) => <article className="clean-announcement" key={item.id}><strong>{item.title}</strong><p>{item.body}</p></article>)}
      </section>
      <section className="surface-card clean-links"><h3>Go to</h3>{links.filter((link) => user && link.roles.includes(user.role)).map(({ to, title, description, icon: Icon }) => <Link to={to} key={to}><Icon size={18} /><span><strong>{title}</strong><small>{description}</small></span><ArrowUpRight size={16} /></Link>)}</section>
    </div>
  </section>;
}
