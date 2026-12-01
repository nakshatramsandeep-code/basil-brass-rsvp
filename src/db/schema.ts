import { boolean, index, integer, jsonb, pgTable, primaryKey, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export const events = pgTable("events", {
  eventId: text("event_id").primaryKey(),
  name: text("name").notNull(),
  venueCapacity: integer("venue_capacity").notNull(),
  hostEmail: text("host_email").notNull(),
  reminderGapMinutes: integer("reminder_gap_minutes").notNull(),
  rsvpWindowMinutes: integer("rsvp_window_minutes").notNull(),
  t0: timestamp("t0", { withTimezone: true }).notNull(),
  closesAt: timestamp("closes_at", { withTimezone: true }).notNull(),
  status: text("status").notNull().default("RUNNING"), // RUNNING | CLOSED
  closedAt: timestamp("closed_at", { withTimezone: true }),
  warnings: jsonb("warnings").$type<unknown[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const guests = pgTable(
  "guests",
  {
    eventId: text("event_id").notNull().references(() => events.eventId),
    guestId: text("guest_id").notNull(),
    ord: integer("ord").notNull(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    vip: boolean("vip").notNull().default(false),
    replyState: text("reply_state").notNull().default("NONE"), // NONE|YES|NO|UNCLEAR|OPT_OUT
    plusOnes: integer("plus_ones").notNull().default(0),
    dietary: jsonb("dietary").$type<string[]>().notNull().default([]),
    dietaryCounts: jsonb("dietary_counts").$type<Record<string, number>>().notNull().default({}),
    remindersSent: integer("reminders_sent").notNull().default(0),
    clarificationSent: boolean("clarification_sent").notNull().default(false),
    decidedAt: timestamp("decided_at", { withTimezone: true }), // latest decisive YES reply time
    lastReplyAt: timestamp("last_reply_at", { withTimezone: true }),
    lastReplyText: text("last_reply_text"),
    notes: text("notes"),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.guestId] }), index("guests_email_idx").on(t.eventId, t.email)],
);

export const replies = pgTable(
  "replies",
  {
    id: serial("id").primaryKey(),
    eventId: text("event_id").notNull(),
    guestId: text("guest_id"),
    fromEmail: text("from_email").notNull(),
    body: text("body").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
    messageId: text("message_id"),
    parsed: jsonb("parsed"),
    outcome: text("outcome").notNull(), // APPLIED | AFTER_CLOSE | UNMATCHED | IGNORED_UNCLEAR | DUPLICATE
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("replies_message_id_uq").on(t.messageId), index("replies_event_idx").on(t.eventId)],
);

export const emails = pgTable(
  "emails",
  {
    id: serial("id").primaryKey(),
    eventId: text("event_id").notNull(),
    guestId: text("guest_id"),
    type: text("type").notNull(), // INVITE|REMINDER|CLARIFY|CONFIRMED|WAITLIST|ESCALATION|FINAL|REJECTION
    toEmail: text("to_email").notNull(),
    subject: text("subject").notNull(),
    text: text("text").notNull(),
    html: text("html"),
    replyTo: text("reply_to"),
    dedupeKey: text("dedupe_key").notNull(),
    status: text("status").notNull().default("PENDING"), // PENDING|SENDING|SENT|LOGGED|FAILED
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
    providerId: text("provider_id"),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("emails_dedupe_uq").on(t.dedupeKey), index("emails_status_idx").on(t.status, t.nextAttemptAt)],
);

export const uploads = pgTable("uploads", {
  id: serial("id").primaryKey(),
  eventId: text("event_id"),
  filename: text("filename"),
  status: text("status").notNull(), // REJECTED | ACCEPTED
  errors: jsonb("errors").$type<unknown[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const inboundLog = pgTable("inbound_log", {
  id: serial("id").primaryKey(),
  messageId: text("message_id"),
  note: text("note").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
