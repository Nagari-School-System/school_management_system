import { useEffect, useState, type FormEvent } from "react";
import { useAuthStore } from "../../store/auth";
import { useQuery } from "@tanstack/react-query";
import "./ledger.css";
import { api } from "../../services/api";

interface Invoice {
  id: number;
  number: string;
  term: string;
  status: "OPEN" | "PARTIAL" | "PAID" | "VOID";
  total: string;
  paid: string;
  balance: string;
  due_date: string | null;
  arrears: string;
  receipts: { number: string; reversed: boolean; amount: string }[];
  instalments: { due: string; amount: string }[];
  adjustments: { kind: string; amount: string }[];
}

async function fetchInvoices() {
  const { data } = await api.get<{ results: Invoice[] }>("/finance/invoices/");
  return data.results;
}

const statusLabels: Record<Invoice["status"], string> = {
  OPEN: "Due",
  PARTIAL: "Partially paid",
  PAID: "Paid",
  VOID: "Cancelled",
};
const formatCurrency = (value: string | number) =>
  `₦${Number(value).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function Ledger({
  invoice,
  refresh,
}: {
  invoice: Invoice;
  refresh: () => void;
}) {
  const role = useAuthStore((state) => state.user?.role);
  const [kind, choose] = useState("payment");
  const [amount, amountChanged] = useState("");
  const [receipt, selectReceipt] = useState("");
  const [confirm, review] = useState(false);
  useEffect(() => review(false), [invoice.balance, invoice.status]);
  const actions: Record<string, string> = {
    payment: "Record payment",
    reverse: "Reverse receipt",
    plan: "Set instalments",
    sibling: "Apply sibling discount",
    scholarship: "Approve scholarship",
  };
  const source = invoice.receipts.find(
    (item) => item.number === receipt && !item.reversed,
  );
  const delta = Math.round(
    Number(kind === "reverse" ? source?.amount : amount) * 100,
  );
  const remaining =
    (Math.round(Number(invoice.balance) * 100) +
      (kind === "reverse" ? delta : -delta)) /
    100;
  const [busy, setBusy] = useState(false);
  const [message, report] = useState("");
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    if (!confirm) {
      review(true);
      return;
    }
    const form = e.currentTarget;
    const values = new FormData(form);
    const body = Object.fromEntries(values);
    const instalments =
      kind === "plan"
        ? String(values.get("schedule"))
            .trim()
            .split("\n")
            .map((line) => {
              const [due, amount] = line.trim().split(/\s+/);
              return { due, amount };
            })
        : undefined;
    setBusy(true);
    try {
      const result = await api.post("/finance/invoices/" + invoice.id + "/", {
        ...body,
        kind,
        instalments,
      });
      report(result.data.receipt || "Ledger updated.");
      form.reset();
      choose("payment");
      amountChanged("");
      selectReceipt("");
      refresh();
    } catch (error) {
      report(
        (error as { response?: { data?: { error?: string } } }).response?.data
          ?.error || "Check the ledger before retrying.",
      );
    } finally {
      review(false);
      setBusy(false);
    }
  };
  return (
    <details>
      <summary>
        Schedule and receipts, overdue {formatCurrency(invoice.arrears)}
      </summary>
      {invoice.instalments.map((i) => (
        <p key={i.due}>
          {i.due} · {formatCurrency(i.amount)}
        </p>
      ))}
      {invoice.adjustments.map((a, i) => (
        <p key={i}>
          {a.kind} · {formatCurrency(a.amount)}
        </p>
      ))}
      {invoice.receipts.map((r) => (
        <div key={r.number}>
          <p>
            {r.number}, {formatCurrency(r.amount)} {r.reversed && "(reversed)"}
          </p>
          <button
            onClick={(e) => {
              const parent = e.currentTarget.parentElement!;
              parent.classList.add("printing");
              try {
                window.print();
              } finally {
                parent.classList.remove("printing");
              }
            }}
          >
            Print receipt {r.number}
          </button>
          <span className="print-reference">
            Invoice {invoice.number} — {invoice.term}
          </span>
        </div>
      ))}
      {role &&
        ["PRINCIPAL", "SUPER_ADMIN", "ACCOUNTANT"].includes(role) &&
        invoice.status !== "VOID" && (
          <form
            onSubmit={submit}
            onChange={() => {
              review(false);
              report("");
            }}
          >
            <fieldset disabled={busy}>
              <label>
                Action
                <select
                  className="text-input"
                  value={kind}
                  onChange={(e) => {
                    choose(e.target.value);
                    amountChanged("");
                    selectReceipt("");
                  }}
                >
                  <option value="payment">Record payment</option>
                  <option value="plan">Set instalments</option>
                  <option value="sibling">Sibling discount</option>
                  <option value="reverse">Reverse receipt</option>
                  {role !== "ACCOUNTANT" && (
                    <option value="scholarship">Approve scholarship</option>
                  )}
                </select>
              </label>
              {kind === "plan" ? (
                <label>
                  One date and amount per line
                  <textarea
                    required
                    name="schedule"
                    placeholder="2027-01-31 5000.00"
                  />
                </label>
              ) : kind === "reverse" ? (
                <label>
                  Receipt number
                  <select
                    name="receipt"
                    required
                    value={receipt}
                    onChange={(e) => selectReceipt(e.target.value)}
                  >
                    <option value="">Choose receipt</option>
                    {invoice.receipts
                      .filter((r) => !r.reversed)
                      .map((r) => (
                        <option key={r.number} value={r.number}>
                          {r.number} {formatCurrency(r.amount)}
                        </option>
                      ))}
                  </select>
                </label>
              ) : (
                <label>
                  Amount
                  <input
                    required
                    type="number"
                    name="amount"
                    value={amount}
                    onChange={(e) => amountChanged(e.target.value)}
                    min="0.01"
                    step="0.01"
                  />
                </label>
              )}
              {kind === "payment" ? (
                <>
                  <label>
                    Reference
                    <input required name="reference" />
                  </label>
                  <select aria-label="Method" name="method">
                    <option>CASH</option>
                    <option>BANK</option>
                    <option>CARD</option>
                  </select>
                </>
              ) : (
                kind !== "plan" && (
                  <label>
                    Reason
                    <input required name="reason" />
                  </label>
                )
              )}
              {confirm && (
                <p role="status">
                  {kind === "plan"
                    ? "Review dates and amounts. Balance stays " +
                      formatCurrency(invoice.balance)
                    : formatCurrency(delta / 100) +
                      " → estimated balance " +
                      formatCurrency(remaining)}
                </p>
              )}
              <button type="submit" className="ng-action">
                {busy
                  ? "Saving…"
                  : (confirm ? "Confirm " : "Review ") +
                    actions[kind].toLowerCase()}
              </button>
              {confirm && (
                <button type="button" onClick={() => review(false)}>
                  Cancel
                </button>
              )}
            </fieldset>
            <p role="status">{message}</p>
          </form>
        )}
    </details>
  );
}

export function FeeManagement() {
  const {
    data = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({ queryKey: ["finance", "invoices"], queryFn: fetchInvoices });
  const balanceTotal = data.reduce(
    (total, invoice) => total + Math.max(0, Number(invoice.balance) || 0),
    0,
  );
  const [filter, setFilter] = useState("");
  const rows = data.filter((row) =>
    [row.number, row.term, statusLabels[row.status]]
      .join(" ")
      .toLowerCase()
      .includes(filter.trim().toLowerCase()),
  );
  return (
    <section className="ng-desk ng-fees">
      <div className="ng-row">
        <h2>Invoice ledger</h2>
        <button onClick={() => void refetch()} disabled={isLoading}>
          Refresh
        </button>
      </div>
      {isLoading ? (
        <p>Loading invoices…</p>
      ) : isError ? (
        <p role="alert">Invoices unavailable. Refresh to retry.</p>
      ) : !data.length ? (
        <p>No invoices have been issued.</p>
      ) : (
        <>
          <h3>
            Outstanding across all invoices {formatCurrency(balanceTotal)}
          </h3>
          <label>
            Find invoice
            <input
              className="text-input"
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Number, term or status"
            />
          </label>
          {!rows.length && <p>No matching invoices.</p>}
          {rows.map((invoice) => (
            <article key={invoice.id} className="ng-invoice">
              <div className="ng-row">
                <h3>{invoice.number}</h3>
                <strong>{statusLabels[invoice.status]}</strong>
              </div>
              <p>
                {invoice.term},{" "}
                {invoice.due_date ? "due " + invoice.due_date : "no due date"}
              </p>
              <dl>
                {[
                  ["Total", invoice.total],
                  ["Paid", invoice.paid],
                  ["Balance", invoice.balance],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{formatCurrency(value)}</dd>
                  </div>
                ))}
              </dl>
              <Ledger invoice={invoice} refresh={refetch} />
            </article>
          ))}
        </>
      )}
    </section>
  );
}
export default FeeManagement;
