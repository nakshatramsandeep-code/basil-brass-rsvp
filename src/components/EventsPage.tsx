"use client";
import { useMemo, useRef, useState } from "react";
import Shell, { card } from "./Shell";
import { Chip, cx, fmtTime, usePoll } from "./ui";

interface EventSummary { event_id: string; name: string; status: string; guests: number; venue_capacity: number; headcount: number; t0: string; closes_at: string }

export default function EventsPage() {
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [q, setQ] = useState("");
  const [f, setF] = useState<"ALL" | "RUNNING" | "CLOSED">("ALL");

  const load = async () => {
    const r = await fetch("/api/events", { cache: "no-store" });
    const j = await r.json();
    if (j.ok) {
      setEvents(j.events);
      setLoaded(true);
    }
  };
  const loadRef = useRef(load);
  loadRef.current = load;
  usePoll(async () => {
    void fetch("/api/cron/tick", { cache: "no-store" }).then(() => loadRef.current()).catch(() => undefined); // background scheduler tick; refresh when done
    await load();
  }, 15000);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return events.filter((e) => (f === "ALL" || e.status === f) && (!s || `${e.event_id} ${e.name}`.toLowerCase().includes(s)));
  }, [events, q, f]);
  const count = (s: string) => (s === "ALL" ? events.length : events.filter((e) => e.status === s).length);

  return (
    <Shell>
      <section className={cx(card, "p-5")}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-serif text-2xl font-semibold text-stone-900">All events</h1>
            <p className="text-sm text-stone-500">Every guest list you have uploaded.</p>
          </div>
          <a href="/dashboard" className="rounded-xl bg-[#1f6b47] px-4 py-2 text-sm font-semibold text-white hover:bg-[#185a3b]">Upload a guest list</a>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {(["ALL", "RUNNING", "CLOSED"] as const).map((k) => (
            <button key={k} onClick={() => setF(k)} className={cx("rounded-full px-3 py-1 text-sm font-medium ring-1 ring-inset", f === k ? "bg-[#1f6b47] text-white ring-[#1f6b47]" : "bg-white text-stone-700 ring-stone-300 hover:bg-stone-50")}>
              {k === "ALL" ? "All" : k[0] + k.slice(1).toLowerCase()} ({count(k)})
            </button>
          ))}
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or ID..." aria-label="Search events" className="ml-auto w-full rounded-lg border border-stone-300 px-3 py-1.5 text-sm sm:w-60" />
        </div>
      </section>

      <section className={cx(card, "p-2 sm:p-4")}>
        {!loaded ? <p className="p-3 text-sm text-stone-500">Loading...</p> : shown.length === 0 ? <p className="p-3 text-sm text-stone-500">No events match.</p> : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-stone-500">
                <tr><th className="px-3 py-2">Event</th><th className="px-3">Status</th><th className="px-3">Guests</th><th className="px-3">Headcount</th><th className="px-3">Uploaded</th><th className="px-3">Window closes</th></tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {shown.map((e) => (
                  <tr key={e.event_id} className="hover:bg-stone-50">
                    <td className="px-3 py-2.5"><a className="font-semibold text-[#1f6b47] hover:underline" href={`/event/${encodeURIComponent(e.event_id)}`}>{e.name}</a><div className="font-mono text-xs text-stone-500">{e.event_id}</div></td>
                    <td className="px-3"><Chip label={e.status} /></td>
                    <td className="px-3 tabular-nums">{e.guests}</td>
                    <td className="px-3 tabular-nums">{e.headcount} / {e.venue_capacity}</td>
                    <td className="px-3 text-stone-600">{fmtTime(e.t0)}</td>
                    <td className="px-3 text-stone-600">{fmtTime(e.closes_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </Shell>
  );
}
