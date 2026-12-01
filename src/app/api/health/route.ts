import { getPool } from "@/db/client";
import { json } from "@/server/http";

export const dynamic = "force-dynamic";

const domainOf = (s?: string) => /@([^>\s]+)>?\s*$/.exec(s ?? "")?.[1] ?? null;

/** Public status. Reports configuration as booleans/domains only - never secrets. */
export async function GET() {
  const t0 = Date.now();
  let dbStatus: "ok" | "error" = "ok";
  let stats: Record<string, number | string | null> = {};
  try {
    const r = await getPool().query(`select
      (select count(*)::int from events where status='RUNNING') running,
      (select count(*)::int from events where status='CLOSED') closed,
      (select count(*)::int from emails where status in ('PENDING','SENDING')) pending,
      (select count(*)::int from emails where status='FAILED') failed,
      (select count(*)::int from emails where status='SENT') sent,
      (select count(*)::int from emails where status='LOGGED') logged,
      (select max(sent_at) from emails) last_email_at,
      (select max(created_at) from replies) last_reply_at`);
    stats = r.rows[0] ?? {};
  } catch {
    dbStatus = "error";
  }
  const live = (process.env.EMAIL_MODE ?? "log").toLowerCase() === "live";
  return json({
    ok: true,
    service: "basil-brass-rsvp",
    time: new Date().toISOString(),
    db: dbStatus,
    db_latency_ms: dbStatus === "ok" ? Date.now() - t0 : null,
    email_mode: live ? "live" : "log",
    llm: process.env.GEMINI_API_KEY ? "enabled" : "regex-only",
    config: {
      resend_api_key: !!process.env.RESEND_API_KEY,
      from_domain: domainOf(process.env.RESEND_FROM),
      reply_to_domain: process.env.REPLY_TO_DOMAIN?.trim() || null,
      webhook_secret: !!process.env.RESEND_WEBHOOK_SECRET,
      cron_secret: !!process.env.CRON_SECRET,
    },
    events: { running: stats.running ?? 0, closed: stats.closed ?? 0 },
    outbox: { pending: stats.pending ?? 0, failed: stats.failed ?? 0, sent: stats.sent ?? 0, logged: stats.logged ?? 0 },
    last_email_at: stats.last_email_at ?? null,
    last_reply_at: stats.last_reply_at ?? null,
  });
}
