import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, Empty, Notice } from "../../design/Controls";
import { api } from "../../services/api";

type Option = { id: number; name: string };
type Workspace = {
  leave: {
    id: number;
    staff: string;
    type: string;
    status: string;
    start: string;
    end: string;
  }[];
  staff: Option[];
  leaveTypes: Option[];
  routes: Option[];
  transport: (Option & {
    route: number | null;
    stop: string;
    active: boolean;
  })[];
  inventory: (Option & {
    sku: string;
    quantity: number;
    unit: string;
    reorder_level: number;
  })[];
  library: {
    id: number;
    title: string;
    borrower: string;
    due_date: string;
    status: string;
  }[];
  sensitive_counts?: { medical: number; disciplinary: number };
};
const tabs = {
  leave: "Staff leave",
  library: "Library",
  inventory: "Stock",
  transport: "Transport",
};
const options = (rows: Option[]) =>
  rows.map((row) => (
    <option key={row.id} value={row.id}>
      {row.name}
    </option>
  ));
export function OperationsPage() {
  const [tab, choose] = useState<keyof typeof tabs>("leave");
  const [term, search] = useState("");
  const [message, report] = useState("");
  const [busy, wait] = useState(false);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["operations", "workspace"],
    retry: false,
    queryFn: async () =>
      (await api.get<Workspace>("/operations/?workspace=1")).data,
  });
  const matches = (...values: string[]) =>
    values.join(" ").toLowerCase().includes(term.toLowerCase().trim());
  async function record(
    event: FormEvent<HTMLFormElement>,
    path: string,
    extra: object = {},
  ) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    if (!confirm("Save this change to " + tabs[tab] + "?")) return;
    wait(true);
    report("");
    try {
      await api.post("/operations/" + path + "/", { ...values, ...extra });
      form.reset();
      report("Change saved.");
      await refetch();
    } catch (error) {
      report(
        (error as { response?: { data?: { error?: string } } }).response?.data
          ?.error || "Change unconfirmed. Refresh records before retrying.",
      );
    } finally {
      wait(false);
    }
  }
  if (isLoading) return <Notice>Loading operations…</Notice>;
  if (isError || !data)
    return (
      <Notice error>
        Records unavailable. Check permissions or{" "}
        <button onClick={() => void refetch()}>Retry</button>
      </Notice>
    );
  const rows =
    tab === "leave"
      ? data.leave
          .filter((r) => matches(r.staff, r.status, r.type))
          .map((r) => (
            <details key={r.id}>
              <summary>
                {r.staff} — {r.type}, {r.status}
              </summary>
              {r.start} to {r.end}
            </details>
          ))
      : tab === "library"
        ? data.library
            .filter((r) => matches(r.title, r.borrower))
            .map((r) => (
              <details key={r.id}>
                <summary>
                  {r.title} — {r.borrower}
                </summary>
                <p>
                  Due {r.due_date}, {r.status}
                </p>
                {r.status !== "RETURNED" && (
                  <form
                    onSubmit={(e) => record(e, "library/" + r.id + "/return")}
                  >
                    <Button type="submit" busy={busy}>
                      Record return
                    </Button>
                  </form>
                )}
              </details>
            ))
        : tab === "inventory"
          ? data.inventory
              .filter((r) => matches(r.name, r.sku))
              .map((r) => (
                <details key={r.id}>
                  <summary>
                    {r.name} ({r.sku}) — {r.quantity} {r.unit}{" "}
                    {r.quantity <= r.reorder_level ? "Reorder" : ""}
                  </summary>
                  <form
                    onSubmit={(e) =>
                      record(e, "inventory/transaction", { item_id: r.id })
                    }
                  >
                    <label>
                      Movement
                      <select name="transaction_type">
                        <option value="IN">Receive</option>
                        <option value="OUT">Issue</option>
                      </select>
                    </label>
                    <label>
                      Quantity
                      <input type="number" name="quantity" min="1" required />
                    </label>
                    <label>
                      Note
                      <input name="note" />
                    </label>
                    <Button type="submit" busy={busy}>
                      Update stock
                    </Button>
                  </form>
                </details>
              ))
          : data.transport
              .filter((r) =>
                matches(
                  r.name,
                  r.stop,
                  data.routes.find((i) => i.id === r.route)?.name || "",
                ),
              )
              .map((r) => (
                <details key={r.id}>
                  <summary>
                    {r.name} —{" "}
                    {r.active
                      ? data.routes.find((i) => i.id === r.route)?.name
                      : "No active route"}
                  </summary>
                  <form
                    key={String(r.route) + r.stop + r.active}
                    onSubmit={(e) =>
                      record(e, "transport/" + r.id, {
                        active: new FormData(e.currentTarget).has("active"),
                      })
                    }
                  >
                    <label>
                      Route
                      <select
                        name="route_id"
                        defaultValue={r.route ?? ""}
                        required
                      >
                        <option value="">Select route</option>
                        {options(data.routes)}
                      </select>
                    </label>
                    <label>
                      Pickup stop
                      <input
                        name="pickup_stop"
                        maxLength={120}
                        defaultValue={r.stop}
                      />
                    </label>
                    <label>
                      <input
                        name="active"
                        type="checkbox"
                        defaultChecked={r.active}
                      />
                      Active assignment
                    </label>
                    <Button type="submit" busy={busy}>
                      Save assignment
                    </Button>
                  </form>
                </details>
              ));
  return (
    <section className="ng-desk ng-operations">
      <div className="ng-row">
        {(Object.keys(tabs) as (keyof typeof tabs)[]).map((key) => (
          <button
            key={key}
            disabled={busy}
            aria-pressed={tab === key}
            onClick={() => {
              choose(key);
              search("");
              report("");
            }}
          >
            {tabs[key]}
          </button>
        ))}
      </div>
      <div className="ng-row">
        <label>
          Search {tabs[tab]}
          <input
            type="search"
            value={term}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <button disabled={busy} onClick={() => void refetch()}>
          Refresh records
        </button>
      </div>
      {message && <Notice>{message}</Notice>}
      {tab === "leave" && (
        <details>
          <summary>New leave request</summary>
          <form onSubmit={(e) => record(e, "leave")}>
            <label>
              Staff
              <select name="staff_id" required defaultValue="">
                <option value="">Select staff</option>
                {options(data.staff)}
              </select>
            </label>
            <label>
              Leave type
              <select name="leave_type_id" required defaultValue="">
                <option value="">Select type</option>
                {options(data.leaveTypes)}
              </select>
            </label>
            <label>
              Start
              <input type="date" name="start_date" required />
            </label>
            <label>
              End
              <input type="date" name="end_date" required />
            </label>
            <label>
              Reason
              <input name="reason" required />
            </label>
            <Button type="submit" busy={busy}>
              Request leave
            </Button>
          </form>
        </details>
      )}
      <div key={tab}>
        {rows.length ? rows : <Empty>No matching records.</Empty>}
      </div>
      {data.sensitive_counts && (
        <details>
          <summary>Restricted summaries</summary>Medical records{" "}
          {data.sensitive_counts.medical}, disciplinary incidents{" "}
          {data.sensitive_counts.disciplinary}
        </details>
      )}
    </section>
  );
}
