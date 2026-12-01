import { asc, eq } from "drizzle-orm";
import { allocate, dietaryTotals, type AllocGuest, type AllocSummary } from "@/lib/allocate";
import type { FinalGuestLine, FinalInput } from "@/lib/final-email";
import type { ReplyState } from "@/lib/types";
import { db, schema } from "@/db/client";

export type EventRow = typeof schema.events.$inferSelect;
export type GuestRow = typeof schema.guests.$inferSelect;

export const toAllocGuests = (rows: GuestRow[]): AllocGuest[] =>
  rows.map((g) => ({
    guestId: g.guestId,
    vip: g.vip,
    order: g.ord,
    state: g.replyState as ReplyState,
    plusOnes: g.plusOnes,
    decidedAt: g.decidedAt ? g.decidedAt.getTime() : null,
    dietaryCounts: g.dietaryCounts,
  }));

/** The ONE place numbers are computed - used by dashboard, API and final email. */
export function computeState(event: Pick<EventRow, "venueCapacity">, rows: GuestRow[]) {
  const ag = toAllocGuests(rows);
  const summary: AllocSummary = allocate(event.venueCapacity, ag);
  const dietary = dietaryTotals(ag, summary.results);
  return { summary, dietary };
}

export function buildFinalInput(event: EventRow, rows: GuestRow[]): FinalInput {
  const { summary, dietary } = computeState(event, rows);
  const res = new Map(summary.results.map((r) => [r.guestId, r]));
  const guests: FinalGuestLine[] = rows.map((g) => {
    const r = res.get(g.guestId)!;
    return {
      guestId: g.guestId,
      name: g.name,
      email: g.email,
      vip: g.vip,
      status: r.status,
      seats: r.seats,
      reason: r.reason,
      remindersSent: g.remindersSent,
      dietaryCounts: g.dietaryCounts,
    };
  });
  return {
    eventId: event.eventId,
    eventName: event.name,
    capacity: event.venueCapacity,
    guests,
    totalHeadcount: summary.totalHeadcount,
    seatsLeft: summary.seatsLeft,
    dietary,
    closedAt: event.closedAt ?? event.closesAt,
  };
}

export async function loadEvent(eventId: string) {
  const d = db();
  const [event] = await d.select().from(schema.events).where(eq(schema.events.eventId, eventId));
  if (!event) return null;
  const rows = await d.select().from(schema.guests).where(eq(schema.guests.eventId, eventId)).orderBy(asc(schema.guests.ord));
  return { event, rows };
}

export async function loadFinalInput(eventId: string): Promise<FinalInput | null> {
  const s = await loadEvent(eventId);
  return s ? buildFinalInput(s.event, s.rows) : null;
}

export const fmtIst = (d: Date) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(d) + " IST";
