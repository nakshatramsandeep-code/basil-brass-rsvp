import { sql } from "drizzle-orm";
import { db, getPool, schema } from "@/db/client";
import { buildAttendanceWorkbook, buildCatererWorkbook } from "@/lib/final-email";
import { loadFinalInput } from "./state";

export type EmailType = "INVITE" | "REMINDER" | "CLARIFY" | "CONFIRMED" | "WAITLIST" | "ESCALATION" | "FINAL" | "REJECTION";
export interface NewEmail {
  eventId: string;
  guestId?: string | null;
  type: EmailType;
  toEmail: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string | null;
  dedupeKey: string;
}

type Tx = Pick<ReturnType<typeof db>, "insert" | "update" | "select" | "execute">;

/** Insert into the outbox; the unique dedupe_key makes this idempotent. Returns true if newly queued. */
export async function enqueue(tx: Tx, e: NewEmail): Promise<boolean> {
  const r = await tx
    .insert(schema.emails)
    .values({
      eventId: e.eventId,
      guestId: e.guestId ?? null,
      type: e.type,
      toEmail: e.toEmail,
      subject: e.subject,
      text: e.text,
      html: e.html,
      replyTo: e.replyTo ?? null,
      dedupeKey: e.dedupeKey,
    })
    .onConflictDoNothing({ target: schema.emails.dedupeKey })
    .returning({ id: schema.emails.id });
  return r.length > 0;
}

/** Reply-To that encodes event + guest, e.g. rsvp+EV-01.G001@inbound.example.com */
export function replyToFor(eventId: string, guestId: string): string | null {
  const dom = process.env.REPLY_TO_DOMAIN?.trim();
  if (!dom) return null;
  return `rsvp+${tag(eventId)}.${tag(guestId)}@${dom}`;
}
export const tag = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "_");

interface Claimed {
  id: number; event_id: string; guest_id: string | null; type: string; to_email: string; subject: string;
  text: string; html: string | null; reply_to: string | null; dedupe_key: string; attempts: number;
}

const MAX_ATTEMPTS = 5;

async function claim(limit: number): Promise<Claimed[]> {
  const r = await getPool().query<Claimed>(
    `UPDATE emails SET status='SENDING', locked_at=now(), attempts=attempts+1
     WHERE id IN (
       SELECT e.id FROM emails e
       WHERE ((e.status='PENDING' AND e.next_attempt_at <= now())
              OR (e.status='SENDING' AND e.locked_at < now() - interval '2 minutes'))
         AND NOT (e.type='FINAL' AND EXISTS (
              SELECT 1 FROM emails x WHERE x.event_id=e.event_id AND x.type='ESCALATION' AND x.status IN ('PENDING','SENDING') AND x.attempts < ${MAX_ATTEMPTS}))
       ORDER BY e.id LIMIT $1 FOR UPDATE SKIP LOCKED)
     RETURNING id, event_id, guest_id, type, to_email, subject, text, html, reply_to, dedupe_key, attempts`,
    [limit],
  );
  return r.rows.sort((a, b) => a.id - b.id);
}

async function markSent(id: number, status: "SENT" | "LOGGED", providerId?: string) {
  await getPool().query(`UPDATE emails SET status=$2, sent_at=now(), provider_id=$3, error=NULL WHERE id=$1`, [id, status, providerId ?? null]);
}
async function markRetry(c: Claimed, error: string, permanent: boolean, retryAfterMs?: number) {
  const dead = permanent || c.attempts >= MAX_ATTEMPTS;
  const backoff = retryAfterMs ?? Math.min(2 ** c.attempts * 10_000, 300_000);
  await getPool().query(
    `UPDATE emails SET status=$2, error=$3, next_attempt_at=now() + ($4 || ' milliseconds')::interval WHERE id=$1`,
    [c.id, dead ? "FAILED" : "PENDING", error.slice(0, 500), String(backoff)],
  );
}

const resendHeaders = () => ({ Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" });
const fromAddr = () => process.env.RESEND_FROM || "Basil & Brass Events <onboarding@resend.dev>";

type SendResult = { ok: true; id?: string } | { ok: false; error: string; permanent: boolean; retryAfterMs?: number };

async function sendOne(c: Claimed): Promise<SendResult> {
  try {
    const body: Record<string, unknown> = {
      from: fromAddr(),
      to: [c.to_email],
      subject: c.subject,
      text: c.text,
      html: c.html ?? undefined,
      reply_to: c.reply_to ?? undefined,
    };
    if (c.type === "FINAL") {
      const fin = await loadFinalInput(c.event_id);
      if (fin) {
        const buf = await buildCatererWorkbook(fin);
        const att = await buildAttendanceWorkbook(fin);
        body.attachments = [
          { filename: `caterer_${c.event_id}.xlsx`, content: buf.toString("base64") },
          { filename: `attendance_${c.event_id}.xlsx`, content: att.toString("base64") },
        ];
      }
    }
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { ...resendHeaders(), "Idempotency-Key": `row-${c.id}-${c.dedupe_key}`.slice(0, 250) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    if (res.ok) {
      const j = (await res.json().catch(() => ({}))) as { id?: string };
      return { ok: true, id: j.id };
    }
    const txt = await res.text().catch(() => "");
    if (res.status === 429) {
      const ra = Number(res.headers.get("retry-after")) || 2;
      return { ok: false, error: `429 rate limited: ${txt}`, permanent: false, retryAfterMs: ra * 1000 };
    }
    return { ok: false, error: `${res.status}: ${txt}`, permanent: res.status >= 400 && res.status < 500 };
  } catch (e) {
    return { ok: false, error: `network: ${(e as Error).message}`, permanent: false };
  }
}

async function sendBatch(items: Claimed[]): Promise<Map<number, SendResult> | null> {
  try {
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: resendHeaders(),
      body: JSON.stringify(
        items.map((c) => ({ from: fromAddr(), to: [c.to_email], subject: c.subject, text: c.text, html: c.html ?? undefined, reply_to: c.reply_to ?? undefined })),
      ),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { data?: { id: string }[] };
    if (!j.data || j.data.length !== items.length) return null;
    return new Map(items.map((c, i) => [c.id, { ok: true, id: j.data![i].id } as SendResult]));
  } catch {
    return null;
  }
}

export interface OutboxStats { sent: number; logged: number; failed: number; retried: number }

/** Drain due outbox rows. Safe to call concurrently: rows are claimed with FOR UPDATE SKIP LOCKED. */
export async function processOutbox(budgetMs = 40_000): Promise<OutboxStats> {
  const stats: OutboxStats = { sent: 0, logged: 0, failed: 0, retried: 0 };
  const started = Date.now();
  const live = (process.env.EMAIL_MODE ?? "log").toLowerCase() === "live" && !!process.env.RESEND_API_KEY;
  while (Date.now() - started < budgetMs) {
    const claimed = await claim(live ? 60 : 200);
    if (claimed.length === 0) break;
    if (!live) {
      for (const c of claimed) {
        await markSent(c.id, "LOGGED");
        stats.logged++;
      }
      continue;
    }
    const apply = async (c: Claimed, r: SendResult) => {
      if (r.ok) {
        await markSent(c.id, "SENT", r.id);
        stats.sent++;
      } else {
        await markRetry(c, r.error, r.permanent, r.retryAfterMs);
        if (r.permanent || c.attempts >= MAX_ATTEMPTS) stats.failed++;
        else stats.retried++;
      }
    };
    const plain = claimed.filter((c) => c.type !== "FINAL");
    const finals = claimed.filter((c) => c.type === "FINAL");
    // batch (<=50) for plain mails when there are several; singles otherwise / on batch failure
    let remaining = plain;
    if (plain.length > 3) {
      remaining = [];
      for (let i = 0; i < plain.length; i += 50) {
        const chunk = plain.slice(i, i + 50);
        const out = await sendBatch(chunk);
        if (out) for (const c of chunk) await apply(c, out.get(c.id)!);
        else remaining.push(...chunk);
      }
    }
    for (const c of [...remaining, ...finals]) {
      if (Date.now() - started > budgetMs) {
        await getPool().query(`UPDATE emails SET status='PENDING', attempts=attempts-1 WHERE id=$1 AND status='SENDING'`, [c.id]);
        continue;
      }
      await apply(c, await sendOne(c));
      await new Promise((r) => setTimeout(r, 120)); // stay under ~10 req/s
    }
  }
  return stats;
}
