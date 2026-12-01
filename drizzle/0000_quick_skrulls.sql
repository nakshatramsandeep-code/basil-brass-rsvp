CREATE TABLE "emails" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"guest_id" text,
	"type" text NOT NULL,
	"to_email" text NOT NULL,
	"subject" text NOT NULL,
	"text" text NOT NULL,
	"html" text,
	"reply_to" text,
	"dedupe_key" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"error" text,
	"provider_id" text,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "events" (
	"event_id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"venue_capacity" integer NOT NULL,
	"host_email" text NOT NULL,
	"reminder_gap_minutes" integer NOT NULL,
	"rsvp_window_minutes" integer NOT NULL,
	"t0" timestamp with time zone NOT NULL,
	"closes_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'RUNNING' NOT NULL,
	"closed_at" timestamp with time zone,
	"warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guests" (
	"event_id" text NOT NULL,
	"guest_id" text NOT NULL,
	"ord" integer NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"vip" boolean DEFAULT false NOT NULL,
	"reply_state" text DEFAULT 'NONE' NOT NULL,
	"plus_ones" integer DEFAULT 0 NOT NULL,
	"dietary" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"dietary_counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"reminders_sent" integer DEFAULT 0 NOT NULL,
	"clarification_sent" boolean DEFAULT false NOT NULL,
	"decided_at" timestamp with time zone,
	"last_reply_at" timestamp with time zone,
	"last_reply_text" text,
	"notes" text,
	CONSTRAINT "guests_event_id_guest_id_pk" PRIMARY KEY("event_id","guest_id")
);
--> statement-breakpoint
CREATE TABLE "inbound_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"message_id" text,
	"note" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "replies" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"guest_id" text,
	"from_email" text NOT NULL,
	"body" text NOT NULL,
	"received_at" timestamp with time zone NOT NULL,
	"message_id" text,
	"parsed" jsonb,
	"outcome" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "uploads" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" text,
	"filename" text,
	"status" text NOT NULL,
	"errors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "guests" ADD CONSTRAINT "guests_event_id_events_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("event_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "emails_dedupe_uq" ON "emails" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "emails_status_idx" ON "emails" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "guests_email_idx" ON "guests" USING btree ("event_id","email");--> statement-breakpoint
CREATE UNIQUE INDEX "replies_message_id_uq" ON "replies" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "replies_event_idx" ON "replies" USING btree ("event_id");