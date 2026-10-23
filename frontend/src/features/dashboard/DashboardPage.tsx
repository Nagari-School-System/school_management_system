import { useEffect, useState } from "react";
import { ArrowUpRight, Bell, CalendarDays, CreditCard, GraduationCap, Megaphone, ScanLine } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuthStore } from "../../store/auth";
import { roleLabels } from "../../config/roles";
import { api } from "../../services/api";
import type { Announcement, Role } from "../../types";

const actions: { to: string; title: string; description: string; icon: typeof CalendarDays; roles: Role[] }[] = [
  { to: "/attendance/scanner", title: "Record attendance", description: "Verify a student or staff ID at the gate.", icon: ScanLine, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER", "ACCOUNTANT", "HR"] },
  { to: "/academics", title: "Enter grades", description: "Open your assigned assessment rosters.", icon: GraduationCap, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER"] },
  { to: "/scheduling", title: "View schedule", description: "Check class timetables and exam seating.", icon: CalendarDays, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER", "STUDENT", "PARENT"] },
  { to: "/finance", title: "Review fees", description: "See invoices and outstanding balances.", icon: CreditCard, roles: ["SUPER_ADMIN", "PRINCIPAL", "ACCOUNTANT", "STUDENT", "PARENT"] },
  { to: "/announcements", title: "School updates", description: "Read messages for your school community.", icon: Megaphone, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER", "ACCOUNTANT", "HR", "STUDENT", "PARENT"] },
];

export function DashboardPage() {
  const user = useAuthStore((state) => state.user);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [announcementState, setAnnouncementState] = useState<"loading" | "ready" | "error">("loading");
  const today = new Intl.DateTimeFormat("en-NG", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
  const firstName = user?.displayName.trim().split(/\s+/)[0] || "there";

  useEffect(() => {
    api.get<{ results: Announcement[] }>("/announcements/")
      .then((response) => { setAnnouncements(response.data.results.slice(0, 3)); setAnnouncementState("ready"); })
      .catch(() => setAnnouncementState("error"));
  }, []);

  const visibleActions = actions.filter((action) => user && action.roles.includes(user.role));

  return <section className="dashboard-page">
    <div className="dashboard-hero">
      <div className="dashboard-hero-copy">
        <span className="eyebrow eyebrow-light">{today}</span>
        <h2>Good day, {firstName}.</h2>
        <p>Your Nagari workspace is ready. Pick up where you left off.</p>
        <span className="role-chip">{user ? roleLabels[user.role] : "School community"}</span>
      </div>
      <div className="hero-emblem" aria-hidden="true"><span>N</span><i /><i /><i /></div>
    </div>

    <div className="dashboard-section-heading">
      <div><span className="eyebrow">Your workspace</span><h2>Quick actions</h2></div>
      <span className="section-note">Shortcuts based on your role</span>
    </div>
    <div className="action-grid">
      {visibleActions.map(({ to, title, description, icon: Icon }) => <Link className="action-card" to={to} key={to}>
        <span className="action-icon"><Icon size={20} /></span>
        <span className="action-copy"><strong>{title}</strong><small>{description}</small></span>
        <ArrowUpRight className="action-arrow" size={17} />
      </Link>)}
    </div>

    <div className="dashboard-bottom-grid">
      <section className="surface-card announcement-preview">
        <div className="section-title-row"><div><span className="eyebrow">Stay in the loop</span><h3>Latest updates</h3></div><Link className="subtle-link" to="/announcements">All updates <ArrowUpRight size={15} /></Link></div>
        {announcementState === "loading" && <p className="quiet-state">Loading school updates…</p>}
        {announcementState === "error" && <p className="quiet-state">School updates are unavailable right now.</p>}
        {announcementState === "ready" && announcements.length === 0 && <p className="quiet-state">No new updates have been posted.</p>}
        {announcements.map((item) => <article className="announcement-row" key={item.id}><span className="announcement-dot"><Bell size={15} /></span><div><strong>{item.title}</strong><p>{item.body}</p></div></article>)}
      </section>
      <aside className="surface-card help-card">
        <span className="help-mark"><GraduationCap size={22} /></span>
        <span className="eyebrow">Nagari school portal</span>
        <h3>One place for the school day.</h3>
        <p>Schedules, learning updates, attendance and fees stay together in a clear, secure workspace.</p>
        <Link to="/announcements" className="subtle-link">See what’s new <ArrowUpRight size={15} /></Link>
      </aside>
    </div>
  </section>;
}
