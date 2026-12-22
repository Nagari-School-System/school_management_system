import { useEffect, useRef, useMemo, useState } from "react";
import {
  CalendarDays,
  CreditCard,
  GraduationCap,
  Library,
  RefreshCw,
  Route,
  Users,
} from "lucide-react";
import { api } from "../../services/api";

interface Child {
  id: number;
  name: string;
  admission_number: string;
  class: string;
  attendance: Record<string, number>;
  grades: {
    subject: string;
    assessment: string;
    score: string;
    max_score: string;
  }[];
  invoices: {
    number: string;
    balance: string;
    status: string;
    due_date: string | null;
  }[];
  library: { title: string; due_date: string; status: string }[];
  transport: { route: string; pickup_stop: string } | null;
  calendar: { weekday: number; subject: string; start: string; end: string }[];
}

export function ParentPortalPage() {
  const [children, setChildren] = useState<Child[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const selected = useMemo(
    () => children.find((child) => child.id === selectedId) ?? children[0],
    [children, selectedId],
  );
  const seq = useRef(0);
  const [prefs, setPrefs] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [feedback, report] = useState("");
  const load = async () => {
    const id = ++seq.current;
    setLoading(true);
    setError("");
    setChildren([]);
    try {
      const { data } = await api.get<{ children: Child[] }>("/family/portal/");
      if (id !== seq.current) return;
      setChildren(data.children);
      setSelectedId((prev) =>
        data.children.some((c) => c.id === prev)
          ? prev
          : (data.children[0]?.id ?? null),
      );
    } catch {
      if (id === seq.current) {
        setSelectedId(null);
        setError(
          "Family records unavailable. Contact the registrar if access has changed.",
        );
      }
    } finally {
      if (id === seq.current) setLoading(false);
    }
  };
  useEffect(() => {
    void load();
    api
      .get("/family/preferences/")
      .then(({ data }) => setPrefs(data))
      .catch(() => report("Preferences unavailable."));
    const reload = () => void load();
    window.addEventListener("focus", reload);
    return () => {
      seq.current++;
      window.removeEventListener("focus", reload);
    };
  }, []);
  async function toggle(key: string) {
    setSaving(true);
    try {
      const { data } = await api.patch("/family/preferences/", {
        [key]: !prefs[key],
      });
      setPrefs(data);
      report("Preferences saved.");
    } catch {
      report("Change failed. Try again.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className="feature-page ng-desk">
      <div className="ng-row">
        <h2>Family records</h2>
        <button disabled={loading} onClick={() => void load()}>
          Refresh records
        </button>
      </div>
      <details>
        <summary>Notification preferences</summary>
        {["attendance", "results", "fees", "calendar"]
          .filter((k) => typeof prefs[k] === "boolean")
          .map((k) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={prefs[k]}
                disabled={saving}
                onChange={() => void toggle(k)}
              />
              {k}
            </label>
          ))}
        <p role="status">{feedback}</p>
      </details>
      {error && (
        <div className="notice-card notice-error" role="alert">
          {error}{" "}
          <button className="text-button" onClick={() => void load()}>
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      )}
      {error ? null : loading ? (
        <div className="surface-card empty-state">Loading linked children…</div>
      ) : !children.length ? (
        <div className="surface-card empty-state">
          <Users size={28} />
          <h3>No linked children yet</h3>
          <p>Ask a school administrator to create the parent-student link.</p>
        </div>
      ) : (
        <>
          <div
            className="child-switcher"
            role="group"
            aria-label="Linked children"
          >
            {children.map((child) => (
              <button
                key={child.id}
                aria-pressed={selected?.id === child.id}
                className={
                  selected?.id === child.id ? "child-tab active" : "child-tab"
                }
                onClick={() => setSelectedId(child.id)}
              >
                <strong>{child.name}</strong>
                <span>
                  {child.class} · {child.admission_number}
                </span>
              </button>
            ))}
          </div>
          {selected && (
            <h2 aria-live="polite" className="ng-child">
              {selected.name}, {selected.class}
            </h2>
          )}
          {selected && (
            <div key={selected.id} className="family-grid">
              <section className="surface-card family-card">
                <GraduationCap size={20} />
                <span className="section-kicker">Published results</span>
                <h3>
                  {selected.grades.length} released result
                  {selected.grades.length === 1 ? "" : "s"}
                </h3>
                {selected.grades.slice(0, 5).map((grade) => (
                  <div
                    className="compact-row"
                    key={`${grade.subject}-${grade.assessment}`}
                  >
                    <span>
                      {grade.subject} · {grade.assessment}
                    </span>
                    <strong>
                      {grade.score}/{grade.max_score}
                    </strong>
                  </div>
                ))}
                {!selected.grades.length && (
                  <p className="quiet-state">
                    No published results are available.
                  </p>
                )}
              </section>
              <section className="surface-card family-card">
                <Users size={20} />
                <span className="section-kicker">Attendance</span>
                <h3>
                  {selected.attendance.present + selected.attendance.late}{" "}
                  attended days
                </h3>
                <div className="compact-row">
                  <span>Present</span>
                  <strong>{selected.attendance.present}</strong>
                </div>
                <div className="compact-row">
                  <span>Late</span>
                  <strong>{selected.attendance.late}</strong>
                </div>
                <div className="compact-row">
                  <span>Absent</span>
                  <strong>{selected.attendance.absent}</strong>
                </div>
              </section>
              <section className="surface-card family-card">
                <CreditCard size={20} />
                <span className="section-kicker">Fees</span>
                <h3>
                  {selected.invoices.length} invoice
                  {selected.invoices.length === 1 ? "" : "s"}
                </h3>
                {selected.invoices.slice(0, 5).map((invoice) => (
                  <div className="compact-row" key={invoice.number}>
                    <span>
                      {invoice.number} · {invoice.status}
                    </span>
                    <strong>
                      ₦{Number(invoice.balance).toLocaleString("en-NG")}
                    </strong>
                  </div>
                ))}
                {!selected.invoices.length && (
                  <p className="quiet-state">No invoices are available.</p>
                )}
              </section>
              <section className="surface-card family-card">
                <Library size={20} />
                <span className="section-kicker">Library</span>
                <h3>
                  {selected.library.length} recent loan
                  {selected.library.length === 1 ? "" : "s"}
                </h3>
                {selected.library.slice(0, 4).map((loan) => (
                  <div
                    className="compact-row"
                    key={`${loan.title}-${loan.due_date}`}
                  >
                    <span>{loan.title}</span>
                    <strong>{loan.status}</strong>
                  </div>
                ))}
                {!selected.library.length && (
                  <p className="quiet-state">No library loans are recorded.</p>
                )}
              </section>
              <section className="surface-card family-card">
                <Route size={20} />
                <span className="section-kicker">Transport</span>
                <h3>{selected.transport?.route ?? "No active route"}</h3>
                <p>
                  {selected.transport
                    ? `Pickup: ${selected.transport.pickup_stop || "Not specified"}`
                    : "No active transport assignment is available."}
                </p>
              </section>
              <section className="surface-card family-card">
                <CalendarDays size={20} />
                <span className="section-kicker">Calendar</span>
                <h3>{selected.calendar.length} scheduled lessons</h3>
                {selected.calendar.slice(0, 5).map((lesson, index) => (
                  <div
                    className="compact-row"
                    key={`${lesson.weekday}-${lesson.start}-${index}`}
                  >
                    <span>
                      {lesson.subject}
                      <small>
                        Day {lesson.weekday} · {lesson.start.slice(0, 5)}-
                        {lesson.end.slice(0, 5)}
                      </small>
                    </span>
                  </div>
                ))}
                {!selected.calendar.length && (
                  <p className="quiet-state">
                    No calendar items are available.
                  </p>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </section>
  );
}
