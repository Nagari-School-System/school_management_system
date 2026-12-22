import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { api } from "../../services/api";
import { Notice } from "../../design/Controls";
import type { Role } from "../../types";

type Row = { status: string; balance: string; due_date?: string; date: string };
const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(
    new Date(),
  );
const tasks = {
  attendance: {
    title: "Review attendance",
    link: "/attendance/review",
    endpoint: "/attendance/review/",
    summary: (rows: Row[]) =>
      rows.filter((r) => r.date === today()).length +
      " attendance records today",
  },
  grades: {
    title: "Enter grades",
    link: "/academics",
    endpoint: "/academics/assessments/",
    summary: (rows: Row[]) => rows.length + " assigned assessments",
  },
  fees: {
    title: "Review outstanding invoices",
    link: "/finance",
    endpoint: "/finance/invoices/",
    summary: (rows: Row[]) =>
      rows.filter((r) => Number(r.balance) > 0).length +
      " outstanding, " +
      rows.filter(
        (r) => Number(r.balance) > 0 && r.due_date && r.due_date < today(),
      ).length +
      " overdue",
  },
  leave: {
    title: "Review leave requests",
    link: "/operations",
    endpoint: "/operations/",
    summary: (rows: Row[]) =>
      rows.filter((r) => r.status === "PENDING").length + " pending requests",
  },
};
function Task({ kind }: { kind: keyof typeof tasks }) {
  const task = tasks[kind];
  const query = useQuery({
    queryKey: ["staff-summary", kind, today()],
    retry: false,
    queryFn: async () => {
      const { data } = await api.get(task.endpoint);
      return task.summary(kind === "leave" ? data.leave : data.results);
    },
  });
  return (
    <article>
      <Link to={task.link}>
        {task.title}
        <ArrowRight />
      </Link>
      {query.isError ? (
        <Notice error>
          Summary unavailable.{" "}
          <button onClick={() => void query.refetch()}>Retry summary</button>
        </Notice>
      ) : (
        <p>{query.isLoading ? "Checking records…" : query.data}</p>
      )}
    </article>
  );
}
export function StaffQueue({ role }: { role: Role }) {
  const lead = role === "SUPER_ADMIN" || role === "PRINCIPAL";
  return (
    <section className="ng-work">
      <h3>Today’s work</h3>
      {lead && <Task kind="attendance" />}
      {(lead || role === "TEACHER") && <Task kind="grades" />}
      {(lead || role === "ACCOUNTANT") && <Task kind="fees" />}
      {(lead || role === "HR") && <Task kind="leave" />}
      {role === "PARENT" && (
        <Link to="/parent-portal">
          Open family records
          <ArrowRight />
        </Link>
      )}
    </section>
  );
}
