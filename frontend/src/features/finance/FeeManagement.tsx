import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, CreditCard, Loader2, ReceiptText } from "lucide-react";
import { AxiosError } from "axios";
import { api } from "../../services/api";
import { useAuthStore } from "../../store/auth";

interface Invoice { id: number; number: string; term: string; status: "OPEN" | "PARTIAL" | "PAID" | "VOID"; total: string; paid: string; balance: string; due_date: string | null }
interface ApiErrorBody { error: string }
interface InitializePaymentResponse { authorization_url: string; access_code: string; reference: string }

async function fetchInvoices() {
  const { data } = await api.get<{ results: Invoice[] }>("/finance/invoices/");
  return data.results;
}

async function initializePayment(invoiceId: number) {
  const { data } = await api.post<InitializePaymentResponse>("/finance/paystack/initialize/", { invoice_id: invoiceId });
  return data;
}

const statusLabels: Record<Invoice["status"], string> = { OPEN: "Due", PARTIAL: "Partially paid", PAID: "Paid", VOID: "Cancelled" };
const formatCurrency = (value: string | number) => `₦${Number(value).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function FeeManagement() {
  const user = useAuthStore((state) => state.user);
  const queryClient = useQueryClient();
  const [payingId, setPayingId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const { data = [], isLoading, isError, refetch } = useQuery({ queryKey: ["finance", "invoices"], queryFn: fetchInvoices });
  const canPay = user?.role === "STUDENT" || user?.role === "PARENT";
  const balanceTotal = data.reduce((total, invoice) => total + Math.max(0, Number(invoice.balance) || 0), 0);

  const payment = useMutation({
    mutationFn: initializePayment,
    onMutate: (invoiceId: number) => { setError(""); setPayingId(invoiceId); },
    onSuccess: ({ authorization_url }) => { window.location.assign(authorization_url); },
    onError: (err) => { setError((err as AxiosError<ApiErrorBody>).response?.data?.error ?? "Checkout couldn’t start. Please try again."); },
    onSettled: () => { setPayingId(null); queryClient.invalidateQueries({ queryKey: ["finance", "invoices"] }); },
  });

  return <section className="feature-page">
    <div className="page-intro page-intro-row"><div><span className="eyebrow">Accounts</span><h2>Fees &amp; invoices</h2><p>Review balances and payment status for your account.</p></div><button type="button" className="button button-secondary" onClick={() => refetch()} disabled={isLoading}><ReceiptText size={16} /> Refresh</button></div>
    <div className="finance-summary surface-card"><div><span className="eyebrow">Outstanding balance</span><strong>{formatCurrency(balanceTotal)}</strong><p>{data.filter((invoice) => Number(invoice.balance) > 0 && invoice.status !== "VOID").length} invoice(s) need attention</p></div><span className="finance-summary-icon"><CreditCard size={23} /></span></div>
    {error && <div className="notice-card notice-error" role="alert"><AlertCircle size={17} />{error}</div>}
    {isLoading && <div className="surface-card loading-state"><Loader2 size={18} className="spin" /> Loading invoices…</div>}
    {isError && !isLoading && <div className="notice-card notice-error" role="alert">Invoices couldn’t be loaded. Check your connection and try again.</div>}
    {!isLoading && !isError && data.length === 0 && <div className="empty-panel"><ReceiptText size={26} /><h3>No invoices yet</h3><p>When an invoice is issued, it will appear here.</p></div>}
    {!isLoading && data.length > 0 && <div className="invoice-list">{data.map((invoice) => {
      const balance = Number(invoice.balance) || 0;
      const paying = payment.isPending && payingId === invoice.id;
      const paymentAvailable = canPay && invoice.status !== "PAID" && invoice.status !== "VOID" && balance > 0;
      return <article className="surface-card invoice-card" key={invoice.id}>
        <div className="invoice-main"><span className="invoice-icon"><ReceiptText size={19} /></span><div><div className="invoice-heading"><h3>{invoice.number}</h3><span className={`status-badge status-${invoice.status.toLowerCase()}`}>{statusLabels[invoice.status]}</span></div><p>{invoice.term} <span>·</span> Due {invoice.due_date ?? "No due date"}</p><div className="invoice-values"><div><small>Invoice total</small><strong>{formatCurrency(invoice.total)}</strong></div><div><small>Paid</small><strong>{formatCurrency(invoice.paid)}</strong></div><div><small>Remaining</small><strong>{formatCurrency(invoice.balance)}</strong></div></div></div></div>
        {paymentAvailable && <button type="button" className="button button-primary pay-button" disabled={payment.isPending} onClick={() => payment.mutate(invoice.id)}>{paying ? <><Loader2 size={16} className="spin" /> Opening checkout…</> : <><CreditCard size={16} /> Pay online</>}</button>}
        {invoice.status === "PAID" && <span className="paid-confirmation"><CheckCircle2 size={16} /> Settled</span>}
      </article>;
    })}</div>}
  </section>;
}

export default FeeManagement;
