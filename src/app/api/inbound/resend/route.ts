import { after } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db/client";
import { verifySvix } from "@/lib/svix";
import { fail, json, safe } from "@/server/http";
import { processReply, tick } from "@/server/service";
import { tag } from "@/server/outbox";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface ReceivedPayload {
  type?: string;
  data?: { email_id?: string; message_id?: string; from?: string; to?: string[]; subject?: string };
}
interface ReceivedEmail { text?: string | null; html?: string | null; from?: string; to?: string[]; message_id?: string; headers?: Record<string, string> }

const htmlToText = (h: string) => h.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div)>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

/** Resend `email.received` webhook: signature verified, idempotent on message id. */
export const POST = safe(async (req: Request) => {
  const raw = await req.text();
  if (raw.length > 1_000_000) return fail(413, "Payload too large.");
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return fail(503, "RESEND_WEBHOOK_SECRET is not configured on the server.");
  const ok = verifySvix({ secret, id: req.headers.get("svix-id"), timestamp: req.headers.get("svix-timestamp"), signature: req.headers.get("svix-signature"), body: raw });
  if (!ok) return fail(401, "Invalid webhook signature.");
  let payload: ReceivedPayload;
  try {
    payload = JSON.parse(raw) as ReceivedPayload;
  } catch {
    return fail(400, "Body is not valid JSON.");
  }
  if (payload.type !== "email.received" || !payload.data?.email_id) return json({ ok: true, ignored: true, reason: "not an email.received event" });
  const d = payload.data;
  const messageId = d.message_id || `resend:${d.email_id}`;
  const database = db();
  const [seen] = await database.select({ id: schema.replies.id }).from(schema.replies).where(eq(schema.replies.messageId, messageId));
  if (seen) return json({ ok: true, duplicate: true });

  // fetch the body (the webhook carries no content)
  // If the body cannot be fetched we must NOT treat the reply as an empty (unclear) answer: fail so Resend retries.
  if (!process.env.RESEND_API_KEY) return fail(503, "RESEND_API_KEY is not configured, so the received email body cannot be fetched.");
  const got = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(d.email_id!)}`, {
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!got || !got.ok) return fail(502, "Could not fetch the received email body from Resend; it will be retried.");
  const email = (await got.json().catch(() => ({}))) as ReceivedEmail;
  const bodyText = (email.text && email.text.trim()) || (email.html ? htmlToText(email.html) : "");
  const from = email.from || d.from || "";
  const recipients = [...(d.to ?? []), ...(email.to ?? [])];

  // decode rsvp+<EVENT>.<GUEST>@domain
  let eventId: string | null = null;
  let guestHint: string | null = null;
  for (const addr of recipients) {
    const local = (/<([^>]+)>/.exec(addr)?.[1] ?? addr).split("@")[0];
    const m = /^rsvp\+(.+)\.([^.]+)$/i.exec(local);
    if (m) {
      const evs = await database.select({ id: schema.events.eventId }).from(schema.events);
      const hit = evs.find((e) => tag(e.id).toLowerCase() === m[1].toLowerCase());
      if (hit) {
        eventId = hit.id;
        guestHint = m[2];
        break;
      }
    }
  }
  // fallback: match the sender against guests of RUNNING events (most recent first)
  if (!eventId) {
    const addr = (/<([^>]+)>/.exec(from)?.[1] ?? from).trim().toLowerCase();
    if (addr) {
      const rows = await database
        .select({ eventId: schema.guests.eventId, status: schema.events.status, created: schema.events.createdAt })
        .from(schema.guests)
        .innerJoin(schema.events, eq(schema.events.eventId, schema.guests.eventId))
        .where(eq(schema.guests.email, addr));
      rows.sort((a, b) => (a.status === "RUNNING" ? 0 : 1) - (b.status === "RUNNING" ? 0 : 1) || b.created.getTime() - a.created.getTime());
      eventId = rows[0]?.eventId ?? null;
    }
  }
  if (!eventId) {
    await database.insert(schema.inboundLog).values({ messageId, note: "no event/guest matched for inbound email" });
    return json({ ok: true, matched: false });
  }
  const r = await processReply({ eventId, from, body: bodyText, messageId, guestIdHint: guestHint });
  after(() => tick().catch(() => undefined));
  return json({ ok: true, matched: !!r && r.outcome !== "UNMATCHED", outcome: r?.outcome ?? null });
});
