import { useEffect, useState } from "react";
import { Check, RefreshCw } from "lucide-react";
import { api } from "../../services/api";

interface AttendanceRow {
  id: number;
  student: string;
  admission_number: string;
  date: string;
  status: string;
  method: string;
  notes: string;
}

export function AttendanceReviewPage() {
  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [status, setStatus] = useState("");
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [error, setError] = useState("");
  const load = async () => {
    setError("");
    try {
      const { data } = await api.get<{ results: AttendanceRow[] }>(
        "/attendance/review/",
        { params: status ? { status } : undefined },
      );
      setRows(data.results);
      setNotes(
        Object.fromEntries(data.results.map((row) => [row.id, row.notes])),
      );
    } catch {
      setError("Attendance records could not be loaded.");
    }
  };
  useEffect(() => {
    void load();
  }, [status]);
  const approve = async (row: AttendanceRow) => {
    if (row.status === "ABSENT" && !notes[row.id]?.trim()) {
      setError("Enter an absence reason.");
      return;
    }
    try {
      await api.post("/attendance/review/", {
        record_id: row.id,
        status: row.status,
        notes: notes[row.id] ?? "",
      });
      await load();
    } catch {
      setError("The attendance correction could not be saved.");
    }
  };
  return (
    <section className="feature-page ng-desk">
      <div className="page-intro">
        <h2>Attendance review</h2>
        <p>
          Reconcile scanner events, record absence reasons, and keep a traceable
          staff approval.
        </p>
      </div>
      <div className="surface-card review-toolbar">
        <label>
          Status
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">All statuses</option>
            <option value="PRESENT">Present</option>
            <option value="LATE">Late</option>
            <option value="ABSENT">Absent</option>
            <option value="EXCUSED">Excused</option>
          </select>
        </label>
        <button
          className="button button-secondary"
          type="button"
          onClick={() => void load()}
        >
          <RefreshCw size={15} /> Refresh
        </button>
      </div>
      {error && (
        <div className="notice-card notice-error" role="alert">
          {error}
        </div>
      )}
      {rows.length ? (
        <div
          className="surface-card table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Attendance corrections"
        >
          <table>
            <thead>
              <tr>
                <th>Student</th>
                <th>Date</th>
                <th>Status</th>
                <th>Method</th>
                <th>Absence reason / note</th>
                <th>Approval</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <strong>{row.student}</strong>
                    <small>{row.admission_number}</small>
                  </td>
                  <td>{row.date}</td>
                  <td>
                    <select
                      aria-label={"Attendance status for " + row.student}
                      value={row.status}
                      onChange={(e) =>
                        setRows((items) =>
                          items.map((item) =>
                            item.id === row.id
                              ? { ...item, status: e.target.value }
                              : item,
                          ),
                        )
                      }
                    >
                      {["PRESENT", "ABSENT", "LATE", "EXCUSED"].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </td>
                  <td>{row.method}</td>
                  <td>
                    <input
                      aria-label={"Reason for " + row.student}
                      className="text-input"
                      value={notes[row.id] ?? ""}
                      onChange={(event) =>
                        setNotes((old) => ({
                          ...old,
                          [row.id]: event.target.value,
                        }))
                      }
                      placeholder={
                        row.status === "ABSENT" ? "Reason" : "Optional note"
                      }
                    />
                  </td>
                  <td>
                    <button
                      className="button button-secondary"
                      type="button"
                      onClick={() => void approve(row)}
                    >
                      <Check size={15} /> Save
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        !error && (
          <p className="ng-empty">No attendance records match this filter.</p>
        )
      )}
    </section>
  );
}
