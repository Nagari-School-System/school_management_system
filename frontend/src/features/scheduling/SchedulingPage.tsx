import { useState } from "react";
import { CalendarClock, LayoutGrid } from "lucide-react";
import { TimetableView } from "./TimetableView";
import { SeatingView } from "./SeatingView";

type Tab = "timetable" | "seating";

export function SchedulingPage() {
  const [tab, setTab] = useState<Tab>("timetable");

  return (
    <section className="feature-page scheduling-page">
      <div className="tab-bar">
        <button
          type="button"
          className={tab === "timetable" ? "tab active" : "tab"}
          onClick={() => setTab("timetable")}
        >
          <LayoutGrid size={16} /> Timetable
        </button>
        <button
          type="button"
          className={tab === "seating" ? "tab active" : "tab"}
          onClick={() => setTab("seating")}
        >
          <CalendarClock size={16} /> Exam seating
        </button>
      </div>
      <div className="scheduling-surface">
        {tab === "timetable" ? <TimetableView /> : <SeatingView />}
      </div>
    </section>
  );
}
