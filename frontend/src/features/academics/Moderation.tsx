import { useState } from "react";
import { api } from "../../services/api";
import { Button, Notice } from "../../design/Controls";

type Preview = {
  average: string;
  grades: {
    subject: string;
    assessment: string;
    score: string;
    max_score: string;
    weight: string;
  }[];
};
type Revision = { version: number; reason: string; average: string };
export function Moderation({
  roster,
  term,
}: {
  roster: { student_id: number; name: string; admission_number: string }[];
  term: number;
}) {
  const [student, select] = useState("");
  const [preview, show] = useState<Preview>();
  const [history, versions] = useState<Revision[]>([]);
  const [busy, wait] = useState(false);
  const [message, report] = useState("");
  const [reason, explain] = useState("");
  const [rank, include] = useState(false);
  async function review(publish = false) {
    if (!student || busy) return;
    const root = "/academics/report-cards/";
    wait(true);
    report("");
    try {
      const payload = { student_id: Number(student), term_id: term };
      if (publish && preview) {
        const { data } = await api.post(root + "publish/", {
          ...payload,
          reviewed_grades: preview.grades,
          correction_reason: reason.trim(),
          include_rank: rank,
        });
        show(undefined);
        explain("");
        include(false);
        versions([]);
        report(
          "Published revision " +
            data.revision +
            ". Preview again for updated history.",
        );
        return;
      }
      const log = await api.get(root + student + "/" + term + "/revisions/");
      versions(log.data.results);
      const response = await api.post<Preview>(root + "publish/", {
        ...payload,
        preview: true,
      });
      show(response.data);
    } catch (e) {
      show(undefined);
      report(
        (e as { response?: { data?: { error: string } } }).response?.data
          ?.error ||
          "Report unavailable. Check the latest revision before retrying.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <section className="ng-desk">
      <h3>Review term report</h3>
      <label>
        Learner
        <select
          disabled={busy}
          value={student}
          onChange={(e) => {
            select(e.target.value);
            show(undefined);
            versions([]);
            explain("");
            include(false);
            report("");
          }}
        >
          <option value="">Choose learner</option>
          {roster.map((r) => (
            <option value={r.student_id} key={r.student_id}>
              {r.name} ({r.admission_number})
            </option>
          ))}
        </select>
      </label>
      <Button busy={busy} disabled={!student} onClick={() => void review()}>
        Preview report
      </Button>
      {history.map((r) => (
        <p key={r.version}>
          Revision {r.version}, {r.average}% — {r.reason || "First publication"}
        </p>
      ))}
      {preview && (
        <>
          <h3>Weighted average {preview.average}%</h3>
          {preview.grades.map((g, i) => (
            <p key={i}>
              {g.subject}, {g.assessment} — {g.score}/{g.max_score}, weight{" "}
              {g.weight}
            </p>
          ))}
          <label>
            <input
              type="checkbox"
              checked={rank}
              onChange={(e) => include(e.target.checked)}
            />
            Include rank among released reports
          </label>
          <label>
            Correction reason
            <input
              value={reason}
              maxLength={200}
              onChange={(e) => explain(e.target.value)}
            />
          </label>
          <Button
            busy={busy}
            disabled={!!history.length && !reason.trim()}
            onClick={() => {
              if (
                confirm(
                  "Release this report to the learner and linked guardians?",
                )
              )
                void review(true);
            }}
          >
            Publish report
          </Button>
        </>
      )}
      {message && <Notice>{message}</Notice>}
    </section>
  );
}
