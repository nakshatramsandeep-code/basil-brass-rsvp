"use client";
import { useRef, useState } from "react";
import { Card, Chip, cx, fmtTime, Issues, usePoll } from "./ui";

type Issue = { severity?: string; sheet: string | null; row: number | null; column: string | null; message: string; fix: string };
interface EventSummary { event_id: string; name: string; status: string; guests: number; venue_capacity: number; headcount: number; closes_at: string }
interface Rejected { id: number; event_id: string | null; filename: string | null; created_at: string; errors: Issue[] }

export default function Home() {
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [rejected, setRejected] = useState<Rejected[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [errors, setErrors] = useState<Issue[] | null>(null);
  const [warnings, setWarnings] = useState<Issue[]>([]);
  const [okMsg, setOkMsg] = useState<{ id: string; guests: number } | null>(null);
  const [topError, setTopError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const refresh = async () => {
    const r = await fetch("/api/events", { cache: "no-store" });
    const j = await r.json();
    if (j.ok) {
      setEvents(j.events);
      setRejected(j.rejected_uploads);
      setLoaded(true);
    }
  };
  usePoll(async () => {
    await fetch("/api/cron/tick", { cache: "no-store" }).catch(() => undefined); // dashboard-driven scheduler tick
    await refresh();
  }, 15000);

  async function send(file: File) {
    setBusy(true);
    setErrors(null);
    setOkMsg(null);
    setTopError(null);
    setWarnings([]);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch("/api/events", { method: "POST", body: fd });
      const j = await r.json().catch(() => null);
      if (r.status === 201 && j?.ok) {
        setOkMsg({ id: j.event_id, guests: j.guests });
        setWarnings(j.warnings ?? []);
      } else if (j?.errors) setErrors(j.errors);
      else setTopError(j?.error ?? `Upload failed (HTTP ${r.status}).`);
      await refresh();
    } catch {
      setTopError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-4xl font-semibold text-stone-900">RSVP headcount, handled.</h1>
        <p className="mt-1 max-w-2xl text-stone-600">Upload one guest list per event. We invite everyone, chase non-repliers, read free-text replies, enforce venue capacity (VIPs first) and email the host a reliable final headcount.</p>
      </div>

      <Card title="Upload a guest list" right={<a className="text-sm font-medium text-basil-600 hover:underline" href="/api/template">Download blank template (.xlsx)</a>}>
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) send(f); }}
          onClick={() => input.current?.click()}
          className={cx("flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-10 text-center transition", drag ? "border-basil-500 bg-basil-50" : "border-stone-300 bg-stone-50 hover:border-basil-500")}
          role="button" tabIndex={0} aria-label="Upload .xlsx"
        >
          <input ref={input} data-testid="file-input" type="file" accept=".xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) send(f); }} />
          <div className="text-base font-medium text-stone-800">{busy ? "Validating and sending invites..." : "Drag & drop your .xlsx here, or click to browse"}</div>
          <div className="mt-1 text-sm text-stone-500">Sheets: <b>Guests</b> (guest_id, name, email, vip) and <b>Event</b> (one row). Max 2 MB.</div>
        </div>

        {topError && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{topError}</p>}
        {okMsg && (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            Accepted: <b>{okMsg.id}</b> with {okMsg.guests} guests. Invites are on their way.{" "}
            <a className="font-semibold underline" href={`/event/${encodeURIComponent(okMsg.id)}`}>Open the event dashboard</a>
          </div>
        )}
        {warnings.length > 0 && <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{warnings.map((w, i) => <div key={i}>Warning: {w.message} {w.fix}</div>)}</div>}
        {errors && (
          <div className="mt-4 space-y-2">
            <p className="text-sm font-semibold text-red-800">{errors.length} problem{errors.length === 1 ? "" : "s"} found - nothing was sent to any guest. The host has been emailed the same list.</p>
            <Issues errors={errors} />
          </div>
        )}
      </Card>

      <Card title="Events">
        {!loaded ? (
          <p className="text-sm text-stone-500">Loading...</p>
        ) : events.length === 0 && rejected.length === 0 ? (
          <p className="text-sm text-stone-500">No events yet. Upload a guest list to get started.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-stone-500">
                <tr><th className="py-2 pr-3">Event</th><th className="pr-3">Status</th><th className="pr-3">Guests</th><th className="pr-3">Headcount</th><th className="pr-3">Closes</th></tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {events.map((e) => (
                  <tr key={e.event_id} className="hover:bg-stone-50">
                    <td className="py-2 pr-3"><a className="font-semibold text-basil-700 hover:underline" href={`/event/${encodeURIComponent(e.event_id)}`}>{e.event_id}</a><div className="text-xs text-stone-500">{e.name}</div></td>
                    <td className="pr-3"><Chip label={e.status} /></td>
                    <td className="pr-3 tabular-nums">{e.guests}</td>
                    <td className="pr-3 tabular-nums">{e.headcount} / {e.venue_capacity}</td>
                    <td className="pr-3 text-stone-600">{fmtTime(e.closes_at)}</td>
                  </tr>
                ))}
                {rejected.map((u) => (
                  <tr key={`r${u.id}`} className="align-top">
                    <td className="py-2 pr-3"><span className="font-semibold">{u.event_id ?? "UNKNOWN"}</span><div className="text-xs text-stone-500">{u.filename ?? "upload"}</div></td>
                    <td className="pr-3"><Chip label="REJECTED" /></td>
                    <td colSpan={3} className="pr-3 text-xs text-red-800">
                      <details><summary className="cursor-pointer">{u.errors.filter((x) => x.severity === "error").length} problem(s) - {fmtTime(u.created_at)}</summary>
                        <div className="mt-2"><Issues errors={u.errors.filter((x) => x.severity === "error")} /></div>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
