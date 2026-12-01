import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { parseWorkbook, type RawSheet, type RawWorkbook } from "@/lib/workbook";
import { validateWorkbook } from "@/lib/validate";

const sheet = (headers: string[], rows: string[][]): RawSheet => ({
  found: true,
  headers,
  rows: rows.map((r, i) => ({ row: i + 2, cells: Object.fromEntries(headers.map((h, j) => [h, r[j] ?? ""])) })),
});
const GH = ["guest_id", "name", "email", "vip"];
const EH = ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"];
const goodEvent = ["EV-01", "Dinner", "60", "host@example.com", "15", "45"];
const goodGuests = [["G001", "Neha", "neha@example.com", "Yes"], ["G002", "Raj", "raj@example.com", "No"]];
const wb = (g = goodGuests, e: string[][] = [goodEvent]): RawWorkbook => ({ guests: sheet(GH, g), event: sheet(EH, e) });
const msgs = (r: ReturnType<typeof validateWorkbook>) => r.errors.map((e) => `${e.sheet}/${e.row}/${e.column}`);

describe("validateWorkbook", () => {
  it("accepts a good workbook", () => {
    const r = validateWorkbook(wb());
    expect(r.ok).toBe(true);
    expect(r.guests).toHaveLength(2);
    expect(r.guests![0].vip).toBe(true);
    expect(r.event).toMatchObject({ eventId: "EV-01", venueCapacity: 60, reminderGapMinutes: 15, rsvpWindowMinutes: 45 });
  });
  it("accepts vip variants", () => {
    const g = ["yes", "Y", "TRUE", "1", "no", "n", "False", "0"].map((v, i) => [`G${i}`, "N", `a${i}@x.com`, v]);
    const r = validateWorkbook(wb(g));
    expect(r.ok).toBe(true);
    expect(r.guests!.map((x) => x.vip)).toEqual([true, true, true, true, false, false, false, false]);
  });
  it("missing sheets", () => {
    const r = validateWorkbook({ guests: { found: false, headers: [], rows: [] }, event: { found: false, headers: [], rows: [] } });
    expect(r.ok).toBe(false);
    expect(r.errors.filter((e) => e.sheet === "Guests").length).toBeGreaterThan(0);
    expect(r.errors.filter((e) => e.sheet === "Event").length).toBeGreaterThan(0);
  });
  it("renamed column", () => {
    const r = validateWorkbook({ guests: sheet(["guest_id", "name", "mail", "vip"], [["G1", "A", "a@x.com", "yes"]]), event: sheet(EH, [goodEvent]) });
    expect(msgs(r)).toContain("Guests/1/email");
    expect(r.ok).toBe(false);
  });
  it("collects ALL problems, not the first", () => {
    const r = validateWorkbook(wb([["", "", "bad", "maybe"], ["G2", "B", "bad2@", "yes"], ["G2", "C", "ok@x.com", "no"], ["G3", "D", "ok@x.com", "no"]]));
    expect(r.errors.length).toBeGreaterThanOrEqual(7);
    const m = msgs(r);
    expect(m).toContain("Guests/2/guest_id");
    expect(m).toContain("Guests/2/name");
    expect(m).toContain("Guests/2/email");
    expect(m).toContain("Guests/2/vip");
    expect(m).toContain("Guests/4/guest_id"); // duplicate id
    expect(m).toContain("Guests/5/email"); // duplicate email
  });
  it("empty guest list", () => expect(validateWorkbook(wb([])).errors.some((e) => /no guests/i.test(e.message))).toBe(true));
  it("event sheet empty / multiple rows", () => {
    expect(validateWorkbook(wb(goodGuests, [])).ok).toBe(false);
    expect(validateWorkbook(wb(goodGuests, [goodEvent, goodEvent])).errors.some((e) => /exactly one/.test(e.message))).toBe(true);
  });
  it("missing event_id/name, bad numbers, bad host", () => {
    const r = validateWorkbook(wb(goodGuests, [["", "", "0", "nope", "-1", "x"]]));
    expect(msgs(r)).toEqual(expect.arrayContaining(["Event/2/event_id", "Event/2/event_name", "Event/2/venue_capacity", "Event/2/host_email", "Event/2/reminder_gap_minutes", "Event/2/rsvp_window_minutes"]));
    expect(r.hostEmail).toBeNull();
    expect(r.eventId).toBeNull();
  });
  it("non-integer capacity rejected, 60.0 accepted", () => {
    expect(validateWorkbook(wb(goodGuests, [["E", "n", "6.5", "h@x.com", "1", "2"]])).ok).toBe(false);
    expect(validateWorkbook(wb(goodGuests, [["E", "n", "60.0", "h@x.com", "1", "2"]])).ok).toBe(true);
  });
  it("gap >= window is a warning only", () => {
    const r = validateWorkbook(wb(goodGuests, [["E", "n", "5", "h@x.com", "45", "45"]]));
    expect(r.ok).toBe(true);
    expect(r.warnings).toHaveLength(1);
  });
  it("keeps readable event id and host when other things are wrong", () => {
    const r = validateWorkbook(wb([["G1", "A", "bad", "yes"]]));
    expect(r.ok).toBe(false);
    expect(r.eventId).toBe("EV-01");
    expect(r.hostEmail).toBe("host@example.com");
  });
});

describe("parseWorkbook never throws", () => {
  it("empty, garbage and corrupt zip", async () => {
    for (const b of [Buffer.alloc(0), Buffer.from("hello world"), Buffer.from("PK\x03\x04garbage")]) {
      const r = await parseWorkbook(b);
      expect(r.ok).toBe(false);
    }
  });
  it("case-insensitive sheet/header names and trims", async () => {
    const w = new ExcelJS.Workbook();
    const g = w.addWorksheet(" GUESTS ");
    g.addRow([" Guest_ID", "NAME", "Email ", "VIP"]);
    g.addRow(["G1", "A", { text: "a@x.com", hyperlink: "mailto:a@x.com" }, "y"]);
    const e = w.addWorksheet("event");
    e.addRow(["EVENT_ID", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"]);
    e.addRow(["EV-9", "X", 10, "h@x.com", 1, 5]);
    const buf = Buffer.from(await w.xlsx.writeBuffer());
    const p = await parseWorkbook(buf);
    expect(p.ok).toBe(true);
    if (p.ok) {
      const v = validateWorkbook(p.raw);
      expect(v.ok).toBe(true);
      expect(v.guests![0].email).toBe("a@x.com");
    }
  });
});
