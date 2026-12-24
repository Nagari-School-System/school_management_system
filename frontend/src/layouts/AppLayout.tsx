import { useEffect, useState } from "react";
import { Bell, BookOpen, CalendarDays, Check, ChevronRight, CreditCard, ExternalLink, GraduationCap, LayoutDashboard, LogOut, Megaphone, Menu, ScanLine, ShieldCheck, Sparkles, Users, X } from "lucide-react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { roleLabels } from "../config/roles";
import { api } from "../services/api";
import { tutorialStorageKey, useAuthStore } from "../store/auth";
import type { Role } from "../types";
import { ThemeToggle } from "../components/ThemeToggle";

interface NotificationItem { id: number; title: string; body: string; created_at: string; read: boolean }
const pageEffects: Record<string, string> = {
  "/dashboard": "effect-dashboard", "/my-records": "effect-records", "/attendance/scanner": "effect-scanner",
  "/attendance/review": "effect-review", "/academics": "effect-academics", "/scheduling": "effect-schedule",
  "/finance": "effect-finance", "/announcements": "effect-announcements", "/parent-portal": "effect-family",
  "/practice": "effect-practice", "/practice/question-bank": "effect-question-bank", "/operations": "effect-operations",
};
const links: { to: string; label: string; icon: typeof LayoutDashboard; roles: Role[] }[] = [
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER", "ACCOUNTANT", "HR", "STUDENT", "PARENT"] },
  { to: "/my-records", label: "My records", icon: BookOpen, roles: ["STUDENT"] },
  { to: "/practice", label: "Practice", icon: Sparkles, roles: ["STUDENT"] },
  { to: "/practice/question-bank", label: "Question bank", icon: Sparkles, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER"] },
  { to: "/attendance/scanner", label: "Attendance scanner", icon: ScanLine, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER", "ACCOUNTANT", "HR"] },
  { to: "/attendance/review", label: "Attendance review", icon: ScanLine, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER", "ACCOUNTANT", "HR"] },
  { to: "/academics", label: "Academics", icon: BookOpen, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER"] },
  { to: "/scheduling", label: "Schedule & exams", icon: CalendarDays, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER", "STUDENT", "PARENT"] },
  { to: "/finance", label: "Fees", icon: CreditCard, roles: ["SUPER_ADMIN", "PRINCIPAL", "ACCOUNTANT", "STUDENT", "PARENT"] },
  { to: "/announcements", label: "Announcements", icon: Megaphone, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER", "ACCOUNTANT", "HR", "STUDENT", "PARENT"] },
  { to: "/parent-portal", label: "Family portal", icon: Users, roles: ["PARENT"] },
  { to: "/operations", label: "Operations", icon: ShieldCheck, roles: ["SUPER_ADMIN", "PRINCIPAL", "HR"] },
];
const studentMobileLinks = links.filter((item) => ["/dashboard", "/my-records", "/practice", "/scheduling"].includes(item.to));

export function AppLayout() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [tutorialStep, setTutorialStep] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [firstEntry, setFirstEntry] = useState(false);
  const visibleLinks = links.filter((item) => user && item.roles.includes(user.role));
  const unreadCount = notifications.filter((item) => !item.read).length;
  const activePage = visibleLinks.find((item) => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`));
  const pageTitle = activePage?.label ?? "Your workspace";
  const displayName = user?.displayName ?? "Nagari user";
  const adminUrl = `${(import.meta.env.VITE_API_URL ?? "/api").replace(/\/api\/?$/, "").replace(/\/$/, "")}/admin/`;

  useEffect(() => {
    setMobileNavOpen(false);
    const state = location.state as { firstSignIn?: boolean; accessDenied?: boolean } | null;
    if (state?.accessDenied) {
      setNotice("That area is not available for your account. Your role permissions have not changed.");
      window.history.replaceState({}, document.title);
    }
    if (state?.firstSignIn && user) {
      setFirstEntry(true);
      window.setTimeout(() => setFirstEntry(false), 1050);
      const key = tutorialStorageKey(user);
      if (localStorage.getItem(key) !== "true") setTutorialStep(0);
      window.history.replaceState({}, document.title);
    }
  }, [location.pathname, location.state, user]);
  useEffect(() => {
    if (tutorialStep === null || !user) return;
    const dialog = document.getElementById("role-tutorial-dialog");
    dialog?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        localStorage.setItem(tutorialStorageKey(user), "true");
        setTutorialStep(null);
        return;
      }
      if (event.key !== "Tab" || !dialog) return;
      const items = [...dialog.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')];
      if (!items.length) { event.preventDefault(); dialog.focus(); return; }
      const first = items[0]; const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [tutorialStep, user]);
  useEffect(() => {
    api.get<{ results: NotificationItem[] }>("/notifications/")
      .then((response) => setNotifications(response.data.results))
      .catch(() => setNotifications([]));
  }, []);

  const toggleNotifications = async () => {
    const opening = !notificationsOpen;
    setNotificationsOpen(opening);
    if (!opening) return;
    try {
      const response = await api.get<{ results: NotificationItem[] }>("/notifications/");
      setNotifications(response.data.results);
    } catch { setNotifications([]); }
  };

  const markRead = async (item: NotificationItem) => {
    if (item.read) return;
    try {
      await api.post(`/notifications/${item.id}/read/`);
      setNotifications((current) => current.map((notice) => notice.id === item.id ? { ...notice, read: true } : notice));
    } catch { /* Leave it unread so it can be retried. */ }
  };

  const signOut = () => { logout(); navigate("/login", { replace: true }); };

  return <div className={user?.role === "STUDENT" ? "app-shell journal-shell" : "app-shell"}>
    <a className="skip-link" href="#page-content">Skip to content</a>
    {mobileNavOpen && <button className="nav-backdrop" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
    <aside className={mobileNavOpen ? "sidebar sidebar-open" : "sidebar"} aria-label="Main navigation">
      <NavLink className="brand" to="/dashboard" aria-label="Nagari home"><span className="brand-mark" aria-hidden="true">N</span><span className="brand-copy"><strong>Nagari</strong><small>{user?.role === "STUDENT" ? "Student journal" : "School portal"}</small></span></NavLink>
      <div className="nav-section-label">Navigation</div>
      <button type="button" className="tutorial-revisit" onClick={() => setTutorialStep(0)}><GraduationCap size={17} /><span>Role guide</span><span className="tutorial-revisit-hint">3 steps</span></button>
      <nav className="sidebar-nav">{visibleLinks.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === "/dashboard"} className={({ isActive }) => isActive ? "nav-item active" : "nav-item"}><Icon size={18} /><span>{label}</span></NavLink>)}</nav>
      <div className="sidebar-bottom">{user?.role === "SUPER_ADMIN" && <a className="admin-console-link" href={adminUrl} target="_blank" rel="noreferrer">Admin console <ExternalLink size={15} /></a>}<div className="sidebar-footer"><span className="avatar">{displayName.trim().charAt(0).toUpperCase()}</span><span className="user-meta"><strong>{displayName}</strong><small>{user ? roleLabels[user.role] : ""}</small></span><button className="icon-button logout-button" aria-label="Log out" title="Log out" onClick={signOut}><LogOut size={17} /></button></div></div>
    </aside>

    <main className="main-content">
      <header className="topbar">
        <div className="topbar-title"><button type="button" className="mobile-menu-button icon-button" aria-label={mobileNavOpen ? "Close navigation" : "Open navigation"} aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen((open) => !open)}>{mobileNavOpen ? <X size={20} /> : <Menu size={20} />}</button><h1>{user?.role === "STUDENT" ? "Student portal" : pageTitle}</h1></div>
        <div className="topbar-actions"><span className="topbar-identity">{displayName}<span>{user ? roleLabels[user.role] : ""}</span></span><ThemeToggle /><div className="notification-wrap"><button className="icon-button notification-button" aria-label={unreadCount ? `${unreadCount} unread notifications` : "Notifications"} aria-expanded={notificationsOpen} onClick={toggleNotifications}><Bell size={19} />{unreadCount > 0 && <span className="notification-count">{unreadCount > 9 ? "9+" : unreadCount}</span>}</button>{notificationsOpen && <div className="notification-panel" role="region" aria-label="Notifications"><div className="notification-heading"><strong>Notifications</strong><button type="button" className="panel-close" aria-label="Close notifications" onClick={() => setNotificationsOpen(false)}><X size={16} /></button></div>{notifications.length === 0 ? <p className="quiet-state">Youâ€™re all caught up.</p> : notifications.map((item) => <button key={item.id} type="button" className={item.read ? "notification-item read" : "notification-item"} onClick={() => markRead(item)}><b>{item.title}</b><span>{item.body}</span><small>{new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" }).format(new Date(item.created_at))}</small></button>)}</div>}</div></div>
      </header>
      <div className="page-content" id="page-content">
        {notice && <div className="notice-card notice-error permission-notice" role="status"><ShieldCheck size={17} />{notice}<button className="panel-close" aria-label="Dismiss permission notice" onClick={() => setNotice("")}><X size={16} /></button></div>}
        <div key={location.pathname} className={firstEntry ? "route-transition first-signin-shatter" : `route-transition ${pageEffects[location.pathname] ?? "effect-dashboard"}`}><Outlet /></div>
      </div>
    </main>
    {user?.role === "STUDENT" && <nav className="student-mobile-nav" aria-label="Student shortcuts">{studentMobileLinks.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === "/dashboard"} className={({ isActive }) => isActive ? "student-mobile-link active" : "student-mobile-link"}><Icon size={18} /><span>{to === "/dashboard" ? "Overview" : to === "/scheduling" ? "Schedule" : label}</span></NavLink>)}</nav>}
    {tutorialStep !== null && user && <div className="tutorial-backdrop" role="presentation"><section id="role-tutorial-dialog" className="tutorial-dialog" role="dialog" aria-modal="true" aria-labelledby="tutorial-title" aria-describedby="tutorial-description" tabIndex={-1}><div className="tutorial-topline"><span><GraduationCap size={17} /> Your {roleLabels[user.role].toLowerCase()} walkthrough</span><button type="button" className="panel-close" aria-label="Close tutorial" onClick={() => { localStorage.setItem(tutorialStorageKey(user), "true"); setTutorialStep(null); }}><X size={18} /></button></div><div className="tutorial-progress" aria-label={`Step ${tutorialStep + 1} of 3`}><span style={{ width: `${((tutorialStep + 1) / 3) * 100}%` }} /></div><span className="eyebrow">STEP {tutorialStep + 1} OF 3</span><h2 id="tutorial-title">{tutorialCopy[user.role][tutorialStep].title}</h2><p id="tutorial-description">{tutorialCopy[user.role][tutorialStep].body}</p><div className="tutorial-next"><span>{tutorialStep + 1} / 3</span><button className="button button-primary" type="button" onClick={() => { if (tutorialStep === 2) { localStorage.setItem(tutorialStorageKey(user), "true"); setTutorialStep(null); } else setTutorialStep((step) => (step ?? 0) + 1); }}>{tutorialStep === 2 ? <><Check size={16} /> Finish</> : <>Next <ChevronRight size={16} /></>}</button></div></section></div>}
  </div>;
}

const tutorialCopy: Record<Role, { title: string; body: string }[]> = {
  STUDENT: [
    { title: "Start with today", body: "Overview brings together today’s lessons, your next exam, fee balance, attendance and the latest school notices." },
    { title: "Your records and practice", body: "My records shows your attendance, published results, library loans and transport details. Practice keeps answer keys hidden until you submit." },
    { title: "Plan the week", body: "Schedule & exams shows your weekly lessons and published exam details. Fees lists your invoices, and Announcements has school updates." },
  ],
  PARENT: [
    { title: "Choose a linked child", body: "Family portal lists children currently linked to your account. Select one child to view their school information." },
    { title: "Review their school day", body: "For the selected child, check attendance, published results, invoices, library loans, transport and calendar items. Only linked children appear here." },
    { title: "Stay current", body: "Use Announcements and Schedule & exams for school updates and timetable details. If a child link is revoked, their access is removed." },
  ],
  TEACHER: [
    { title: "Take and review attendance", body: "Use Attendance scanner for arrivals and Attendance review to reconcile records and add absence notes. Offline scans stay pending until synced." },
    { title: "Enter grades and lesson notes", body: "Academics lists assessments for your assigned classes and subjects. Check score limits; drafts remain staff-only until approved and published." },
    { title: "Prepare learning material", body: "Question bank is limited to your assigned subjects. Admin approval requires confirmed rights and licensed questions. Schedule and Announcements keep you up to date." },
  ],
  PRINCIPAL: [
    { title: "Review school activity", body: "Overview brings together notices and shortcuts. Attendance and Fees help you review school-wide activity and balances." },
    { title: "Review and publish academics", body: "Academics supports assessment oversight, lesson-note approval and report-card publication. Students and families see results after publication." },
    { title: "Coordinate the school", body: "Use Schedule & exams for timetable work, Operations for staff and resources, Question bank for approved practice, and Announcements for notices." },
  ],
  SUPER_ADMIN: [
    { title: "Start from the overview", body: "The dashboard provides role-specific shortcuts. The Django admin console remains available for system administration." },
    { title: "Review portal workflows", body: "Attendance, Academics, Fees, Schedule & exams and family views support day-to-day school work while server permissions still control access." },
    { title: "Manage learning and operations", body: "Question bank approval requires confirmed rights and licensed questions. Operations keeps sensitive details in protected views; Admin console opens Django admin." },
  ],
  ACCOUNTANT: [
    { title: "Review fee records", body: "Fees & invoices shows balances, payments recorded by the school and invoice status. It does not collect an online payment." },
    { title: "Support attendance", body: "Use Attendance scanner to record arrivals and Attendance review to filter records or add notes where authorized." },
    { title: "Follow school updates", body: "Overview provides shortcuts to your work. Announcements shows notices available to your account." },
  ],
  HR: [
    { title: "Record arrivals", body: "Use Attendance scanner to verify arrival tokens. Offline scans are queued until the server confirms synchronization." },
    { title: "Reconcile records", body: "Attendance review lets authorized staff filter records and save corrections with notes." },
    { title: "Review operations", body: "Operations covers leave, performance, inventory, library and transport activity. Sensitive medical and disciplinary details stay in protected views." },
  ],
};
