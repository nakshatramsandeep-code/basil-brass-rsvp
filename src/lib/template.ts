import ExcelJS from "exceljs";

export async function buildTemplate(sample = true): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const g = wb.addWorksheet("Guests");
  g.columns = [
    { header: "guest_id", key: "a", width: 12 },
    { header: "name", key: "b", width: 28 },
    { header: "email", key: "c", width: 36 },
    { header: "vip", key: "d", width: 8 },
  ];
  g.getRow(1).font = { bold: true };
  const e = wb.addWorksheet("Event");
  e.columns = [
    { header: "event_id", width: 12 }, { header: "event_name", width: 28 }, { header: "venue_capacity", width: 16 },
    { header: "host_email", width: 28 }, { header: "reminder_gap_minutes", width: 22 }, { header: "rsvp_window_minutes", width: 22 },
  ];
  e.getRow(1).font = { bold: true };
  if (sample) {
    g.addRow(["G001", "Neha Joshi", "neha.joshi@example.com", "Yes"]);
    g.addRow(["G002", "Arjun Rao", "arjun.rao@example.com", "No"]);
    e.addRow(["EV-01", "Annual Client Dinner", 60, "host@example.com", 15, 45]);
  }
  return Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}
