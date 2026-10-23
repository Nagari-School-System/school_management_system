import { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { Bell, BookOpen, CalendarDays, CreditCard, LayoutDashboard, LogOut, ScanLine, Users } from "lucide-react";
import { roleLabels } from "../config/roles";
import { api } from "../services/api";
import { useAuthStore } from "../store/auth";

interface NotificationItem {
  id: number;
  title: string;
  body: string;
  created_at: string;
  read: boolean;
}

const links = [
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/attendance/scanner", label: "Attendance scanner", icon: ScanLine },
  { to: "/academics", label: "Academics", icon: BookOpen },
  { to: "/scheduling", label: "Scheduling", icon: CalendarDays },
  { to: "/finance", label: "Finance", icon: CreditCard },
  { to: "/users", label: "People", icon: Users },
  { to: "/announcements", label: "Announcements", icon: Bell },
];

export function AppLayout() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const unreadCount = notifications.filter((item) => !item.read).length;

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
    } catch {
      setNotifications([]);
    }
  };

  const markRead = async (notification: NotificationItem) => {
    if (notification.read) return;
    try {
      await api.post(`/notifications/${notification.id}/read/`);
      setNotifications((items) => items.map((item) => item.id === notification.id ? { ...item, read: true } : item));
    } catch {
      // Keep the item unread so the administrator can retry.
    }
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark">N</span><div><strong>Nagari</strong><small>School management</small></div></div>
        <nav>{links.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} className={({ isActive }) => isActive ? "nav-item active" : "nav-item"}><Icon size={18} />{label}</NavLink>)}</nav>
        <div className="sidebar-footer"><div className="avatar">{user?.displayName.slice(0, 1) ?? "U"}</div><div className="user-meta"><strong>{user?.displayName}</strong><small>{user ? roleLabels[user.role] : ""}</small></div><button className="icon-button" aria-label="Log out" onClick={() => { logout(); navigate("/login"); }}><LogOut size={17} /></button></div>
      </aside>
      <main className="main-content"><header className="topbar"><div><span className="eyebrow">Nagari School Management</span><h1>Welcome, {user?.displayName.split(" ")[0] ?? "there"}</h1></div><div className="topbar-actions"><span className="status-dot">All systems operational</span><div className="notification-wrap"><button className="icon-button notification-button" aria-label="Notifications" aria-expanded={notificationsOpen} onClick={toggleNotifications}><Bell size={19} />{unreadCount > 0 && <span className="notification-count">{unreadCount}</span>}</button>{notificationsOpen && <div className="notification-panel"><strong>Notifications</strong>{notifications.length === 0 ? <p className="muted">You are all caught up.</p> : notifications.map((item) => <button key={item.id} type="button" className={item.read ? "notification-item read" : "notification-item"} onClick={() => markRead(item)}><b>{item.title}</b><span>{item.body}</span><small>{new Date(item.created_at).toLocaleString()}</small></button>)}</div>}</div></div></header><div className="page-content"><Outlet /></div></main>
    </div>
  );
}
