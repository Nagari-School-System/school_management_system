import { useEffect, useRef, useState } from "react";
import { AxiosError } from "axios";
import { CalendarRange, RefreshCcw, CalendarPlus } from "lucide-react";
import { api } from "../../services/api";
import { useAuthStore } from "../../store/auth";
import type {
  ApiError,
  GenerateTimetableResult,
  Role,
  TimetableEntry,
  TimetablePeriod,
} from "../../types";

interface TermOption {
  id: number;
  name: string;
  session: string;
}
interface ClassOption {
  id: number;
  name: string;
}

const DAY_LABELS: Record<number, string> = {
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
};
const SCHEDULING_ROLES: Role[] = ["SUPER_ADMIN", "PRINCIPAL"];

export function TimetableView() {
  const role = useAuthStore((state) => state.user?.role);
  const canGenerate = role ? SCHEDULING_ROLES.includes(role) : false;

  const [terms, setTerms] = useState<TermOption[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [termId, setTermId] = useState<number | null>(null);
  const [classId, setClassId] = useState<number | "">("");
  const [teacherFilter, setTeacherFilter] = useState("");
  const [roomFilter, setRoomFilter] = useState("");
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [periods, setPeriods] = useState<TimetablePeriod[]>([]);
  const [summary, setSummary] = useState<GenerateTimetableResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    api
      .get<{ results: TermOption[] }>("/terms/")
      .then((res) => {
        setTerms(res.data.results);
        if (res.data.results.length) setTermId(res.data.results[0].id);
      })
      .catch(() => setError("Could not load terms."));
    api
      .get<{ results: ClassOption[] }>("/classes/")
      .then((res) => {
        setClasses(res.data.results);
        if (res.data.results.length) setClassId(res.data.results[0].id);
      })
      .catch(() => {});
  }, []);

  const [version, setVersion] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const sequence = useRef(0);
  const loadTimetable = async (currentTermId: number) => {
    const request = ++sequence.current;
    setLoading(true);
    setError("");
    setVersion("");
    setSelected(null);
    try {
      const { data } = await api.get<{
        results: TimetableEntry[];
        periods: TimetablePeriod[];
        version: string;
      }>(`/timetable/${currentTermId}/`);
      if (request !== sequence.current) return;
      setEntries(data.results);
      setPeriods(data.periods);
      setVersion(data.version);
    } catch {
      if (request === sequence.current) {
        setEntries([]);
        setError("Could not load the timetable for this term.");
      }
    } finally {
      if (request === sequence.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (termId) void loadTimetable(termId);
  }, [termId]);

  const change = async (entry: TimetableEntry, changes: object) => {
    if (!termId || loading) return;
    const request = sequence.current;
    setError("");
    try {
      await api.patch(`/timetable/entries/${entry.id}/`, {
        updated_at: entry.updated_at,
        ...changes,
      });
      if (request === sequence.current) await loadTimetable(termId);
    } catch (err) {
      if (request === sequence.current)
        setError(
          (err as AxiosError<ApiError>).response?.data?.error ??
            "Edit failed. Refresh to verify the lesson.",
        );
    }
  };

  const teachers = Array.from(
    new Map(
      entries
        .filter((entry): entry is TimetableEntry & { teacher_id: number } =>
          Boolean(entry.teacher_id),
        )
        .map((entry) => [entry.teacher_id, entry.teacher]),
    ).entries(),
  );
  const rooms = Array.from(
    new Map(
      entries
        .filter(
          (
            entry,
          ): entry is TimetableEntry & { room_id: number; room: string } =>
            Boolean(entry.room_id && entry.room),
        )
        .map((entry) => [entry.room_id, entry.room]),
    ).entries(),
  );

  const generate = async () => {
    if (!termId) return;
    setGenerating(true);
    setError("");
    setSummary(null);
    try {
      const response = await api.post<GenerateTimetableResult>(
        "/scheduling/generate-timetable/",
        { term_id: termId },
      );
      setSummary(response.data);
      await loadTimetable(termId);
    } catch (err) {
      const message = (err as AxiosError<ApiError>).response?.data?.error;
      setError(
        message ?? "Could not generate a timetable with the current data.",
      );
    } finally {
      setGenerating(false);
    }
  };

  const publish = async () => {
    if (!termId) return;
    setError("");
    try {
      if (
        !version ||
        !window.confirm(
          "Publish every class in this term, including hidden lessons?",
        )
      )
        return;
      await api.post(`/timetable/${termId}/publish/`, { version });
      await loadTimetable(termId);
    } catch (err) {
      setError(
        (err as AxiosError<ApiError>).response?.data?.error ??
          "Could not publish this timetable.",
      );
    }
  };

  const cellFor = (day: number, start: string) =>
    entries.find(
      (e) =>
        e.class_id === classId &&
        (!teacherFilter || String(e.teacher_id) === teacherFilter) &&
        (!roomFilter || String(e.room_id) === roomFilter) &&
        e.weekday === day &&
        e.start === start,
    );

  const [agenda, setAgenda] = useState(
    () => window.matchMedia("(max-width: 700px)").matches,
  );
  const [day, setDay] = useState(() =>
    Math.max(
      1,
      Object.values(DAY_LABELS).indexOf(
        new Intl.DateTimeFormat("en-GB", {
          weekday: "long",
          timeZone: "Africa/Lagos",
        }).format(new Date()),
      ) + 1,
    ),
  );
  const daily = entries
    .filter((e) => e.weekday === day && cellFor(day, e.start)?.id === e.id)
    .sort((a, b) => a.start.localeCompare(b.start));
  const moving = entries.find(
    (e) => e.id === selected && e.class_id === classId && !e.locked,
  );
  return (
    <div className="scheduling-panel">
      <style>{`
      .scheduling-surface {min-width:0;max-width:100%}
      .scheduling-panel {min-width:0;max-width:100%}
      .ng-agenda article {padding:.75rem 0}
      .ng-agenda p {margin:.25rem 0}
      .ng-tools summary {padding:1rem 0;cursor:pointer;font-weight:600}
      .scheduling-panel :is(select,button) {min-height:44px}
      .scheduling-panel > .scheduling-controls {display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
      .scheduling-panel > .scheduling-controls :is(label,select) {min-width:0}
      .timetable-scroll {overflow-x:auto;max-width:100%}
      .timetable-table button {padding:6px;margin:2px;cursor:pointer}
      @media screen { .timetable-scroll[hidden] {display:none} }
      @media print {
        .timetable-scroll[hidden] {display:block}
        body * {visibility:hidden}
        .timetable-scroll,.timetable-scroll * {visibility:visible}
        .timetable-scroll {position:absolute;inset:0;overflow:visible}
        .timetable-scroll button {display:none}
        table.timetable-table {width:100%;min-width:0;table-layout:fixed}
        .timetable-table td {overflow-wrap:anywhere}
      }
    `}</style>
      <div className="scheduling-controls">
        <label>
          Term
          <select
            value={termId ?? ""}
            disabled={loading || generating}
            onChange={(e) => {
              setTermId(Number(e.target.value));
              setTeacherFilter("");
              setRoomFilter("");
            }}
          >
            {terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} , {t.session}
              </option>
            ))}
          </select>
        </label>
        <label>
          Class
          <select
            value={classId}
            onChange={(e) =>
              setClassId(e.target.value ? Number(e.target.value) : "")
            }
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!termId && (
        <p role="status">
          No term selected. A school administrator must set up a term first.
        </p>
      )}
      <div className="ng-row">
        <button className="button" onClick={() => setAgenda(!agenda)}>
          {agenda ? "Show week" : "Show day"}
        </button>
        {agenda && (
          <label>
            Day{" "}
            <select
              value={day}
              onChange={(e) => setDay(Number(e.target.value))}
            >
              {Object.entries(DAY_LABELS).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {agenda && !loading && termId && (
        <section className="ng-agenda">
          {daily.length ? (
            daily.map((item) => (
              <article key={item.id}>
                <strong>
                  {item.start.slice(0, 5)} – {item.end.slice(0, 5)}{" "}
                  {item.subject}
                </strong>
                <p>
                  {item.room || "Room pending"}, {item.teacher}
                </p>
                {canGenerate && (
                  <small>
                    {item.published ? "Published" : "Draft"}
                    {item.locked ? ", locked" : ""}
                  </small>
                )}
              </article>
            ))
          ) : (
            <p>No lessons match this day and class.</p>
          )}
        </section>
      )}
      <details className="ng-tools">
        <summary>
          {canGenerate
            ? "Filters, editing and publication"
            : "Refresh and print"}
        </summary>
        {canGenerate && (
          <p>
            Switch to the week to edit. Publishing releases every class in the
            term, including hidden lessons.
          </p>
        )}
        <div className="scheduling-controls">
          {canGenerate && (
            <>
              <label>
                Teacher
                <select
                  value={teacherFilter}
                  onChange={(e) => setTeacherFilter(e.target.value)}
                >
                  <option value="">All teachers</option>
                  {teachers.map(([id, teacher]) => (
                    <option key={id} value={id}>
                      {teacher}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Hall
                <select
                  value={roomFilter}
                  onChange={(e) => setRoomFilter(e.target.value)}
                >
                  <option value="">All halls</option>
                  {rooms.map(([id, room]) => (
                    <option key={id} value={id}>
                      {room}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          <button
            type="button"
            className="icon-button"
            aria-label="Refresh timetable"
            onClick={() => termId && loadTimetable(termId)}
          >
            <RefreshCcw size={16} />
          </button>
          {canGenerate && (
            <button
              type="button"
              className="button button-primary"
              onClick={generate}
              disabled={!termId || generating || loading}
            >
              <CalendarPlus size={16} />{" "}
              {generating ? "Generating…" : "Generate timetable"}
            </button>
          )}
          {canGenerate && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => void publish()}
              disabled={!version || !entries.length || loading || generating}
            >
              Publish entire term
            </button>
          )}

          <button
            type="button"
            disabled={loading || !entries.length}
            onClick={() => window.print()}
          >
            Print week
          </button>
        </div>
      </details>
      {moving && (
        <p role="status">
          Moving {moving.subject}. Choose a destination or{" "}
          <button onClick={() => setSelected(null)}>Cancel</button>
        </p>
      )}
      {error && (
        <div className="notice-card notice-error" role="alert">
          {error}
        </div>
      )}
      {summary && (
        <div className="notice-card notice-success" role="status">
          Built {summary.entries_created} lessons across {summary.rooms_used}{" "}
          room(s) in {summary.solve_time_seconds}s.
          {summary.difficult_subject_day_clashes > 0 &&
            ` ${summary.difficult_subject_day_clashes} difficult-subject clash(es) could not be fully spread out.`}
        </div>
      )}

      {loading ? (
        <p className="muted">Loading timetable…</p>
      ) : entries.length === 0 ? (
        agenda || !termId ? null : (
          <div className="empty-panel">
            <CalendarRange size={28} />
            <h3>No timetable for this class yet</h3>
            <p>
              {canGenerate
                ? "Generate a timetable from the assigned subjects and available periods."
                : "An administrator will publish the timetable here."}
            </p>
          </div>
        )
      ) : (
        <div hidden={agenda} className="timetable-scroll">
          <table className="timetable-table">
            <caption>
              {terms.find((t) => t.id === termId)?.name},{" "}
              {classes.find((c) => c.id === classId)?.name}
              {teacherFilter &&
                ", " +
                  teachers.find(([id]) => String(id) === teacherFilter)?.[1]}
              {roomFilter &&
                ", " + rooms.find(([id]) => String(id) === roomFilter)?.[1]}
            </caption>
            <thead>
              <tr>
                <th>Period</th>
                {Object.values(DAY_LABELS).map((d) => (
                  <th key={d}>{d}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {periods.map((period) =>
                period.type !== "TEACHING" ? (
                  <tr key={period.id} className="timetable-break-row">
                    <th colSpan={6}>
                      {period.label} , {period.start.slice(0, 5)}–
                      {period.end.slice(0, 5)}
                    </th>
                  </tr>
                ) : (
                  <tr key={period.id}>
                    <td className="timetable-period">
                      {period.label}
                      <small>
                        {period.start.slice(0, 5)}–{period.end.slice(0, 5)}
                      </small>
                    </td>
                    {Object.keys(DAY_LABELS).map((day) => {
                      const entry = cellFor(Number(day), period.start);
                      const destination = {
                        weekday: Number(day),
                        period_id: period.id,
                      };
                      return (
                        <td
                          key={day}
                          onDragOver={(e) => {
                            if (moving) e.preventDefault();
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (moving) void change(moving, destination);
                          }}
                        >
                          {moving && entry !== moving && (
                            <button
                              onClick={() => void change(moving, destination)}
                            >
                              Move to {DAY_LABELS[Number(day)]} {period.label}
                            </button>
                          )}
                          {entry ? (
                            <div
                              className="timetable-cell"
                              draggable={canGenerate && !entry.locked}
                              onDragStart={(e) => {
                                e.dataTransfer.setData(
                                  "text/plain",
                                  String(entry.id),
                                );
                                setSelected(entry.id);
                              }}
                            >
                              <strong>{entry.subject}</strong>
                              <small>{entry.teacher}</small>
                              {entry.room && (
                                <span className="timetable-room">
                                  {entry.room}
                                </span>
                              )}
                              {canGenerate && (
                                <>
                                  <small>
                                    {entry.published ? "Published" : "Draft"}, v
                                    {entry.publication_version}
                                  </small>
                                  <button
                                    onClick={() =>
                                      void change(entry, {
                                        locked: !entry.locked,
                                      })
                                    }
                                  >
                                    {entry.locked ? "Unlock" : "Lock"}
                                  </button>
                                  {!entry.locked && (
                                    <button
                                      onClick={() => setSelected(entry.id)}
                                    >
                                      Move
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          ) : (
                            <span className="timetable-empty">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
