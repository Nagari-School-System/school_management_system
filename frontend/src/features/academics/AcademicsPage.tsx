import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  BookOpen,
  ChevronDown,
  GraduationCap,
  Loader2,
} from "lucide-react";
import { api } from "../../services/api";
import { GradeEntryGrid } from "./GradeEntryGrid";

interface AssessmentOption {
  id: number;
  title: string;
  subject: string;
  class_name: string;
  term_id: number;
  term: string;
  max_score: number;
  date: string | null;
}

async function fetchAssessments() {
  const { data } = await api.get<{ results: AssessmentOption[] }>(
    "/academics/assessments/",
  );
  return data.results;
}

export function AcademicsPage() {
  const [assessmentId, setAssessmentId] = useState<number | null>(null);
  const {
    data = [],
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ["academics", "assessments"],
    queryFn: fetchAssessments,
  });
  const selectedAssessmentId = data.some((item) => item.id === assessmentId)
    ? assessmentId
    : (data[0]?.id ?? null);
  const selected = data.find((item) => item.id === selectedAssessmentId);
  const apiMessage = (
    error as { response?: { data?: { error?: string } } } | undefined
  )?.response?.data?.error;

  return (
    <section className="feature-page">
      <div className="page-intro">
        <h2>Academics</h2>
        <p>Choose an assessment to review its class roster and enter scores.</p>
      </div>
      <div className="surface-card assessment-picker">
        <div className="picker-icon">
          <BookOpen size={20} />
        </div>
        <label htmlFor="assessment-select">
          <span>Assessment</span>
          <div className="select-wrap">
            <select
              id="assessment-select"
              value={selectedAssessmentId ?? ""}
              onChange={(event) =>
                setAssessmentId(Number(event.target.value) || null)
              }
              disabled={isLoading || data.length === 0}
            >
              {data.map((assessment) => (
                <option value={assessment.id} key={assessment.id}>
                  {assessment.class_name} / {assessment.term} /{" "}
                  {assessment.subject} / {assessment.title}
                </option>
              ))}
            </select>
            <ChevronDown size={17} />
          </div>
        </label>
        {selected && (
          <div className="assessment-details">
            <span>
              <GraduationCap size={15} /> {selected.class_name}
            </span>
            <span>{selected.term}</span>
            <span>Out of {selected.max_score}</span>
          </div>
        )}
      </div>
      {isLoading && (
        <div className="surface-card loading-state">
          <Loader2 size={18} className="spin" /> Loading assessments…
        </div>
      )}
      {isError && (
        <div className="notice-card notice-error" role="alert">
          <AlertCircle size={17} />
          {apiMessage ??
            "Assessments couldn’t be loaded. Try again in a moment."}
        </div>
      )}
      {!isLoading && !isError && data.length === 0 && (
        <div className="empty-panel">
          <BookOpen size={26} />
          <h3>No assessments available</h3>
          <p>Once an assessment is assigned to you, it will appear here.</p>
        </div>
      )}
      {selectedAssessmentId && !isLoading && !isError && (
        <GradeEntryGrid
          key={selectedAssessmentId}
          assessmentId={selectedAssessmentId}
          termId={selected?.term_id}
        />
      )}
    </section>
  );
}
