import ExcelJS from "exceljs";
import path from "node:path";
// usage: npx tsx scripts/make-demo.ts <your-email> [event_id]
const me = process.argv[2] ?? "you@example.com";
const id = process.argv[3] ?? `EV-DEMO-${Date.now().toString(36).toUpperCase()}`;
const wb = new ExcelJS.Workbook();
const g = wb.addWorksheet("Guests");
g.addRow(["guest_id", "name", "email", "vip"]);
g.addRow(["G001", "Demo Guest (you)", me, "Yes"]);
const others = [["Arjun Rao", "No"], ["Meera Iyer", "No"], ["Dev Malhotra", "Yes"], ["Priya Nair", "No"], ["Rohan Das", "No"], ["Sneha Kulkarni", "No"]];
const [local, domain] = me.split("@"); // plus-aliases deliver to the same mailbox (example.com is rejected by Resend)
others.forEach(([n, v], i) => g.addRow([`G00${i + 2}`, n, domain ? `${local}+${n.split(" ")[0].toLowerCase()}@${domain}` : me, v]));
const e = wb.addWorksheet("Event");
e.addRow(["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"]);
e.addRow([id, "Demo Client Dinner", 6, me, 3, 10]);
const out = path.resolve(__dirname, "..", "fixtures", "dummy-demo.xlsx");
wb.xlsx.writeFile(out).then(() => console.log(out, id));
