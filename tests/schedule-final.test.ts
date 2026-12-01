import { describe, expect, it } from "vitest";
import { closesAt, nextReminder } from "@/lib/schedule";
import { buildCatererWorkbook, finalSubject, renderFinalHtml, renderFinalText, type FinalGuestLine, type FinalInput } from "@/lib/final-email";
import ExcelJS from "exceljs";

const t0 = new Date("2026-01-01T10:00:00Z");
const at = (m: number) => new Date(t0.getTime() + m * 60000);
const base = { t0, gapMin: 15, windowMin: 45, remindersSent: 0, state: "NONE" as const };

describe("nextReminder", () => {
  it("none before gap, #1 at gap, #2 at 2*gap", () => {
    expect(nextReminder(at(14), base)).toBeNull();
    expect(nextReminder(at(15), base)).toBe(1);
    expect(nextReminder(at(29), { ...base, remindersSent: 1 })).toBeNull();
    expect(nextReminder(at(30), { ...base, remindersSent: 1 })).toBe(2);
  });
  it("never more than 2, never to replied guests", () => {
    expect(nextReminder(at(40), { ...base, remindersSent: 2 })).toBeNull();
    expect(nextReminder(at(20), { ...base, state: "YES" })).toBeNull();
    expect(nextReminder(at(20), { ...base, state: "UNCLEAR" })).toBeNull();
  });
  it("never at or after close", () => {
    expect(nextReminder(at(45), base)).toBeNull();
    expect(nextReminder(at(46), { ...base, remindersSent: 1 })).toBeNull();
    // gap*2 == window: reminder #2 would fire at close -> never
    expect(nextReminder(at(30), { ...base, gapMin: 15, windowMin: 30, remindersSent: 1 })).toBeNull();
    // gap >= window: no reminders
    expect(nextReminder(at(10), { ...base, gapMin: 10, windowMin: 10 })).toBeNull();
  });
  it("closesAt", () => expect(closesAt(t0, 45).toISOString()).toBe("2026-01-01T10:45:00.000Z"));
});

const line = (o: Partial<FinalGuestLine> & { guestId: string }): FinalGuestLine => ({
  name: o.guestId, email: `${o.guestId}@x.com`, vip: false, status: "DECLINED", seats: 0, reason: null, remindersSent: 0, dietaryCounts: {}, ...o,
});
const input: FinalInput = {
  eventId: "EV-01", eventName: "Dinner", capacity: 5, closedAt: new Date("2026-01-01T10:45:00Z"),
  guests: [
    line({ guestId: "G001", status: "ATTENDING", seats: 2, dietaryCounts: { vegetarian: 2 } }),
    line({ guestId: "G002", status: "DECLINED" }),
    line({ guestId: "G003", status: "WAITLISTED" }),
    line({ guestId: "G004", status: "NO_REPLY", vip: true, remindersSent: 2 }),
  ],
  totalHeadcount: 2, seatsLeft: 3, dietary: { vegetarian: 2 },
};

describe("final email", () => {
  it("renders the exact parseable format", () => {
    expect(finalSubject("EV-01")).toBe("[EV-01] Final headcount");
    const txt = renderFinalText(input);
    const [head, rest] = txt.split("\n\nTotal headcount: ");
    expect(head.split("\n")).toEqual(["G001 | ATTENDING | 2", "G002 | DECLINED | 0", "G003 | WAITLISTED | 0", "G004 | NO_REPLY | 0"]);
    expect(rest.startsWith("2\nDietary requirements:\nvegetarian: 2\n\nNotes\n")).toBe(true);
    expect(txt).toMatch(/VIP G004/);
  });
  it("writes none when no dietary", () => {
    expect(renderFinalText({ ...input, dietary: {} })).toContain("Dietary requirements:\nnone\n");
  });
  it("html carries identical lines", () => {
    const txt = renderFinalText(input);
    const html = renderFinalHtml(txt);
    for (const l of txt.split("\n").filter(Boolean)) expect(html).toContain(l.replace(/&/g, "&amp;"));
  });
  it("caterer workbook has Summary + attending-only Guests", async () => {
    const buf = await buildCatererWorkbook(input);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Summary", "Guests"]);
    expect(wb.getWorksheet("Guests")!.rowCount).toBe(2);
    expect(wb.getWorksheet("Guests")!.getRow(2).getCell(1).value).toBe("G001");
  });
});

import { buildAttendanceWorkbook, renderFinalEmailText } from "@/lib/final-email";
describe("final email body vs attendance sheet", () => {
  it("default email body has no per-guest lines; the guest lines are available on request", () => {
    const txt = renderFinalEmailText(input, false);
    expect(txt).not.toMatch(/G001 \| ATTENDING/);
    expect(txt).toContain("Total headcount: 2");
    expect(txt).toContain("attendance_EV-01.xlsx");
    expect(renderFinalEmailText(input, true)).toMatch(/^G001 \| ATTENDING \| 2/);
  });
  it("attendance workbook lists every guest with name and status", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await buildAttendanceWorkbook(input)) as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("Attendance")!;
    expect(ws.getRow(1).getCell(2).value).toBe("Name");
    expect(ws.getRow(2).getCell(1).value).toBe("G001");
    expect(ws.getRow(5).getCell(5).value).toBe("NO_REPLY");
  });
});
