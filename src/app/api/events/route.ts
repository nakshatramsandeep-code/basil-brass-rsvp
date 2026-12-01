import { after } from "next/server";
import { fail, json, MAX_BODY, safe, tooLarge } from "@/server/http";
import { ingestUpload, listEvents, tick } from "@/server/service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bad = (message: string, fix: string) =>
  json({ ok: false, errors: [{ severity: "error", sheet: null, row: null, column: null, message, fix }], warnings: [] }, 422);

export const GET = safe(async () => json({ ok: true, ...(await listEvents()) }));

export const POST = safe(async (req: Request) => {
  if (tooLarge(req)) return fail(413, `File too large (limit ${MAX_BODY / 1024 / 1024} MB).`, { errors: [{ severity: "error", sheet: null, row: null, column: null, message: "File too large.", fix: "Upload a smaller .xlsx file." }] });
  const ct = (req.headers.get("content-type") ?? "").toLowerCase();
  let buf: Buffer | null = null;
  let filename: string | null = null;
  if (ct.includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return bad("The upload was not a valid multipart form.", 'Send the workbook as multipart form-data with the file in a field named "file".');
    }
    let f: FormDataEntryValue | null = form.get("file");
    if (!(f instanceof File)) f = [...form.values()].find((v): v is File => v instanceof File) ?? null;
    if (!(f instanceof File)) return bad('No file was uploaded (expected a multipart field named "file").', "Choose your .xlsx workbook and upload it again.");
    if (f.size > MAX_BODY) return fail(413, "File too large.", { errors: [{ severity: "error", sheet: null, row: null, column: null, message: "File too large.", fix: "Upload a smaller .xlsx file." }] });
    buf = Buffer.from(await f.arrayBuffer());
    filename = f.name || null;
  } else {
    const ab = await req.arrayBuffer().catch(() => null);
    if (!ab || ab.byteLength === 0) return bad("The request body was empty (expected an .xlsx file).", 'Send multipart form-data with a "file" field, or the raw .xlsx bytes as the body.');
    if (ab.byteLength > MAX_BODY) return fail(413, "File too large.", { errors: [{ severity: "error", sheet: null, row: null, column: null, message: "File too large.", fix: "Upload a smaller .xlsx file." }] });
    buf = Buffer.from(ab);
  }
  const r = await ingestUpload(buf, filename);
  after(() => tick().catch(() => undefined));
  if (r.ok) return json({ ok: true, event_id: r.eventId, guests: r.guests, t0: r.t0, closes_at: r.closesAt, warnings: r.warnings }, 201);
  return json({ ok: false, errors: r.errors, warnings: r.warnings, message: `${r.errors.length} problem(s) found; nothing was sent to any guest.` }, 422);
});
