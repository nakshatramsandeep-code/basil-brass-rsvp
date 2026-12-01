import type { EventInput, GuestInput, ValidationIssue } from "./types";
import { EVENT_COLUMNS, GUEST_COLUMNS, MAX_GUESTS, type RawWorkbook } from "./workbook";

const EMAIL_RE = /^[^\s@,;<>()]+@[^\s@,;<>()]+\.[^\s@,;<>()]{2,}$/;
export const isValidEmail = (s: string) => EMAIL_RE.test(s.trim()) && s.length <= 254;

export function parseVip(v: string): boolean | null {
  const s = v.trim().toLowerCase();
  if (["yes", "y", "true", "1"].includes(s)) return true;
  if (["no", "n", "false", "0"].includes(s)) return false;
  return null;
}

function parsePositiveInt(v: string): number | null {
  const s = v.trim();
  if (!/^\d+(\.0+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export interface ValidationResult {
  ok: boolean;
  issues: ValidationIssue[];
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  /** best-effort readable id even when invalid (for the rejection email) */
  eventId: string | null;
  /** only set when syntactically valid */
  hostEmail: string | null;
  event?: EventInput;
  guests?: GuestInput[];
}

/** Validate a parsed workbook and collect EVERY problem. Pure. */
export function validateWorkbook(raw: RawWorkbook): ValidationResult {
  const issues: ValidationIssue[] = [];
  const err = (sheet: string | null, row: number | null, column: string | null, message: string, fix: string) =>
    issues.push({ severity: "error", sheet, row, column, message, fix });

  if (!raw.guests.found) err("Guests", null, null, 'The workbook has no sheet named "Guests".', 'Add a sheet called "Guests" (see the template) with columns guest_id, name, email, vip.');
  if (!raw.event.found) err("Event", null, null, 'The workbook has no sheet named "Event".', 'Add a sheet called "Event" (see the template) with one data row of event details.');

  const missingCols = (sheet: "Guests" | "Event", headers: string[], need: readonly string[]) => {
    const missing = need.filter((c) => !headers.includes(c));
    for (const c of missing)
      err(sheet, 1, c, `Required column "${c}" is missing or renamed on the ${sheet} sheet.`, `Add a header cell named exactly "${c}" in row 1 of the ${sheet} sheet (case does not matter).`);
    return missing;
  };
  const gMissing: string[] = raw.guests.found ? missingCols("Guests", raw.guests.headers, GUEST_COLUMNS) : [...GUEST_COLUMNS];
  const eMissing: string[] = raw.event.found ? missingCols("Event", raw.event.headers, EVENT_COLUMNS) : [...EVENT_COLUMNS];

  // ---- Event sheet
  let event: EventInput | undefined;
  let eventId: string | null = null;
  let hostEmail: string | null = null;
  if (raw.event.found) {
    const rows = raw.event.rows;
    if (rows.length === 0 && eMissing.length === 0) err("Event", 2, null, "The Event sheet has no data row.", "Add exactly one data row under the header with the event details.");
    if (rows.length > 1)
      err("Event", rows[1].row, null, `The Event sheet has ${rows.length} data rows; exactly one is allowed.`, "Keep a single event per workbook; delete the extra rows (one workbook = one event).");
    const r = rows[0];
    if (r) {
      const get = (k: string) => (r.cells[k] ?? "").trim();
      if (!eMissing.includes("event_id")) {
        eventId = get("event_id") || null;
        if (!eventId) err("Event", r.row, "event_id", "event_id is blank.", "Enter a unique event id such as EV-01.");
        else if (eventId.length > 64) err("Event", r.row, "event_id", "event_id is longer than 64 characters.", "Use a short id such as EV-01.");
      }
      if (!eMissing.includes("event_name") && !get("event_name")) err("Event", r.row, "event_name", "event_name is blank.", "Enter the event name, e.g. Annual Client Dinner.");
      let cap: number | null = null, gap: number | null = null, win: number | null = null;
      if (!eMissing.includes("venue_capacity")) {
        cap = parsePositiveInt(get("venue_capacity"));
        if (cap === null) err("Event", r.row, "venue_capacity", `venue_capacity "${get("venue_capacity")}" is not a positive whole number.`, "Enter the number of seats as a whole number greater than 0, e.g. 60.");
      }
      if (!eMissing.includes("reminder_gap_minutes")) {
        gap = parsePositiveInt(get("reminder_gap_minutes"));
        if (gap === null) err("Event", r.row, "reminder_gap_minutes", `reminder_gap_minutes "${get("reminder_gap_minutes")}" is not a positive whole number.`, "Enter minutes between reminders as a whole number greater than 0, e.g. 15.");
      }
      if (!eMissing.includes("rsvp_window_minutes")) {
        win = parsePositiveInt(get("rsvp_window_minutes"));
        if (win === null) err("Event", r.row, "rsvp_window_minutes", `rsvp_window_minutes "${get("rsvp_window_minutes")}" is not a positive whole number.`, "Enter the RSVP window in minutes as a whole number greater than 0, e.g. 45.");
      }
      if (!eMissing.includes("host_email")) {
        const h = get("host_email");
        if (!h) err("Event", r.row, "host_email", "host_email is blank.", "Enter the host's email address, e.g. host@example.com.");
        else if (!isValidEmail(h)) err("Event", r.row, "host_email", `host_email "${h}" is not a valid email address.`, "Enter a valid address like host@example.com. (No email can be sent to the host until this is fixed - see the dashboard.)");
        else hostEmail = h.toLowerCase();
      }
      if (gap !== null && win !== null && gap >= win) {
        issues.push({ severity: "warning", sheet: "Event", row: r.row, column: "reminder_gap_minutes", message: `reminder_gap_minutes (${gap}) is not smaller than rsvp_window_minutes (${win}), so no reminders will fire.`, fix: "Use a reminder gap smaller than the RSVP window if you want reminders sent." });
      }
      if (eventId && eventId.length <= 64 && get("event_name") && cap !== null && gap !== null && win !== null && hostEmail) {
        event = { eventId, eventName: get("event_name"), venueCapacity: cap, hostEmail, reminderGapMinutes: gap, rsvpWindowMinutes: win };
      }
    }
  }

  // ---- Guests sheet
  const guests: GuestInput[] = [];
  let guestsOk = raw.guests.found;
  if (raw.guests.found) {
    const rows = raw.guests.rows;
    if (rows.length === 0 && gMissing.length === 0) err("Guests", 2, null, "The Guests sheet has no guests.", "Add at least one guest row under the header.");
    if (rows.length > MAX_GUESTS) err("Guests", null, null, `The Guests sheet has ${rows.length} guests; the limit is ${MAX_GUESTS}.`, "Split the list into several events.");
    const ids = new Map<string, number>();
    const emails = new Map<string, number>();
    for (const r of rows) {
      const g = (k: string) => (r.cells[k] ?? "").trim();
      let rowOk = true;
      const bad = (col: string, m: string, f: string) => { err("Guests", r.row, col, m, f); rowOk = false; };
      const id = g("guest_id");
      if (!gMissing.includes("guest_id")) {
        if (!id) bad("guest_id", "guest_id is blank.", "Give every guest a unique id such as G001.");
        else if (ids.has(id.toLowerCase())) bad("guest_id", `guest_id "${id}" is a duplicate (first used on row ${ids.get(id.toLowerCase())}).`, "Make every guest_id unique.");
        else ids.set(id.toLowerCase(), r.row);
      }
      const name = g("name");
      if (!gMissing.includes("name") && !name) bad("name", "name is blank.", "Enter the guest's name.");
      const email = g("email");
      if (!gMissing.includes("email")) {
        if (!email) bad("email", "email is blank.", "Enter the guest's email address.");
        else if (!isValidEmail(email)) bad("email", `email "${email}" is not a valid email address.`, "Correct the address, e.g. name@example.com.");
        else if (emails.has(email.toLowerCase())) bad("email", `email "${email}" is a duplicate (first used on row ${emails.get(email.toLowerCase())}).`, "Each guest needs a unique email address; remove or fix the duplicate.");
        else emails.set(email.toLowerCase(), r.row);
      }
      let vip: boolean | null = false;
      if (!gMissing.includes("vip")) {
        vip = parseVip(g("vip"));
        if (vip === null) bad("vip", `vip value "${g("vip")}" is not recognised.`, "Use Yes or No (also accepted: y, n, true, false, 1, 0).");
      }
      if (rowOk && gMissing.length === 0) guests.push({ guestId: id, name, email: email.toLowerCase(), vip: vip === true });
      else guestsOk = false;
    }
  }

  const errors = issues.filter((i) => i.severity === "error");
  const warnings = issues.filter((i) => i.severity === "warning");
  const ok = errors.length === 0 && !!event && guestsOk && guests.length > 0;
  return { ok, issues, errors, warnings, eventId, hostEmail, event: ok ? event : undefined, guests: ok ? guests : undefined };
}
