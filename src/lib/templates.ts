import type { ValidationIssue } from "./types";

export interface Mail { subject: string; text: string; html: string }

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const wrap = (text: string): string =>
  `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1f2a24">${text
    .split("\n")
    .map((l) => (l === "" ? "<br>" : `<div>${esc(l)}</div>`))
    .join("\n")}</body></html>`;
const mk = (subject: string, text: string): Mail => ({ subject, text, html: wrap(text) });

export const base = (eventId: string) => `[${eventId}]`;

export function inviteMail(p: { eventId: string; eventName: string; guestName: string; windowMinutes: number; closesAtLabel: string }): Mail {
  return mk(
    `${base(p.eventId)} You're invited: ${p.eventName} - please RSVP`,
    [
      `Hi ${p.guestName},`,
      "",
      `You are invited to ${p.eventName}. Just reply to this email and tell us:`,
      "1. Are you coming? (yes / no)",
      "2. Are you bringing anyone? If so, how many?",
      "3. Any dietary requirements (for you and anyone you bring)?",
      "",
      `Please reply by ${p.closesAtLabel}. Seats are limited and are allocated at that time.`,
      "",
      "Basil & Brass Events",
    ].join("\n"),
  );
}

export function reminderMail(p: { eventId: string; eventName: string; guestName: string; seq: 1 | 2; closesAtLabel: string }): Mail {
  return mk(
    `${base(p.eventId)} Reminder ${p.seq}: ${p.eventName} - please RSVP`,
    [
      `Hi ${p.guestName},`,
      "",
      `We have not heard from you yet about ${p.eventName}. Please reply to this email:`,
      "- Are you coming? (yes / no)",
      "- Bringing anyone? How many?",
      "- Any dietary requirements?",
      "",
      `The RSVP window closes at ${p.closesAtLabel}.`,
      "",
      "Basil & Brass Events",
    ].join("\n"),
  );
}

export function clarifyMail(p: { eventId: string; eventName: string; guestName: string }): Mail {
  return mk(
    `${base(p.eventId)} Quick question: are you coming to ${p.eventName}?`,
    [
      `Hi ${p.guestName},`,
      "",
      "Thanks for your reply - we could not quite tell whether you can make it.",
      "Could you reply with a simple YES or NO, how many people you are bringing (if any), and any dietary requirements?",
      "",
      "If we do not get a clear answer before the RSVP window closes, we will have to note you as not attending.",
      "",
      "Basil & Brass Events",
    ].join("\n"),
  );
}

export function confirmedMail(p: { eventId: string; eventName: string; guestName: string; seats: number; dietary: string[] }): Mail {
  return mk(
    `${base(p.eventId)} You're confirmed`,
    [
      `Hi ${p.guestName},`,
      "",
      `Your seats at ${p.eventName} are confirmed.`,
      `Party size: ${p.seats} (including you)`,
      `Dietary noted: ${p.dietary.length ? p.dietary.join(", ") : "none"}`,
      "",
      "We look forward to seeing you!",
      "",
      "Basil & Brass Events",
    ].join("\n"),
  );
}

export function waitlistMail(p: { eventId: string; eventName: string; guestName: string }): Mail {
  return mk(
    `${base(p.eventId)} You are on the waitlist`,
    [
      `Hi ${p.guestName},`,
      "",
      `Thank you for your RSVP to ${p.eventName}. The venue is full, so you are on the WAITLIST.`,
      "You are NOT confirmed and should not plan to attend.",
      "We will contact you only if a seat opens up.",
      "",
      "Basil & Brass Events",
    ].join("\n"),
  );
}

export function escalationMail(p: { eventId: string; guestId: string; guestName: string; guestEmail: string; remindersSent: number }): Mail {
  return mk(
    `${base(p.eventId)} ESCALATION [${p.guestId}]`,
    [
      "A VIP guest did not reply before the RSVP window closed.",
      "",
      `Guest: ${p.guestName} (${p.guestId})`,
      `Email: ${p.guestEmail}`,
      `Reminders sent: ${p.remindersSent}`,
      "",
      "They are NOT counted in the headcount (NO_REPLY). It is your call whether to contact them personally or hold a seat.",
    ].join("\n"),
  );
}

export function rejectionMail(p: { eventId: string | null; issues: ValidationIssue[] }): Mail {
  const id = p.eventId ?? "UNKNOWN";
  const errs = p.issues.filter((i) => i.severity === "error");
  const lines = [
    "Your guest list could not be accepted, so nothing has been sent to any guest.",
    "",
    `Problems found (${errs.length}):`,
  ];
  errs.forEach((e, n) => {
    const where = [e.sheet ? `sheet ${e.sheet}` : null, e.row ? `row ${e.row}` : null, e.column ? `column ${e.column}` : null].filter(Boolean).join(", ");
    lines.push(`${n + 1}. ${where ? `[${where}] ` : ""}${e.message}`);
    lines.push(`   How to fix: ${e.fix}`);
  });
  lines.push("", "Please fix all of the above and re-upload the workbook.");
  return mk(`[${id}] Action needed: fix your guest list`, lines.join("\n"));
}
