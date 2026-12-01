import ExcelJS from "exceljs";
import fs from "node:fs";
import path from "node:path";

const dir = path.resolve(__dirname, "..", "fixtures");
fs.mkdirSync(dir, { recursive: true });

type Cell = string | number | null;
const GH = ["guest_id", "name", "email", "vip"];
const EH = ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"];

interface Opts { gh?: string[]; guests?: Cell[][] | null; eh?: string[]; event?: Cell[][] | null }
const GOOD_EVENT: Cell[] = ["EV-01", "Annual Client Dinner", 60, "host@example.com", 15, 45];
const GOOD_GUESTS: Cell[][] = [
  ["G001", "Neha Joshi", "neha.joshi@example.com", "Yes"],
  ["G002", "Arjun Rao", "arjun.rao@example.com", "No"],
];

async function build(file: string, o: Opts = {}) {
  const wb = new ExcelJS.Workbook();
  if (o.guests !== null) {
    const g = wb.addWorksheet("Guests");
    g.addRow(o.gh ?? GH);
    for (const r of o.guests ?? GOOD_GUESTS) g.addRow(r);
  }
  if (o.event !== null) {
    const e = wb.addWorksheet("Event");
    e.addRow(o.eh ?? EH);
    for (const r of o.event ?? [GOOD_EVENT]) e.addRow(r);
  }
  fs.writeFileSync(path.join(dir, file), Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer));
}
const ev = (patch: Record<number, Cell>): Cell[] => GOOD_EVENT.map((v, i) => (i in patch ? patch[i] : v));

async function main() {
  // ---- happy path: VIPs, plus-ones, over capacity (waitlist), silent VIP, unclear guest
  const hp: Cell[][] = [
    ["G001", "Neha Joshi", "neha.joshi@example.com", "Yes"],
    ["G002", "Arjun Rao", "arjun.rao@example.com", "Yes"],
    ["G003", "Meera Iyer", "meera.iyer@example.com", "No"],
    ["G004", "Dev Malhotra", "dev.malhotra@example.com", "Yes"], // silent VIP
    ["G005", "Priya Nair", "priya.nair@example.com", "No"], // unclear
    ["G006", "Rohan Das", "rohan.das@example.com", "No"], // declines
    ["G007", "Sneha Kulkarni", "sneha.kulkarni@example.com", "No"], // opts out
    ["G008", "Karan Mehta", "karan.mehta@example.com", "No"], // big party -> waitlist
    ["G009", "Isha Bhatt", "isha.bhatt@example.com", "No"],
    ["G010", "Vikram Singh", "vikram.singh@example.com", "No"], // silent
  ];
  await build("happy-path.xlsx", { guests: hp, event: [["EV-01", "Annual Client Dinner", 8, "host@example.com", 15, 45]] });

  // ---- one broken file per validation rule
  await build("broken-missing-guests-sheet.xlsx", { guests: null });
  await build("broken-missing-event-sheet.xlsx", { event: null });
  await build("broken-missing-column.xlsx", { gh: ["guest_id", "name", "mail", "vip"] });
  await build("broken-empty-guest-list.xlsx", { guests: [] });
  await build("broken-blank-email.xlsx", { guests: [["G001", "Neha", "", "Yes"]] });
  await build("broken-malformed-email.xlsx", { guests: [["G001", "Neha", "neha@@example", "Yes"]] });
  await build("broken-blank-name.xlsx", { guests: [["G001", "", "neha@example.com", "Yes"]] });
  await build("broken-blank-guest-id.xlsx", { guests: [["", "Neha", "neha@example.com", "Yes"]] });
  await build("broken-duplicate-guest-id.xlsx", { guests: [["G001", "A", "a@example.com", "Yes"], ["G001", "B", "b@example.com", "No"]] });
  await build("broken-duplicate-email.xlsx", { guests: [["G001", "A", "a@example.com", "Yes"], ["G002", "B", "A@example.com", "No"]] });
  await build("broken-bad-vip.xlsx", { guests: [["G001", "A", "a@example.com", "maybe"]] });
  await build("broken-event-empty.xlsx", { event: [] });
  await build("broken-event-two-rows.xlsx", { event: [GOOD_EVENT, ev({ 0: "EV-02" })] });
  await build("broken-missing-event-id.xlsx", { event: [ev({ 0: null })] });
  await build("broken-missing-event-name.xlsx", { event: [ev({ 1: null })] });
  await build("broken-bad-host-email.xlsx", { event: [ev({ 3: "not-an-email" })] });
  await build("broken-missing-host-email.xlsx", { event: [ev({ 3: null })] });
  await build("broken-invalid-capacity.xlsx", { event: [ev({ 2: 0 })] });
  await build("broken-invalid-gap.xlsx", { event: [ev({ 4: -5 })] });
  await build("broken-invalid-window.xlsx", { event: [ev({ 5: "soon" })] });
  await build("broken-many-problems.xlsx", {
    guests: [["", "", "bad", "x"], ["G2", "B", "b@example.com", "yes"], ["G2", "C", "b@example.com", "no"]],
    event: [ev({ 2: "lots", 3: "bad" })],
  });
  // warning only (accepted): gap >= window
  await build("warn-gap-ge-window.xlsx", { event: [ev({ 0: "EV-WARN", 4: 45, 5: 45 })] });
  // not a workbook / corrupt / empty
  fs.writeFileSync(path.join(dir, "broken-not-xlsx.txt"), "this is not an excel file\n");
  fs.writeFileSync(path.join(dir, "broken-corrupt.xlsx"), Buffer.concat([Buffer.from("PK\x03\x04"), Buffer.from("corrupted-zip-contents-".repeat(20))]));
  fs.writeFileSync(path.join(dir, "broken-empty-file.xlsx"), Buffer.alloc(0));
  console.log("fixtures written to", dir, fs.readdirSync(dir).length, "files");
}
main();
