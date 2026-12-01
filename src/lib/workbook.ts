import ExcelJS from "exceljs";
import type { ValidationIssue } from "./types";

export interface RawRow { row: number; cells: Record<string, string> }
export interface RawSheet { found: boolean; headers: string[]; rows: RawRow[] }
export interface RawWorkbook { guests: RawSheet; event: RawSheet }

export const GUEST_COLUMNS = ["guest_id", "name", "email", "vip"] as const;
export const EVENT_COLUMNS = ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"] as const;

export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_GUESTS = 500;

function cellToString(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    const o = v as unknown as Record<string, unknown>;
    if ("result" in o && o.result !== undefined && o.result !== null) return cellToString(o.result as ExcelJS.CellValue);
    if ("text" in o && typeof o.text === "string") return o.text.trim();
    if ("richText" in o && Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((r) => r.text).join("").trim();
    if ("hyperlink" in o && typeof o.hyperlink === "string") return o.hyperlink.replace(/^mailto:/i, "").trim();
  }
  return "";
}

const norm = (s: string) => s.trim().toLowerCase();

function readSheet(ws: ExcelJS.Worksheet | undefined): RawSheet {
  if (!ws) return { found: false, headers: [], rows: [] };
  const headerRow = ws.getRow(1);
  const headers: string[] = [];
  const maxCol = Math.max(ws.columnCount, headerRow.cellCount);
  for (let c = 1; c <= maxCol; c++) headers.push(norm(cellToString(headerRow.getCell(c).value)));
  const rows: RawRow[] = [];
  const last = ws.rowCount;
  for (let r = 2; r <= last; r++) {
    const row = ws.getRow(r);
    const cells: Record<string, string> = {};
    let any = false;
    for (let c = 1; c <= maxCol; c++) {
      const s = cellToString(row.getCell(c).value);
      if (s !== "") any = true;
      const h = headers[c - 1];
      if (h && (!(h in cells) || cells[h] === "")) cells[h] = s;
    }
    if (any) rows.push({ row: r, cells });
  }
  return { found: true, headers, rows };
}

/** Parse an .xlsx buffer. Never throws. */
export async function parseWorkbook(
  buf: Buffer | Uint8Array,
): Promise<{ ok: true; raw: RawWorkbook } | { ok: false; issues: ValidationIssue[] }> {
  const bad = (message: string, fix: string): { ok: false; issues: ValidationIssue[] } => ({
    ok: false,
    issues: [{ severity: "error", sheet: null, row: null, column: null, message, fix }],
  });
  if (!buf || buf.length === 0) return bad("The uploaded file is empty.", "Upload the Excel template (.xlsx) filled with your guest list and event details.");
  if (buf.length > MAX_FILE_BYTES) return bad(`The file is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB.`, "Upload a smaller .xlsx file (guest lists should be a few KB).");
  if (!(buf[0] === 0x50 && buf[1] === 0x4b)) return bad("The file is not a valid .xlsx workbook (it is not an Excel file).", "Open your list in Excel and use File > Save As > Excel Workbook (.xlsx), then upload again.");
  try {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const find = (name: string) => wb.worksheets.find((w) => norm(w.name) === name);
    return { ok: true, raw: { guests: readSheet(find("guests")), event: readSheet(find("event")) } };
  } catch {
    return bad("The file could not be read as an Excel workbook (it may be corrupt or password-protected).", "Re-save the file as a normal .xlsx workbook (no password) and upload again.");
  }
}
