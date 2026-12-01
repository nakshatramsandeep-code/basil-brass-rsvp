import ExcelJS from "exceljs";
import path from "node:path";
// usage: npx tsx scripts/make-gmail-e2e.ts <mailbox@domain> -> fixtures/gmail-e2e.xlsx (guests are plus-aliases of one mailbox)
const mailbox = process.argv[2];
if (!mailbox || !mailbox.includes("@")) throw new Error("pass your mailbox address");
const [local, domain] = mailbox.split("@");
const alias = (n: number) => `${local}+g${n}@${domain}`;
const id = `EV-GM-${Date.now().toString(36).toUpperCase()}`;
const wb = new ExcelJS.Workbook();
const g = wb.addWorksheet("Guests");
g.addRow(["guest_id", "name", "email", "vip"]);
[["Asha Verma", "Yes"], ["Ravi Menon", "No"], ["Kiran Shah", "No"], ["Dev Malhotra", "Yes"], ["Mira Kapoor", "No"], ["Sam Fernandes", "No"]].forEach(([n, v], i) => g.addRow([`G00${i + 1}`, n, alias(i + 1), v]));
const e = wb.addWorksheet("Event");
e.addRow(["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"]);
e.addRow([id, "Gmail Live Test Dinner", 4, mailbox, 3, 12]);
const out = path.resolve(__dirname, "..", "fixtures", "gmail-e2e.xlsx");
wb.xlsx.writeFile(out).then(() => console.log(out, id));
