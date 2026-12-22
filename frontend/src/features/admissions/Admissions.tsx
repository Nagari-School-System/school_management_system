import { useEffect, useState } from "react";
import { api } from "../../services/api";
import "./admissions.css";

type Item = { id: number; name: string };
type Data = {
  sessions: Item[];
  terms: Item[];
  classes: Item[];
  subjects: Item[];
  students: (Item & { active: boolean; history: string[] })[];
};
const header = "admission,student,guardian,session,term,class";

export function Admissions() {
  const [data, set] = useState<Data>();
  const [kind, choose] = useState("session");
  const [csv, change] = useState(header + "\n");
  const [preview, show] = useState<{ proof: string; preview: string[] }>();
  const [message, report] = useState("");
  const [archive, selectArchive] = useState<Item>();
  const [busy, wait] = useState(false);
  const load = () =>
    api
      .get("/admissions/")
      .then((r) => set(r.data))
      .catch(() => report("Unable to load school setup."));
  useEffect(() => {
    void load();
  }, []);
  async function send(action: string, values: object) {
    wait(true);
    report("");
    try {
      const r = await api.post("/admissions/", { action, ...values });
      if (action === "preview") show(r.data);
      else {
        show(undefined);
        selectArchive(undefined);
        report("Saved.");
        await load();
      }
    } catch (error) {
      const response = (
        error as { response?: { data?: { errors?: string[]; error?: string } } }
      ).response?.data;
      show(undefined);
      report(
        response?.errors
          ? "0 imported. " +
              response.errors.length +
              " rejected. Correct these rows and preview again.\n" +
              response.errors.join("\n")
          : response?.error || "Could not save. Review and retry.",
      );
    } finally {
      wait(false);
    }
  }
  function items(list: Item[]) {
    return list.map((i) => (
      <option value={i.id} key={i.id}>
        {i.id} · {i.name}
      </option>
    ));
  }
  function update(value: string) {
    change(value);
    show(undefined);
    report("");
  }
  const ready =
    data?.sessions.length && data.terms.length && data.classes.length;
  return (
    <section className="feature-page admissions ng-desk">
      <header className="page-intro">
        <h2>Admissions and setup</h2>
      </header>
      {message && (
        <p role="status" className="notice-card">
          {message}
        </p>
      )}
      {data && (
        <>
          <details className="surface-card">
            <summary>School setup</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send("setup", {
                  kind,
                  ...Object.fromEntries(new FormData(e.currentTarget)),
                });
              }}
            >
              <label>
                Record
                <select value={kind} onChange={(e) => choose(e.target.value)}>
                  {["session", "term", "class", "subject"].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              {kind === "term" ? (
                <>
                  <label>
                    Session
                    <select required name="session">
                      {items(data.sessions)}
                    </select>
                  </label>
                  <label>
                    Term number
                    <input
                      required
                      type="number"
                      name="number"
                      min="1"
                      max="3"
                    />
                  </label>
                </>
              ) : (
                <label>
                  Name
                  <input name="name" required />
                </label>
              )}
              {["session", "term"].includes(kind) ? (
                <>
                  <label>
                    From
                    <input required type="date" name="start" />
                  </label>
                  <label>
                    Through
                    <input required type="date" name="end" />
                  </label>
                </>
              ) : (
                <label>
                  {kind === "class" ? "Arm" : "Subject code"}
                  <input required name="code" />
                </label>
              )}
              <button disabled={busy} className="button button-primary">
                Create {kind}
              </button>
            </form>
            <p>
              Subjects · {data.subjects.map((s) => s.name).join(", ") || "None"}
            </p>
          </details>
          <section className="surface-card">
            <h3>Import enrolments</h3>
            <a
              download="admissions.csv"
              href={
                "data:text/csv;charset=utf-8," +
                encodeURIComponent(header + "\n")
              }
            >
              Download CSV template
            </a>
            {!ready && (
              <p>First create a session, term and class under School setup.</p>
            )}
            <p>
              Upload a CSV or paste up to 500 rows. Enter the admission number,
              existing student and parent usernames, then the session, term and
              class IDs.
            </p>
            <p>
              Sessions ·{" "}
              {data.sessions.map((i) => i.id + " " + i.name).join(", ")}
            </p>
            <p>
              Terms · {data.terms.map((i) => i.id + " " + i.name).join(", ")}
            </p>
            <p>
              Classes ·{" "}
              {data.classes.map((i) => i.id + " " + i.name).join(", ")}
            </p>
            <input
              disabled={busy}
              aria-label="Upload CSV"
              type="file"
              accept=".csv"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) {
                  wait(true);
                  try {
                    update(await file.text());
                  } catch {
                    show(undefined);
                    report("Could not read file. Try pasting rows.");
                  } finally {
                    wait(false);
                  }
                }
              }}
            />
            <label>
              Paste or edit CSV rows
              <textarea
                disabled={busy}
                aria-label="CSV rows"
                rows={5}
                value={csv}
                onChange={(e) => update(e.target.value)}
              />
            </label>
            <button
              className="button button-secondary"
              disabled={busy || !ready}
              onClick={() => send("preview", { csv })}
            >
              Preview import
            </button>
            {preview && (
              <>
                <h4>{preview.preview.length} accepted, 0 rejected</h4>
                <p>Review before approval. Preview expires after 15 minutes.</p>
                <ul>
                  {preview.preview.map((row) => (
                    <li key={row}>{row}</li>
                  ))}
                </ul>
                <button
                  className="button button-primary"
                  disabled={busy}
                  onClick={() => send("approve", { csv, proof: preview.proof })}
                >
                  Approve enrolments
                </button>
              </>
            )}
          </section>
          <h3>Student register</h3>
          {data.students.map((s) => (
            <details className="surface-card" key={s.id}>
              <summary>
                {s.name}
                {!s.active && " · Archived"}
              </summary>
              <ul>
                {s.history.map((row, i) => (
                  <li key={i}>{row}</li>
                ))}
              </ul>
              {s.active && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void send("transfer", {
                      student: s.id,
                      ...Object.fromEntries(new FormData(e.currentTarget)),
                    });
                  }}
                >
                  <label>
                    Session
                    <select required name="session">
                      {items(data.sessions)}
                    </select>
                  </label>
                  <label>
                    Term
                    <select required name="term">
                      {items(data.terms)}
                    </select>
                  </label>
                  <label>
                    New class
                    <select required name="group">
                      {items(data.classes)}
                    </select>
                  </label>
                  <button className="button button-secondary" disabled={busy}>
                    Transfer
                  </button>
                </form>
              )}
              {s.active &&
                (archive?.id === s.id ? (
                  <section role="group" aria-label="Confirm archive">
                    <p>
                      Archive {s.name}? This disables login and removes guardian
                      access. The history stays on file.
                    </p>
                    <button
                      disabled={busy}
                      onClick={() => selectArchive(undefined)}
                    >
                      Cancel
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => void send("archive", { student: s.id })}
                    >
                      Confirm archive
                    </button>
                  </section>
                ) : (
                  <button disabled={busy} onClick={() => selectArchive(s)}>
                    Archive student
                  </button>
                ))}
            </details>
          ))}
        </>
      )}
    </section>
  );
}
