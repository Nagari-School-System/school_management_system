import { useEffect, useState } from "react";
import { Megaphone } from "lucide-react";
import { api } from "../../services/api";
import type { Announcement } from "../../types";

export function AnnouncementsPage() {
  const [items, setItems] = useState<Announcement[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    api
      .get<{ results: Announcement[] }>("/announcements/")
      .then((response) => {
        setItems(response.data.results);
        setState("ready");
      })
      .catch(() => setState("error"));
  }, []);

  return (
    <section className="feature-page ng-desk">
      <h2>School notices</h2>
      {state === "loading" && (
        <div className="surface-card loading-state">
          <span className="spinner" /> Loading announcements…
        </div>
      )}
      {state === "error" && (
        <div className="notice-card notice-error" role="alert">
          Announcements couldn’t be loaded. Check your connection and try again.
        </div>
      )}
      {state === "ready" && items.length === 0 && (
        <div className="empty-panel">
          <Megaphone size={26} />
          <h3>You’re all caught up</h3>
          <p>New school updates will appear here when they’re published.</p>
        </div>
      )}
      {items.map((item) => (
        <details key={item.id}>
          <summary>{item.title}</summary>
          <p style={{ whiteSpace: "pre-wrap" }}>{item.body}</p>
          <small>
            {item.audience === "ALL" ? "School community" : item.audience}
          </small>
        </details>
      ))}
    </section>
  );
}
