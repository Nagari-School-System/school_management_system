import { useEffect, useMemo, useState } from "react";
import { BookOpenCheck, CheckCircle2, Plus, RefreshCw } from "lucide-react";
import { api } from "../../services/api";
import { useAuthStore } from "../../store/auth";
import { PageLoading } from "../../components/PageLoading";

interface Subject { id: number; name: string }
interface Topic { id: number; name: string; subject_id: number }
interface SetRow { id: number; title: string; subject: string; topic: string | null; kind: string; status: string; version: number; duration_minutes: number | null; rights_confirmed: boolean; questions: number }
interface BankData { subjects: Subject[]; topics: Topic[]; sets: SetRow[] }
const message = (error: unknown, fallback: string) => (error as { response?: { data?: { error?: string } } }).response?.data?.error ?? fallback;

export function QuestionBankPage() {
  const role = useAuthStore((state) => state.user?.role);
  const isApprover = role === "SUPER_ADMIN" || role === "PRINCIPAL";
  const [data, setData] = useState<BankData | null>(null);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState(""); const [subjectId, setSubjectId] = useState(""); const [topicId, setTopicId] = useState("");
  const [kind, setKind] = useState("PRACTICE"); const [duration, setDuration] = useState(""); const [source, setSource] = useState(""); const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [selectedSet, setSelectedSet] = useState<number | null>(null); const [prompt, setPrompt] = useState(""); const [options, setOptions] = useState(""); const [answerKey, setAnswerKey] = useState(""); const [explanation, setExplanation] = useState(""); const [points, setPoints] = useState("1"); const [licensed, setLicensed] = useState(false);
  const [error, setError] = useState(""); const [success, setSuccess] = useState(""); const [busy, setBusy] = useState(false);
  const load = async () => { setLoading(true); setError(""); try { const response = await api.get<BankData>("/practice/admin/sets/"); setData(response.data); setSubjectId((old) => old || String(response.data.subjects[0]?.id ?? "")); setSelectedSet((old) => old && response.data.sets.some((item) => item.id === old && item.status !== "APPROVED") ? old : response.data.sets.find((item) => item.status !== "APPROVED")?.id ?? null); } catch (err) { setError(message(err, "Question bank records could not be loaded.")); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, []);
  const visibleTopics = useMemo(() => data?.topics.filter((item) => String(item.subject_id) === subjectId) ?? [], [data, subjectId]);
  const createSet = async () => {
    if (!title.trim() || !subjectId) { setError("Enter a title and choose an assigned subject."); return; }
    if (kind === "MOCK" && (!duration || Number(duration) < 1)) { setError("Enter a timed mock duration of at least one minute."); return; }
    setBusy(true); setError(""); setSuccess("");
    try { await api.post("/practice/admin/sets/", { title: title.trim(), subject_id: Number(subjectId), topic_id: topicId ? Number(topicId) : null, kind, duration_minutes: kind === "MOCK" ? Number(duration) : null, source_reference: source.trim(), rights_confirmed: rightsConfirmed }); setTitle(""); setSource(""); setRightsConfirmed(false); setSuccess("Draft set created."); await load(); }
    catch (err) { setError(message(err, "The practice set could not be created.")); } finally { setBusy(false); }
  };
  const addQuestion = async () => {
    if (!selectedSet || !prompt.trim() || !answerKey.trim()) { setError("Choose a set and enter the question and answer key."); return; }
    const parsedOptions = options.split("\n").map((item) => item.trim()).filter(Boolean);
    if (!Number.isInteger(Number(points)) || Number(points) < 1) { setError("Points must be a whole number greater than zero."); return; }
    setBusy(true); setError(""); setSuccess("");
    try { await api.post(`/practice/admin/sets/${selectedSet}/questions/`, { prompt: prompt.trim(), answer_key: answerKey.trim(), options: parsedOptions, explanation: explanation.trim(), points: Number(points), licensed }); setPrompt(""); setOptions(""); setAnswerKey(""); setExplanation(""); setPoints("1"); setLicensed(false); setSuccess("Question saved to the selected draft."); await load(); }
    catch (err) { setError(message(err, "The question could not be saved.")); } finally { setBusy(false); }
  };
  const approve = async (id: number) => { setBusy(true); setError(""); setSuccess(""); try { await api.post(`/practice/admin/sets/${id}/approve/`); setSuccess("Practice set approved for students."); await load(); } catch (err) { setError(message(err, "Approval requires confirmed content rights and a license for every question.")); } finally { setBusy(false); } };

  return <section className="feature-page">
    <div className="page-intro"><span className="eyebrow">Academic content control</span><h2>Question bank</h2><p>Create versioned learning sets, add sourced questions, and approve only licensed content for student use.</p></div>
    {error && <div className="notice-card notice-error" role="alert">{error} <button className="text-button" onClick={() => void load()}><RefreshCw size={14} /> Retry</button></div>}
    {success && <div className="notice-card notice-success" role="status"><CheckCircle2 size={16} />{success}</div>}
    {loading && !data && <PageLoading label="Loading question bank" variant="detail" rows={5} />}
    {!loading && !data && <div className="empty-panel"><BookOpenCheck size={26} /><h3>Question bank unavailable</h3><p>Retry to load assigned subjects and draft sets.</p><button className="button button-secondary" type="button" onClick={() => void load()}>Retry</button></div>}
    {data && <>
    <div className="operations-grid">
      <section className="surface-card operations-card"><BookOpenCheck size={20} /><span className="section-kicker">New set</span><h3>Prepare an approval candidate</h3>
        <label className="field-label" htmlFor="set-title">Set title</label><input id="set-title" className="text-input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Set title" />
        <label className="field-label" htmlFor="set-subject">Assigned subject</label><select id="set-subject" value={subjectId} onChange={(event) => { setSubjectId(event.target.value); setTopicId(""); }} disabled={!data?.subjects.length}><option value="">Choose a subject</option>{data?.subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select>
        <label className="field-label" htmlFor="set-topic">Topic (optional)</label><select id="set-topic" value={topicId} onChange={(event) => setTopicId(event.target.value)}><option value="">No topic</option>{visibleTopics.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}</select>
        <label className="field-label" htmlFor="set-kind">Set type</label><select id="set-kind" value={kind} onChange={(event) => setKind(event.target.value)}><option value="PRACTICE">Practice</option><option value="MOCK">Timed mock</option></select>
        {kind === "MOCK" && <><label className="field-label" htmlFor="set-duration">Duration in minutes</label><input id="set-duration" className="text-input" type="number" min="1" value={duration} onChange={(event) => setDuration(event.target.value)} /></>}
        <label className="field-label" htmlFor="set-source">Source reference</label><input id="set-source" className="text-input" value={source} onChange={(event) => setSource(event.target.value)} placeholder="Book, author, or original material" />
        {isApprover && <label className="check-field"><input type="checkbox" checked={rightsConfirmed} onChange={(event) => setRightsConfirmed(event.target.checked)} /> Content rights confirmed</label>}
        <p className="field-hint">Teachers can prepare drafts for assigned subjects. Academic administrators confirm rights and approve sets.</p><button className="button button-primary" type="button" disabled={busy || !data?.subjects.length} onClick={() => void createSet()}><Plus size={15} /> Create draft</button>
      </section>
      <section className="surface-card operations-card"><BookOpenCheck size={20} /><span className="section-kicker">Add question</span><h3>Selected set</h3>
        <label className="field-label" htmlFor="question-set">Draft set</label><select id="question-set" value={selectedSet ?? ""} onChange={(event) => setSelectedSet(Number(event.target.value) || null)}><option value="">Choose a set</option>{data?.sets.filter((item) => item.status !== "APPROVED").map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select>
        <label className="field-label" htmlFor="question-prompt">Question prompt</label><textarea id="question-prompt" className="text-input" rows={3} value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Question prompt" />
        <label className="field-label" htmlFor="question-options">Options (one per line, optional)</label><textarea id="question-options" className="text-input" rows={3} value={options} onChange={(event) => setOptions(event.target.value)} placeholder="Option A\nOption B" />
        <label className="field-label" htmlFor="question-answer">Answer key</label><input id="question-answer" className="text-input" value={answerKey} onChange={(event) => setAnswerKey(event.target.value)} placeholder="Correct option or answer" />
        <label className="field-label" htmlFor="question-explanation">Explanation</label><textarea id="question-explanation" className="text-input" rows={2} value={explanation} onChange={(event) => setExplanation(event.target.value)} placeholder="Shown after the attempt is submitted" />
        <label className="field-label" htmlFor="question-points">Points</label><input id="question-points" className="text-input" type="number" min="1" step="1" value={points} onChange={(event) => setPoints(event.target.value)} />
        <label className="check-field"><input type="checkbox" checked={licensed} onChange={(event) => setLicensed(event.target.checked)} /> This question is licensed for use</label>
        <p className="field-hint">Approval is blocked until the set’s content rights are confirmed and every included question is licensed.</p><button className="button button-secondary" type="button" disabled={busy || !selectedSet} onClick={() => void addQuestion()}>Save question</button>
      </section>
    </div>
    <div className="surface-card table-wrap"><table><thead><tr><th>Set</th><th>Status</th><th>Questions</th><th>Rights</th><th>Action</th></tr></thead><tbody>{data?.sets.map((item) => <tr key={item.id}><td><strong>{item.title}</strong><small>{item.subject}{item.topic ? ` · ${item.topic}` : ""} · {item.kind} · v{item.version}{item.duration_minutes ? ` · ${item.duration_minutes} min` : ""}</small></td><td>{item.status}</td><td>{item.questions}</td><td>{item.rights_confirmed ? "Confirmed" : "Pending"}</td><td>{item.status === "APPROVED" ? <CheckCircle2 size={16} aria-label="Approved" /> : isApprover ? <button className="button button-secondary" type="button" disabled={busy} onClick={() => void approve(item.id)}>Approve</button> : <span>Awaiting administrator approval</span>}</td></tr>)}{data && !data.sets.length && <tr><td colSpan={5}>No practice sets yet.</td></tr>}</tbody></table></div>
    </>}
  </section>;
}
