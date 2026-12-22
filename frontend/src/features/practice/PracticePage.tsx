import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Clock3,
  LockKeyhole,
  RefreshCw,
  Send,
} from "lucide-react";
import { api } from "../../services/api";

interface PracticeSet {
  id: number;
  title: string;
  subject: string;
  topic: string | null;
  kind: "PRACTICE" | "MOCK";
  version: number;
  duration_minutes: number | null;
  question_count: number;
}
interface AttemptQuestion {
  id: number;
  position: number;
  prompt: string;
  options: string[];
  points: number;
  answer: unknown;
  is_correct?: boolean;
  explanation?: string;
}
interface Attempt {
  id: number;
  status: "IN_PROGRESS" | "SUBMITTED" | "TIMED_OUT";
  set: { id: number; title: string; kind: string };
  expires_at: string | null;
  score: number | null;
  max_score: number;
  questions: AttemptQuestion[];
}
interface Reading {
  id: number;
  title: string;
  subject: string;
  topic: string | null;
  reading_level: string;
  body: string;
}
interface WeeklyPlan {
  week_start: string;
  focus_topics: { subject: string; topic: string | null; percentage: number }[];
  exam_dates: { subject: string; exam: string; date: string }[];
  suggestions: string[];
}

function Coach({ attempt, question }: { attempt: number; question: number }) {
  const [text, show] = useState("");
  const [hint, seen] = useState(false);
  async function ask(stage: string) {
    try {
      const response = await api.post(
        "/coach/" + attempt + "/" + question + "/" + stage + "/",
      );
      show(response.data.text);
      seen(true);
    } catch {
      show("Coach unavailable. Continue practice or ask your teacher.");
    }
  }
  return (
    <aside>
      <button className="button" onClick={() => ask(hint ? "explain" : "hint")}>
        {hint ? "Explain the reasoning" : "Ask for a hint"}
      </button>
      <p role="status">{text}</p>
    </aside>
  );
}

export function PracticePage() {
  const [sets, setSets] = useState<PracticeSet[]>([]);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [plan, setPlan] = useState<WeeklyPlan | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [current, setCurrent] = useState(0);
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const [setsResponse, readingsResponse, planResponse] = await Promise.all([
        api.get<{ results: PracticeSet[] }>("/practice/sets/"),
        api.get<{ results: Reading[] }>("/practice/readings/"),
        api.get<WeeklyPlan>("/practice/weekly-plan/"),
      ]);
      setSets(setsResponse.data.results);
      setReadings(readingsResponse.data.results);
      setPlan(planResponse.data);
    } catch {
      setError("Approved learning materials could not be loaded.");
    } finally {
      setLoading(false);
    }
  };
  const [seconds, tick] = useState(0);
  useEffect(() => {
    let active = true;
    const resume = new URLSearchParams(location.search).get("resume");
    if (resume && /^\d+$/.test(resume)) {
      api
        .get<Attempt>("/practice/attempts/" + resume + "/")
        .then(({ data }) => {
          if (active) {
            setAttempt(data);
            setCurrent(
              Math.max(
                0,
                data.questions.findIndex((q) => !q.answer),
              ),
            );
            setLoading(false);
          }
        })
        .catch(() => {
          if (active) {
            setError(
              "Unable to resume this attempt. Retry to see available sets.",
            );
            setLoading(false);
          }
        });
    } else void load();
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!attempt?.expires_at || attempt.status !== "IN_PROGRESS") return;
    const end = Date.parse(attempt.expires_at);
    const update = () =>
      tick(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [attempt?.expires_at, attempt?.status]);
  const question = attempt?.questions[current];
  const selectedAnswer = useMemo(() => question?.answer, [question]);
  useEffect(() => {
    setAnswer(typeof selectedAnswer === "string" ? selectedAnswer : "");
  }, [selectedAnswer, current, attempt?.id]);
  const start = async (setId: number) => {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post<Attempt>("/practice/attempts/", {
        set_id: setId,
      });
      setAttempt(data);
      setCurrent(0);
    } catch {
      setError("This learning set could not be started. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const dirty =
    attempt?.status === "IN_PROGRESS" &&
    answer.trim() !== String(selectedAnswer ?? "");
  const save = async () => {
    if (!attempt || !question || !dirty) return true;
    setBusy(true);
    setError("");
    try {
      await api.patch(`/practice/attempts/${attempt.id}/`, {
        question_id: question.id,
        answer: answer.trim(),
      });
      setAttempt((old) =>
        old
          ? {
              ...old,
              questions: old.questions.map((item) =>
                item.id === question.id
                  ? { ...item, answer: answer.trim() }
                  : item,
              ),
            }
          : old,
      );
      return true;
    } catch {
      setError(
        "Your answer was not saved. Check the connection and retry before continuing.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (!dirty || busy || error) return;
    const timer = window.setTimeout(() => void save(), 800);
    return () => window.clearTimeout(timer);
  }, [answer, current, dirty, busy, error]);
  const move = async (offset: number) => {
    if (await save()) setCurrent((i) => i + offset);
  };
  const submit = async () => {
    if (!attempt || !(await save())) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post<Attempt>(
        `/practice/attempts/${attempt.id}/submit/`,
      );
      setAttempt(data);
    } catch (err) {
      const closed = (err as { response?: { data?: { attempt?: Attempt } } })
        .response?.data?.attempt;
      if (closed) setAttempt(closed);
      else
        setError(
          "The attempt could not be submitted. It remains available for retry.",
        );
    } finally {
      setBusy(false);
    }
  };
  if (attempt)
    return (
      <section className="feature-page">
        {attempt.expires_at && attempt.status === "IN_PROGRESS" && (
          <strong role="timer">
            {seconds
              ? Math.floor(seconds / 60) +
                " min " +
                (seconds % 60) +
                " sec remaining"
              : "Time expired. Reload to check the final result."}
          </strong>
        )}
        <div className="page-intro">
          <h2>{attempt.set.title}</h2>
          <p>
            {attempt.status === "IN_PROGRESS"
              ? "Save each answer as you go. You can resume after a connection drop."
              : `Score: ${attempt.score ?? 0} / ${attempt.max_score}`}
          </p>
        </div>
        {error && (
          <div className="notice-card notice-error" role="alert">
            {error}
          </div>
        )}
        {import.meta.env.VITE_COACH_PILOT === "1" &&
          attempt.set.kind === "PRACTICE" &&
          attempt.status === "IN_PROGRESS" &&
          question &&
          Boolean(question.answer) && (
            <Coach
              key={question.id}
              attempt={attempt.id}
              question={question.id}
            />
          )}
        <div className="surface-card practice-banner">
          <div>
            <span className="section-kicker">
              {attempt.status === "IN_PROGRESS"
                ? "Attempt in progress"
                : "Review"}
            </span>
            <h3>{attempt.questions.length} questions</h3>
            <p>
              {attempt.status === "IN_PROGRESS"
                ? "Answers and hints remain private until you submit."
                : "Correct answers and explanations are now available."}
            </p>
          </div>
          <LockKeyhole size={28} />
        </div>
        {question && (
          <article className="surface-card practice-question">
            <div className="practice-meta">
              <span>
                Question {current + 1} of {attempt.questions.length}
              </span>
              <span>
                {question.points} point{question.points === 1 ? "" : "s"}
              </span>
            </div>
            <h3>{question.prompt}</h3>
            {question.options?.length ? (
              <div className="practice-options">
                {question.options.map((option) => (
                  <label key={option}>
                    <input
                      type="radio"
                      name={`question-${question.id}`}
                      value={option}
                      checked={answer === option}
                      disabled={busy || attempt.status !== "IN_PROGRESS"}
                      onChange={(event) => setAnswer(event.target.value)}
                    />{" "}
                    {option}
                  </label>
                ))}
              </div>
            ) : (
              <textarea
                className="text-input practice-answer"
                value={answer}
                disabled={busy || attempt.status !== "IN_PROGRESS"}
                onChange={(event) => setAnswer(event.target.value)}
                aria-label="Your answer"
                placeholder="Type your answer"
                rows={4}
              />
            )}
            {attempt.status !== "IN_PROGRESS" && (
              <div
                className={
                  question.is_correct
                    ? "notice-card notice-success"
                    : "notice-card notice-error"
                }
              >
                <CheckCircle2 size={16} />{" "}
                {question.is_correct ? "Correct" : "Not correct"}.{" "}
                {question.explanation}
              </div>
            )}
            <div className="practice-actions">
              {attempt.status === "IN_PROGRESS" ? (
                <>
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() => void save()}
                    disabled={busy || !answer.trim()}
                  >
                    Save answer
                  </button>
                  <button
                    className="button button-primary"
                    type="button"
                    onClick={() => void submit()}
                    disabled={busy}
                  >
                    <Send size={16} /> Submit attempt
                  </button>
                </>
              ) : (
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => {
                    setAttempt(null);
                    void load();
                  }}
                >
                  Back to learning sets
                </button>
              )}
              <div>
                <button
                  className="text-button"
                  type="button"
                  disabled={busy || current === 0}
                  onClick={() => void move(-1)}
                >
                  Previous
                </button>
                <button
                  className="text-button"
                  type="button"
                  disabled={busy || current === attempt.questions.length - 1}
                  onClick={() => void move(1)}
                >
                  Next
                </button>
              </div>
            </div>
          </article>
        )}
      </section>
    );
  return (
    <section className="feature-page">
      <div className="page-intro">
        <h2>Practice and revision</h2>
        <p>
          Choose an approved subject area, continue a saved attempt, and review
          feedback after submission.
        </p>
      </div>
      {error && (
        <div className="notice-card notice-error" role="alert">
          {error}{" "}
          <button className="text-button" onClick={() => void load()}>
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      )}
      <div className="practice-banner surface-card">
        <div>
          <span className="section-kicker">Safe learning mode</span>
          <h3>Practice stays separate from released results</h3>
          <p>
            Only rights-confirmed, teacher-approved questions appear here.
            Answers and explanations stay hidden until review.
          </p>
        </div>
        <LockKeyhole size={28} />
      </div>
      <div className="practice-grid">
        {loading ? (
          <div className="surface-card empty-state">
            Loading learning sets...
          </div>
        ) : sets.length ? (
          sets.map((item) => (
            <article className="surface-card practice-card" key={item.id}>
              <BookOpen size={20} />
              <span className="section-kicker">
                {item.subject}
                {item.topic ? ` - ${item.topic}` : ""}
              </span>
              <h3>{item.title}</h3>
              <p>
                {item.kind === "MOCK"
                  ? `Timed mock - ${item.duration_minutes ?? "no"} minute limit`
                  : "Self-paced practice"}{" "}
                · Version {item.version}
              </p>
              <div className="practice-meta">
                <span>
                  <Clock3 size={14} /> {item.question_count} questions
                </span>
                <span>
                  <CheckCircle2 size={14} /> Approved
                </span>
              </div>
              <button
                type="button"
                className="button button-secondary"
                disabled={busy}
                onClick={() => void start(item.id)}
              >
                Start {item.kind === "MOCK" ? "mock" : "practice"}
              </button>
            </article>
          ))
        ) : (
          <div className="surface-card empty-state">
            <BookOpen size={28} />
            <h3>No approved practice sets</h3>
            <p>Your teacher has not released a learning set yet.</p>
          </div>
        )}
      </div>
      {plan && (
        <div className="practice-grid practice-support-grid">
          <article className="surface-card">
            <span className="section-kicker">Weekly revision plan</span>
            <h3>Focus for this week</h3>
            {plan.focus_topics.length ? (
              plan.focus_topics.map((item) => (
                <p key={`${item.subject}-${item.topic}`}>
                  {item.subject}
                  {item.topic ? ` · ${item.topic}` : ""} — {item.percentage}%
                  recent score
                </p>
              ))
            ) : (
              <p>No weak topics identified from released results.</p>
            )}
            <ul>
              {plan.suggestions.map((suggestion) => (
                <li key={suggestion}>{suggestion}</li>
              ))}
            </ul>
          </article>
          <article className="surface-card">
            <span className="section-kicker">Reading room</span>
            <h3>Approved passages</h3>
            {readings.length ? (
              readings.map((item) => (
                <details key={item.id}>
                  <summary>
                    {item.title} · {item.subject}
                  </summary>
                  <p>{item.body}</p>
                </details>
              ))
            ) : (
              <p>No approved reading passages yet.</p>
            )}
            {plan.exam_dates.length > 0 && (
              <>
                <span className="section-kicker">Upcoming exams</span>
                {plan.exam_dates.map((item) => (
                  <p key={`${item.subject}-${item.date}`}>
                    {item.subject} · {item.date}
                  </p>
                ))}
              </>
            )}
          </article>
        </div>
      )}
    </section>
  );
}
