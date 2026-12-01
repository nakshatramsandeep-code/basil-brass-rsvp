"use client";
import { useRef, useState } from "react";
import Shell, { card, Icon } from "./Shell";
import { Chip, cx, fmtTime, Issues, usePoll } from "./ui";

type Issue = { severity?: string; sheet: string | null; row: number | null; column: string | null; message: string; fix: string };
interface Data {
  rejected_uploads: { id: number; event_id: string | null; filename: string | null; created_at: string; errors: Issue[] }[];
  failed_emails: { event_id: string; count: number; sample_error: string | null; last_at: string }[];
  running_events: { event_id: string; name: string; closes_at: string; silent_vips: { guest_id: string; name: string }[]; awaiting_clarification: number }[];
}

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <section className={cx(card, "p-5")}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-serif text-lg font-semibold text-stone-900">{title}</h2>
        <span className={cx("rounded-full px-2.5 py-0.5 text-xs font-semibold", count ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800")}>{count}</span>
      </div>
      {children}
    </section>
  );
}

export default function AttentionPage() {
  const [d, setD] = useState<Data | null>(null);
  const load = async () => {
    const r = await fetch("/api/attention", { cache: "no-store" });
    const j = await r.json();
    if (j.ok) setD(j);
  };
  const loadRef = useRef(load);
  loadRef.current = load;
  usePoll(async () => {
    void fetch("/api/cron/tick", { cache: "no-store" }).then(() => loadRef.current()).catch(() => undefined); // background scheduler tick; refresh when done
    await load();
  }, 15000);

  const total = d ? d.rejected_uploads.length + d.failed_emails.length + d.running_events.length : 0;

  return (
    <Shell>
      <section className={cx(card, "p-5")}>
        <h1 className="font-serif text-2xl font-semibold text-stone-900">Needs attention</h1>
        <p className="text-sm text-stone-500">Uploads that were rejected, emails that could not be delivered, and live events that need a decision.</p>
        {d && total === 0 && (
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-800"><Icon name="check" className="h-4 w-4" /> All clear - nothing needs your attention.</div>
        )}
      </section>

      {!d ? <p className="text-sm text-stone-500">Loading...</p> : (
        <>
          <Section title="Live events needing a decision" count={d.running_events.length}>
            {d.running_events.length === 0 ? <p className="text-sm text-stone-500">No silent VIPs or unclear replies right now.</p> : (
              <ul className="space-y-2">
                {d.running_events.map((e) => (
                  <li key={e.event_id} className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <a href={`/event/${encodeURIComponent(e.event_id)}`} className="font-semibold text-[#1f6b47] hover:underline">{e.name} <span className="font-mono text-xs text-stone-500">{e.event_id}</span></a>
                      <span className="text-xs text-stone-600">closes {fmtTime(e.closes_at)}</span>
                    </div>
                    {e.silent_vips.length > 0 && <div className="mt-1 text-stone-700">Silent VIP{e.silent_vips.length > 1 ? "s" : ""}: {e.silent_vips.map((v) => `${v.name} (${v.guest_id})`).join(", ")} - an escalation email goes to the host at close.</div>}
                    {e.awaiting_clarification > 0 && <div className="mt-1 text-stone-700">{e.awaiting_clarification} guest{e.awaiting_clarification > 1 ? "s" : ""} awaiting clarification.</div>}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Emails that failed to send" count={d.failed_emails.length}>
            {d.failed_emails.length === 0 ? <p className="text-sm text-stone-500">Every email was delivered or logged.</p> : (
              <ul className="divide-y divide-stone-100 text-sm">
                {d.failed_emails.map((f) => (
                  <li key={f.event_id} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <a href={`/event/${encodeURIComponent(f.event_id)}`} className="font-semibold text-[#1f6b47] hover:underline">{f.event_id}</a>
                      <div className="truncate text-xs text-stone-500" title={f.sample_error ?? ""}>{f.sample_error ?? "delivery failed"}</div>
                    </div>
                    <div className="flex items-center gap-2"><Chip label="FAILED" /><span className="text-xs text-stone-600">{f.count} email{f.count > 1 ? "s" : ""}</span></div>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Rejected uploads" count={d.rejected_uploads.length}>
            {d.rejected_uploads.length === 0 ? <p className="text-sm text-stone-500">No rejected uploads.</p> : (
              <ul className="space-y-2">
                {d.rejected_uploads.map((u) => (
                  <li key={u.id} className="rounded-xl border border-stone-200 p-3">
                    <details>
                      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 text-sm">
                        <span><b>{u.filename ?? "upload"}</b> <span className="text-stone-500">- {u.event_id ?? "UNKNOWN"} - {fmtTime(u.created_at)}</span></span>
                        <span className="flex items-center gap-2"><Chip label="REJECTED" /><span className="text-xs text-stone-600">{u.errors.filter((x) => x.severity === "error").length} problem(s)</span></span>
                      </summary>
                      <div className="mt-3"><Issues errors={u.errors.filter((x) => x.severity === "error")} /></div>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}
    </Shell>
  );
}
