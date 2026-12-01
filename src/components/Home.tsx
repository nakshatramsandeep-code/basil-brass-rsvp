"use client";
import { useRef, useState } from "react";
import { Chip, cx, fmtTime, Issues, usePoll } from "./ui";

type Issue = { severity?: string; sheet: string | null; row: number | null; column: string | null; message: string; fix: string };
interface EventSummary { event_id: string; name: string; status: string; guests: number; venue_capacity: number; headcount: number; closes_at: string }
interface Rejected { id: number; event_id: string | null; filename: string | null; created_at: string; errors: Issue[] }
interface Health { db: string; email_mode: string; llm: string }
interface UploadRow { key: number; name: string; size: number; state: "VALIDATING" | "ACCEPTED" | "REJECTED"; eventId?: string; problems?: number }

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} Mb` : `${Math.max(1, Math.round(n / 1024))} Kb`);

const ICON: Record<string, string> = {
  home: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  events: "M7 3h10a2 2 0 012 2v14a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2zM9 8h6M9 12h6M9 16h3",
  alert: "M12 3l10 18H2L12 3zM12 10v5M12 18h.01",
  sheet: "M4 4h16v16H4zM4 10h16M10 4v16",
  pulse: "M3 12h4l2-6 4 12 2-6h6",
  upload: "M12 16V4m0 0l-4 4m4-4l4 4M4 20h16",
  arrow: "M9 6l6 6-6 6",
  check: "M5 13l4 4L19 7",
  file: "M7 3h7l5 5v13H7zM14 3v5h5",
};
function Icon({ name, className }: { name: keyof typeof ICON; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={cx("h-5 w-5", className)} aria-hidden>
      <path d={ICON[name]} />
    </svg>
  );
}

const card = "rounded-2xl bg-white shadow-sm ring-1 ring-black/5";

export default function Home() {
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [rejected, setRejected] = useState<Rejected[]>([]);
  const [health, setHealth] = useState<Health | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [drag, setDrag] = useState(false);
  const [rows, setRows] = useState<UploadRow[]>([]);
  const [errors, setErrors] = useState<Issue[] | null>(null);
  const [warnings, setWarnings] = useState<Issue[]>([]);
  const [okMsg, setOkMsg] = useState<{ id: string; guests: number } | null>(null);
  const [topError, setTopError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  const refresh = async () => {
    const [r, h] = await Promise.all([fetch("/api/events", { cache: "no-store" }), fetch("/api/health", { cache: "no-store" }).catch(() => null)]);
    const j = await r.json();
    if (j.ok) {
      setEvents(j.events);
      setRejected(j.rejected_uploads);
      setLoaded(true);
    }
    if (h && h.ok) setHealth(await h.json());
  };
  usePoll(async () => {
    await fetch("/api/cron/tick", { cache: "no-store" }).catch(() => undefined); // dashboard-driven scheduler tick
    await refresh();
  }, 15000);

  async function send(file: File) {
    const key = ++seq.current;
    setRows((r) => [{ key, name: file.name, size: file.size, state: "VALIDATING" as const }, ...r].slice(0, 5));
    const patch = (p: Partial<UploadRow>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...p } : x)));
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
        patch({ state: "ACCEPTED", eventId: j.event_id });
        setOkMsg({ id: j.event_id, guests: j.guests });
        setWarnings(j.warnings ?? []);
      } else if (j?.errors) {
        patch({ state: "REJECTED", problems: j.errors.length });
        setErrors(j.errors);
      } else {
        patch({ state: "REJECTED" });
        setTopError(j?.error ?? `Upload failed (HTTP ${r.status}).`);
      }
      await refresh();
    } catch {
      patch({ state: "REJECTED" });
      setTopError("Could not reach the server. Check your connection and try again.");
    } finally {
      if (input.current) input.current.value = "";
    }
  }

  const nav = [
    { label: "Home", href: "/", icon: "home" as const, active: true },
    { label: "All events", href: "#history", icon: "events" as const },
    { label: "Needs attention", href: "#history", icon: "alert" as const },
    { label: "Blank template", href: "/api/template", icon: "sheet" as const },
    { label: "System health", href: "/api/health", icon: "pulse" as const },
  ];

  return (
    <div className="min-h-screen bg-[#dfe9e2] p-3 sm:p-5">
      <div className="mx-auto grid max-w-[1240px] gap-4 lg:grid-cols-[230px_minmax(0,1fr)_300px]">
        {/* ---------- left: sidebar ---------- */}
        <aside className="flex flex-col gap-4">
          <div className={cx(card, "p-4")}>
            <a href="/" className="mb-4 flex items-center gap-2 px-1 font-semibold text-stone-900">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#1f6b47] text-sm font-bold text-white">B&amp;B</span>
              Basil &amp; Brass
            </a>
            <nav className="space-y-1">
              {nav.map((n) => (
                <a key={n.label} href={n.href} className={cx("flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium", n.active ? "bg-[#e8f1ec] text-[#1f6b47]" : "text-stone-600 hover:bg-stone-50")}>
                  <Icon name={n.icon} className="h-4 w-4" />
                  {n.label}
                </a>
              ))}
            </nav>
          </div>
          <div className={cx(card, "p-4")}>
            <div className="text-xs font-semibold uppercase tracking-widest text-stone-500">System status</div>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-stone-500">Database</dt><dd className="font-medium">{health?.db === "ok" ? "Online" : health ? "Down" : "..."}</dd></div>
              <div className="flex justify-between"><dt className="text-stone-500">Email</dt><dd className="font-medium">{health ? (health.email_mode === "live" ? "Live" : "Log only") : "..."}</dd></div>
              <div className="flex justify-between"><dt className="text-stone-500">Reply AI</dt><dd className="font-medium">{health ? (health.llm === "enabled" ? "Gemini" : "Rules") : "..."}</dd></div>
            </dl>
            <a href="/api/template" className="mt-4 block rounded-xl bg-stone-900 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-stone-700">Download template</a>
          </div>
        </aside>

        {/* ---------- centre ---------- */}
        <div className="flex min-w-0 flex-col gap-4">
          <section className={cx(card, "p-5")}>
            <div className="mb-3 flex items-center justify-between">
              <h1 className="font-serif text-xl font-semibold text-stone-900">Upload a guest list</h1>
              <span className="text-xs text-stone-500">.xlsx - max 2 MB</span>
            </div>
            <div
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) send(f); }}
              onClick={() => input.current?.click()}
              className={cx("flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-12 text-center transition", drag ? "border-[#1f6b47] bg-[#e8f1ec]" : "border-[#9bc3ad] bg-[#f3f8f5] hover:bg-[#e8f1ec]")}
              role="button" tabIndex={0} aria-label="Upload .xlsx"
            >
              <input ref={input} data-testid="file-input" type="file" accept=".xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) send(f); }} />
              <Icon name="upload" className="mb-2 h-7 w-7 text-[#1f6b47]" />
              <div className="text-sm font-medium text-stone-800">Click or drag your guest list here to start</div>
              <div className="mt-1 text-xs text-stone-500">Sheets: <b>Guests</b> (guest_id, name, email, vip) and <b>Event</b> (one row)</div>
            </div>

            {rows.length > 0 && (
              <ul className="mt-4 space-y-2">
                {rows.map((r) => (
                  <li key={r.key} className="flex items-center gap-3 rounded-xl bg-stone-50 px-3 py-2.5 text-sm">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#e8f1ec] text-[#1f6b47]"><Icon name="file" className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1 truncate font-medium">{r.name}</span>
                    <span className={cx("hidden items-center gap-1 text-xs font-semibold sm:flex", r.state === "ACCEPTED" ? "text-emerald-700" : r.state === "REJECTED" ? "text-red-700" : "text-stone-500")}>
                      {r.state === "ACCEPTED" && <Icon name="check" className="h-3.5 w-3.5" />}
                      {r.state === "ACCEPTED" ? "Accepted" : r.state === "REJECTED" ? `Rejected${r.problems ? ` (${r.problems})` : ""}` : "Validating..."}
                    </span>
                    <span className="w-14 text-right text-xs text-stone-500">{kb(r.size)}</span>
                    {r.eventId ? <a href={`/event/${encodeURIComponent(r.eventId)}`} className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-200" aria-label="Open event"><Icon name="arrow" className="h-4 w-4" /></a> : <span className="w-7" />}
                  </li>
                ))}
              </ul>
            )}
            {rows.length > 0 && (
              <div className="mt-3 flex items-center justify-between">
                <span className="text-xs text-stone-500">Total {rows.length} file{rows.length === 1 ? "" : "s"}</span>
                {okMsg && <a href={`/event/${encodeURIComponent(okMsg.id)}`} className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white hover:bg-stone-700">Open {okMsg.id}</a>}
              </div>
            )}

            {topError && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{topError}</p>}
            {okMsg && <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">Accepted <b>{okMsg.id}</b> with {okMsg.guests} guests. Invites are on their way.</div>}
            {warnings.length > 0 && <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{warnings.map((w, i) => <div key={i}>Warning: {w.message} {w.fix}</div>)}</div>}
            {errors && (
              <div className="mt-4 space-y-2">
                <p className="text-sm font-semibold text-red-800">{errors.length} problem{errors.length === 1 ? "" : "s"} found - nothing was sent to any guest. The host has been emailed the same list.</p>
                <Issues errors={errors} />
              </div>
            )}
          </section>

          <section className={cx(card, "p-5")}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-serif text-lg font-semibold text-stone-900">Quick actions</h2>
              <a href="#history" className="text-xs font-medium text-[#1f6b47] hover:underline">View all events</a>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <a href="/api/template" className="flex items-center gap-3 rounded-xl border border-stone-200 p-3 hover:bg-stone-50">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#e8f1ec] text-[#1f6b47]"><Icon name="sheet" /></span>
                <span><span className="block text-sm font-semibold">Blank template</span><span className="block text-xs text-stone-500">Guests + Event sheets, ready to fill in (.xlsx)</span></span>
              </a>
              <a href="/api/health" className="flex items-center gap-3 rounded-xl border border-stone-200 p-3 hover:bg-stone-50">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-100 text-amber-700"><Icon name="pulse" /></span>
                <span><span className="block text-sm font-semibold">System health</span><span className="block text-xs text-stone-500">Database, email mode and reply parser status (JSON)</span></span>
              </a>
            </div>
          </section>
        </div>

        {/* ---------- right ---------- */}
        <aside className="flex flex-col gap-4">
          <section className="rounded-2xl bg-gradient-to-br from-[#1f6b47] to-[#2f8f5e] p-5 text-white shadow-sm">
            <span className="inline-block rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-semibold text-[#1f6b47]">Autopilot</span>
            <h2 className="mt-3 font-serif text-xl font-semibold leading-snug">Nobody chases a guest.</h2>
            <p className="mt-1 text-sm text-emerald-50/90">Invites, reminders, free-text replies and VIP-first seating run on their own. The host gets one reliable final headcount.</p>
            <a href="/api/template" className="mt-4 block rounded-xl bg-white px-4 py-2.5 text-center text-sm font-semibold text-[#1f6b47] hover:bg-emerald-50">Try the sample workbook</a>
          </section>

          <section id="history" className={cx(card, "p-5")}>
            <h2 className="font-serif text-lg font-semibold text-stone-900">History</h2>
            {!loaded ? <p className="mt-3 text-sm text-stone-500">Loading...</p> : events.length === 0 && rejected.length === 0 ? <p className="mt-3 text-sm text-stone-500">No events yet. Upload a guest list to get started.</p> : (
              <ul className="mt-3 space-y-2">
                {events.slice(0, 8).map((e) => (
                  <li key={e.event_id}>
                    <a href={`/event/${encodeURIComponent(e.event_id)}`} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-stone-50">
                      <span className={cx("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", e.status === "RUNNING" ? "bg-emerald-100 text-emerald-700" : "bg-stone-100 text-stone-500")}><Icon name="events" className="h-4 w-4" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{e.name}</span>
                        <span className="block truncate text-xs text-stone-500">{e.event_id} - {e.headcount}/{e.venue_capacity} seats</span>
                      </span>
                      <Chip label={e.status} />
                    </a>
                  </li>
                ))}
                {rejected.map((u) => (
                  <li key={`r${u.id}`} className="rounded-xl px-2 py-2">
                    <details>
                      <summary className="flex cursor-pointer list-none items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-100 text-red-700"><Icon name="alert" className="h-4 w-4" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{u.filename ?? "upload"}</span>
                          <span className="block truncate text-xs text-stone-500">{u.event_id ?? "UNKNOWN"} - {fmtTime(u.created_at)}</span>
                        </span>
                        <Chip label="REJECTED" />
                      </summary>
                      <div className="mt-2"><Issues errors={u.errors.filter((x) => x.severity === "error")} /></div>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
