import { useEffect, useState } from "react";
import { BookOpenCheck, CheckCircle2, Plus, RefreshCw } from "lucide-react";
import { useAuthStore } from "../../store/auth";
import { api } from "../../services/api";

interface Subject {
  id: number;
  name: string;
}
interface SetRow {
  id: number;
  title: string;
  subject: string;
  kind: string;
  status: string;
  rights_confirmed: boolean;
  questions: number;
}
interface BankData {
  topics: { id: number; name: string; subject_id: number }[];
  subjects: Subject[];
  sets: SetRow[];
}

function ClassSummary() {
  const [groups, setGroups] = useState<Subject[]>([]);
  const [group, setGroup] = useState("");
  const [topics, setTopics] = useState<
    {
      topic: string;
      subject: string;
      average_percentage: number | null;
      responses: number;
    }[]
  >([]);
  const [message, report] = useState("");
  useEffect(() => {
    api
      .get("/classes/")
      .then((r) => setGroups(r.data.results))
      .catch(() => report("Class list unavailable."));
  }, []);
  useEffect(() => {
    let current = true;
    setTopics([]);
    report("");
    if (group)
      api
        .get("/practice/teacher-summary/", { params: { class_id: group } })
        .then((r) => {
          if (current) {
            setTopics(r.data.topics);
            if (!r.data.topics.length) report("No topic results yet.");
          }
        })
        .catch(() => {
          if (current) report("Class results unavailable.");
        });
    return () => {
      current = false;
    };
  }, [group]);
  return (
    <section className="surface-card operations-card">
      <h3>Class topic results</h3>
      <label>
        Class{" "}
        <select value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="">Choose a class</option>
          {groups.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <p role="status">{message}</p>
      {topics.map((row) => (
        <p key={row.subject + row.topic}>
          {row.subject}, {row.topic},{" "}
          {row.average_percentage === null
            ? "No marks"
            : row.average_percentage + "%"}{" "}
          ({row.responses} marks)
        </p>
      ))}
    </section>
  );
}

export function QuestionBankPage() {
  const lead = useAuthStore((s) =>
    ["PRINCIPAL", "SUPER_ADMIN"].includes(s.user?.role || ""),
  );
  const [data, setData] = useState<BankData | null>(null);
  const [title, setTitle] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [selectedSet, setSelectedSet] = useState<number | null>(null);
  const [prompt, setPrompt] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [topic, setTopic] = useState("");
  const [options, setOptions] = useState("");
  const [source, setSource] = useState("");
  const [duration, setDuration] = useState("");
  const [explanation, setExplanation] = useState("");
  const load = async () => {
    try {
      const response = await api.get<BankData>("/practice/admin/sets/");
      setData(response.data);
      setSubjectId((old) => old || String(response.data.subjects[0]?.id ?? ""));
      setSelectedSet((old) => old ?? response.data.sets[0]?.id ?? null);
    } catch {
      setError("Question bank records could not be loaded.");
    }
  };
  useEffect(() => {
    void load();
  }, []);
  const createSet = async () => {
    if (!title || !subjectId) return;
    try {
      await api.post("/practice/admin/sets/", {
        title,
        subject_id: Number(subjectId),
        topic_id: Number(topic) || null,
        kind: duration ? "MOCK" : "PRACTICE",
        duration_minutes: duration ? Number(duration) : null,
        source_reference: source,
        rights_confirmed: rightsConfirmed,
      });
      setTitle("");
      await load();
    } catch {
      setError("The practice set could not be created.");
    }
  };
  const addQuestion = async () => {
    if (!selectedSet || !prompt || !answer) return;
    try {
      await api.post(`/practice/admin/sets/${selectedSet}/questions/`, {
        prompt,
        answer_key: answer.trim(),
        options: options
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
        explanation,
        licensed: true,
      });
      setPrompt("");
      setAnswer("");
      setOptions("");
      setExplanation("");
      await load();
    } catch {
      setError("The question could not be saved.");
    }
  };
  const approve = async (id: number) => {
    if (!window.confirm("Confirm this set has permission for student use?"))
      return;
    try {
      await api.post(`/practice/admin/sets/${id}/approve/`, {
        rights_confirmed: true,
      });
      await load();
    } catch {
      setError("Approval requires confirmed rights and licensed questions.");
    }
  };
  return (
    <section className="feature-page ng-bank">
      <div className="page-intro">
        <h2>Question bank</h2>
        <p>
          Create versioned learning sets, add sourced questions, and approve
          only licensed content for student use.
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
      <ClassSummary />
      <div className="operations-grid">
        <section className="surface-card operations-card">
          <BookOpenCheck size={20} />

          <h3>Create a practice set</h3>
          <label>
            Set title
            <input
              className="text-input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label>
            Source reference
            <input
              className="text-input"
              value={source}
              onChange={(e) => setSource(e.target.value)}
            />
          </label>
          <label>
            Mock minutes (blank for practice)
            <input
              className="text-input"
              type="number"
              min={1}
              max={300}
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
            />
          </label>
          <label>
            Subject
            <select
              value={subjectId}
              onChange={(event) => {
                setSubjectId(event.target.value);
                setTopic("");
              }}
            >
              {data?.subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Topic
            <select
              aria-label="Topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            >
              <option value="">Choose a topic</option>
              {data?.topics
                .filter((t) => t.subject_id === Number(subjectId))
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={rightsConfirmed}
              onChange={(event) => setRightsConfirmed(event.target.checked)}
            />{" "}
            Rights confirmed
          </label>
          <button
            className="button button-primary"
            type="button"
            onClick={() => void createSet()}
          >
            <Plus size={15} /> Create draft
          </button>
        </section>
        <section className="surface-card operations-card">
          <BookOpenCheck size={20} />

          <h3>Add a question</h3>
          <label>
            Practice set
            <select
              value={selectedSet ?? ""}
              onChange={(event) => setSelectedSet(Number(event.target.value))}
            >
              {data?.sets.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Question prompt
            <textarea
              className="text-input"
              rows={3}
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
            />
          </label>
          <label>
            Private answer key
            <input
              className="text-input"
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
            />
          </label>
          <label>
            Optional choices, comma separated
            <input
              className="text-input"
              value={options}
              onChange={(e) => setOptions(e.target.value)}
            />
          </label>
          <label>
            Explanation after submission
            <input
              className="text-input"
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
            />
          </label>
          <button
            className="button button-secondary"
            type="button"
            onClick={() => void addQuestion()}
          >
            Save licensed question
          </button>
        </section>
      </div>
      <div className="surface-card table-wrap">
        <table>
          <thead>
            <tr>
              <th>Set</th>
              <th>Status</th>
              <th>Questions</th>
              <th>Rights</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {data?.sets.map((item) => (
              <tr key={item.id}>
                <td>
                  <strong>{item.title}</strong>
                  <small>
                    {item.subject}, {item.kind}
                  </small>
                </td>
                <td>
                  {item.status === "DRAFT"
                    ? "Draft"
                    : item.status === "APPROVED"
                      ? "Approved"
                      : "Archived"}
                </td>
                <td>{item.questions}</td>
                <td>{item.rights_confirmed ? "Confirmed" : "Pending"}</td>
                <td>
                  {item.status === "APPROVED" ? (
                    <CheckCircle2 size={16} />
                  ) : !lead || item.status !== "DRAFT" ? (
                    "Review required"
                  ) : (
                    <button
                      className="button button-secondary"
                      type="button"
                      onClick={() => void approve(item.id)}
                    >
                      Approve
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
