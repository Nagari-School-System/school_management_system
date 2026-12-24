import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowUpRight, CheckCircle2, CreditCard, Loader2, ReceiptText } from "lucide-react";
import { api } from "../../services/api";
import { useAuthStore } from "../../store/auth";
import { PageLoading } from "../../components/PageLoading";

interface Invoice { id: number; number: string; term: string; status: "OPEN" | "PARTIAL" | "PAID" | "VOID"; total: string; paid: string; balance: string; due_date: string | null; student?: string; class_name?: string }

async function fetchInvoices() {
  const { data } = await api.get<{ results: Invoice[] }>("/finance/invoices/");
  return data.results;
}

const statusLabels: Record<Invoice["status"], string> = { OPEN: "Due", PARTIAL: "Partially paid", PAID: "Paid", VOID: "Cancelled" };
const formatCurrency = (value: string | number) => `₦${Number(value).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function FeeManagement() {
  const role = useAuthStore((state) => state.user?.role);
  const [filter, setFilter] = useState<"ALL" | "DUE" | "PARTIAL" | "PAID">("ALL");
  const [search, setSearch] = useState("");
  const { data = [], isLoading, isError, refetch } = useQuery({ queryKey: ["finance", "invoices"], queryFn: fetchInvoices });
  const balanceTotal = data.reduce((total, invoice) => total + Math.max(0, Number(invoice.balance) || 0), 0);
  const issuedTotal = data.reduce((total, invoice) => total + (invoice.status === "VOID" ? 0 : Number(invoice.total) || 0), 0);
  const paidTotal = data.reduce((total, invoice) => total + (invoice.status === "VOID" ? 0 : Number(invoice.paid) || 0), 0);
  const settledPercent = issuedTotal > 0 ? Math.min(100, Math.round((paidTotal / issuedTotal) * 100)) : 0;
  const isStaffLedger = role === "SUPER_ADMIN" || role === "PRINCIPAL" || role === "ACCOUNTANT";
  const visibleInvoices = useMemo(() => data.filter((invoice) => {
    const matchesFilter = filter === "ALL" || (filter === "DUE" && invoice.status === "OPEN") || invoice.status === filter;
    const needle = search.trim().toLowerCase();
    const matchesSearch = !needle || [invoice.number, invoice.term, invoice.student ?? "", invoice.class_name ?? ""].some((value) => value.toLowerCase().includes(needle));
    return matchesFilter && matchesSearch;
  }), [data, filter, search]);

  return <section className="feature-page">
    <div className="page-intro page-intro-row"><div><span className="eyebrow">Accounts / Overview</span><h2>Fees &amp; invoices</h2><p>A clear view of what has been issued, paid, and remains due.</p></div><button type="button" className="button button-secondary" onClick={() => refetch()} disabled={isLoading}><ReceiptText size={16} /> Refresh</button></div>
    <div className="finance-overview">
      <div className="finance-summary surface-card"><div><span className="eyebrow">Outstanding balance</span><strong>{formatCurrency(balanceTotal)}</strong><p>{data.filter((invoice) => Number(invoice.balance) > 0 && invoice.status !== "VOID").length} invoice(s) with a balance</p></div><span className="finance-summary-icon"><CreditCard size={23} /></span></div>
      <div className="finance-progress surface-card"><div className="finance-progress-heading"><span className="eyebrow">Payment picture</span><ArrowUpRight size={18} /></div><strong>{data.length ? `${settledPercent}%` : "—"} <small>{data.length ? "recorded as paid" : "No invoices yet"}</small></strong>{data.length > 0 && <div className="finance-progress-track" role="progressbar" aria-label="Portion of invoice totals paid" aria-valuemin={0} aria-valuemax={100} aria-valuenow={settledPercent}><span style={{ width: `${settledPercent}%` }} /></div>}<p>{data.length ? `${formatCurrency(paidTotal)} paid of ${formatCurrency(issuedTotal)} issued` : "Progress will appear when an invoice is issued."}</p></div>
    </div>
    <div className="invoice-section-heading"><div><span className="eyebrow">{isStaffLedger ? "School ledger" : "Your records"}</span><h3>{isStaffLedger ? "Student invoices" : "Invoices"}</h3></div><span>{visibleInvoices.length} shown · {data.length} total</span></div>
    <div className="invoice-filters" role="group" aria-label="Filter invoices">
      {(["ALL", "DUE", "PARTIAL", "PAID"] as const).map((item) => <button type="button" key={item} aria-pressed={filter === item} className={filter === item ? "invoice-filter active" : "invoice-filter"} onClick={() => setFilter(item)}>{item === "ALL" ? "All" : item === "DUE" ? "Open" : item === "PARTIAL" ? "Partial" : "Paid"}<span>{item === "ALL" ? data.length : data.filter((invoice) => item === "DUE" ? invoice.status === "OPEN" : invoice.status === item).length}</span></button>)}
      {isStaffLedger && <label className="invoice-search"><span className="sr-only">Search invoices by student, class, term or invoice number</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search student, class or invoice" /></label>}
    </div>
    {isLoading && <PageLoading label="Loading invoices and payment history" variant={isStaffLedger ? "table" : "cards"} rows={isStaffLedger ? 6 : 3} />}
    {isError && !isLoading && <div className="notice-card notice-error" role="alert"><AlertCircle size={17} /> Invoices couldn’t be loaded. Check your connection and try again.</div>}
    {!isLoading && !isError && data.length === 0 && <div className="empty-panel"><ReceiptText size={26} /><h3>No invoices yet</h3><p>When an invoice is issued, it will appear here.</p></div>}
    {!isLoading && data.length > 0 && visibleInvoices.length === 0 && <div className="empty-panel"><ReceiptText size={24} /><h3>No invoices match</h3><p>Try another status or search term.</p></div>}
    {!isLoading && visibleInvoices.length > 0 && isStaffLedger && <div className="surface-card invoice-table-wrap"><table className="invoice-table"><thead><tr><th>Student &amp; class</th><th>Invoice / term</th><th>Total</th><th>Paid</th><th>Balance</th><th>Status</th></tr></thead><tbody>{visibleInvoices.map((invoice) => <tr key={invoice.id}><td><strong>{invoice.student ?? "Student record"}</strong><small>{invoice.class_name ?? "Class not assigned"}</small></td><td><strong>{invoice.number}</strong><small>{invoice.term} · Due {invoice.due_date ?? "Not set"}</small></td><td>{formatCurrency(invoice.total)}</td><td>{formatCurrency(invoice.paid)}</td><td>{formatCurrency(invoice.balance)}</td><td><span className={`status-badge status-${invoice.status.toLowerCase()}`}>{statusLabels[invoice.status]}</span></td></tr>)}</tbody></table></div>}
    {!isLoading && visibleInvoices.length > 0 && !isStaffLedger && <div className="invoice-list">{visibleInvoices.map((invoice) => <article className="surface-card invoice-card" key={invoice.id}>
      <div className="invoice-main"><span className="invoice-icon"><ReceiptText size={19} /></span><div><div className="invoice-heading"><h3>{invoice.number}</h3><span className={`status-badge status-${invoice.status.toLowerCase()}`}>{statusLabels[invoice.status]}</span></div><p>{invoice.term} <span>·</span> Due {invoice.due_date ?? "No due date"}</p><div className="invoice-values"><div><small>Invoice total</small><strong>{formatCurrency(invoice.total)}</strong></div><div><small>Paid</small><strong>{formatCurrency(invoice.paid)}</strong></div><div><small>Remaining</small><strong>{formatCurrency(invoice.balance)}</strong></div></div></div></div>
      {invoice.status === "PAID" && <span className="paid-confirmation"><CheckCircle2 size={16} /> Settled</span>}
    </article>)}</div>}
  </section>;
}

export default FeeManagement;
