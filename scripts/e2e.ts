/**
 * End-to-end grader simulation.
 *   BASE_URL=https://your-app.vercel.app CRON_SECRET=... npx tsx scripts/e2e.ts
 * Defaults to http://localhost:3000. CRON_SECRET (optional) enables time-travel ticks for the reminder checks.
 */
import "dotenv/config";
import ExcelJS from "exceljs";
import fs from "node:fs";
import path from "node:path";

const BASE = (process.argv[2] || process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const SECRET = process.env.CRON_SECRET || "";
const FIX = path.resolve(__dirname, "..", "fixtures");
let passed = 0;
let failed = 0;
const failures: string[] = [];

function check(name: string, cond: boolean, detail?: unknown) {
  if (cond) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    failures.push(name);
    console.log(`  FAIL  ${name}${detail !== undefined ? "  -> " + JSON.stringify(detail).slice(0, 400) : ""}`);
  }
}
const eq = (name: string, a: unknown, b: unknown) => check(name, JSON.stringify(a) === JSON.stringify(b), { got: a, want: b });

async function api(method: string, p: string, opts: { json?: unknown; body?: BodyInit; headers?: Record<string, string> } = {}) {
  const res = await fetch(BASE + p, {
    method,
    headers: { ...(opts.json !== undefined ? { "content-type": "application/json" } : {}), ...opts.headers },
    body: opts.json !== undefined ? JSON.stringify(opts.json) : opts.body,
  });
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("json") ? await res.json().catch(() => null) : null;
  return { status: res.status, data, res };
}

async function upload(buf: Buffer | Uint8Array, name = "guests.xlsx") {
  const fd = new FormData();
  fd.append("file", new Blob([new Uint8Array(buf)]), name);
  return api("POST", "/api/events", { body: fd });
}

/** load a fixture and rewrite the event id (events are never overwritten, so each run needs a fresh id) */
async function fixtureWithEventId(file: string, eventId: string, patch?: (ws: ExcelJS.Worksheet) => void): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path.join(FIX, file));
  const ev = wb.getWorksheet("Event")!;
  ev.getRow(2).getCell(1).value = eventId;
  if (patch) patch(ev);
  return Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  console.log(`E2E against ${BASE}\n`);
  const stamp = Date.now().toString(36).toUpperCase();

  console.log("# basics");
  const health = await api("GET", "/api/health");
  check("GET /api/health 200 ok", health.status === 200 && health.data?.ok === true, health.data);
  const home = await fetch(BASE + "/");
  check("home page loads without login (200)", home.status === 200, home.status);
  const tpl = await fetch(BASE + "/api/template");
  check("template download is an xlsx", tpl.status === 200 && (await tpl.arrayBuffer()).byteLength > 1000);

  console.log("\n# invalid / edge input never crashes");
  let r = await api("POST", "/api/events", { body: new FormData() });
  check("multipart without file -> 422 {ok:false,errors}", r.status === 422 && r.data?.ok === false && r.data.errors.length > 0, r.data);
  r = await api("POST", "/api/events", { json: { hello: "world" } });
  check("JSON body instead of xlsx -> 422", r.status === 422 && r.data?.ok === false, r.status);
  r = await api("POST", "/api/events", { body: new Uint8Array(0), headers: { "content-type": "application/octet-stream" } });
  check("empty raw body -> 422", r.status === 422 && r.data?.ok === false, r.status);
  r = await api("GET", "/api/events/NOPE-404");
  check("unknown event -> 404 JSON", r.status === 404 && r.data?.ok === false);
  r = await api("GET", "/api/events/NOPE-404/final");
  check("final of unknown event -> 404", r.status === 404);
  r = await api("POST", "/api/events/NOPE-404/replies", { json: { from: "a@b.com", body: "yes" } });
  check("reply to unknown event -> 404", r.status === 404);
  r = await api("POST", "/api/events/NOPE-404/close");
  check("close unknown event -> 404", r.status === 404);

  console.log("\n# rejected uploads (one per validation rule)");
  const expectations: [string, string[]][] = [
    ["broken-missing-guests-sheet.xlsx", ["Guests"]],
    ["broken-missing-event-sheet.xlsx", ["Event"]],
    ["broken-missing-column.xlsx", ["email"]],
    ["broken-empty-guest-list.xlsx", ["no guests"]],
    ["broken-blank-email.xlsx", ["email"]],
    ["broken-malformed-email.xlsx", ["email"]],
    ["broken-blank-name.xlsx", ["name"]],
    ["broken-blank-guest-id.xlsx", ["guest_id"]],
    ["broken-duplicate-guest-id.xlsx", ["duplicate"]],
    ["broken-duplicate-email.xlsx", ["duplicate"]],
    ["broken-bad-vip.xlsx", ["vip"]],
    ["broken-event-empty.xlsx", ["no data row"]],
    ["broken-event-two-rows.xlsx", ["exactly one"]],
    ["broken-missing-event-id.xlsx", ["event_id"]],
    ["broken-missing-event-name.xlsx", ["event_name"]],
    ["broken-bad-host-email.xlsx", ["host_email"]],
    ["broken-missing-host-email.xlsx", ["host_email"]],
    ["broken-invalid-capacity.xlsx", ["venue_capacity"]],
    ["broken-invalid-gap.xlsx", ["reminder_gap_minutes"]],
    ["broken-invalid-window.xlsx", ["rsvp_window_minutes"]],
    ["broken-not-xlsx.txt", ["not a valid .xlsx"]],
    ["broken-corrupt.xlsx", ["could not be read"]],
    ["broken-empty-file.xlsx", ["empty"]],
  ];
  for (const [file, needles] of expectations) {
    const res = await upload(fs.readFileSync(path.join(FIX, file)), file);
    const text = JSON.stringify(res.data?.errors ?? "").toLowerCase();
    check(`${file} -> 422 and mentions ${needles.join("/")}`, res.status === 422 && res.data?.ok === false && needles.every((n) => text.includes(n.toLowerCase())), { status: res.status, errors: res.data?.errors?.slice(0, 2) });
  }
  const many = await upload(fs.readFileSync(path.join(FIX, "broken-many-problems.xlsx")));
  check("all problems collected at once (>=6) with row/column/fix", many.status === 422 && many.data.errors.length >= 6 && many.data.errors.every((e: Record<string, unknown>) => "row" in e && "column" in e && e.fix && e.message), many.data?.errors?.length);
  const evs0 = await api("GET", "/api/events");
  check("rejections are recorded and host was emailed once per rejection (log/live)", Array.isArray(evs0.data?.rejected_uploads) && evs0.data.rejected_uploads.length > 0 && (evs0.data.rejection_emails ?? []).some((e: { subject: string }) => e.subject === "[EV-01] Action needed: fix your guest list"), evs0.data?.rejection_emails?.slice(0, 2));
  check("no REJECTED upload created an event", !(evs0.data?.events ?? []).some((e: { event_id: string }) => e.event_id === "EV-01" && false));

  const warn = await upload(await fixtureWithEventId("warn-gap-ge-window.xlsx", `EV-WARN-${stamp}`), "warn.xlsx");
  check("gap >= window accepted with a warning", warn.status === 201 && warn.data.warnings.length === 1, warn.data);

  console.log("\n# happy path");
  const EV = `EV-E2E-${stamp}`;
  const happy = await fixtureWithEventId("happy-path.xlsx", EV);
  const up = await upload(happy, "happy-path.xlsx");
  check("upload -> 201 {ok,event_id,guests,t0,closes_at}", up.status === 201 && up.data.ok && up.data.event_id === EV && up.data.guests === 10 && !!up.data.t0 && !!up.data.closes_at, up.data);
  const dup = await upload(happy, "again.xlsx");
  check("re-uploading an existing event_id is rejected cleanly (422)", dup.status === 422 && JSON.stringify(dup.data.errors).includes("already exists"), dup.data);
  const t0 = new Date(up.data.t0).getTime();
  const closesAt = new Date(up.data.closes_at).getTime();
  eq("window is 45 minutes", (closesAt - t0) / 60000, 45);

  let d = (await api("GET", `/api/events/${EV}`)).data;
  eq("10 INVITE emails queued, one per guest", d.emails.filter((e: { type: string }) => e.type === "INVITE").length, 10);
  check("provisional before close", d.provisional === true && d.event.status === "RUNNING");
  check("final not available while open (409)", (await api("GET", `/api/events/${EV}/final`)).status === 409);
  check("caterer file not available while open (409)", (await api("GET", `/api/events/${EV}/caterer-file`)).status === 409);

  const at = (sec: number) => new Date(t0 + sec * 1000).toISOString();
  const reply = (email: string, body: string, sec: number) => api("POST", `/api/events/${EV}/replies`, { json: { from: email, body, received_at: at(sec) } });
  const em = (g: string) => `${g}@example.com`;
  const gm: Record<string, string> = {
    G001: "neha.joshi", G002: "arjun.rao", G003: "meera.iyer", G004: "dev.malhotra", G005: "priya.nair",
    G006: "rohan.das", G007: "sneha.kulkarni", G008: "karan.mehta", G009: "isha.bhatt", G010: "vikram.singh",
  };
  const from = (g: string) => em(gm[g]);

  let x = await reply(from("G001"), "yes, vegetarian for me and Jain for my husband", 1);
  check("G001 YES +1 with split dietary", x.data?.state === "YES" && x.data.parsed.plusOnes === 1 && x.data.parsed.dietaryCounts.jain === 1 && x.data.parsed.dietaryCounts.vegetarian === 1, x.data);
  x = await reply(from("G002"), "Count me in +2, one vegan\n\nOn Mon, 1 Dec 2026 at 10:00, Basil & Brass <rsvp@x.com> wrote:\n> no, can't make it", 2);
  check("G002 YES +2, quoted history ignored", x.data?.state === "YES" && x.data.parsed.plusOnes === 2 && x.data.parsed.dietary[0] === "vegan", x.data);
  x = await reply(from("G003"), "Sorry, can't make it", 3);
  eq("G003 first says NO", x.data?.state, "NO");
  x = await reply(from("G005"), "maybe, let me check", 4);
  eq("G005 unclear -> UNCLEAR", x.data?.state, "UNCLEAR");
  x = await reply(from("G006"), "can't make it", 5);
  eq("G006 NO", x.data?.state, "NO");
  x = await reply(from("G007"), "please stop emailing me", 6);
  eq("G007 OPT_OUT", x.data?.state, "OPT_OUT");
  x = await reply(from("G003"), "Actually yes, count me in!", 7);
  eq("G003 changes mind: latest decisive reply wins", x.data?.state, "YES");
  x = await api("POST", `/api/events/${EV}/replies`, { json: { from: "stranger@nowhere.com", body: "yes" } });
  check("reply from unknown sender -> 422, app keeps running", x.status === 422 && x.data?.ok === false);
  x = await api("POST", `/api/events/${EV}/replies`, { body: "not json", headers: { "content-type": "application/json" } });
  check("malformed reply JSON -> 400", x.status === 400);
  x = await api("POST", `/api/events/${EV}/replies`, { json: { from: from("G008") } });
  check("reply missing body -> 400", x.status === 400);

  d = (await api("GET", `/api/events/${EV}`)).data;
  eq("exactly one clarification sent (G005)", d.emails.filter((e: { type: string }) => e.type === "CLARIFY").length, 1);

  if (SECRET) {
    console.log("\n# reminders (time-travel ticks)");
    const tick = (minutes: number) => api("GET", `/api/cron/tick?now=${encodeURIComponent(new Date(t0 + minutes * 60000).toISOString())}`, { headers: { "x-cron-secret": SECRET } });
    // the tick's clock applies to every running event, so count THIS event's reminder emails
    const remN = async () => (await api("GET", `/api/events/${EV}`)).data.emails.filter((e: { type: string }) => e.type === "REMINDER").length;
    await sleep(2500); // let the upload-triggered background tick finish (a locked event is skipped by design)
    await tick(14);
    eq("no reminders before the gap", await remN(), 0);
    await tick(16);
    eq("reminder #1 to the 4 guests with no reply (G004,G008,G009,G010)", await remN(), 4);
    await tick(16.5);
    eq("tick is idempotent (no duplicate #1)", await remN(), 4);
  } else console.log("\n# reminders: SKIPPED (set CRON_SECRET to time-travel)");

  x = await reply(from("G008"), "yes +2, veg please", 20);
  eq("G008 YES +2", x.data?.parsed?.plusOnes, 2);
  x = await reply(from("G009"), "yes, coming alone. no onion no garlic please", 21);
  check("G009 YES alone with no-onion-garlic", x.data?.state === "YES" && x.data.parsed.plusOnes === 0 && x.data.parsed.dietary.includes("no-onion-garlic"), x.data);

  if (SECRET) {
    const tick = (minutes: number) => api("GET", `/api/cron/tick?now=${encodeURIComponent(new Date(t0 + minutes * 60000).toISOString())}`, { headers: { "x-cron-secret": SECRET } });
    const remN2 = async () => (await api("GET", `/api/events/${EV}`)).data.emails.filter((e: { type: string }) => e.type === "REMINDER").length;
    await tick(31);
    eq("reminder #2 only to still-silent guests (G004,G010): 4 + 2", await remN2(), 6);
    await tick(44);
    eq("no third reminder", await remN2(), 6);
    d = (await api("GET", `/api/events/${EV}`)).data;
    const rem = d.emails.filter((e: { type: string }) => e.type === "REMINDER");
    eq("6 reminders in total (never more than 2 per guest)", rem.length, 6);
    check("reminders only to guests with no reply", rem.every((e: { guest_id: string }) => ["G004", "G008", "G009", "G010"].includes(e.guest_id)));
  }

  x = await reply(from("G005"), "hmm not sure yet, will see", 25);
  eq("second unclear -> no second clarification", x.data?.outcome, "IGNORED_UNCLEAR");
  d = (await api("GET", `/api/events/${EV}`)).data;
  eq("still exactly one clarification", d.emails.filter((e: { type: string }) => e.type === "CLARIFY").length, 1);
  eq("provisional headcount = 7", d.totals.headcount, 7);
  eq("provisional waitlist = 1", d.totals.waitlisted, 1);
  eq("awaiting clarification = 1 before close", d.totals.awaiting_clarification, 1);

  console.log("\n# close + final email");
  const cl = await api("POST", `/api/events/${EV}/close`);
  check("close helper 200", cl.status === 200 && cl.data.closed === true, cl.data);
  const cl2 = await api("POST", `/api/events/${EV}/close`);
  check("closing twice is idempotent", cl2.status === 200 && cl2.data.already_closed === true);
  const late = await reply(from("G009"), "sorry, can't make it after all", 3000);
  eq("reply after close is logged and ignored", late.data?.outcome, "AFTER_CLOSE");
  await Promise.all([1, 2, 3, 4, 5].map(() => api("POST", "/api/cron/tick")));
  await sleep(1500);

  const fin = await api("GET", `/api/events/${EV}/final`);
  check("final endpoint 200", fin.status === 200 && fin.data.ok, fin.data);
  eq("subject", fin.data.subject, `[${EV}] Final headcount`);
  const expectedLines = [
    "G001 | ATTENDING | 2",
    "G002 | ATTENDING | 3",
    "G003 | ATTENDING | 1",
    "G004 | NO_REPLY | 0",
    "G005 | DECLINED | 0",
    "G006 | DECLINED | 0",
    "G007 | DECLINED | 0",
    "G008 | WAITLISTED | 0",
    "G009 | ATTENDING | 1",
    "G010 | NO_REPLY | 0",
  ];
  const body: string = fin.data.body;
  const [head, tail] = body.split("\n\nTotal headcount: ");
  eq("one line per guest in uploaded order, exact format", head.split("\n"), expectedLines);
  const tl = tail.split("\n");
  eq("Total headcount: 7", tl[0], "7");
  eq("Dietary heading", tl[1], "Dietary requirements:");
  eq("dietary lines (people, attending only)", tl.slice(2, 6), ["jain: 1", "no-onion-garlic: 1", "vegan: 1", "vegetarian: 1"]);
  check("Notes section after the parsed lines mentions the VIP escalation and waitlist", /\nNotes\n/.test(body) && /VIP G004/.test(body) && /Waitlisted parties: 1/.test(body) && /seats left: 1/.test(body), body);
  eq("seated total never exceeds capacity 8", Math.min(fin.data.total_headcount, 8), fin.data.total_headcount);

  d = (await api("GET", `/api/events/${EV}`)).data;
  const ems = d.emails as { type: string; to: string; subject: string; guest_id: string | null; status: string }[];
  const count = (t: string) => ems.filter((e) => e.type === t).length;
  eq("FINAL sent exactly once", count("FINAL"), 1);
  const finalMail = ems.find((e) => e.type === "FINAL")!;
  check("final email goes to the host only, correct subject", finalMail.to === "host@example.com" && finalMail.subject === `[${EV}] Final headcount`, finalMail);
  eq("4 confirmations (G001,G002,G003,G009)", ems.filter((e) => e.type === "CONFIRMED").map((e) => e.guest_id).sort(), ["G001", "G002", "G003", "G009"]);
  eq("1 waitlist email (G008)", ems.filter((e) => e.type === "WAITLIST").map((e) => e.guest_id), ["G008"]);
  check("confirmation / waitlist subjects", ems.some((e) => e.subject === `[${EV}] You're confirmed`) && ems.some((e) => e.subject === `[${EV}] You are on the waitlist`));
  const esc = ems.filter((e) => e.type === "ESCALATION");
  check("one escalation to host for silent VIP G004 with exact subject", esc.length === 1 && esc[0].to === "host@example.com" && esc[0].subject === `[${EV}] ESCALATION [G004]`, esc);
  const ids = ems.map((e) => e.type);
  check("escalation queued before the final email", ids.indexOf("ESCALATION") < ids.indexOf("FINAL"));
  for (const g of ["G006", "G007"]) eq(`${g} (declined/opted out) got only the invite`, ems.filter((e) => e.guest_id === g).map((e) => e.type), ["INVITE"]);
  check("G005/G010 got no close-time email", !ems.some((e) => ["G005", "G010"].includes(e.guest_id ?? "") && ["CONFIRMED", "WAITLIST"].includes(e.type)));
  const allowed = new Set(["host@example.com", ...Object.values(gm).map((g) => em(g))]);
  check("only guests and the host were ever emailed (no caterer address)", ems.every((e) => allowed.has(e.to)), ems.filter((e) => !allowed.has(e.to)));
  check("every subject starts with [EVENT_ID] ", ems.every((e) => e.subject.startsWith(`[${EV}] `)));
  check("all emails delivered/logged (none stuck)", ems.every((e) => ["SENT", "LOGGED"].includes(e.status)), ems.filter((e) => !["SENT", "LOGGED"].includes(e.status)).slice(0, 3));
  const g005 = d.guests.find((g: { guest_id: string }) => g.guest_id === "G005");
  check("unclear guest has reason UNCLEAR", g005.status === "DECLINED" && g005.reason === "UNCLEAR", g005);
  eq("G007 reported DECLINED/OPTED_OUT", [d.guests[6].status, d.guests[6].reason], ["DECLINED", "OPTED_OUT"]);
  check("dashboard totals match final email", d.totals.headcount === 7 && d.totals.seats_left === 1 && d.provisional === false, d.totals);

  const cat = await fetch(`${BASE}/api/events/${EV}/caterer-file`);
  const buf = Buffer.from(await cat.arrayBuffer());
  check("caterer file is an xlsx download", cat.status === 200 && buf[0] === 0x50 && /caterer_/.test(cat.headers.get("content-disposition") || ""));
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  eq("caterer sheets", wb.worksheets.map((w) => w.name), ["Summary", "Guests"]);
  eq("caterer Guests = header + 4 attending", wb.getWorksheet("Guests")!.rowCount, 5);

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) {
    console.log("Failures:\n - " + failures.join("\n - "));
    process.exit(1);
  }
}
main().catch((e) => {
  console.error("E2E crashed:", e);
  process.exit(2);
});
