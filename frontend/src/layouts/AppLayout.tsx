import { useEffect, useState } from "react";
import { Bell, BookOpen, CalendarDays, CreditCard, ExternalLink, LayoutDashboard, LogOut, Megaphone, Menu, ScanLine, ShieldCheck, Sparkles, Users, X } from "lucide-react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { roleLabels } from "../config/roles";
import { api } from "../services/api";
import { useAuthStore } from "../store/auth";
import type { Role } from "../types";

interface NotificationItem { id: number; title: string; body: string; created_at: string; read: boolean }
const links: { to: string; label: string; icon: typeof LayoutDashboard; roles: Role[] }[] = [
  { to: "/admissions", label: "Admissions", icon: BookOpen, roles: ["SUPER_ADMIN", "PRINCIPAL"] },
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER", "ACCOUNTANT", "HR", "STUDENT", "PARENT"] },
  { to: "/my-records", label: "My records", icon: BookOpen, roles: ["STUDENT"] },
  { to: "/practice", label: "Practice", icon: Sparkles, roles: ["STUDENT"] },
  { to: "/practice/question-bank", label: "Question bank", icon: Sparkles, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER"] },
  { to: "/attendance/scanner", label: "Attendance scanner", icon: ScanLine, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER"] },
  { to: "/attendance/review", label: "Attendance review", icon: ScanLine, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER"] },
  { to: "/academics", label: "Academics", icon: BookOpen, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER"] },
  { to: "/scheduling", label: "Schedule & exams", icon: CalendarDays, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER", "STUDENT", "PARENT"] },
  { to: "/finance", label: "Fees", icon: CreditCard, roles: ["SUPER_ADMIN", "PRINCIPAL", "ACCOUNTANT", "STUDENT", "PARENT"] },
  { to: "/announcements", label: "Announcements", icon: Megaphone, roles: ["SUPER_ADMIN", "PRINCIPAL", "TEACHER", "ACCOUNTANT", "HR", "STUDENT", "PARENT"] },
  { to: "/parent-portal", label: "Family portal", icon: Users, roles: ["PARENT"] },
  { to: "/operations", label: "Operations", icon: ShieldCheck, roles: ["SUPER_ADMIN", "PRINCIPAL", "HR"] },
];

export function AppLayout() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const visibleLinks = links.filter((item) => user && item.roles.includes(user.role));
  const unreadCount = notifications.filter((item) => !item.read).length;
  const activePage = visibleLinks.find((item) => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`));
  const pageTitle = activePage?.label ?? "Your workspace";
  const displayName = user?.displayName ?? "Nagari user";
  const adminUrl = `${(import.meta.env.VITE_API_URL ?? "/api").replace(/\/api\/?$/, "").replace(/\/$/, "")}/admin/`;

  useEffect(() => { setMobileNavOpen(false); }, [location.pathname]);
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
      <NavLink className="brand" to="/dashboard" aria-label="Nagari home"><span className="brand-copy"><strong>Nagari</strong><small>{user?.role === "STUDENT" ? "Student journal" : "School portal"}</small></span></NavLink>
      <div className="nav-section-label">Navigation</div>
      <nav className="sidebar-nav">{visibleLinks.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === "/dashboard"} className={({ isActive }) => isActive ? "nav-item active" : "nav-item"}><Icon size={18} /><span>{label}</span></NavLink>)}</nav>
      <div className="sidebar-bottom">{user?.role === "SUPER_ADMIN" && <a className="admin-console-link" href={adminUrl} target="_blank" rel="noreferrer">Admin console <ExternalLink size={15} /></a>}<div className="sidebar-footer"><span className="avatar">{displayName.trim().charAt(0).toUpperCase()}</span><span className="user-meta"><strong>{displayName}</strong><small>{user ? roleLabels[user.role] : ""}</small></span><button className="icon-button logout-button" aria-label="Log out" title="Log out" onClick={signOut}><LogOut size={17} /></button></div></div>
    </aside>

    <main className="main-content">
      <header className="topbar">
        <div className="topbar-title"><button type="button" className="mobile-menu-button icon-button" aria-label={mobileNavOpen ? "Close navigation" : "Open navigation"} aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen((open) => !open)}>{mobileNavOpen ? <X size={20} /> : <Menu size={20} />}</button><h1>{user?.role === "STUDENT" ? "Student portal" : pageTitle}</h1></div>
        <div className="topbar-actions"><span className="topbar-identity">{displayName}<span>{user ? roleLabels[user.role] : ""}</span></span><div className="notification-wrap"><button className="icon-button notification-button" aria-label={unreadCount ? `${unreadCount} unread notifications` : "Notifications"} aria-expanded={notificationsOpen} onClick={toggleNotifications}><Bell size={19} />{unreadCount > 0 && <span className="notification-count">{unreadCount > 9 ? "9+" : unreadCount}</span>}</button>{notificationsOpen && <div className="notification-panel" role="region" aria-label="Notifications"><div className="notification-heading"><strong>Notifications</strong><button type="button" className="panel-close" aria-label="Close notifications" onClick={() => setNotificationsOpen(false)}><X size={16} /></button></div>{notifications.length === 0 ? <p className="quiet-state">Youâ€™re all caught up.</p> : notifications.map((item) => <button key={item.id} type="button" className={item.read ? "notification-item read" : "notification-item"} onClick={() => markRead(item)}><b>{item.title}</b><span>{item.body}</span><small>{new Date(item.created_at).toLocaleString()}</small></button>)}</div>}</div></div>
      </header>
      <div className="page-content" id="page-content">
        {user?.mfaPending && <aside role="status" className="notice-card">
          Authenticator setup pending. Arrange a private setup with your school operator.
          After setup, sign in again with a fresh code. Never send anyone your setup key or recovery code.
        </aside>}
        <Outlet /></div>
    </main>
  </div>;
}
