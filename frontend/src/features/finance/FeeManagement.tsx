import { useState, type FormEvent } from "react";
import { useAuthStore } from "../../store/auth";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowUpRight, CheckCircle2, CreditCard, Loader2, ReceiptText } from "lucide-react";
import { api } from "../../services/api";

interface Invoice { id: number; number: string; term: string; status: "OPEN" | "PARTIAL" | "PAID" | "VOID"; total: string; paid: string; balance: string; due_date: string | null;
  arrears: string; receipts: { number: string; reversed: boolean; amount: string }[];
  instalments: { due: string; amount: string }[]; adjustments: { kind: string; amount: string }[];
}

async function fetchInvoices() {
  const { data } = await api.get<{ results: Invoice[] }>("/finance/invoices/");
  return data.results;
}

const statusLabels: Record<Invoice["status"], string> = { OPEN: "Due", PARTIAL: "Partially paid", PAID: "Paid", VOID: "Cancelled" };
const formatCurrency = (value: string | number) => `₦${Number(value).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function Ledger({ invoice, refresh }: { invoice: Invoice; refresh: () => void }) {
  const role = useAuthStore(state => state.user?.role);
  const [kind, choose] = useState("payment");
  const [busy, setBusy] = useState(false);
  const [message, report] = useState("");
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const values = new FormData(form);
    const body = Object.fromEntries(values);
    const instalments = kind === "plan" ? String(values.get("schedule")).trim().split("\n").map(line => {
      const [due, amount] = line.trim().split(/\s+/);
      return { due, amount };
    }) : undefined;
    setBusy(true);
    try {
      const result = await api.post("/finance/invoices/" + invoice.id + "/", { ...body, kind, instalments });
      report(result.data.receipt || "Ledger updated.");
      form.reset();
      refresh();
    } catch (error) {
      report((error as { response?: { data?: { error?: string } } }).response?.data?.error || "Check the ledger before retrying.");
    } finally { setBusy(false); }
  };
  return <details><summary>Schedule and receipts · overdue {formatCurrency(invoice.arrears)}</summary>
    {invoice.instalments.map(i => <p key={i.due}>{i.due} · {formatCurrency(i.amount)}</p>)}
    {invoice.adjustments.map((a, i) => <p key={i}>{a.kind} · {formatCurrency(a.amount)}</p>)}
    {invoice.receipts.map(r => <p key={r.number}>{r.number} · {formatCurrency(r.amount)} {r.reversed && "(reversed)"}</p>)}
    {role && ["PRINCIPAL","SUPER_ADMIN","ACCOUNTANT"].includes(role) && invoice.status !== "VOID" &&
    <form onSubmit={submit}>
      <label>Action<select className="text-input" value={kind} onChange={e => choose(e.target.value)}>
        <option value="payment">Record payment</option><option value="plan">Set instalments</option>
        <option value="sibling">Sibling discount</option><option value="reverse">Reverse receipt</option>
        {role !== "ACCOUNTANT" && <option value="scholarship">Approve scholarship</option>}
      </select></label>
      {kind === "plan" ? <label>One date and amount per line<textarea required name="schedule" placeholder="2027-01-31 5000.00" /></label> :
        kind === "reverse" ? <label>Receipt number<input required name="receipt" /></label> :
        <label>Amount<input required type="number" name="amount" min="0.01" step="0.01" /></label>}
      {kind === "payment" ? <><label>Reference<input required name="reference" /></label>
        <select aria-label="Method" name="method"><option>CASH</option><option>BANK</option><option>CARD</option></select></> :
        kind !== "plan" && <label>Reason<input required name="reason" /></label>}
      <button className="button" disabled={busy}>Save entry</button><p role="status">{message}</p>
    </form>}
  </details>;
}

export function FeeManagement() {
  const { data = [], isLoading, isError, refetch } = useQuery({ queryKey: ["finance", "invoices"], queryFn: fetchInvoices });
  const balanceTotal = data.reduce((total, invoice) => total + Math.max(0, Number(invoice.balance) || 0), 0);
  const issuedTotal = data.reduce((total, invoice) => total + (invoice.status === "VOID" ? 0 : Number(invoice.total) || 0), 0);
  const paidTotal = data.reduce((total, invoice) => total + (invoice.status === "VOID" ? 0 : Number(invoice.paid) || 0), 0);
  const settledPercent = issuedTotal > 0 ? Math.min(100, Math.round((paidTotal / issuedTotal) * 100)) : 0;

  return <section className="feature-page">
    <div className="page-intro page-intro-row"><div><span className="eyebrow">Accounts / Overview</span><h2>Fees &amp; invoices</h2><p>A clear view of what has been issued, paid, and remains due.</p></div><button type="button" className="button button-secondary" onClick={() => refetch()} disabled={isLoading}><ReceiptText size={16} /> Refresh</button></div>
    <div className="finance-overview">
      <div className="finance-summary surface-card"><div><span className="eyebrow">Outstanding balance</span><strong>{formatCurrency(balanceTotal)}</strong><p>{data.filter((invoice) => Number(invoice.balance) > 0 && invoice.status !== "VOID").length} invoice(s) with a balance</p></div><span className="finance-summary-icon"><CreditCard size={23} /></span></div>
      <div className="finance-progress surface-card"><div className="finance-progress-heading"><span className="eyebrow">Payment picture</span><ArrowUpRight size={18} /></div><strong>{data.length ? `${settledPercent}%` : "—"} <small>{data.length ? "recorded as paid" : "No invoices yet"}</small></strong>{data.length > 0 && <div className="finance-progress-track" role="progressbar" aria-label="Portion of invoice totals paid" aria-valuemin={0} aria-valuemax={100} aria-valuenow={settledPercent}><span style={{ width: `${settledPercent}%` }} /></div>}<p>{data.length ? `${formatCurrency(paidTotal)} paid of ${formatCurrency(issuedTotal)} issued` : "Progress will appear when an invoice is issued."}</p></div>
    </div>
    <div className="invoice-section-heading"><div><span className="eyebrow">Your records</span><h3>Invoices</h3></div><span>{data.length} total</span></div>
    {isLoading && <div className="surface-card loading-state"><Loader2 size={18} className="spin" /> Loading invoices…</div>}
    {isError && !isLoading && <div className="notice-card notice-error" role="alert"><AlertCircle size={17} /> Invoices couldn’t be loaded. Check your connection and try again.</div>}
    {!isLoading && !isError && data.length === 0 && <div className="empty-panel"><ReceiptText size={26} /><h3>No invoices yet</h3><p>When an invoice is issued, it will appear here.</p></div>}
    {!isLoading && data.length > 0 && <div className="invoice-list">{data.map((invoice) => <article className="surface-card invoice-card" key={invoice.id}>
      <div className="invoice-main"><span className="invoice-icon"><ReceiptText size={19} /></span><div><div className="invoice-heading"><h3>{invoice.number}</h3><span className={`status-badge status-${invoice.status.toLowerCase()}`}>{statusLabels[invoice.status]}</span></div><p>{invoice.term} <span>·</span> Due {invoice.due_date ?? "No due date"}</p><div className="invoice-values"><div><small>Invoice total</small><strong>{formatCurrency(invoice.total)}</strong></div><div><small>Paid</small><strong>{formatCurrency(invoice.paid)}</strong></div><div><small>Remaining</small><strong>{formatCurrency(invoice.balance)}</strong></div></div></div></div>
      <Ledger invoice={invoice} refresh={refetch} />
      {invoice.status === "PAID" && <span className="paid-confirmation"><CheckCircle2 size={16} /> Settled</span>}
    </article>)}</div>}
  </section>;
}

export default FeeManagement;
