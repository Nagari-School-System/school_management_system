import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, ArrowUpRight, BookOpenCheck, CalendarClock, CheckCircle2, ClipboardList, CreditCard, ExternalLink, Megaphone, RefreshCw, ShieldCheck } from "lucide-react";
import { api } from "../../services/api";
import { PageLoading } from "../../components/PageLoading";
import { useAuthStore } from "../../store/auth";
import type { Role } from "../../types";

interface Invoice { id: number; number: string; term: string; status: "OPEN" | "PARTIAL" | "PAID" | "VOID"; total: string; paid: string; balance: string; due_date: string | null; student?: string; class_name?: string }
interface AttendanceRow { id: number; student: string; status: string; date: string }
interface Assessment { id: number; title: string; subject: string; class_name: string; term: string; date: string | null }
interface Notice { id: number; title: string; body: string; published_at?: string }
interface DashData { invoices: Invoice[]; attendance: AttendanceRow[]; assessments: Assessment[]; notices: Notice[]; failures: Set<string> }

const money = (value: number) => `₦${value.toLocaleString("en-NG", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const dateLabel = (value: string) => new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", timeZone: "Africa/Lagos" }).format(new Date(value));
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export function RoleDashboard({ role }: { role: Extract<Role, "PRINCIPAL" | "SUPER_ADMIN" | "ACCOUNTANT"> }) {
  const name = useAuthStore((state) => state.user?.displayName.trim().split(/\s+/)[0] || "there");
  const [data, setData] = useState<DashData>({ invoices: [], attendance: [], assessments: [], notices: [], failures: new Set() });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const isFinance = role === "ACCOUNTANT";

  const load = async (refresh = false) => {
    if (refresh) setRefreshing(true); else setLoading(true);
    setError("");
    const tasks = await Promise.allSettled([
      api.get<{ results: Invoice[] }>("/finance/invoices/"),
      api.get<{ results: AttendanceRow[] }>(`/attendance/review/?date=${today()}`),
      role === "ACCOUNTANT" ? Promise.resolve({ data: { results: [] as Assessment[] } }) : api.get<{ results: Assessment[] }>("/academics/assessments/"),
      api.get<{ results: Notice[] }>("/announcements/"),
    ]);
    const failures = new Set<string>();
    const values: DashData = { invoices: [], attendance: [], assessments: [], notices: [], failures };
    const [invoiceResult, attendanceResult, assessmentResult, noticeResult] = tasks;
    if (invoiceResult.status === "fulfilled") values.invoices = invoiceResult.value.data.results; else failures.add("fees");
    if (attendanceResult.status === "fulfilled") values.attendance = attendanceResult.value.data.results; else failures.add("attendance");
    if (assessmentResult.status === "fulfilled") values.assessments = assessmentResult.value.data.results; else failures.add("academics");
    if (noticeResult.status === "fulfilled") values.notices = noticeResult.value.data.results.slice(0, 3); else failures.add("notices");
    setData(values);
    if (failures.size === tasks.length) setError("The overview could not load. Check your connection and retry.");
    setLoading(false); setRefreshing(false);
  };
  useEffect(() => { void load(); }, []);

  const totals = useMemo(() => {
    const active = data.invoices.filter((item) => item.status !== "VOID");
    return {
      outstanding: active.reduce((sum, item) => sum + Math.max(0, Number(item.balance) || 0), 0),
      collected: active.reduce((sum, item) => sum + (Number(item.paid) || 0), 0),
      due: active.filter((item) => Number(item.balance) > 0).length,
      paid: active.filter((item) => item.status === "PAID").length,
    };
  }, [data.invoices]);
  const present = data.attendance.filter((row) => row.status === "PRESENT" || row.status === "LATE").length;
  const attendanceRate = data.attendance.length ? Math.round(present / data.attendance.length * 100) : null;

  return <section className={`role-dashboard ${isFinance ? "role-dashboard-finance" : "role-dashboard-principal"}`}>
    <header className="role-dashboard-heading">
      <div><p className="role-dashboard-date">{new Intl.DateTimeFormat("en-NG", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" }).format(new Date())} · Africa/Lagos</p><h2>{isFinance ? `Good morning, ${name}` : `Welcome, ${name}`}</h2><p>{isFinance ? "A clear view of the school fee ledger and today’s records." : "School pulse, academic activity, and the work that needs your attention."}</p></div>
      <button className="button button-secondary" type="button" onClick={() => void load(true)} disabled={refreshing}><RefreshCw size={15} className={refreshing ? "spin" : ""} /> Refresh</button>
    </header>
    {error && <div className="notice-card notice-error" role="alert">{error} <button className="text-button" onClick={() => void load(true)}>Retry</button></div>}
    {loading && !refreshing ? <PageLoading label="Loading role dashboard information" variant="detail" rows={5} /> : <>
    {data.failures.size > 0 && !error && <div className="notice-card notice-warning" role="status">Some overview sections could not refresh. Available information is still shown.</div>}

    <div className="role-metric-grid">
      {isFinance ? <>
        <article className="role-metric role-metric-primary"><span className="role-metric-icon"><CreditCard size={19} /></span><span className="eyebrow">Outstanding balance</span><strong>{loading && data.invoices.length === 0 ? "Loading…" : money(totals.outstanding)}</strong><small>{totals.due} invoice{totals.due === 1 ? "" : "s"} with a balance</small></article>
        <article className="role-metric"><span className="role-metric-icon"><CheckCircle2 size={19} /></span><span className="eyebrow">Recorded payments</span><strong>{loading && data.invoices.length === 0 ? "Loading…" : money(totals.collected)}</strong><small>Payments recorded by the school</small></article>
        <article className="role-metric"><span className="role-metric-icon"><ReceiptIcon /></span><span className="eyebrow">Paid invoices</span><strong>{loading && data.invoices.length === 0 ? "—" : totals.paid}</strong><small>Settled invoice records</small></article>
        <article className="role-metric"><span className="role-metric-icon"><Activity size={19} /></span><span className="eyebrow">Today’s attendance</span><strong>{loading && data.attendance.length === 0 ? "—" : attendanceRate === null ? "—" : `${attendanceRate}%`}</strong><small>{present} of {data.attendance.length} records present or late</small></article>
      </> : <>
        <article className="role-metric role-metric-primary"><span className="role-metric-icon"><Activity size={19} /></span><span className="eyebrow">Student attendance</span><strong>{loading && data.attendance.length === 0 ? "—" : attendanceRate === null ? "—" : `${attendanceRate}%`}</strong><small>{present} / {data.attendance.length} records present today</small></article>
        <article className="role-metric"><span className="role-metric-icon"><BookOpenCheck size={19} /></span><span className="eyebrow">Assessment catalogue</span><strong>{loading && data.assessments.length === 0 ? "—" : data.assessments.length}</strong><small>Assessments available for review</small></article>
        <article className="role-metric"><span className="role-metric-icon"><CreditCard size={19} /></span><span className="eyebrow">Term fee collection</span><strong>{loading && data.invoices.length === 0 ? "—" : `${data.invoices.length ? Math.round(totals.collected / Math.max(1, totals.collected + totals.outstanding) * 100) : 0}%`}</strong><small>{money(totals.collected)} recorded in payments</small></article>
        <article className="role-metric"><span className="role-metric-icon"><ReceiptIcon /></span><span className="eyebrow">Outstanding invoices</span><strong>{loading && data.invoices.length === 0 ? "—" : totals.due}</strong><small>Invoice records awaiting settlement</small></article>
      </>}
    </div>

    <div className="role-dashboard-content">
      <section className="surface-card role-panel role-invoice-panel" id="invoices">
        <div className="role-panel-heading"><div><span className="section-kicker">{isFinance ? "Accounts / Ledger" : "School finance"}</span><h3>{isFinance ? "Student fee ledger" : "Fee overview"}</h3></div><Link to="/finance">Open invoices <ArrowUpRight size={15} /></Link></div>
        {loading && data.invoices.length === 0 ? <p className="quiet-state">Loading fee ledger…</p> : data.invoices.length ? <><div className="role-ledger-scroll"><table className="role-ledger"><thead><tr>{isFinance && <th>Student &amp; class</th>}<th>Invoice</th><th>Term</th><th>Paid</th><th>Balance</th><th>Status</th></tr></thead><tbody>{data.invoices.filter((item) => item.status !== "VOID").slice(0, 5).map((invoice) => <tr key={invoice.id}>{isFinance && <td><strong>{invoice.student ?? "Student record"}</strong><small>{invoice.class_name ?? "Class not assigned"}</small></td>}<td><strong>{invoice.number}</strong><small>Due {invoice.due_date ? dateLabel(invoice.due_date) : "No due date"}</small></td><td>{invoice.term}</td><td>{money(Number(invoice.paid) || 0)}</td><td>{money(Number(invoice.balance) || 0)}</td><td><span className={`status-badge status-${invoice.status.toLowerCase()}`}>{invoice.status === "PAID" ? "Paid" : invoice.status === "PARTIAL" ? "Partial" : "Open"}</span></td></tr>)}</tbody></table></div>{data.invoices.every((item) => item.status === "VOID") && <p className="quiet-state">No active invoices are available.</p>}</> : <p className="quiet-state">No invoices have been issued.</p>}
      </section>

      <aside className="role-dashboard-aside">
        <section className="surface-card role-panel role-shortcuts"><div className="role-panel-heading"><div><span className="section-kicker">Work areas</span><h3>Quick access</h3></div></div>
          {isFinance ? <><Link to="/finance"><CreditCard size={17} /><span><strong>Fees &amp; invoices</strong><small>Review ledger and balances</small></span><ArrowUpRight size={15} /></Link><Link to="/attendance/scanner"><Activity size={17} /><span><strong>Attendance scanner</strong><small>Record student arrivals</small></span><ArrowUpRight size={15} /></Link><Link to="/attendance/review"><ClipboardList size={17} /><span><strong>Attendance review</strong><small>Reconcile daily records</small></span><ArrowUpRight size={15} /></Link></> : <><Link to="/academics"><BookOpenCheck size={17} /><span><strong>Academics &amp; grades</strong><small>Assessments and publications</small></span><ArrowUpRight size={15} /></Link><Link to="/operations"><ShieldCheck size={17} /><span><strong>Operations</strong><small>People and school resources</small></span><ArrowUpRight size={15} /></Link><Link to="/scheduling"><CalendarClock size={17} /><span><strong>Schedule &amp; exams</strong><small>Timetable and exam plans</small></span><ArrowUpRight size={15} /></Link>{role === "SUPER_ADMIN" && <a href={`${(import.meta.env.VITE_API_URL ?? "/api").replace(/\/api\/?$/, "")}/admin/`} target="_blank" rel="noreferrer"><ExternalLink size={17} /><span><strong>Admin console</strong><small>System administration</small></span><ArrowUpRight size={15} /></a>}</>}
          <Link to="/announcements"><Megaphone size={17} /><span><strong>Announcements</strong><small>Published school notices</small></span><ArrowUpRight size={15} /></Link>
        </section>
        <section className="surface-card role-panel"><div className="role-panel-heading"><div><span className="section-kicker">School community</span><h3>Latest notices</h3></div><Link to="/announcements">All notices <ArrowUpRight size={15} /></Link></div>{loading && data.notices.length === 0 ? <p className="quiet-state">Loading notices…</p> : data.notices.length ? data.notices.map((notice) => <article className="role-notice" key={notice.id}><strong>{notice.title}</strong><p>{notice.body}</p>{notice.published_at && <time>{dateLabel(notice.published_at)}</time>}</article>) : <p className="quiet-state">No published notices yet.</p>}</section>
      </aside>
    </div>
    {!isFinance && <section className="surface-card role-panel role-assessment-list"><div className="role-panel-heading"><div><span className="section-kicker">Teaching &amp; learning</span><h3>Assessment overview</h3></div><Link to="/academics">Open academics <ArrowUpRight size={15} /></Link></div>{loading && data.assessments.length === 0 ? <p className="quiet-state">Loading assessments…</p> : data.assessments.length ? <div className="role-assessment-grid">{data.assessments.slice(0, 3).map((assessment) => <article key={assessment.id}><span className="section-kicker">{assessment.class_name}</span><strong>{assessment.subject}</strong><span>{assessment.title}</span><small>{assessment.term}{assessment.date ? ` · ${dateLabel(assessment.date)}` : ""}</small></article>)}</div> : <p className="quiet-state">No assessments are available for this account.</p>}</section>}
    <p className="role-dashboard-footnote">Payment figures reflect records entered by the school; this portal does not process online payments.</p>
    </>}
  </section>;
}

function ReceiptIcon() { return <CreditCard size={19} />; }
