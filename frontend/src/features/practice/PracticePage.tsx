import { useEffect, useMemo, useState } from "react";
import { BookOpen, CheckCircle2, Clock3, LockKeyhole, RefreshCw, Send } from "lucide-react";
import { api } from "../../services/api";
import { PageLoading } from "../../components/PageLoading";

interface PracticeSet { id: number; title: string; subject: string; topic: string | null; kind: "PRACTICE" | "MOCK"; version: number; duration_minutes: number | null; question_count: number }
interface AttemptQuestion { id: number; position: number; prompt: string; options: string[]; points: number; answer: unknown; is_correct?: boolean; explanation?: string }
interface Attempt { id: number; status: "IN_PROGRESS" | "SUBMITTED" | "TIMED_OUT"; set: { id: number; title: string; kind: string }; expires_at: string | null; score: number | null; max_score: number; questions: AttemptQuestion[] }
interface Reading { id: number; title: string; subject: string; topic: string | null; reading_level: string; body: string }
interface WeeklyPlan { week_start: string; focus_topics: { subject: string; topic: string | null; percentage: number }[]; exam_dates: { subject: string; exam: string; date: string }[]; suggestions: string[] }
interface AttemptSummary { id: number; set_id: number; title: string; subject: string; status: "IN_PROGRESS" | "SUBMITTED" | "TIMED_OUT"; score: number | null; max_score: number; started_at: string }

export function PracticePage() {
  const [sets, setSets] = useState<PracticeSet[]>([]);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [plan, setPlan] = useState<WeeklyPlan | null>(null);
  const [attempts, setAttempts] = useState<AttemptSummary[]>([]);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [current, setCurrent] = useState(0);
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [saveStatus, setSaveStatus] = useState("");
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());
  const load = async () => { setLoading(true); setError(""); try { const [setsResponse, readingsResponse, planResponse, attemptsResponse] = await Promise.all([api.get<{ results: PracticeSet[] }>("/practice/sets/"), api.get<{ results: Reading[] }>("/practice/readings/"), api.get<WeeklyPlan>("/practice/weekly-plan/"), api.get<{ results: AttemptSummary[] }>("/practice/attempts/")]); setSets(setsResponse.data.results); setReadings(readingsResponse.data.results); setPlan(planResponse.data); setAttempts(attemptsResponse.data.results); } catch { setError("Approved learning materials could not be loaded."); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, []);
  const question = attempt?.questions[current];
  const secondsRemaining = attempt?.expires_at ? Math.max(0, Math.ceil((new Date(attempt.expires_at).getTime() - now) / 1000)) : null;
  useEffect(() => {
    if (!attempt?.expires_at || attempt.status !== "IN_PROGRESS") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [attempt?.expires_at, attempt?.status]);
  useEffect(() => {
    if (!attempt || attempt.status !== "IN_PROGRESS" || secondsRemaining !== 0) return;
    api.get<Attempt>(`/practice/attempts/${attempt.id}/`).then(({ data }) => setAttempt(data)).catch(() => setError("The mock timer expired. Reconnect to confirm its final status."));
  }, [attempt?.id, attempt?.status, secondsRemaining]);
  const selectedAnswer = useMemo(() => question?.answer, [question]);
  useEffect(() => { setAnswer(typeof selectedAnswer === "string" ? selectedAnswer : ""); }, [selectedAnswer, current]);
  const start = async (setId: number) => { setBusy(true); setError(""); try { const { data } = await api.post<Attempt>("/practice/attempts/", { set_id: setId }); setAttempt(data); setCurrent(0); } catch { setError("This learning set could not be started. Try again."); } finally { setBusy(false); } };
  const resume = async (attemptId: number) => { setBusy(true); setError(""); try { const { data } = await api.get<Attempt>(`/practice/attempts/${attemptId}/`); setAttempt(data); setCurrent(0); } catch { setError("The saved attempt could not be resumed. Retry when you are connected."); } finally { setBusy(false); } };
  const save = async (): Promise<boolean> => { if (!attempt || !question || !answer.trim() || answer.trim() === String(question.answer ?? "")) return true; setBusy(true); setSaveStatus("Saving answer…"); setError(""); try { await api.patch(`/practice/attempts/${attempt.id}/`, { question_id: question.id, answer: answer.trim() }); setAttempt((old) => old ? { ...old, questions: old.questions.map((item) => item.id === question.id ? { ...item, answer: answer.trim() } : item) } : old); setSaveStatus("Answer saved"); return true; } catch { setSaveStatus("Answer not saved"); setError("Your answer was not saved. Check the connection and retry."); return false; } finally { setBusy(false); } };
  useEffect(() => {
    if (!attempt || attempt.status !== "IN_PROGRESS" || !question || !answer.trim() || answer.trim() === String(question.answer ?? "")) return;
    const timer = window.setTimeout(async () => {
      setBusy(true); setSaveStatus("Saving answer…");
      try {
        await api.patch(`/practice/attempts/${attempt.id}/`, { question_id: question.id, answer: answer.trim() });
        setAttempt((old) => old ? { ...old, questions: old.questions.map((item) => item.id === question.id ? { ...item, answer: answer.trim() } : item) } : old);
        setSaveStatus("Answer saved");
      } catch { setSaveStatus("Answer not saved"); setError("Your answer was not saved. Check the connection and retry."); }
      finally { setBusy(false); }
    }, 650);
    return () => window.clearTimeout(timer);
  }, [answer, attempt?.id, attempt?.status, question?.id, question?.answer]);
  const submit = async () => { if (!attempt) return; if (answer.trim() && question && answer.trim() !== String(question.answer ?? "") && !(await save())) return; setBusy(true); setError(""); try { const { data } = await api.post<Attempt>(`/practice/attempts/${attempt.id}/submit/`); setAttempt(data); } catch { setError("The attempt could not be submitted. It remains available for retry."); } finally { setBusy(false); } };
  if (attempt) return <section className="feature-page">
    <div className="page-intro"><span className="eyebrow">{attempt.set.kind === "MOCK" ? "Timed mock" : "Practice attempt"}</span><h2>{attempt.set.title}</h2><p>{attempt.status === "IN_PROGRESS" ? "Save each answer as you go. You can resume after a connection drop." : `Score: ${attempt.score ?? 0} / ${attempt.max_score}`}</p></div>
    {error && <div className="notice-card notice-error" role="alert">{error}</div>}
    <div className="surface-card practice-banner"><div><span className="section-kicker">{attempt.status === "IN_PROGRESS" ? "Attempt in progress" : attempt.status === "TIMED_OUT" ? "Time expired" : "Review"}</span><h3>{attempt.questions.length} questions</h3><p>{attempt.status === "IN_PROGRESS" ? "Answers and hints remain private until you submit." : attempt.status === "TIMED_OUT" ? "This mock timed out. Your saved responses remain available for review." : "Correct answers and explanations are now available."}</p>{secondsRemaining !== null && attempt.status === "IN_PROGRESS" && <strong className={secondsRemaining < 60 ? "practice-countdown urgent" : "practice-countdown"} role="timer" aria-label={`${Math.floor(secondsRemaining / 60)} minutes and ${secondsRemaining % 60} seconds remaining`}>{Math.floor(secondsRemaining / 60).toString().padStart(2, "0")}:{(secondsRemaining % 60).toString().padStart(2, "0")} remaining</strong>}</div><LockKeyhole size={28} /></div>
    {question && <article className="surface-card practice-question"><div className="practice-meta"><span>Question {current + 1} of {attempt.questions.length}</span><span>{question.points} point{question.points === 1 ? "" : "s"}</span>{attempt.status === "IN_PROGRESS" && <span role="status" aria-live="polite">{saveStatus || "Changes save automatically"}</span>}</div><h3>{question.prompt}</h3>{question.options?.length ? <div className="practice-options">{question.options.map((option) => <label key={option}><input type="radio" name={`question-${question.id}`} value={option} checked={answer === option} disabled={attempt.status !== "IN_PROGRESS"} onChange={(event) => setAnswer(event.target.value)} /> {option}</label>)}</div> : <textarea className="text-input practice-answer" value={answer} disabled={attempt.status !== "IN_PROGRESS"} onChange={(event) => setAnswer(event.target.value)} placeholder="Type your answer" rows={4} />}{attempt.status !== "IN_PROGRESS" && <div className={question.is_correct ? "notice-card notice-success" : "notice-card notice-error"}><CheckCircle2 size={16} /> {question.is_correct ? "Correct" : "Not correct"}. {question.explanation}</div>}<div className="practice-actions">{attempt.status === "IN_PROGRESS" ? <><button className="button button-secondary" type="button" onClick={() => void save()} disabled={busy || !answer.trim()}>Save answer</button><button className="button button-primary" type="button" onClick={() => void submit()} disabled={busy}><Send size={16} /> Submit attempt</button></> : <button className="button button-secondary" type="button" onClick={() => { setAttempt(null); void load(); }}>Back to learning sets</button>}<div><button className="text-button" type="button" disabled={current === 0} onClick={() => setCurrent((value) => value - 1)}>Previous</button><button className="text-button" type="button" disabled={current === attempt.questions.length - 1} onClick={() => setCurrent((value) => value + 1)}>Next</button></div></div></article>}
  </section>;
  return <section className="feature-page student-practice-page">
    <div className="page-intro"><span className="eyebrow">Practice &amp; revision</span><h2>Learning workspace</h2><p>Choose an approved subject area, continue a saved attempt, and review feedback after submission.</p></div>
    {error && <div className="notice-card notice-error" role="alert">{error} <button className="text-button" onClick={() => void load()}><RefreshCw size={14} /> Retry</button></div>}
    <div className="practice-banner surface-card student-practice-banner"><div><span className="section-kicker">Safe learning mode</span><h3>Practice stays separate from released results</h3><p>Only rights-confirmed, teacher-approved questions appear here. Answers and explanations stay hidden until review.</p></div><LockKeyhole size={28} /></div>
    {!loading && attempts.some((item) => item.status === "IN_PROGRESS") && <section className="surface-card resume-attempts student-practice-resume"><span className="section-kicker">Continue learning</span><h3>Saved attempts</h3>{attempts.filter((item) => item.status === "IN_PROGRESS").map((item) => <div className="compact-row" key={item.id}><span>{item.title}<small>{item.subject} · Started {new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeZone: "Africa/Lagos" }).format(new Date(item.started_at))}</small></span><button className="button button-secondary" type="button" disabled={busy} onClick={() => void resume(item.id)}>Resume</button></div>)}</section>}
    {loading ? <PageLoading label="Loading approved practice sets" variant="cards" rows={3} /> : <div className="practice-grid student-practice-grid">{sets.length ? sets.map((item, index) => <article className={`surface-card practice-card student-practice-card${index === 0 ? " is-featured" : ""}`} key={item.id}><BookOpen size={20} /><span className="section-kicker">{item.subject}{item.topic ? ` - ${item.topic}` : ""}</span><h3>{item.title}</h3><p>{item.kind === "MOCK" ? `Timed mock - ${item.duration_minutes ?? "no"} minute limit` : "Self-paced practice"} · Version {item.version}</p><div className="practice-meta"><span><Clock3 size={14} /> {item.question_count} questions</span><span><CheckCircle2 size={14} /> Approved</span></div><button type="button" className="button button-secondary" disabled={busy} onClick={() => void start(item.id)}>Start {item.kind === "MOCK" ? "mock" : "practice"}</button></article>) : <div className="surface-card empty-state"><BookOpen size={28} /><h3>No approved practice sets</h3><p>Your teacher has not released a learning set yet.</p></div>}</div>}
    {plan && <div className="practice-grid practice-support-grid student-practice-support"><article className="surface-card"><span className="section-kicker">Weekly revision plan</span><h3>Focus for this week</h3>{plan.focus_topics.length ? plan.focus_topics.map((item) => <p key={`${item.subject}-${item.topic}`}>{item.subject}{item.topic ? ` · ${item.topic}` : ""} — {item.percentage}% recent score</p>) : <p>No weak topics identified from released results.</p>}<ul>{plan.suggestions.map((suggestion) => <li key={suggestion}>{suggestion}</li>)}</ul></article><article className="surface-card"><span className="section-kicker">Reading room</span><h3>Approved passages</h3>{readings.length ? readings.map((item) => <details key={item.id}><summary>{item.title} · {item.subject}</summary><p>{item.body}</p></details>) : <p>No approved reading passages yet.</p>}{plan.exam_dates.length > 0 && <><span className="section-kicker">Upcoming exams</span>{plan.exam_dates.map((item) => <p key={`${item.subject}-${item.date}`}>{item.subject} · {item.date}</p>)}</>}</article></div>}
  </section>;
}
