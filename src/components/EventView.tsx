"use client";
import { useMemo, useRef, useState } from "react";
import { Card, Chip, cx, fmtTime, Kpi, useNow, usePoll } from "./ui";

interface Guest {
  guest_id: string; name: string; email: string; vip: boolean; status: string; seats: number; reply_state: string; plus_ones: number;
  dietary: string[]; reminders_sent: number; last_reply_at: string | null; last_reply_text: string | null; reason: string | null; notes: string | null; awaiting_clarification: boolean;
}
interface Detail {
  event: { event_id: string; name: string; status: string; venue_capacity: number; host_email: string; reminder_gap_minutes: number; rsvp_window_minutes: number; t0: string; closes_at: string; closed_at: string | null; warnings: { message: string }[] };
  provisional: boolean; server_time: string;
  totals: { headcount: number; seats_left: number; venue_capacity: number; attending_parties: number; declined: number; waitlisted: number; no_reply: number; awaiting_clarification: number; guests: number };
  dietary: Record<string, number>;
  guests: Guest[];
  escalations: { guest_id: string; name: string; email: string; reminders_sent: number; escalated: boolean; escalation_email: string | null }[];
  timeline: { at: string; kind: string; text: string }[];
  emails: { id: number; type: string; to: string; subject: string; status: string; attempts: number; error: string | null; created_at: string }[];
  final_email: { subject: string; body: string; email_body: string };
  final_email_status: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
const countdown = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
};

export default function EventView({ id }: { id: string }) {
  const [d, setD] = useState<Detail | null>(null);
  const [missing, setMissing] = useState(false);
  const [offset, setOffset] = useState(0); // server - client clock
  const [tab, setTab] = useState<"ATTENDING" | "DECLINED" | "WAITLISTED" | "NO_REPLY">("ATTENDING");
  const [q, setQ] = useState("");
  const now = useNow(1000);

  const load = async () => {
    const r = await fetch(`/api/events/${encodeURIComponent(id)}`, { cache: "no-store" });
    if (r.status === 404) return setMissing(true);
    const j = await r.json();
    if (j.ok) {
      setD(j);
      setOffset(new Date(j.server_time).getTime() - Date.now());
    }
  };
  const loadRef = useRef(load);
  loadRef.current = load;
  usePoll(async () => {
    await fetch("/api/cron/tick", { cache: "no-store" }).catch(() => undefined);
    await load();
  }, 15000);

  const filtered = useMemo(() => {
    if (!d) return [];
    const s = q.trim().toLowerCase();
    return d.guests.filter((g) => !s || `${g.guest_id} ${g.name} ${g.email} ${g.status} ${g.reason ?? ""} ${g.dietary.join(" ")}`.toLowerCase().includes(s));
  }, [d, q]);

  if (missing) return <Card><p>Event <b>{id}</b> was not found. <a className="text-basil-700 underline" href="/">Back to home</a></p></Card>;
  if (!d) return <p className="text-stone-500">Loading event...</p>;

  const closed = d.event.status === "CLOSED";
  const t = d.totals;
  const left = new Date(d.event.closes_at).getTime() - ((now ?? Date.now()) + offset);
  const pct = Math.min(100, Math.round((t.headcount / Math.max(1, t.venue_capacity)) * 100));
  const diet = Object.entries(d.dietary).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const maxDiet = Math.max(1, ...diet.map(([, n]) => n));
  const tabs = [
    ["ATTENDING", "Attending", t.attending_parties],
    ["DECLINED", "Declined", t.declined],
    ["WAITLISTED", "Waitlisted", t.waitlisted],
    ["NO_REPLY", "No reply", t.no_reply],
  ] as const;
  const tabGuests = d.guests.filter((g) => g.status === tab);
  const prov = d.provisional ? " (provisional)" : "";

  async function closeNow() {
    if (!confirm("Demo/testing helper: close the RSVP window now? This freezes the headcount and sends the final email.")) return;
    await fetch(`/api/events/${encodeURIComponent(id)}/close`, { method: "POST" });
    await load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <a href="/" className="text-sm text-basil-700 hover:underline">&larr; All events</a>
          <h1 className="mt-1 text-2xl font-bold text-basil-900">{d.event.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-stone-600">
            <span className="font-mono font-semibold">{d.event.event_id}</span>
            <Chip label={d.event.status} />
            <span>Host: {d.event.host_email}</span>
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white px-5 py-3 text-right shadow-sm">
          <div className="text-xs uppercase tracking-wide text-stone-500">{closed ? "Window closed" : "Window closes in"}</div>
          <div className="font-mono text-3xl font-bold tabular-nums text-basil-900" data-testid="countdown">{closed ? fmtTime(d.event.closed_at) : countdown(left)}</div>
          <div className="text-xs text-stone-500">Closes {fmtTime(d.event.closes_at)} IST - reminders every {d.event.reminder_gap_minutes} min (max 2)</div>
        </div>
      </div>

      {d.event.warnings.length > 0 && <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{d.event.warnings.map((w, i) => <div key={i}>Warning: {w.message}</div>)}</div>}
      {d.provisional && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><b>PROVISIONAL numbers.</b> These are computed live with the same allocation as the final email and can still change until the window closes.</div>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Venue capacity" value={t.venue_capacity} />
        <Kpi label={`Confirmed headcount${prov}`} value={t.headcount} hint="incl. plus-ones" tone="good" />
        <Kpi label="Seats left" value={t.seats_left} tone={t.seats_left === 0 ? "warn" : undefined} />
        <Kpi label="Attending parties" value={t.attending_parties} />
        <Kpi label="Declined" value={t.declined} />
        <Kpi label="Waitlisted" value={t.waitlisted} tone={t.waitlisted ? "warn" : undefined} />
        <Kpi label="No reply" value={t.no_reply} tone="info" />
        <Kpi label="Awaiting clarification" value={t.awaiting_clarification} tone={t.awaiting_clarification ? "warn" : undefined} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Capacity">
          <div className="flex items-end justify-between text-sm"><span className="font-semibold">{t.headcount} of {t.venue_capacity} seats</span><span className="text-stone-500">{pct}%</span></div>
          <div className="mt-2 h-4 overflow-hidden rounded-full bg-stone-100" role="progressbar" aria-valuenow={t.headcount} aria-valuemax={t.venue_capacity}>
            <div className={cx("h-full rounded-full transition-all", pct >= 100 ? "bg-brass-500" : "bg-basil-500")} style={{ width: `${pct}%` }} />
          </div>
        </Card>
        <Card title={`Dietary requirements${prov}`}>
          {diet.length === 0 ? <p className="text-sm text-stone-500">none</p> : (
            <ul className="space-y-1.5">
              {diet.map(([k, n]) => (
                <li key={k} className="flex items-center gap-3 text-sm">
                  <span className="w-40 shrink-0 truncate">{k}</span>
                  <div className="h-3 flex-1 overflow-hidden rounded-full bg-stone-100"><div className="h-full rounded-full bg-brass-500" style={{ width: `${(n / maxDiet) * 100}%` }} /></div>
                  <span className="w-6 text-right font-semibold tabular-nums">{n}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {d.escalations.length > 0 && (
        <Card title="VIP escalations" className="border-red-200">
          <ul className="divide-y divide-stone-100 text-sm">
            {d.escalations.map((e) => (
              <li key={e.guest_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><b>{e.name}</b> ({e.guest_id}) - {e.email} - {e.reminders_sent} reminder(s), no reply</span>
                <span>{e.escalated ? <>Escalated to host <Chip label={e.escalation_email ?? "PENDING"} /></> : <Chip label="NO_REPLY" />}</span>
              </li>
            ))}
          </ul>
          {!closed && <p className="mt-2 text-xs text-stone-500">An ESCALATION email goes to the host when the window closes. It is the host&apos;s call.</p>}
        </Card>
      )}

      <Card title="Who is coming?">
        <div className="mb-3 flex flex-wrap gap-2">
          {tabs.map(([k, label, n]) => (
            <button key={k} onClick={() => setTab(k)} className={cx("rounded-full px-3 py-1 text-sm font-medium ring-1 ring-inset", tab === k ? "bg-basil-600 text-white ring-basil-600" : "bg-white text-stone-700 ring-stone-300 hover:bg-stone-50")}>{label} ({n})</button>
          ))}
        </div>
        {tabGuests.length === 0 ? <p className="text-sm text-stone-500">Nobody here yet.</p> : (
          <ul className="grid gap-1 text-sm sm:grid-cols-2">
            {tabGuests.map((g) => (
              <li key={g.guest_id} className="flex items-center justify-between rounded-lg bg-stone-50 px-3 py-1.5">
                <span>{g.name} {g.vip && <span className="ml-1 rounded bg-brass-100 px-1.5 text-xs font-semibold text-brass-600">VIP</span>}</span>
                <span className="text-stone-500">{g.status === "ATTENDING" ? `party of ${g.seats}` : g.reason ?? ""}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Guests" right={<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search id, name, email, status..." className="w-56 rounded-lg border border-stone-300 px-3 py-1.5 text-sm" aria-label="Search guests" />}>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-stone-500">
              <tr><th className="py-2 pr-3">ID</th><th className="pr-3">Name</th><th className="pr-3">Status</th><th className="pr-3">Seats</th><th className="pr-3">+1</th><th className="pr-3">Dietary</th><th className="pr-3">Reminders</th><th className="pr-3">Last reply</th><th>Notes</th></tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filtered.map((g) => (
                <tr key={g.guest_id} className="align-top">
                  <td className="py-2 pr-3 font-mono text-xs">{g.guest_id}</td>
                  <td className="pr-3">{g.name} {g.vip && <span className="ml-1 rounded bg-brass-100 px-1.5 text-xs font-semibold text-brass-600">VIP</span>}<div className="text-xs text-stone-500">{g.email}</div></td>
                  <td className="pr-3"><Chip label={g.status} /></td>
                  <td className="pr-3 tabular-nums">{g.seats}</td>
                  <td className="pr-3 tabular-nums">{g.plus_ones}</td>
                  <td className="pr-3">{g.dietary.join(", ") || "-"}</td>
                  <td className="pr-3 tabular-nums">{g.reminders_sent}</td>
                  <td className="pr-3 text-xs text-stone-600">{fmtTime(g.last_reply_at)}{g.last_reply_text && <div className="max-w-[16rem] truncate text-stone-400" title={g.last_reply_text}>&ldquo;{g.last_reply_text}&rdquo;</div>}</td>
                  <td className="text-xs">{g.awaiting_clarification ? <span className="text-amber-700">AWAITING CLARIFICATION</span> : g.reason && g.reason !== "NO_REPLY" ? g.reason : g.notes ?? ""}</td>
                </tr>
              ))}
              {filtered.length === 0 && <tr><td colSpan={9} className="py-4 text-center text-stone-500">No guests match.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <SimulatePanel id={id} guests={d.guests} disabled={closed} onDone={load} />
        <Card title="Final email to host" right={closed ? <span className="flex flex-wrap gap-2"><a href={`/api/events/${encodeURIComponent(id)}/attendance-file`} className="rounded-lg bg-basil-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-basil-700">Download attendance_{d.event.event_id}.xlsx</a><a href={`/api/events/${encodeURIComponent(id)}/caterer-file`} className="rounded-lg bg-basil-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-basil-700">Download caterer_{d.event.event_id}.xlsx</a></span> : <span className="text-xs text-stone-500">Caterer file is available after close</span>}>
          <div className="mb-2 text-xs text-stone-500">To: {d.event.host_email} - Subject: <b>{d.final_email.subject}</b> - Status: <Chip label={d.final_email_status === "NOT_YET" ? "PENDING" : d.final_email_status} /> {d.provisional && "(preview with provisional numbers)"}</div>
          <pre className="max-h-80 overflow-auto rounded-lg bg-stone-900 p-3 text-xs leading-relaxed text-stone-100" data-testid="final-preview">{d.final_email.email_body}</pre>
          <p className="mt-2 text-xs text-stone-500">The caterer file is attached to the host&apos;s email only. This system never emails a caterer - the host forwards it.</p>
          {!closed && <button onClick={closeNow} className="mt-3 rounded-lg border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50">DEMO helper: close window now</button>}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={`Email log (${d.emails.length})`}>
          <div className="max-h-96 overflow-auto">
            <table className="min-w-full text-xs">
              <thead className="sticky top-0 bg-white text-left uppercase tracking-wide text-stone-500"><tr><th className="py-1 pr-2">Type</th><th className="pr-2">To</th><th className="pr-2">Subject</th><th>Status</th></tr></thead>
              <tbody className="divide-y divide-stone-100">
                {[...d.emails].reverse().map((e) => (
                  <tr key={e.id} className="align-top"><td className="py-1 pr-2 font-semibold">{e.type}</td><td className="pr-2">{e.to}</td><td className="pr-2">{e.subject}</td><td><Chip label={e.status} />{e.error && <div className="text-red-600" title={e.error}>retrying</div>}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="Timeline">
          <ol className="max-h-96 space-y-1.5 overflow-auto text-xs">
            {[...d.timeline].reverse().map((e, i) => (
              <li key={i} className="flex gap-2"><span className="w-28 shrink-0 text-stone-400">{fmtTime(e.at)}</span><span><b>{e.kind}</b> {e.text}</span></li>
            ))}
          </ol>
        </Card>
      </div>
    </div>
  );
}

function SimulatePanel({ id, guests, disabled, onDone }: { id: string; guests: Guest[]; disabled: boolean; onDone: () => Promise<void> }) {
  const [email, setEmail] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<string | null>(null);
  const chosen = email || guests[0]?.email || "";
  async function go() {
    setBusy(true);
    setRes(null);
    try {
      const r = await fetch(`/api/events/${encodeURIComponent(id)}/replies`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ from: chosen, body: text }) });
      const j = await r.json();
      setRes(j.ok ? `${j.outcome}: ${j.parsed ? `${j.parsed.intent}, +${j.parsed.plusOnes}, dietary [${j.parsed.dietary.join(", ")}], confidence ${j.parsed.confidence}` : "ignored"}` : `Error: ${j.error}`);
      await onDone();
    } catch {
      setRes("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title="Simulate guest reply (demo)">
      <div className="space-y-2 text-sm">
        <select value={chosen} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-lg border border-stone-300 px-3 py-2" aria-label="Guest">
          {guests.map((g) => <option key={g.guest_id} value={g.email}>{g.guest_id} - {g.name}{g.vip ? " (VIP)" : ""}</option>)}
        </select>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder={'e.g. "Yes! will bring my wife, vegetarian for me and Jain for her"'} className="w-full rounded-lg border border-stone-300 px-3 py-2" aria-label="Reply text" />
        <div className="flex flex-wrap gap-1.5">
          {["Yes, count me in +1, vegetarian", "maybe, let me check", "can't make it", "please stop emailing me", "haan bhai aaunga, 2 colleagues bhi"].map((s) => (
            <button key={s} type="button" onClick={() => setText(s)} className="rounded-full bg-stone-100 px-2.5 py-1 text-xs text-stone-700 hover:bg-stone-200">{s}</button>
          ))}
        </div>
        <button disabled={busy || !text.trim()} onClick={go} className="rounded-lg bg-basil-600 px-4 py-2 font-semibold text-white hover:bg-basil-700 disabled:opacity-50">{busy ? "Sending..." : "Send reply"}</button>
        {disabled && <p className="text-xs text-stone-500">The window is closed: replies are logged and ignored.</p>}
        {res && <p className="rounded-lg bg-stone-100 p-2 text-xs" data-testid="sim-result">{res}</p>}
      </div>
    </Card>
  );
}
