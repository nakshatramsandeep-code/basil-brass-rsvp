import ExcelJS from "exceljs";
import { sortedDietary } from "./allocate";
import type { FinalStatus } from "./types";

export interface FinalGuestLine {
  guestId: string;
  name: string;
  email: string;
  vip: boolean;
  status: FinalStatus;
  seats: number;
  reason: string | null;
  remindersSent: number;
  /** per-label people counts (already clamped) – only used for attending guests */
  dietaryCounts: Record<string, number>;
}

export interface FinalInput {
  eventId: string;
  eventName: string;
  capacity: number;
  guests: FinalGuestLine[]; // uploaded order
  totalHeadcount: number;
  seatsLeft: number;
  dietary: Record<string, number>;
  closedAt: Date;
}

export const finalSubject = (eventId: string) => `[${eventId}] Final headcount`;

export function buildNotes(i: FinalInput): string[] {
  const notes: string[] = [];
  for (const g of i.guests) {
    if (g.vip && g.status === "NO_REPLY")
      notes.push(`VIP ${g.guestId} (${g.name}) did not reply after ${g.remindersSent} reminder(s) - not counted. An escalation email was sent; the decision is yours.`);
  }
  for (const g of i.guests) {
    if (g.vip && g.status === "DECLINED" && g.reason === "UNCLEAR")
      notes.push(`VIP ${g.guestId} (${g.name}) replied but the reply stayed unclear - reported as DECLINED. You may want to follow up personally.`);
  }
  for (const g of i.guests) {
    if (g.vip && g.status === "WAITLISTED") notes.push(`VIP ${g.guestId} (${g.name}) is WAITLISTED because their party did not fit in the remaining seats.`);
  }
  const wl = i.guests.filter((g) => g.status === "WAITLISTED").length;
  notes.push(`Waitlisted parties: ${wl}`);
  notes.push(`Venue capacity: ${i.capacity}; seats left: ${i.seatsLeft}`);
  return notes;
}

/** The exact plain-text body. Guest lines first (parseable), Notes last. */
export function renderFinalText(i: FinalInput): string {
  const lines: string[] = [];
  for (const g of i.guests) lines.push(`${g.guestId} | ${g.status} | ${g.status === "ATTENDING" ? g.seats : 0}`);
  lines.push("");
  lines.push(`Total headcount: ${i.totalHeadcount}`);
  lines.push("Dietary requirements:");
  const d = sortedDietary(i.dietary);
  if (d.length === 0) lines.push("none");
  else for (const [k, n] of d) lines.push(`${k}: ${n}`);
  lines.push("");
  lines.push("Notes");
  for (const n of buildNotes(i)) lines.push(`- ${n}`);
  return lines.join("\n");
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** HTML carrying identical content (same lines, one per row). */
export function renderFinalHtml(text: string): string {
  const body = text
    .split("\n")
    .map((l) => (l === "" ? "<br>" : `<div>${esc(l)}</div>`))
    .join("\n");
  return `<!doctype html><html><body><div style="font-family:Menlo,Consolas,monospace;font-size:14px;line-height:1.5">\n${body}\n</div></body></html>`;
}

export function dietaryLabelFor(counts: Record<string, number>, seats: number): string {
  return Object.entries(counts)
    .map(([k, n]) => [k, Math.min(n, seats)] as const)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${k} (${n})`)
    .join(", ");
}

/** caterer_<EVENT_ID>.xlsx: sheets "Summary" and "Guests" (attending only) */
export async function buildCatererWorkbook(i: FinalInput): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Basil & Brass Events";
  const s = wb.addWorksheet("Summary");
  s.columns = [{ header: "Field", key: "k", width: 28 }, { header: "Value", key: "v", width: 36 }];
  s.getRow(1).font = { bold: true };
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(i.closedAt);
  s.addRow({ k: "Event", v: i.eventName });
  s.addRow({ k: "Event ID", v: i.eventId });
  s.addRow({ k: "Date", v: date });
  s.addRow({ k: "Total headcount", v: i.totalHeadcount });
  s.addRow({ k: "", v: "" });
  s.addRow({ k: "Dietary requirement", v: "People" }).font = { bold: true };
  const d = sortedDietary(i.dietary);
  if (d.length === 0) s.addRow({ k: "none", v: 0 });
  else for (const [k, n] of d) s.addRow({ k, v: n });
  const g = wb.addWorksheet("Guests");
  g.columns = [
    { header: "Guest ID", key: "id", width: 12 },
    { header: "Name", key: "name", width: 28 },
    { header: "Party size", key: "size", width: 12 },
    { header: "Dietary", key: "diet", width: 44 },
  ];
  g.getRow(1).font = { bold: true };
  for (const x of i.guests.filter((x) => x.status === "ATTENDING"))
    g.addRow({ id: x.guestId, name: x.name, size: x.seats, diet: dietaryLabelFor(x.dietaryCounts, x.seats) });
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf as ArrayBuffer);
}

/**
 * Body actually emailed to the host. By default it carries the summary only; the guest-by-guest list
 * (with names) goes in the attendance_<EVENT_ID>.xlsx attachment. Set FINAL_EMAIL_GUEST_LINES=true to put the
 * exact "G001 | ATTENDING | 2" lines back in the body.
 */
export function renderFinalEmailText(i: FinalInput, withGuestLines: boolean = process.env.FINAL_EMAIL_GUEST_LINES === "true"): string {
  if (withGuestLines) return renderFinalText(i);
  const n = (s: FinalStatus) => i.guests.filter((g) => g.status === s).length;
  const lines: string[] = [
    `Final headcount report - ${i.eventName} (${i.eventId})`,
    "",
    `Total headcount: ${i.totalHeadcount}`,
    `Attending parties: ${n("ATTENDING")} | Declined: ${n("DECLINED")} | Waitlisted: ${n("WAITLISTED")} | No reply: ${n("NO_REPLY")}`,
    "Dietary requirements:",
  ];
  const d = sortedDietary(i.dietary);
  if (d.length === 0) lines.push("none");
  else for (const [k, c] of d) lines.push(`${k}: ${c}`);
  lines.push("", "Notes");
  for (const x of buildNotes(i)) lines.push(`- ${x}`);
  lines.push("", `Guest-by-guest list with names and status: attached as attendance_${i.eventId}.xlsx`);
  lines.push(`Caterer file (attending guests only): attached as caterer_${i.eventId}.xlsx - please forward it to your caterer.`);
  return lines.join("\n");
}

/** attendance_<EVENT_ID>.xlsx - every guest, in uploaded order, with name and final status (host-facing). */
export async function buildAttendanceWorkbook(i: FinalInput): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Basil & Brass Events";
  const ws = wb.addWorksheet("Attendance");
  ws.columns = [
    { header: "Guest ID", key: "id", width: 12 },
    { header: "Name", key: "name", width: 28 },
    { header: "Email", key: "email", width: 34 },
    { header: "VIP", key: "vip", width: 7 },
    { header: "Status", key: "status", width: 14 },
    { header: "Seats", key: "seats", width: 8 },
    { header: "Dietary", key: "diet", width: 36 },
    { header: "Note", key: "note", width: 18 },
  ];
  ws.getRow(1).font = { bold: true };
  for (const g of i.guests)
    ws.addRow({
      id: g.guestId, name: g.name, email: g.email, vip: g.vip ? "Yes" : "No", status: g.status,
      seats: g.status === "ATTENDING" ? g.seats : 0,
      diet: g.status === "ATTENDING" ? dietaryLabelFor(g.dietaryCounts, g.seats) : "",
      note: g.reason && g.reason !== "NO" ? g.reason : "",
    });
  ws.addRow({});
  ws.addRow({ id: "Total headcount", seats: i.totalHeadcount }).font = { bold: true };
  return Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}
