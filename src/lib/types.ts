export type Intent = "YES" | "NO" | "UNCLEAR" | "OPT_OUT";
export type ReplyState = "NONE" | Intent;
export type FinalStatus = "ATTENDING" | "DECLINED" | "WAITLISTED" | "NO_REPLY";
export type EventStatus = "RUNNING" | "CLOSED";

export interface ValidationIssue {
  severity: "error" | "warning";
  sheet: string | null;
  row: number | null;
  column: string | null;
  message: string;
  fix: string;
}

export interface GuestInput {
  guestId: string;
  name: string;
  email: string;
  vip: boolean;
}

export interface EventInput {
  eventId: string;
  eventName: string;
  venueCapacity: number;
  hostEmail: string;
  reminderGapMinutes: number;
  rsvpWindowMinutes: number;
}

export interface ParsedReply {
  intent: Intent;
  plusOnes: number;
  dietary: string[];
  /** people (incl. plus-ones) per dietary label for this party */
  dietaryCounts: Record<string, number>;
  confidence: number;
  source: "llm" | "regex";
}

export const CONFIDENCE_THRESHOLD = 0.6;
