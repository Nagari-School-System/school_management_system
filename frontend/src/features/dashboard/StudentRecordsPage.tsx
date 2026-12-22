import { useEffect, useState } from "react";
import { api } from "../../services/api";
import { useAuthStore } from "../../store/auth";
import type { AuthenticatedUser } from "../../types";

interface Records {
  student: { name: string; admission_number: string; class: string };
  attendance: {
    present: number;
    absent: number;
    late: number;
    excused: number;
  };
  grades: {
    subject: string;
    assessment: string;
    score: string;
    max_score: string;
    term: string;
  }[];
  library_loans: { title: string; due_date: string; status: string }[];
  transport: { route: string; pickup_stop: string } | null;
}

export function StudentRecordsPage() {
  const user = useAuthStore((state) => state.user);
  const [records, setRecords] = useState<Records | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    (user?.profileId
      ? Promise.resolve(user.profileId)
      : api
          .get<AuthenticatedUser>("/auth/me/")
          .then(({ data }) => data.profile_id)
    )
      .then((id) =>
        id
          ? api
              .get<Records>(`/students/${id}/portal/`)
              .then(({ data }) => setRecords(data))
          : setError(true),
      )
      .catch(() => setError(true));
  }, [user?.profileId]);

  return (
    <section className="feature-page student-records">
      <div className="page-intro">
        <h2>My school record</h2>
        <p>Attendance, published results, library, and transport.</p>
      </div>
      {error && (
        <div className="notice-card notice-error" role="alert">
          Records could not be loaded. Refresh this page to try again.
        </div>
      )}
      {!records && !error && <p className="quiet-state">Loading records…</p>}
      {records && (
        <>
          <div className="student-summary">
            <div>
              <span>Class</span>
              <strong>{records.student.class}</strong>
            </div>
            <div>
              <span>Admission number</span>
              <strong>{records.student.admission_number}</strong>
            </div>
            <div>
              <span>Days present</span>
              <strong>{records.attendance.present}</strong>
            </div>
          </div>
          <div className="records-grid">
            <section className="surface-card records-panel">
              <h3>Attendance</h3>
              <dl>
                {Object.entries(records.attendance).map(([status, count]) => (
                  <div key={status}>
                    <dt>{status}</dt>
                    <dd>{count}</dd>
                  </div>
                ))}
              </dl>
            </section>
            <section className="surface-card records-panel">
              <h3>Published results</h3>
              {records.grades.length ? (
                <div className="records-list">
                  {records.grades.map((grade, index) => (
                    <div key={index}>
                      <span>
                        <strong>{grade.subject}</strong>
                        <small>
                          {grade.assessment} · {grade.term}
                        </small>
                      </span>
                      <b>
                        {grade.score} / {grade.max_score}
                      </b>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="quiet-state">No results have been published.</p>
              )}
            </section>
            <section className="surface-card records-panel">
              <h3>Library</h3>
              {records.library_loans.length ? (
                <div className="records-list">
                  {records.library_loans.map((loan, index) => (
                    <div key={index}>
                      <span>
                        <strong>{loan.title}</strong>
                        <small>Due {loan.due_date}</small>
                      </span>
                      <b>{loan.status.toLowerCase()}</b>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="quiet-state">No library loans.</p>
              )}
            </section>
            <section className="surface-card records-panel">
              <h3>Transport</h3>
              {records.transport ? (
                <p>
                  {records.transport.route}
                  <br />
                  <span>Pickup: {records.transport.pickup_stop}</span>
                </p>
              ) : (
                <p className="quiet-state">No transport route assigned.</p>
              )}
            </section>
          </div>
        </>
      )}
    </section>
  );
}
