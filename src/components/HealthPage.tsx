"use client";
import { useState } from "react";
import Shell, { card, Icon, ICON } from "./Shell";
import { cx, fmtTime, usePoll } from "./ui";

interface Health {
  ok: boolean; time: string; db: string; db_latency_ms: number | null; email_mode: string; llm: string;
  config: { resend_api_key: boolean; from_domain: string | null; reply_to_domain: string | null; webhook_secret: boolean; cron_secret: boolean };
  events: { running: number; closed: number };
  outbox: { pending: number; failed: number; sent: number; logged: number };
  last_email_at: string | null; last_reply_at: string | null;
}
type Level = "ok" | "warn" | "bad";
const DOT: Record<Level, string> = { ok: "bg-emerald-500", warn: "bg-amber-500", bad: "bg-red-500" };
const BADGE: Record<Level, string> = { ok: "bg-emerald-100 text-emerald-800", warn: "bg-amber-100 text-amber-800", bad: "bg-red-100 text-red-800" };

function Check({ icon, title, level, label, children }: { icon: keyof typeof ICON; title: string; level: Level; label: string; children: React.ReactNode }) {
  return (
    <div className={cx(card, "p-5")}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#e8f1ec] text-[#1f6b47]"><Icon name={icon} /></span>
          <h2 className="font-semibold text-stone-900">{title}</h2>
        </div>
        <span className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold", BADGE[level])}><span className={cx("h-1.5 w-1.5 rounded-full", DOT[level])} />{label}</span>
      </div>
      <div className="mt-3 space-y-1.5 text-sm text-stone-600">{children}</div>
    </div>
  );
}
const Row = ({ k, v }: { k: string; v: React.ReactNode }) => <div className="flex justify-between gap-3"><span className="text-stone-500">{k}</span><span className="text-right font-medium text-stone-800">{v}</span></div>;
const yn = (b: boolean) => (b ? "Configured" : "Not set");

export default function HealthPage() {
  const [h, setH] = useState<Health | null>(null);
  const [failed, setFailed] = useState(false);
  const [checked, setChecked] = useState<Date | null>(null);
  usePoll(async () => {
    try {
      const r = await fetch("/api/health", { cache: "no-store" });
      setH(await r.json());
      setFailed(false);
    } catch {
      setFailed(true);
    }
    setChecked(new Date());
  }, 15000);

  const live = h?.email_mode === "live";
  const dbLevel: Level = !h ? "warn" : h.db === "ok" ? "ok" : "bad";
  const emailLevel: Level = !h ? "warn" : !live ? "warn" : h.config.resend_api_key && h.config.from_domain ? "ok" : "bad";
  const inboundLevel: Level = !h ? "warn" : h.config.reply_to_domain && h.config.webhook_secret ? "ok" : "warn";
  const outboxLevel: Level = !h ? "warn" : h.outbox.failed > 0 ? "warn" : "ok";
  const levels = [dbLevel, emailLevel, inboundLevel, outboxLevel];
  const overall: Level = failed || levels.includes("bad") ? "bad" : levels.includes("warn") ? "warn" : "ok";
  const headline = { ok: "All systems operational", warn: "Operational with notes", bad: "Attention needed" }[overall];

  return (
    <Shell>
      <section className={cx(card, "p-5")}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className={cx("h-3 w-3 rounded-full", DOT[overall])} />
            <div>
              <h1 className="font-serif text-2xl font-semibold text-stone-900" data-testid="health-headline">{failed ? "Cannot reach the server" : h ? headline : "Checking..."}</h1>
              <p className="text-sm text-stone-500">Live status of the database, email, replies and scheduler. Refreshes every 15 seconds.</p>
            </div>
          </div>
          <div className="text-right text-xs text-stone-500">
            <div>Checked {checked ? checked.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" }) : "-"} IST</div>
            <a href="/api/health" className="font-medium text-[#1f6b47] hover:underline">Raw JSON</a>
          </div>
        </div>
      </section>

      {h && (
        <div className="grid gap-4 md:grid-cols-2">
          <Check icon="db" title="Database" level={dbLevel} label={h.db === "ok" ? "Online" : "Down"}>
            <Row k="Provider" v="Neon Postgres" />
            <Row k="Response time" v={h.db_latency_ms !== null ? `${h.db_latency_ms} ms` : "-"} />
          </Check>

          <Check icon="mail" title="Email delivery" level={emailLevel} label={live ? (emailLevel === "ok" ? "Live" : "Misconfigured") : "Log only"}>
            <Row k="Mode" v={live ? "Live - sending through Resend" : "Log - recorded, not sent"} />
            <Row k="Resend API key" v={yn(h.config.resend_api_key)} />
            <Row k="Sending domain" v={h.config.from_domain ?? "Not set"} />
            {!live && <p className="pt-1 text-xs text-amber-700">Emails are written to the event email log but nobody receives them. Set EMAIL_MODE=live to send.</p>}
          </Check>

          <Check icon="inbox" title="Inbound replies" level={inboundLevel} label={inboundLevel === "ok" ? "Ready" : "Incomplete"}>
            <Row k="Reply domain" v={h.config.reply_to_domain ?? "Not set"} />
            <Row k="Webhook secret" v={yn(h.config.webhook_secret)} />
            <Row k="Last reply received" v={h.last_reply_at ? fmtTime(h.last_reply_at) : "None yet"} />
          </Check>

          <Check icon="brain" title="Reply understanding" level={h.llm === "enabled" ? "ok" : "warn"} label={h.llm === "enabled" ? "Gemini" : "Rules only"}>
            <Row k="Primary" v={h.llm === "enabled" ? "Gemini (strict JSON)" : "Built-in rules"} />
            <Row k="Fallback" v="Built-in rules (always on)" />
            <p className="pt-1 text-xs text-stone-500">If Gemini fails or is unsure, the rule-based parser still reads the reply.</p>
          </Check>

          <Check icon="clock" title="Scheduler" level={h.events.running > 0 && !h.config.cron_secret ? "warn" : "ok"} label="Active">
            <Row k="Running events" v={h.events.running} />
            <Row k="Closed events" v={h.events.closed} />
            <Row k="Ticks triggered by" v="Uploads, replies, open dashboards, pinger" />
            <Row k="Last email processed" v={h.last_email_at ? fmtTime(h.last_email_at) : "None yet"} />
          </Check>

          <Check icon="mail" title="Outbox" level={outboxLevel} label={h.outbox.failed > 0 ? `${h.outbox.failed} failed` : "Healthy"}>
            <Row k="Queued" v={h.outbox.pending} />
            <Row k="Sent" v={h.outbox.sent} />
            <Row k="Logged" v={h.outbox.logged} />
            <Row k="Failed" v={h.outbox.failed > 0 ? <a className="text-red-700 underline" href="/attention">{h.outbox.failed} - review</a> : 0} />
          </Check>
        </div>
      )}
    </Shell>
  );
}
