import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, CheckCircle2, CreditCard, Loader2 } from "lucide-react";
import { AxiosError } from "axios";
import { api } from "../../services/api";

type PaymentState = { status: "loading" | "success" | "pending" | "failed" | "error"; message?: string; amount?: string };

export function PaymentCallbackPage() {
  const [searchParams] = useSearchParams();
  const reference = searchParams.get("reference");
  const [state, setState] = useState<PaymentState>({ status: "loading" });

  useEffect(() => {
    if (!reference) { setState({ status: "error", message: "We couldn’t find a payment reference in the return link." }); return; }
    let active = true;
    api.post<{ status: string; amount?: string }>("/finance/paystack/verify/", { reference })
      .then(({ data }) => {
        if (!active) return;
        if (data.status === "success" || data.status === "already_recorded") {
          setState({ status: "success", amount: data.amount });
        } else if (["failed", "abandoned", "reversed"].includes(data.status.toLowerCase())) {
          setState({ status: "failed", message: `The payment provider reports “${data.status}”. No payment was added to your account.` });
        } else {
          setState({ status: "pending", message: "The payment hasn’t been confirmed yet. Your invoice will update after the provider confirms it." });
        }
      })
      .catch((error: AxiosError<{ error?: string }>) => {
        if (active) setState({ status: "error", message: error.response?.data?.error ?? "We couldn’t verify the payment just now. Check your invoices again in a moment." });
      });
    return () => { active = false; };
  }, [reference]);

  return <section className="feature-page payment-return-page">
    <div className="payment-return-card surface-card">
      <span className={`payment-return-icon payment-${state.status}`}>{state.status === "loading" ? <Loader2 size={26} className="spin" /> : state.status === "success" ? <CheckCircle2 size={27} /> : state.status === "error" ? <AlertCircle size={26} /> : <CreditCard size={26} />}</span>
      <span className="eyebrow">Payment update</span>
      <h2>{state.status === "loading" ? "Checking your payment" : state.status === "success" ? "Payment confirmed" : state.status === "pending" ? "Payment still processing" : state.status === "failed" ? "Payment not completed" : "We couldn’t confirm it yet"}</h2>
      <p>{state.status === "loading" ? "We’re securely confirming this transaction with the payment provider." : state.status === "success" ? `Your payment${state.amount ? ` of ₦${Number(state.amount).toLocaleString("en-NG", { minimumFractionDigits: 2 })}` : ""} has been added to your account.` : state.message}</p>
      {reference && <div className="payment-reference"><small>Payment reference</small><code>{reference}</code></div>}
      <Link className="button button-primary payment-return-link" to="/finance"><ArrowLeft size={16} /> Return to invoices</Link>
    </div>
  </section>;
}
