import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Loader2, Save } from "lucide-react";
import { api } from "../../services/api";

import { Moderation } from "./Moderation";
import { useAuthStore } from "../../store/auth";

interface RosterEntry {
  student_id: number;
  name: string;
  admission_number: string;
  score: number | null;
}
interface AssessmentMeta {
  id: number;
  title: string;
  subject: string;
  class_name: string;
  max_score: number;
}
interface RosterResponse {
  assessment: AssessmentMeta;
  roster: RosterEntry[];
}
interface ApiErrorBody {
  error: string;
}

async function fetchRoster(assessmentId: number): Promise<RosterResponse> {
  const { data } = await api.get<RosterResponse>(
    `/academics/roster/${assessmentId}/`,
  );
  return data;
}

interface SaveScoresPayload {
  assessmentId: number;
  scores: { student_id: number; score: number }[];
}
async function saveScores({
  assessmentId,
  scores,
}: SaveScoresPayload): Promise<void> {
  await api.post("/academics/grades/bulk-save/", {
    assessment_id: assessmentId,
    scores,
  });
}

export function GradeEntryGrid({
  assessmentId,
  termId,
}: {
  assessmentId: number;
  termId?: number;
}) {
  const role = useAuthStore((s) => s.user?.role);
  const queryClient = useQueryClient();
  const [edits, setEdits] = useState<Record<number, string>>(
    () =>
      queryClient.getQueryData<Record<number, string>>([
        "unsaved-grades",
        assessmentId,
      ]) ?? {},
  );
  useEffect(() => {
    queryClient.setQueryData(["unsaved-grades", assessmentId], edits);
  }, [assessmentId, edits, queryClient]);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["academics", "roster", assessmentId],
    queryFn: () => fetchRoster(assessmentId),
  });
  const maxScore = data?.assessment.max_score ?? 100;
  const dirtyCount = Object.keys(edits).length;

  useEffect(() => {
    if (!dirtyCount) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    const block = (e: Event) => {
      const target = e.target as HTMLElement;
      if (
        target.closest("a") ||
        (e.type === "change" && target.id === "assessment-select")
      ) {
        if (window.confirm("Discard unsaved scores?")) {
          queryClient.removeQueries({
            queryKey: ["unsaved-grades", assessmentId],
          });
          setEdits({});
        } else {
          e.preventDefault();
          e.stopPropagation();
          if (target instanceof HTMLSelectElement)
            target.value = String(assessmentId);
        }
      }
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", block, true);
    document.addEventListener("change", block, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", block, true);
      document.removeEventListener("change", block, true);
    };
  }, [dirtyCount, assessmentId, queryClient]);

  const saveMutation = useMutation({
    mutationFn: saveScores,
    onSuccess: () => {
      setSaved(true);
      setError("");
      setEdits({});
      queryClient.invalidateQueries({
        queryKey: ["academics", "roster", assessmentId],
      });
    },
    onError: (err) => {
      setError(
        (err as { response?: { data?: ApiErrorBody } }).response?.data?.error ??
          "Scores couldn’t be saved. Please try again.",
      );
    },
  });

  const scoreFor = (row: RosterEntry) =>
    edits[row.student_id] ?? (row.score !== null ? String(row.score) : "");
  const invalidRow = (row: RosterEntry) => {
    const raw = scoreFor(row);
    if (raw === "") return row.score !== null && row.student_id in edits;
    const score = Number(raw);
    return !Number.isFinite(score) || score < 0 || score > maxScore;
  };
  const hasInvalidScores = data?.roster.some(invalidRow) ?? false;

  const save = () => {
    const scores = Object.entries(edits)
      .filter(([, raw]) => raw !== "")
      .map(([studentId, raw]) => ({
        student_id: Number(studentId),
        score: Number(raw),
      }));
    if (scores.length) saveMutation.mutate({ assessmentId, scores });
  };

  return (
    <section className="grade-entry surface-card">
      <div className="section-title-row grade-entry-heading">
        <div>
          <h3>
            {data
              ? `${data.assessment.title} · ${data.assessment.subject}`
              : "Grade entry"}
          </h3>
          <p>
            {data
              ? `${data.assessment.class_name} · scores out of ${maxScore}`
              : "Review and save assessment scores."}
          </p>
        </div>
        <button
          type="button"
          className="button button-primary save-button"
          disabled={
            !Object.values(edits).some((value) => value !== "") ||
            hasInvalidScores ||
            saveMutation.isPending
          }
          onClick={save}
        >
          {saveMutation.isPending ? (
            <>
              <Loader2 size={16} className="spin" /> Saving…
            </>
          ) : (
            <>
              <Save size={16} /> Save{" "}
              {dirtyCount
                ? `${dirtyCount} score${dirtyCount === 1 ? "" : "s"}`
                : "changes"}
            </>
          )}
        </button>
      </div>

      {error && (
        <div className="notice-card notice-error" role="alert">
          <AlertCircle size={17} />
          {error}
        </div>
      )}
      {saved && (
        <div className="notice-card notice-success" role="status">
          <CheckCircle2 size={17} />
          Scores saved successfully.
        </div>
      )}
      {hasInvalidScores && (
        <p className="field-hint field-hint-error">
          Scores must be between 0 and {maxScore}.
        </p>
      )}
      <p className="field-hint">
        Leave a cell blank to keep it unchanged. Scores are only saved when you
        choose Save.
      </p>
      {isLoading && (
        <div className="loading-state">
          <Loader2 size={18} className="spin" /> Loading roster…
        </div>
      )}
      {isError && (
        <div className="notice-card notice-error" role="alert">
          The class roster couldn’t be loaded. Try refreshing the page.
        </div>
      )}
      {data && (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Admission number</th>
                <th className="score-heading">Score / {maxScore}</th>
              </tr>
            </thead>
            <tbody>
              {data.roster.map((row) => {
                const invalid = invalidRow(row);
                const changed = row.student_id in edits;
                return (
                  <tr
                    key={row.student_id}
                    className={changed ? "row-edited" : undefined}
                  >
                    <td>
                      <strong>{row.name}</strong>
                    </td>
                    <td className="muted-cell">{row.admission_number}</td>
                    <td className="score-cell">
                      <input
                        type="number"
                        min={0}
                        max={maxScore}
                        step="0.01"
                        disabled={saveMutation.isPending}
                        inputMode="decimal"
                        aria-label={`Score for ${row.name}`}
                        aria-invalid={invalid}
                        className={
                          invalid ? "score-input score-invalid" : "score-input"
                        }
                        value={scoreFor(row)}
                        onChange={(event) => {
                          setSaved(false);
                          setEdits((current) => ({
                            ...current,
                            [row.student_id]: event.target.value,
                          }));
                        }}
                      />
                      <small>
                        {invalid && scoreFor(row) === ""
                          ? "Restore or replace the existing mark"
                          : invalid
                            ? "Enter 0 to " + maxScore
                            : changed
                              ? "Unsaved"
                              : scoreFor(row) === ""
                                ? "Missing"
                                : ""}
                      </small>
                    </td>
                  </tr>
                );
              })}
              {data.roster.length === 0 && (
                <tr>
                  <td colSpan={3} className="table-empty">
                    No students are currently enrolled in this class.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {data &&
        termId &&
        role &&
        ["PRINCIPAL", "SUPER_ADMIN"].includes(role) &&
        (dirtyCount || saveMutation.isPending ? (
          <p>Save changes before reviewing reports.</p>
        ) : (
          <Moderation term={termId} roster={data.roster} />
        ))}
    </section>
  );
}

export default GradeEntryGrid;
