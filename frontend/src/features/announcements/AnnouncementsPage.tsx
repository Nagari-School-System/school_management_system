import { useEffect, useState } from "react";
import { ArrowUpRight, Megaphone } from "lucide-react";
import { api } from "../../services/api";
import type { Announcement } from "../../types";

export function AnnouncementsPage() {
  const [items, setItems] = useState<Announcement[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    api.get<{ results: Announcement[] }>("/announcements/")
      .then((response) => { setItems(response.data.results); setState("ready"); })
      .catch(() => setState("error"));
  }, []);

  return <section className="feature-page">
    <div className="page-intro"><span className="eyebrow">Nagari community</span><h2>Announcements</h2><p>Important notices and updates shared with your school community.</p></div>
    {state === "loading" && <div className="surface-card loading-state"><span className="spinner" /> Loading announcements…</div>}
    {state === "error" && <div className="notice-card notice-error" role="alert">Announcements couldn’t be loaded. Check your connection and try again.</div>}
    {state === "ready" && items.length === 0 && <div className="empty-panel"><Megaphone size={26} /><h3>You’re all caught up</h3><p>New school updates will appear here when they’re published.</p></div>}
    {state === "ready" && items.length > 0 && <div className="announcement-list">{items.map((item) => <article className="surface-card announcement-card" key={item.id}>
      <div className="announcement-card-icon"><Megaphone size={18} /></div>
      <div className="announcement-card-body"><div className="announcement-meta"><span>{item.audience === "ALL" ? "School community" : item.audience.toLowerCase()}</span><ArrowUpRight size={15} /></div><h3>{item.title}</h3><p>{item.body}</p></div>
    </article>)}</div>}
  </section>;
}
