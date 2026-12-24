import { useEffect, useMemo, useState } from "react";
import { CalendarDays, CreditCard, GraduationCap, Library, RefreshCw, Route, Users } from "lucide-react";
import { api } from "../../services/api";
import { PageLoading } from "../../components/PageLoading";

interface Child { id: number; name: string; admission_number: string; class: string; attendance: Record<string, number>; grades: { subject: string; assessment: string; score: string; max_score: string }[]; invoices: { number: string; balance: string; status: string; due_date: string | null }[]; library: { title: string; due_date: string; status: string }[]; transport: { route: string; pickup_stop: string } | null; calendar: { weekday: number; subject: string; start: string; end: string }[] }
interface Preferences { attendance: boolean; results: boolean; fees: boolean; calendar: boolean }
interface FamilyNotification { id: number; title: string; body: string; read: boolean; created_at: string }

export function ParentPortalPage() {
  const [children, setChildren] = useState<Child[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [familyNotifications, setFamilyNotifications] = useState<FamilyNotification[]>([]);
  const selected = useMemo(() => children.find((child) => child.id === selectedId) ?? children[0], [children, selectedId]);
  const load = async () => {
    setLoading(true); setError("");
    try {
      const [portal, prefs, notices] = await Promise.allSettled([api.get<{ children: Child[] }>("/family/portal/"), api.get<Preferences>("/family/preferences/"), api.get<{ results: FamilyNotification[] }>("/family/notifications/")]);
      if (portal.status === "rejected") throw portal.reason;
      const validIds = new Set(portal.value.data.children.map((child) => child.id));
      setChildren(portal.value.data.children); setSelectedId((current) => current && validIds.has(current) ? current : portal.value.data.children[0]?.id ?? null);
      if (prefs.status === "fulfilled") setPreferences(prefs.value.data);
      if (notices.status === "fulfilled") setFamilyNotifications(notices.value.data.results);
    }
    catch { setError("The family workspace could not be loaded."); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); const refresh = () => { if (document.visibilityState === "visible") void load(); }; document.addEventListener("visibilitychange", refresh); return () => document.removeEventListener("visibilitychange", refresh); }, []);
  const updatePreference = async (key: keyof Preferences, checked: boolean) => { if (!preferences) return; const next = { ...preferences, [key]: checked }; setPreferences(next); try { const { data } = await api.patch<Preferences>("/family/preferences/", { [key]: checked }); setPreferences(data); } catch { setPreferences(preferences); setError("Notification preference could not be saved."); } };
  return <section className="feature-page">
    <div className="page-intro"><span className="eyebrow">Family workspace</span><h2>Parent portal</h2><p>Review linked children one at a time. Access is limited by the active parent-student relationship.</p></div>
    {error && <div className="notice-card notice-error" role="alert">{error} <button className="text-button" onClick={() => void load()}><RefreshCw size={14} /> Retry</button></div>}
    {loading ? <PageLoading label="Loading linked children and family information" variant="cards" rows={4} /> : !children.length ? <div className="surface-card empty-state"><Users size={28} /><h3>No linked children yet</h3><p>Ask a school administrator to create the parent-student link.</p></div> : <>
      <div className="child-switcher" role="tablist" aria-label="Linked children">{children.map((child) => <button key={child.id} role="tab" aria-selected={selected?.id === child.id} className={selected?.id === child.id ? "child-tab active" : "child-tab"} onClick={() => setSelectedId(child.id)}><strong>{child.name}</strong><span>{child.class} · {child.admission_number}</span></button>)}</div>
      {selected && <div className="family-grid">
        <section className="surface-card family-card"><GraduationCap size={20} /><span className="section-kicker">Published results</span><h3>{selected.grades.length} released result{selected.grades.length === 1 ? "" : "s"}</h3>{selected.grades.slice(0, 5).map((grade) => <div className="compact-row" key={`${grade.subject}-${grade.assessment}`}><span>{grade.subject} · {grade.assessment}</span><strong>{grade.score}/{grade.max_score}</strong></div>)}{!selected.grades.length && <p className="quiet-state">No published results are available.</p>}</section>
        <section className="surface-card family-card"><Users size={20} /><span className="section-kicker">Attendance</span><h3>{selected.attendance.present + selected.attendance.late} attended days</h3><div className="compact-row"><span>Present</span><strong>{selected.attendance.present}</strong></div><div className="compact-row"><span>Late</span><strong>{selected.attendance.late}</strong></div><div className="compact-row"><span>Absent</span><strong>{selected.attendance.absent}</strong></div></section>
        <section className="surface-card family-card"><CreditCard size={20} /><span className="section-kicker">Fees</span><h3>{selected.invoices.length} invoice{selected.invoices.length === 1 ? "" : "s"}</h3>{selected.invoices.slice(0, 5).map((invoice) => <div className="compact-row" key={invoice.number}><span>{invoice.number} · {invoice.status}</span><strong>₦{Number(invoice.balance).toLocaleString("en-NG")}</strong></div>)}{!selected.invoices.length && <p className="quiet-state">No invoices are available.</p>}</section>
        <section className="surface-card family-card"><Library size={20} /><span className="section-kicker">Library</span><h3>{selected.library.length} recent loan{selected.library.length === 1 ? "" : "s"}</h3>{selected.library.slice(0, 4).map((loan) => <div className="compact-row" key={`${loan.title}-${loan.due_date}`}><span>{loan.title}</span><strong>{loan.status}</strong></div>)}{!selected.library.length && <p className="quiet-state">No library loans are recorded.</p>}</section>
        <section className="surface-card family-card"><Route size={20} /><span className="section-kicker">Transport</span><h3>{selected.transport?.route ?? "No active route"}</h3><p>{selected.transport ? `Pickup: ${selected.transport.pickup_stop || "Not specified"}` : "No active transport assignment is available."}</p></section>
        <section className="surface-card family-card"><CalendarDays size={20} /><span className="section-kicker">Calendar</span><h3>{selected.calendar.length} scheduled lessons</h3>{selected.calendar.slice(0, 5).map((lesson, index) => <div className="compact-row" key={`${lesson.weekday}-${lesson.start}-${index}`}><span>{lesson.subject}<small>Day {lesson.weekday} · {lesson.start.slice(0, 5)}-{lesson.end.slice(0, 5)}</small></span></div>)}{!selected.calendar.length && <p className="quiet-state">No calendar items are available.</p>}</section>
      </div>}
      {preferences && <section className="surface-card family-settings"><span className="section-kicker">Family notifications</span><h3>Choose what you hear about</h3><div className="preference-grid">{(["attendance", "results", "fees", "calendar"] as const).map((key) => <label key={key}><input type="checkbox" checked={preferences[key]} onChange={(event) => void updatePreference(key, event.target.checked)} /> {key[0].toUpperCase() + key.slice(1)}</label>)}</div></section>}
      <section className="surface-card family-settings"><span className="section-kicker">Targeted updates</span><h3>Family notifications</h3>{familyNotifications.length ? familyNotifications.slice(0, 8).map((item) => <div className="compact-row" key={item.id}><span>{item.title}<small>{item.body}</small></span><strong>{item.read ? "Read" : "New"}</strong></div>) : <p className="quiet-state">No family notifications yet.</p>}</section>
    </>}
  </section>;
}
