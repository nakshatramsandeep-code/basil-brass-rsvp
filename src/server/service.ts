import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db, getPool, schema } from "@/db/client";
import { buildNotes, finalSubject, renderFinalEmailText, renderFinalHtml, renderFinalText } from "@/lib/final-email";
import { extractNewestText, parseReply } from "@/lib/reply-parser";
import { closesAt as calcCloses, nextReminder } from "@/lib/schedule";
import { clarifyMail, confirmedMail, escalationMail, inviteMail, escalationMail as _esc, rejectionMail, reminderMail, waitlistMail } from "@/lib/templates";
import type { ParsedReply, ReplyState, ValidationIssue } from "@/lib/types";
import { parseWorkbook } from "@/lib/workbook";
import { validateWorkbook } from "@/lib/validate";
import { enqueue, processOutbox, replyToFor, tag } from "./outbox";
import { buildFinalInput, computeState, fmtIst, loadEvent, type GuestRow } from "./state";

void _esc;

/* ------------------------------------------------------------------ */
/* Upload                                                              */
/* ------------------------------------------------------------------ */
export type UploadResult =
  | { ok: true; status: 201; eventId: string; guests: number; t0: string; closesAt: string; warnings: ValidationIssue[] }
  | { ok: false; status: 422; errors: ValidationIssue[]; warnings: ValidationIssue[]; uploadId: number | null };

/** Drizzle wraps driver errors, so look at the cause chain and the Postgres code 23505. */
function isUniqueViolation(e: unknown): boolean {
  for (let cur: unknown = e, i = 0; cur && i < 5; i++) {
    const o = cur as { code?: string; message?: string; cause?: unknown };
    if (o.code === "23505" || /duplicate key value|unique constraint/i.test(o.message ?? "")) return true;
    cur = o.cause;
  }
  return false;
}

export async function ingestUpload(buf: Buffer, filename: string | null): Promise<UploadResult> {
  const d = db();
  const parsed = await parseWorkbook(buf);
  let issues: ValidationIssue[] = [];
  let eventId: string | null = null;
  let hostEmail: string | null = null;
  let v: ReturnType<typeof validateWorkbook> | undefined;
  if (!parsed.ok) issues = parsed.issues;
  else {
    v = validateWorkbook(parsed.raw);
    issues = v.issues;
    eventId = v.eventId;
    hostEmail = v.hostEmail;
  }

  const reject = async (list: ValidationIssue[]): Promise<UploadResult> => {
    const errors = list.filter((i) => i.severity === "error");
    const warnings = list.filter((i) => i.severity === "warning");
    let uploadId: number | null = null;
    try {
      const [u] = await d.insert(schema.uploads).values({ eventId, filename, status: "REJECTED", errors: list }).returning({ id: schema.uploads.id });
      uploadId = u.id;
      if (hostEmail) {
        const m = rejectionMail({ eventId, issues: list });
        await enqueue(d, {
          eventId: eventId ?? "UNKNOWN",
          type: "REJECTION",
          toEmail: hostEmail,
          subject: m.subject,
          text: m.text,
          html: m.html,
          dedupeKey: `REJ:${uploadId}`,
        });
      }
      await processOutbox(15_000);
    } catch (e) {
      console.error("reject handling failed", (e as Error).message);
    }
    return { ok: false, status: 422, errors, warnings, uploadId };
  };

  if (!v || !v.ok || !v.event || !v.guests) return reject(issues);

  const ev = v.event;
  const [existing] = await d.select({ id: schema.events.eventId }).from(schema.events).where(eq(schema.events.eventId, ev.eventId));
  if (existing) {
    return reject([
      ...issues,
      { severity: "error", sheet: "Event", row: 2, column: "event_id", message: `event_id "${ev.eventId}" already exists; a live or finished event is never overwritten.`, fix: `Change event_id in the Event sheet to a new, unique value (for example "${ev.eventId}-${Math.random().toString(36).slice(2, 5).toUpperCase()}") and upload again.` },
    ]);
  }

  const t0 = new Date();
  const closes = calcCloses(t0, ev.rsvpWindowMinutes);
  try {
    await d.transaction(async (tx) => {
      await tx.insert(schema.events).values({
        eventId: ev.eventId,
        name: ev.eventName,
        venueCapacity: ev.venueCapacity,
        hostEmail: ev.hostEmail,
        reminderGapMinutes: ev.reminderGapMinutes,
        rsvpWindowMinutes: ev.rsvpWindowMinutes,
        t0,
        closesAt: closes,
        warnings: v!.warnings,
      });
      await tx.insert(schema.guests).values(v!.guests!.map((g, i) => ({ eventId: ev.eventId, guestId: g.guestId, ord: i, name: g.name, email: g.email, vip: g.vip })));
      await tx.insert(schema.uploads).values({ eventId: ev.eventId, filename, status: "ACCEPTED", errors: v!.warnings });
      for (const g of v!.guests!) {
        const m = inviteMail({ eventId: ev.eventId, eventName: ev.eventName, guestName: g.name, windowMinutes: ev.rsvpWindowMinutes, closesAtLabel: fmtIst(closes) });
        await enqueue(tx, {
          eventId: ev.eventId, guestId: g.guestId, type: "INVITE", toEmail: g.email, subject: m.subject, text: m.text, html: m.html,
          replyTo: replyToFor(ev.eventId, g.guestId), dedupeKey: `${ev.eventId}:${g.guestId}:INVITE:0`,
        });
      }
    });
  } catch (e) {
    // concurrent upload of the same event_id loses the race cleanly
    if (isUniqueViolation(e)) {
      return reject([...issues, { severity: "error", sheet: "Event", row: 2, column: "event_id", message: `event_id "${ev.eventId}" already exists.`, fix: "Use a new, unique event_id." }]);
    }
    throw e;
  }
  await processOutbox(25_000);
  return { ok: true, status: 201, eventId: ev.eventId, guests: v.guests.length, t0: t0.toISOString(), closesAt: closes.toISOString(), warnings: v.warnings };
}

/* ------------------------------------------------------------------ */
/* Replies                                                             */
/* ------------------------------------------------------------------ */
export function extractAddress(from: string): string {
  const m = /<([^>]+)>/.exec(from);
  return (m ? m[1] : from).trim().toLowerCase();
}

export type ReplyOutcome = "APPLIED" | "AFTER_CLOSE" | "UNMATCHED" | "IGNORED_UNCLEAR" | "DUPLICATE";
export interface ReplyResult {
  outcome: ReplyOutcome;
  guestId: string | null;
  parsed: ParsedReply | null;
  state: ReplyState | null;
}

export async function processReply(p: {
  eventId: string;
  from: string;
  body: string;
  receivedAt?: Date;
  messageId?: string | null;
  guestIdHint?: string | null;
}): Promise<ReplyResult | null> {
  const d = db();
  const s = await loadEvent(p.eventId);
  if (!s) return null;
  const now = new Date();
  // make sure a due close has happened first
  if (s.event.status === "RUNNING" && now >= s.event.closesAt) await closeEvent(p.eventId, now);
  const ev = (await loadEvent(p.eventId))!.event;
  const receivedAt = p.receivedAt ?? now;
  const addr = extractAddress(p.from);
  const guest =
    (p.guestIdHint && s.rows.find((g) => tag(g.guestId).toLowerCase() === tag(p.guestIdHint!).toLowerCase())) ||
    s.rows.find((g) => g.email === addr) ||
    null;
  const record = async (outcome: ReplyOutcome, parsed: ParsedReply | null) => {
    const r = await d
      .insert(schema.replies)
      .values({ eventId: p.eventId, guestId: guest?.guestId ?? null, fromEmail: addr, body: p.body.slice(0, 20000), receivedAt, messageId: p.messageId ?? null, parsed, outcome })
      .onConflictDoNothing({ target: schema.replies.messageId })
      .returning({ id: schema.replies.id });
    return r.length > 0;
  };

  if (!guest) {
    await record("UNMATCHED", null);
    return { outcome: "UNMATCHED", guestId: null, parsed: null, state: null };
  }
  if (ev.status === "CLOSED" || now >= ev.closesAt || receivedAt >= ev.closesAt) {
    const fresh = await record("AFTER_CLOSE", null);
    return { outcome: fresh ? "AFTER_CLOSE" : "DUPLICATE", guestId: guest.guestId, parsed: null, state: guest.replyState as ReplyState };
  }
  if (p.messageId) {
    const [dup] = await d.select({ id: schema.replies.id }).from(schema.replies).where(eq(schema.replies.messageId, p.messageId));
    if (dup) return { outcome: "DUPLICATE", guestId: guest.guestId, parsed: null, state: guest.replyState as ReplyState };
  }

  const parsed = await parseReply(p.body);
  let outcome: ReplyOutcome = "APPLIED";
  let finalState = guest.replyState as ReplyState;
  await d.transaction(async (tx) => {
    const [g] = await tx
      .select()
      .from(schema.guests)
      .where(and(eq(schema.guests.eventId, p.eventId), eq(schema.guests.guestId, guest.guestId)))
      .for("update");
    const cur = g.replyState as ReplyState;
    const where = and(eq(schema.guests.eventId, p.eventId), eq(schema.guests.guestId, g.guestId));
    const base = { lastReplyAt: receivedAt, lastReplyText: extractNewestText(p.body).slice(0, 500) };
    const cancelPending = () =>
      tx
        .update(schema.emails)
        .set({ status: "CANCELLED" })
        .where(and(eq(schema.emails.eventId, p.eventId), eq(schema.emails.guestId, g.guestId), eq(schema.emails.status, "PENDING"), inArray(schema.emails.type, ["REMINDER", "CLARIFY", "INVITE"])));
    switch (parsed.intent) {
      case "OPT_OUT":
        await tx.update(schema.guests).set({ ...base, replyState: "OPT_OUT", plusOnes: 0, dietary: [], dietaryCounts: {}, decidedAt: null, notes: "OPTED_OUT" }).where(where);
        await cancelPending();
        finalState = "OPT_OUT";
        break;
      case "NO":
        await tx.update(schema.guests).set({ ...base, replyState: "NO", plusOnes: 0, dietary: [], dietaryCounts: {}, decidedAt: null, notes: null }).where(where);
        await cancelPending();
        finalState = "NO";
        break;
      case "YES":
        await tx
          .update(schema.guests)
          .set({ ...base, replyState: "YES", plusOnes: parsed.plusOnes, dietary: parsed.dietary, dietaryCounts: parsed.dietaryCounts, decidedAt: receivedAt, notes: null })
          .where(where);
        finalState = "YES";
        break;
      case "UNCLEAR":
        if (cur === "NONE") {
          await tx.update(schema.guests).set({ ...base, replyState: "UNCLEAR", clarificationSent: true, notes: "UNCLEAR" }).where(where);
          const m = clarifyMail({ eventId: p.eventId, eventName: ev.name, guestName: g.name });
          await enqueue(tx, {
            eventId: p.eventId, guestId: g.guestId, type: "CLARIFY", toEmail: g.email, subject: m.subject, text: m.text, html: m.html,
            replyTo: replyToFor(p.eventId, g.guestId), dedupeKey: `${p.eventId}:${g.guestId}:CLARIFY:1`,
          });
          finalState = "UNCLEAR";
        } else {
          // second unclear (or unclear after a decisive reply): never a second clarification; keep latest decisive state
          await tx.update(schema.guests).set({ ...base }).where(where);
          outcome = "IGNORED_UNCLEAR";
          finalState = cur;
        }
        break;
    }
    await tx
      .insert(schema.replies)
      .values({ eventId: p.eventId, guestId: g.guestId, fromEmail: addr, body: p.body.slice(0, 20000), receivedAt, messageId: p.messageId ?? null, parsed, outcome })
      .onConflictDoNothing({ target: schema.replies.messageId });
  });
  return { outcome, guestId: guest.guestId, parsed, state: finalState };
}

/* ------------------------------------------------------------------ */
/* Closing                                                             */
/* ------------------------------------------------------------------ */
export async function closeEvent(eventId: string, now: Date): Promise<boolean> {
  const d = db();
  const closedNow = await d.transaction(async (tx) => {
    const [ev] = await tx.select().from(schema.events).where(eq(schema.events.eventId, eventId)).for("update");
    if (!ev || ev.status === "CLOSED") return false;
    await tx.update(schema.events).set({ status: "CLOSED", closedAt: now }).where(eq(schema.events.eventId, eventId));
    const rows = await tx.select().from(schema.guests).where(eq(schema.guests.eventId, eventId)).orderBy(asc(schema.guests.ord));
    const closed = { ...ev, status: "CLOSED", closedAt: now };
    const fin = buildFinalInput(closed, rows);
    const byId = new Map(rows.map((g) => [g.guestId, g]));

    // 1) VIP escalations (before the final email)
    for (const line of fin.guests) {
      if (line.vip && line.status === "NO_REPLY") {
        const g = byId.get(line.guestId)!;
        const m = escalationMail({ eventId, guestId: g.guestId, guestName: g.name, guestEmail: g.email, remindersSent: g.remindersSent });
        await enqueue(tx, { eventId, guestId: g.guestId, type: "ESCALATION", toEmail: ev.hostEmail, subject: m.subject, text: m.text, html: m.html, dedupeKey: `${eventId}:${g.guestId}:ESCALATION:1` });
      }
    }
    // 2) guest mails: confirmed / waitlist only
    for (const line of fin.guests) {
      const g = byId.get(line.guestId)!;
      if (line.status === "ATTENDING") {
        const m = confirmedMail({ eventId, eventName: ev.name, guestName: g.name, seats: line.seats, dietary: g.dietary });
        await enqueue(tx, { eventId, guestId: g.guestId, type: "CONFIRMED", toEmail: g.email, subject: m.subject, text: m.text, html: m.html, replyTo: replyToFor(eventId, g.guestId), dedupeKey: `${eventId}:${g.guestId}:CONFIRMED:1` });
      } else if (line.status === "WAITLISTED") {
        const m = waitlistMail({ eventId, eventName: ev.name, guestName: g.name });
        await enqueue(tx, { eventId, guestId: g.guestId, type: "WAITLIST", toEmail: g.email, subject: m.subject, text: m.text, html: m.html, replyTo: replyToFor(eventId, g.guestId), dedupeKey: `${eventId}:${g.guestId}:WAITLIST:1` });
      }
      const note = line.reason && line.reason !== "NO" ? line.reason : g.notes;
      if (note !== g.notes) await tx.update(schema.guests).set({ notes: note }).where(and(eq(schema.guests.eventId, eventId), eq(schema.guests.guestId, g.guestId)));
    }
    // 3) final headcount, exactly once (dedupe key)
    const text = renderFinalEmailText(fin);
    await enqueue(tx, { eventId, type: "FINAL", toEmail: ev.hostEmail, subject: finalSubject(eventId), text, html: renderFinalHtml(text), dedupeKey: `${eventId}:FINAL:1` });
    // nothing else may go out to guests after close
    await tx
      .update(schema.emails)
      .set({ status: "CANCELLED" })
      .where(and(eq(schema.emails.eventId, eventId), eq(schema.emails.status, "PENDING"), inArray(schema.emails.type, ["REMINDER", "CLARIFY"])));
    return true;
  });
  return closedNow;
}

/** Demo/testing helper: pulls the close time to now, then uses the exact same close path. */
export async function forceClose(eventId: string): Promise<{ closed: boolean; alreadyClosed: boolean } | null> {
  const s = await loadEvent(eventId);
  if (!s) return null;
  const now = new Date();
  if (s.event.status === "CLOSED") return { closed: false, alreadyClosed: true };
  await db().update(schema.events).set({ closesAt: sql`LEAST(closes_at, ${now.toISOString()}::timestamptz)` }).where(eq(schema.events.eventId, eventId));
  const closed = await closeEvent(eventId, now);
  await processOutbox(30_000);
  return { closed, alreadyClosed: !closed };
}

/* ------------------------------------------------------------------ */
/* Tick (scheduler)                                                    */
/* ------------------------------------------------------------------ */
export interface TickResult { now: string; closed: string[]; reminders: number; outbox: { sent: number; logged: number; failed: number; retried: number } }

export async function tick(now: Date = new Date()): Promise<TickResult> {
  const d = db();
  const running = await d.select().from(schema.events).where(eq(schema.events.status, "RUNNING"));
  const closed: string[] = [];
  let reminders = 0;
  for (const ev of running) {
    try {
      if (now >= ev.closesAt) {
        if (await closeEvent(ev.eventId, now)) closed.push(ev.eventId);
        continue;
      }
      reminders += await sendDueReminders(ev.eventId, now);
    } catch (e) {
      console.error("tick error", ev.eventId, (e as Error).message);
    }
  }
  const outbox = await processOutbox(40_000);
  return { now: now.toISOString(), closed, reminders, outbox };
}

async function sendDueReminders(eventId: string, now: Date): Promise<number> {
  return db().transaction(async (tx) => {
    const locked = await tx.select().from(schema.events).where(eq(schema.events.eventId, eventId)).for("update", { skipLocked: true });
    const ev = locked[0];
    if (!ev || ev.status !== "RUNNING") return 0;
    const rows = await tx.select().from(schema.guests).where(and(eq(schema.guests.eventId, eventId), eq(schema.guests.replyState, "NONE")));
    let n = 0;
    for (const g of rows) {
      const seq = nextReminder(now, { t0: ev.t0, gapMin: ev.reminderGapMinutes, windowMin: ev.rsvpWindowMinutes, remindersSent: g.remindersSent, state: g.replyState as ReplyState });
      if (!seq) continue;
      const m = reminderMail({ eventId, eventName: ev.name, guestName: g.name, seq, closesAtLabel: fmtIst(ev.closesAt) });
      await enqueue(tx, { eventId, guestId: g.guestId, type: "REMINDER", toEmail: g.email, subject: m.subject, text: m.text, html: m.html, replyTo: replyToFor(eventId, g.guestId), dedupeKey: `${eventId}:${g.guestId}:REMINDER:${seq}` });
      await tx.update(schema.guests).set({ remindersSent: seq }).where(and(eq(schema.guests.eventId, eventId), eq(schema.guests.guestId, g.guestId)));
      n++;
    }
    return n;
  });
}

/* ------------------------------------------------------------------ */
/* Read models                                                         */
/* ------------------------------------------------------------------ */
export async function listEvents() {
  const d = db();
  const evs = await d.select().from(schema.events).orderBy(desc(schema.events.createdAt)).limit(100);
  const uploads = await d.select().from(schema.uploads).where(eq(schema.uploads.status, "REJECTED")).orderBy(desc(schema.uploads.createdAt)).limit(3);
  const all = evs.length ? await d.select().from(schema.guests).where(inArray(schema.guests.eventId, evs.map((e) => e.eventId))).orderBy(asc(schema.guests.ord)) : [];
  const byEvent = new Map<string, GuestRow[]>();
  for (const g of all) (byEvent.get(g.eventId) ?? byEvent.set(g.eventId, []).get(g.eventId)!).push(g);
  const out = evs.map((e) => {
    const rows = byEvent.get(e.eventId) ?? [];
    const { summary } = computeState(e, rows);
    return {
      event_id: e.eventId, name: e.name, status: e.status, guests: rows.length, venue_capacity: e.venueCapacity,
      headcount: summary.totalHeadcount, t0: e.t0.toISOString(), closes_at: e.closesAt.toISOString(), closed_at: e.closedAt?.toISOString() ?? null,
    };
  });
  const rej = await d.select().from(schema.emails).where(eq(schema.emails.type, "REJECTION")).orderBy(desc(schema.emails.id)).limit(20);
  return {
    events: out,
    rejection_emails: rej.map((e) => ({ event_id: e.eventId, to: e.toEmail, subject: e.subject, status: e.status, body: e.text, created_at: e.createdAt.toISOString() })),
    rejected_uploads: uploads.map((u) => ({ id: u.id, event_id: u.eventId, filename: u.filename, created_at: u.createdAt.toISOString(), errors: u.errors })) };
}

export async function getEventDetail(eventId: string) {
  const d = db();
  const s = await loadEvent(eventId);
  if (!s) return null;
  const { event, rows } = s;
  const { summary, dietary } = computeState(event, rows);
  const res = new Map(summary.results.map((r) => [r.guestId, r]));
  const closed = event.status === "CLOSED";
  const guests = rows.map((g: GuestRow) => {
    const r = res.get(g.guestId)!;
    return {
      guest_id: g.guestId, name: g.name, email: g.email, vip: g.vip,
      status: r.status, seats: r.seats, reply_state: g.replyState, plus_ones: g.plusOnes, dietary: g.dietary,
      dietary_counts: g.dietaryCounts, reminders_sent: g.remindersSent, clarification_sent: g.clarificationSent,
      last_reply_at: g.lastReplyAt?.toISOString() ?? null, last_reply_text: g.lastReplyText,
      reason: r.reason, notes: g.notes,
      awaiting_clarification: !closed && g.replyState === "UNCLEAR",
    };
  });
  const emails = await d.select().from(schema.emails).where(eq(schema.emails.eventId, eventId)).orderBy(asc(schema.emails.id));
  const replies = await d.select().from(schema.replies).where(eq(schema.replies.eventId, eventId)).orderBy(asc(schema.replies.id));
  const timeline = [
    { at: event.t0.toISOString(), kind: "UPLOAD", text: `Guest list accepted (${rows.length} guests); invites queued` },
    ...emails.filter((e) => e.type !== "INVITE").map((e) => ({ at: (e.sentAt ?? e.createdAt).toISOString(), kind: e.type, text: `${e.type} -> ${e.toEmail} (${e.status})` })),
    ...replies.map((r) => ({ at: r.receivedAt.toISOString(), kind: "REPLY", text: `${r.guestId ?? r.fromEmail}: ${r.outcome}${r.parsed ? ` (${(r.parsed as ParsedReply).intent})` : ""}` })),
    ...(event.closedAt ? [{ at: event.closedAt.toISOString(), kind: "CLOSED", text: "RSVP window closed; headcount frozen" }] : []),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const fin = buildFinalInput(event, rows);
  const finalEmail = { subject: finalSubject(eventId), body: renderFinalText(fin), notes: buildNotes(fin) };
  const escalations = guests.filter((g) => g.vip && g.status === "NO_REPLY").map((g) => ({
    guest_id: g.guest_id, name: g.name, email: g.email, reminders_sent: g.reminders_sent, escalated: closed,
    escalation_email: emails.find((e) => e.type === "ESCALATION" && e.guestId === g.guest_id)?.status ?? null,
  }));
  const finalRow = emails.find((e) => e.type === "FINAL");
  return {
    event: {
      event_id: event.eventId, name: event.name, status: event.status, venue_capacity: event.venueCapacity, host_email: event.hostEmail,
      reminder_gap_minutes: event.reminderGapMinutes, rsvp_window_minutes: event.rsvpWindowMinutes,
      t0: event.t0.toISOString(), closes_at: event.closesAt.toISOString(), closed_at: event.closedAt?.toISOString() ?? null, warnings: event.warnings,
    },
    provisional: !closed,
    server_time: new Date().toISOString(),
    totals: {
      headcount: summary.totalHeadcount, seats_left: summary.seatsLeft, venue_capacity: event.venueCapacity,
      attending_parties: summary.attendingParties, declined: summary.declined, waitlisted: summary.waitlisted, no_reply: summary.noReply,
      awaiting_clarification: closed ? 0 : rows.filter((g) => g.replyState === "UNCLEAR").length, guests: rows.length,
    },
    dietary,
    guests,
    escalations,
    timeline,
    emails: emails.map((e) => ({ id: e.id, type: e.type, to: e.toEmail, subject: e.subject, status: e.status, attempts: e.attempts, error: e.error, guest_id: e.guestId, created_at: e.createdAt.toISOString(), sent_at: e.sentAt?.toISOString() ?? null })),
    final_email: { ...finalEmail, email_body: renderFinalEmailText(fin) },
    final_email_status: finalRow ? finalRow.status : closed ? "PENDING" : "NOT_YET",
  };
}

/* ------------------------------------------------------------------ */
/* Needs attention                                                     */
/* ------------------------------------------------------------------ */
export async function getAttention() {
  const d = db();
  const rejected = await d.select().from(schema.uploads).where(eq(schema.uploads.status, "REJECTED")).orderBy(desc(schema.uploads.createdAt)).limit(50);
  const failed = await getPool().query<{ event_id: string; n: number; err: string | null; at: Date }>(
    `select event_id, count(*)::int n, max(error) err, max(created_at) at from emails where status='FAILED' group by event_id order by max(created_at) desc limit 50`,
  );
  const running = await d.select().from(schema.events).where(eq(schema.events.status, "RUNNING"));
  const live: { event_id: string; name: string; closes_at: string; silent_vips: { guest_id: string; name: string }[]; awaiting_clarification: number }[] = [];
  for (const ev of running) {
    const rows = await d.select().from(schema.guests).where(eq(schema.guests.eventId, ev.eventId)).orderBy(asc(schema.guests.ord));
    const silent = rows.filter((g) => g.vip && g.replyState === "NONE").map((g) => ({ guest_id: g.guestId, name: g.name }));
    const unclear = rows.filter((g) => g.replyState === "UNCLEAR").length;
    if (silent.length || unclear) live.push({ event_id: ev.eventId, name: ev.name, closes_at: ev.closesAt.toISOString(), silent_vips: silent, awaiting_clarification: unclear });
  }
  return {
    rejected_uploads: rejected.map((u) => ({ id: u.id, event_id: u.eventId, filename: u.filename, created_at: u.createdAt.toISOString(), errors: u.errors })),
    failed_emails: failed.rows.map((r) => ({ event_id: r.event_id, count: r.n, sample_error: r.err, last_at: new Date(r.at).toISOString() })),
    running_events: live,
  };
}
