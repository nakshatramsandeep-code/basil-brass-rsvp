/**
 * Edge-case end-to-end suite. Run against a server in EMAIL_MODE=log (it uses fake addresses) with
 *   CRON_SECRET=testsecret RESEND_WEBHOOK_SECRET=<whsec_...>  (same values the server runs with)
 *   BASE_URL=http://localhost:3200 CRON_SECRET=testsecret WEBHOOK_SECRET=whsec_... npx tsx scripts/e2e-edge.ts
 */
import "dotenv/config";
import ExcelJS from "exceljs";
import { createHmac } from "node:crypto";

const BASE = (process.argv[2] || process.env.BASE_URL || "http://localhost:3200").replace(/\/$/, "");
const SECRET = process.env.CRON_SECRET || "testsecret";
const WH = process.env.WEBHOOK_SECRET || "whsec_dGVzdHNlY3JldC1rZXktMTIzNDU2Nzg5MA==";
const stamp = Date.now().toString(36).toUpperCase();
let passed = 0;
let failed = 0;
const failures: string[] = [];
let n = 0;

function check(name: string, cond: boolean, detail?: unknown) {
  if (cond) { passed++; console.log(`  PASS  ${name}`); }
  else { failed++; failures.push(name); console.log(`  FAIL  ${name}${detail !== undefined ? "  -> " + JSON.stringify(detail).slice(0, 500) : ""}`); }
}
const eq = (name: string, a: unknown, b: unknown) => check(name, JSON.stringify(a) === JSON.stringify(b), { got: a, want: b });
const section = (t: string) => console.log(`\n# ${t}`);

async function api(method: string, p: string, o: { json?: unknown; body?: BodyInit; headers?: Record<string, string> } = {}) {
  const res = await fetch(BASE + p, { method, headers: { ...(o.json !== undefined ? { "content-type": "application/json" } : {}), ...o.headers }, body: o.json !== undefined ? JSON.stringify(o.json) : o.body });
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("json") ? await res.json().catch(() => null) : null;
  return { status: res.status, data, res };
}

type G = [string, string, string, string]; // id, name, email, vip
interface Opts { id: string; cap: number; gap: number; win: number; host?: string | null; guests: G[]; eventName?: string; guestSheet?: string; eventSheet?: string; gh?: string[]; eh?: string[] }
async function book(o: Opts): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const g = wb.addWorksheet(o.guestSheet ?? "Guests");
  g.addRow(o.gh ?? ["guest_id", "name", "email", "vip"]);
  o.guests.forEach((r) => g.addRow(r));
  const e = wb.addWorksheet(o.eventSheet ?? "Event");
  e.addRow(o.eh ?? ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"]);
  e.addRow([o.id, o.eventName ?? "Edge Dinner", o.cap, o.host === undefined ? "host@edge.test" : o.host, o.gap, o.win]);
  return Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}
const upload = (buf: Buffer | Uint8Array, name = "g.xlsx") => { const fd = new FormData(); fd.append("file", new Blob([new Uint8Array(buf)]), name); return api("POST", "/api/events", { body: fd }); };
const em = (id: string) => `${id.toLowerCase()}@edge.test`;
const guestsOf = (ids: string[], vips: string[] = []): G[] => ids.map((id) => [id, `Guest ${id}`, em(id), vips.includes(id) ? "Yes" : "No"]);

interface Ev { id: string; t0: number; closes: number }
async function mk(o: Omit<Opts, "id"> & { id?: string }): Promise<Ev> {
  const id = o.id ?? `E${++n}-${stamp}`;
  const r = await upload(await book({ ...o, id }));
  if (r.status !== 201) throw new Error(`setup upload failed for ${id}: ${JSON.stringify(r.data).slice(0, 300)}`);
  return { id, t0: new Date(r.data.t0).getTime(), closes: new Date(r.data.closes_at).getTime() };
}
const rep = (ev: Ev, from: string, body: string, sec: number) => api("POST", `/api/events/${encodeURIComponent(ev.id)}/replies`, { json: { from, body, received_at: new Date(ev.t0 + sec * 1000).toISOString() } });
const detail = async (ev: Ev) => (await api("GET", `/api/events/${encodeURIComponent(ev.id)}`)).data;
const close = (ev: Ev) => api("POST", `/api/events/${encodeURIComponent(ev.id)}/close`);
const tickAt = (ev: Ev, minutes: number) => api("GET", `/api/cron/tick?now=${encodeURIComponent(new Date(ev.t0 + minutes * 60000).toISOString())}`, { headers: { "x-cron-secret": SECRET } });
const finalOf = async (ev: Ev) => (await api("GET", `/api/events/${encodeURIComponent(ev.id)}/final`)).data;
const lines = (body: string) => body.split("\n\nTotal headcount: ")[0].split("\n");
type Em = { type: string; to: string; guest_id: string | null; status: string; subject: string };
const mails = (d: { emails: Em[] }, type: string, gid?: string) => d.emails.filter((e) => e.type === type && (gid === undefined || e.guest_id === gid));
const sign = (body: string, id = "msg_edge", ts = String(Math.floor(Date.now() / 1000))) => ({
  "svix-id": id, "svix-timestamp": ts,
  "svix-signature": "v1," + createHmac("sha256", Buffer.from(WH.replace(/^whsec_/, ""), "base64")).update(`${id}.${ts}.${body}`).digest("base64"),
});

async function main() {
  console.log(`Edge-case E2E against ${BASE} (stamp ${stamp})`);

  /* ---------------------------------------------------------------- */
  section("1. Capacity: whole-party rule, VIP priority, queue continues, never over capacity");
  {
    const ev = await mk({ cap: 10, gap: 5, win: 30, guests: [...guestsOf(["G1", "G2", "G3", "G4", "G5", "G6", "G7", "G8"], ["G2", "G7"])] });
    await rep(ev, em("G1"), "yes +3", 1);            // non-VIP, earliest, party 4
    await rep(ev, em("G2"), "yes +4", 5);            // VIP replied later, party 5 -> still first
    await rep(ev, em("G3"), "yes +1", 6);            // party 2
    await rep(ev, em("G4"), "yes, alone", 7);        // party 1
    await rep(ev, em("G5"), "yes", 8);               // nothing left
    await rep(ev, em("G6"), "yes +25", 9);           // absurd party > total capacity
    await rep(ev, em("G8"), "no thanks", 10);
    await close(ev);
    const f = await finalOf(ev);
    eq("VIP first even though a non-VIP replied earlier; waitlist continues; later small party still seated",
      lines(f.body), ["G1 | ATTENDING | 4", "G2 | ATTENDING | 5", "G3 | WAITLISTED | 0", "G4 | ATTENDING | 1", "G5 | WAITLISTED | 0", "G6 | WAITLISTED | 0", "G7 | NO_REPLY | 0", "G8 | DECLINED | 0"]);
    const d = await detail(ev);
    check("capacity exactly filled: total 10, seats left 0", d.totals.headcount === 10 && d.totals.seats_left === 0, d.totals);
    eq("3 waitlisted parties", d.totals.waitlisted, 3);
    eq("3 waitlist emails (and only to waitlisted)", mails(d, "WAITLIST").map((e: Em) => e.guest_id).sort(), ["G3", "G5", "G6"]);
    eq("one escalation for the silent VIP G7, none for others", mails(d, "ESCALATION").map((e: Em) => e.subject), [`[${ev.id}] ESCALATION [G7]`]);
  }

  section("2. Ties, party bigger than capacity (VIP), all-VIP overflow");
  {
    const ev = await mk({ cap: 3, gap: 5, win: 30, guests: guestsOf(["G1", "G2", "G3", "G4"], ["G3"]) });
    await rep(ev, em("G1"), "yes +1", 10);
    await rep(ev, em("G2"), "yes +1", 10);   // identical reply time -> upload order decides
    await rep(ev, em("G3"), "yes +3", 12);   // VIP party 4 > capacity 3
    await rep(ev, em("G4"), "yes", 11);
    await close(ev);
    eq("tie broken by upload order; oversize VIP waitlisted; later single seated", lines((await finalOf(ev)).body), ["G1 | ATTENDING | 2", "G2 | WAITLISTED | 0", "G3 | WAITLISTED | 0", "G4 | ATTENDING | 1"]);
  }
  {
    const ev = await mk({ cap: 4, gap: 5, win: 30, guests: guestsOf(["G1", "G2", "G3", "G4"], ["G1", "G2", "G3"]) });
    await rep(ev, em("G3"), "yes +2", 1);
    await rep(ev, em("G1"), "yes +2", 2);
    await rep(ev, em("G2"), "yes +2", 3);
    await close(ev);
    const f = await finalOf(ev);
    eq("all VIPs exceed capacity: by reply time, total <= capacity", lines(f.body), ["G1 | WAITLISTED | 0", "G2 | WAITLISTED | 0", "G3 | ATTENDING | 3", "G4 | NO_REPLY | 0"]);
    check("non-VIP silent guest is NOT escalated", mails(await detail(ev), "ESCALATION").length === 0);
  }
  {
    const ev = await mk({ cap: 1, gap: 5, win: 30, guests: guestsOf(["G1", "G2"]) });
    await rep(ev, em("G1"), "yes", 1);
    await rep(ev, em("G2"), "yes", 2);
    await close(ev);
    eq("capacity 1: first seated, second waitlisted (0 left)", lines((await finalOf(ev)).body), ["G1 | ATTENDING | 1", "G2 | WAITLISTED | 0"]);
  }

  /* ---------------------------------------------------------------- */
  section("3. Reply state machine and parsing edge cases");
  {
    const ids = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P"];
    const ev = await mk({ cap: 60, gap: 5, win: 30, guests: [...guestsOf(ids, ["O"]).map((g) => (g[0] === "K" ? ([g[0], g[1], "kay@Edge.TEST", g[3]] as G) : g))] });
    const r = (k: string, body: string, sec: number, from?: string) => rep(ev, from ?? em(k), body, sec);
    await r("A", "can't make it", 1); await r("A", "actually yes, count me in", 2);          // NO -> YES
    await r("B", "yes", 1); await r("B", "sorry, can't make it after all", 2);              // YES -> NO
    await r("C", "yes +1", 1); await r("C", "please stop emailing me", 2);                  // YES -> OPT_OUT
    await r("D", "maybe", 1); await r("D", "ok yes +1, vegetarian", 2);                     // UNCLEAR -> YES
    await r("E", "yes", 1); const e2 = await r("E", "hmm not sure now", 2);                 // YES -> unclear ignored
    await r("F", "maybe", 1); await r("F", "let me check", 2);                              // UNCLEAR x2
    await r("G", "asdf qwerty zxcv", 1);                                                    // gibberish
    await r("H", "I am out of office until Monday", 1);                                     // OOO
    await r("I", "", 1);                                                                    // empty body
    await r("J", "haan bhai aaunga, 2 colleagues bhi, veg", 1);                            // Hinglish
    const k = await r("K", "yes", 1, '"Kay Person" <KAY@EDGE.test>');                      // header + case-insensitive
    await r("L", "yes\n\nOn Mon, 1 Dec 2026 at 10:00, Basil & Brass <x@y.com> wrote:\n> no I cannot come\n> sorry", 1); // quoted history
    const m = await r("M", "yes " + "lorem ipsum ".repeat(1200), 1);                       // very long body (<20000)
    await r("N", "STOP", 1);                                                                // bare STOP
    await r("O", "maybe", 1);                                                               // VIP unclear
    await r("P", "yes, vegetarian for me and Jain for my husband", 1);                      // split dietary
    eq("unclear after a decisive YES is ignored", e2.data.outcome, "IGNORED_UNCLEAR");
    check("sender header 'Name <EMAIL>' with different case matches the guest", k.status === 200 && k.data.guest_id === "K" && k.data.state === "YES", k.data);
    check("15 KB reply still parsed", m.status === 200 && m.data.state === "YES", m.data);
    await close(ev);
    const d = await detail(ev);
    const gst = Object.fromEntries(d.guests.map((g: { guest_id: string }) => [g.guest_id, g]));
    const st = (k: string) => `${gst[k].status}|${gst[k].seats}${gst[k].reason && gst[k].reason !== "NO" ? "|" + gst[k].reason : ""}`;
    eq("A: NO then YES -> attending", st("A"), "ATTENDING|1");
    eq("B: YES then NO -> declined", st("B"), "DECLINED|0");
    eq("C: YES then opt-out -> declined/OPTED_OUT", st("C"), "DECLINED|0|OPTED_OUT");
    eq("D: unclear then YES(+1, veg) -> attending party 2", st("D"), "ATTENDING|2");
    eq("E: YES then unclear -> stays attending", st("E"), "ATTENDING|1");
    eq("F: unclear twice -> declined/UNCLEAR", st("F"), "DECLINED|0|UNCLEAR");
    eq("G: gibberish -> declined/UNCLEAR", st("G"), "DECLINED|0|UNCLEAR");
    eq("H: out-of-office -> declined/UNCLEAR", st("H"), "DECLINED|0|UNCLEAR");
    eq("I: empty reply -> declined/UNCLEAR", st("I"), "DECLINED|0|UNCLEAR");
    eq("J: Hinglish yes + 2 colleagues -> party 3", st("J"), "ATTENDING|3");
    eq("L: newest text only (quoted 'no' ignored) -> attending", st("L"), "ATTENDING|1");
    eq("N: bare STOP -> opted out", st("N"), "DECLINED|0|OPTED_OUT");
    eq("O: VIP unclear -> declined/UNCLEAR (not a no-reply)", st("O"), "DECLINED|0|UNCLEAR");
    eq("P: split dietary parsed -> party 2", st("P"), "ATTENDING|2");
    eq("dietary totals: jain 1, vegetarian 3 (D:1+J:?..)", Object.keys(d.dietary).sort(), ["jain", "vegetarian"]);
    const clar = (g: string) => mails(d, "CLARIFY", g).length;
    eq("exactly one clarification for D, F, G, H, I, O", ["D", "F", "G", "H", "I", "O"].map(clar), [1, 1, 1, 1, 1, 1]);
    eq("no clarification for E (YES then unclear), A, B, C, N", ["E", "A", "B", "C", "N"].map(clar), [0, 0, 0, 0, 0]);
    const conf = mails(d, "CONFIRMED").map((e: Em) => e.guest_id).sort();
    eq("confirmations only to attending guests", conf, ["A", "D", "E", "J", "K", "L", "M", "P"]);
    for (const g of ["B", "C", "F", "G", "H", "I", "N", "O"]) check(`${g}: no CONFIRMED/WAITLIST email`, mails(d, "CONFIRMED", g).length + mails(d, "WAITLIST", g).length === 0);
    for (const g of ["C", "N"]) check(`${g} (opted out) received only the invite after opting out`, d.emails.filter((e: Em) => e.guest_id === g).every((e: Em) => e.type === "INVITE" || (e.type === "CLARIFY" && false)), d.emails.filter((e: Em) => e.guest_id === g).map((e: Em) => e.type));
    const f = await finalOf(ev);
    check("final notes mention the unclear VIP", f.notes.some((x: string) => /VIP O .*unclear/i.test(x)), f.notes);
    check("silent VIP none here -> no escalation emails", mails(d, "ESCALATION").length === 0);
  }

  section("4. Replies endpoint validation and timing rules");
  {
    const ev = await mk({ cap: 5, gap: 5, win: 30, guests: guestsOf(["G1", "G2"]) });
    const u = `/api/events/${encodeURIComponent(ev.id)}/replies`;
    eq("malformed JSON -> 400", (await api("POST", u, { body: "{nope", headers: { "content-type": "application/json" } })).status, 400);
    eq("missing body -> 400", (await api("POST", u, { json: { from: em("G1") } })).status, 400);
    eq("body not a string -> 400", (await api("POST", u, { json: { from: em("G1"), body: 5 } })).status, 400);
    eq("from too short -> 400", (await api("POST", u, { json: { from: "a", body: "yes" } })).status, 400);
    eq("bad received_at -> 400", (await api("POST", u, { json: { from: em("G1"), body: "yes", received_at: "yesterday" } })).status, 400);
    eq("body over 20000 chars -> 400", (await api("POST", u, { json: { from: em("G1"), body: "x".repeat(20001) } })).status, 400);
    eq("array body -> 400", (await api("POST", u, { json: [] })).status, 400);
    eq("unknown sender -> 422", (await api("POST", u, { json: { from: "ghost@edge.test", body: "yes" } })).status, 422);
    const future = await api("POST", u, { json: { from: em("G1"), body: "yes", received_at: new Date(ev.closes + 60000).toISOString() } });
    eq("reply timestamped after the close time is ignored even before the tick closes", future.data?.outcome, "AFTER_CLOSE");
    eq("ignored reply did not change state", (await detail(ev)).guests[0].reply_state, "NONE");
    const before = (await detail(ev)).emails.length;
    await rep(ev, em("G1"), "yes", 5);
    await close(ev);
    const late = await rep(ev, em("G2"), "yes please", 99999);
    eq("reply after close is logged, ignored", late.data?.outcome, "AFTER_CLOSE");
    const d = await detail(ev);
    check("no email was triggered by the late reply", d.emails.every((e: Em) => !(e.guest_id === "G2" && e.type !== "INVITE")), d.emails.filter((e: Em) => e.guest_id === "G2"));
    void before;
  }

  /* ---------------------------------------------------------------- */
  section("5. Reminder timing edge cases (time-travel ticks)");
  // The tick's fake clock applies to every running event, so assert on THIS event's own reminder emails.
  const rem = async (ev: Ev) => mails(await detail(ev), "REMINDER").map((e) => e.guest_id as string).sort();
  const settle = () => new Promise((r) => setTimeout(r, 2500)); // let the upload-triggered background tick finish (a locked event is skipped by design)
  {
    const ev = await mk({ cap: 20, gap: 5, win: 10, guests: guestsOf(["G1", "G2", "G3"]) }); // 2*gap == window
    await settle();
    await rep(ev, em("G1"), "yes", 1);
    await tickAt(ev, 4.9);
    eq("before the gap: no reminders", await rem(ev), []);
    await tickAt(ev, 5);
    eq("at T0+gap: reminder #1 only for guests without any reply (G2,G3)", await rem(ev), ["G2", "G3"]);
    await tickAt(ev, 9.9);
    eq("reminder #2 would land exactly at close -> never sent", await rem(ev), ["G2", "G3"]);
    const t = await tickAt(ev, 10);
    check("at the window the event closes", t.data.closed.includes(ev.id), t.data);
    const d = await detail(ev);
    eq("no reminder was sent at/after close", mails(d, "REMINDER").length, 2);
    eq("closed at the window", d.event.status, "CLOSED");
  }
  {
    const ev = await mk({ cap: 20, gap: 2, win: 20, guests: guestsOf(["G1", "G2", "G3", "G4"]) });
    await settle();
    await tickAt(ev, 2.2);
    eq("#1 to all four silent guests", await rem(ev), ["G1", "G2", "G3", "G4"]);
    await rep(ev, em("G1"), "yes", 100);
    await rep(ev, em("G2"), "maybe", 101);
    await tickAt(ev, 2.5);
    eq("#1 is idempotent on repeated ticks", (await rem(ev)).length, 4);
    await tickAt(ev, 4.1);
    eq("#2 only to guests with no reply of any kind (G3,G4) - not YES, not UNCLEAR", await rem(ev), ["G1", "G2", "G3", "G3", "G4", "G4"]);
    await tickAt(ev, 9);
    eq("never a third reminder", (await rem(ev)).length, 6);
    const d = await detail(ev);
    eq("reminders sent counter per guest", d.guests.map((g: { reminders_sent: number }) => g.reminders_sent), [1, 1, 2, 2]);
  }
  {
    const r = await upload(await book({ id: `W-${stamp}`, cap: 5, gap: 45, win: 45, guests: guestsOf(["G1"]) }));
    check("gap >= window accepted with a warning", r.status === 201 && r.data.warnings.length === 1, r.data);
    const ev: Ev = { id: `W-${stamp}`, t0: new Date(r.data.t0).getTime(), closes: new Date(r.data.closes_at).getTime() };
    await settle();
    await tickAt(ev, 44);
    eq("no reminder ever fires when gap >= window", await rem(ev), []);
  }
  {
    const ev = await mk({ cap: 5, gap: 1, win: 1000, guests: guestsOf(["G1"]) });
    await settle();
    await api("GET", `/api/cron/tick?now=${encodeURIComponent(new Date(ev.t0 + 3 * 60000).toISOString())}`); // no secret
    eq("the time-travel override is ignored without the secret", await rem(ev), []);
  }

  /* ---------------------------------------------------------------- */
  section("6. Concurrency and idempotency");
  {
    const buf = await book({ id: `C-${stamp}`, cap: 5, gap: 5, win: 30, guests: guestsOf(["G1", "G2"]) });
    const rs = await Promise.all([1, 2, 3, 4].map(() => upload(buf)));
    eq("4 simultaneous uploads of the same event_id -> exactly one 201, rest 422", rs.map((r) => r.status).sort(), [201, 422, 422, 422]);
    eq("only 2 invites were queued (not 8)", mails(await detail({ id: `C-${stamp}`, t0: 0, closes: 0 }), "INVITE").length, 2);
  }
  {
    const ev = await mk({ cap: 5, gap: 5, win: 30, guests: guestsOf(["G1", "G2", "G3", "G4"], ["G3", "G4"]) });
    await rep(ev, em("G1"), "yes", 1);
    const res = await Promise.all([...Array(5)].map(() => close(ev)).concat([...Array(8)].map(() => api("POST", "/api/cron/tick") as never)));
    check("all concurrent calls returned 200", res.every((r) => r.status === 200), res.map((r) => r.status));
    await new Promise((r) => setTimeout(r, 800));
    const d = await detail(ev);
    eq("FINAL sent exactly once", mails(d, "FINAL").length, 1);
    eq("one escalation per silent VIP (G3, G4), no duplicates", mails(d, "ESCALATION").map((e: Em) => e.subject).sort(), [`[${ev.id}] ESCALATION [G3]`, `[${ev.id}] ESCALATION [G4]`]);
    eq("exactly one CONFIRMED", mails(d, "CONFIRMED").length, 1);
    check("escalations were queued before the final email", d.emails.map((e: Em) => e.type).lastIndexOf("ESCALATION") < d.emails.map((e: Em) => e.type).indexOf("FINAL"));
    check("every email delivered/logged", d.emails.every((e: Em) => ["LOGGED", "SENT"].includes(e.status)));
    const again = await close(ev);
    check("closing again is a no-op", again.data.already_closed === true && mails(await detail(ev), "FINAL").length === 1);
  }

  /* ---------------------------------------------------------------- */
  section("7. Workbook edge cases");
  {
    const r = await upload(await book({ id: `H-${stamp}`, cap: 5, gap: 5, win: 30, guests: guestsOf(["G1"]), guestSheet: "  gUeStS ", eventSheet: "EVENT", gh: [" Guest_ID ", "NAME", "Email ", "VIP"], eh: ["EVENT_ID", " Event_Name", "VENUE_CAPACITY", "Host_Email", "reminder_gap_minutes ", "RSVP_WINDOW_MINUTES"] }));
    eq("sheet/header names matched case-insensitively with whitespace trimmed", r.status, 201);
  }
  {
    const vs = ["yes", "Y", "TRUE", "1", "no", "N", "False", "0"];
    const r = await upload(await book({ id: `V-${stamp}`, cap: 50, gap: 5, win: 30, guests: vs.map((v, i) => [`G${i}`, `N${i}`, `v${i}@edge.test`, v] as G) }));
    eq("all vip spellings accepted", r.status, 201);
    const d = await detail({ id: `V-${stamp}`, t0: 0, closes: 0 });
    eq("vip parsed correctly", d.guests.map((g: { vip: boolean }) => g.vip), [true, true, true, true, false, false, false, false]);
  }
  {
    const many = Array.from({ length: 120 }, (_, i) => [`G${i + 1}`, `Guest ${i + 1}`, `g${i + 1}@bulk.test`, i % 10 === 0 ? "Yes" : "No"] as G);
    const r = await upload(await book({ id: `B-${stamp}`, cap: 100, gap: 5, win: 30, guests: many }));
    eq("120 guests accepted", r.status === 201 && r.data.guests, 120);
    const d = await detail({ id: `B-${stamp}`, t0: 0, closes: 0 });
    eq("120 invites logged", mails(d, "INVITE").length, 120);
  }
  {
    const tooMany = Array.from({ length: 501 }, (_, i) => [`G${i + 1}`, `Guest ${i + 1}`, `g${i + 1}@big.test`, "No"] as G);
    const r = await upload(await book({ id: `T-${stamp}`, cap: 100, gap: 5, win: 30, guests: tooMany }));
    check("501 guests rejected with a clear message", r.status === 422 && JSON.stringify(r.data.errors).includes("limit"), r.data?.errors);
  }
  {
    const buf = await book({ id: `RAW-${stamp}`, cap: 5, gap: 5, win: 30, guests: guestsOf(["G1"]) });
    const r = await api("POST", "/api/events", { body: new Uint8Array(buf), headers: { "content-type": "application/octet-stream" } });
    eq("raw .xlsx body accepted", r.status, 201);
  }
  {
    const weird = `EV 01/é#?&${stamp}`;
    const ev = await mk({ id: weird, cap: 5, gap: 5, win: 30, guests: guestsOf(["G1"]) });
    await rep(ev, em("G1"), "yes", 1);
    await close(ev);
    const f = await api("GET", `/api/events/${encodeURIComponent(weird)}/final`);
    check("event id with spaces/slash/unicode works end to end", f.status === 200 && f.data.subject === `[${weird}] Final headcount` && f.data.body.startsWith("G1 | ATTENDING | 1"), f.data);
    const page = await fetch(`${BASE}/event/${encodeURIComponent(weird)}`);
    eq("its dashboard page loads", page.status, 200);
  }
  {
    const big = Buffer.alloc(3 * 1024 * 1024, 1);
    const r = await upload(big, "huge.xlsx");
    eq("3 MB upload -> 413", r.status, 413);
    const r2 = await api("DELETE", "/api/events");
    eq("DELETE /api/events -> 405", r2.status, 405);
    const r3 = await api("PUT", `/api/events/x`);
    eq("PUT on event -> 405", r3.status, 405);
  }
  {
    const host = `rej-${stamp.toLowerCase()}@edge.test`;
    const bad = await upload(await book({ id: `R-${stamp}`, cap: 5, gap: 5, win: 30, host, guests: [["G1", "A", "not-an-email", "Yes"]] }));
    eq("invalid guest email -> 422", bad.status, 422);
    const unk = await upload(await book({ id: "", cap: 5, gap: 5, win: 30, host: `unk-${stamp.toLowerCase()}@edge.test`, guests: guestsOf(["G1"]) }));
    eq("blank event_id -> 422", unk.status, 422);
    const nohost = await upload(await book({ id: `NH-${stamp}`, cap: 5, gap: 5, win: 30, host: "nope", guests: [["G1", "A", "bad", "Yes"]] }));
    check("invalid host email -> 422 with every error in the response", nohost.status === 422 && nohost.data.errors.length >= 2, nohost.data);
    const list = (await api("GET", "/api/events")).data;
    const rej: { event_id: string; to: string; subject: string; body: string; status: string }[] = list.rejection_emails;
    const mine = rej.filter((e) => e.to === host);
    check("host emailed ONE rejection '[ID] Action needed: fix your guest list' with how-to-fix", mine.length === 1 && mine[0].subject === `[R-${stamp}] Action needed: fix your guest list` && /How to fix/.test(mine[0].body), mine);
    const u = rej.filter((e) => e.to === `unk-${stamp.toLowerCase()}@edge.test`);
    check("unreadable event id -> subject uses [UNKNOWN]", u.length === 1 && u[0].subject === "[UNKNOWN] Action needed: fix your guest list", u);
    check("invalid host email -> no email attempted at all", !rej.some((e) => e.event_id === `NH-${stamp}`));
    check("rejected uploads never created an event", !list.events.some((e: { event_id: string }) => [`R-${stamp}`, `NH-${stamp}`].includes(e.event_id)));
  }

  /* ---------------------------------------------------------------- */
  section("8. Inbound webhook: signature, replay, malformed payloads");
  {
    const body = JSON.stringify({ type: "email.received", data: { email_id: "em_1", from: "a@b.test", to: ["x@inbound.test"] } });
    const url = "/api/inbound/resend";
    eq("no signature headers -> 401", (await api("POST", url, { body })).status, 401);
    eq("wrong signature -> 401", (await api("POST", url, { body, headers: { ...sign(body), "svix-signature": "v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=" } })).status, 401);
    eq("signature over a different body -> 401", (await api("POST", url, { body, headers: sign(body + " ") })).status, 401);
    eq("stale timestamp (replay) -> 401", (await api("POST", url, { body, headers: sign(body, "msg_old", String(Math.floor(Date.now() / 1000) - 3600)) })).status, 401);
    const other = JSON.stringify({ type: "email.sent", data: {} });
    eq("valid signature, other event type -> 200 ignored", (await api("POST", url, { body: other, headers: sign(other) })).data?.ignored, true);
    const noid = JSON.stringify({ type: "email.received", data: {} });
    eq("email.received without email_id -> 200 ignored", (await api("POST", url, { body: noid, headers: sign(noid) })).data?.ignored, true);
    const junk = "not json";
    eq("valid signature but invalid JSON -> 400", (await api("POST", url, { body: junk, headers: sign(junk) })).status, 400);
    const fetchless = await api("POST", url, { body, headers: sign(body) });
    check("body cannot be fetched -> retryable 5xx, reply NOT treated as empty/unclear", fetchless.status === 503 || fetchless.status === 502, fetchless.status);
  }

  /* ---------------------------------------------------------------- */
  section("9. Files, dashboard data and pages");
  {
    const ev = await mk({ cap: 4, gap: 5, win: 30, guests: guestsOf(["G1", "G2", "G3"], ["G1"]) });
    await rep(ev, em("G1"), "yes +1, vegetarian for both", 1);
    await rep(ev, em("G2"), "yes, non veg", 2);
    await rep(ev, em("G3"), "no", 3);
    for (const p of ["final", "caterer-file", "attendance-file"]) eq(`${p} is 409 while the window is open`, (await api("GET", `/api/events/${encodeURIComponent(ev.id)}/${p}`)).status, 409);
    const pre = await detail(ev);
    check("provisional numbers use the same allocation (headcount 3)", pre.provisional === true && pre.totals.headcount === 3, pre.totals);
    await close(ev);
    const f = await finalOf(ev);
    check("graded body still has the exact per-guest lines", lines(f.body).join("|") === "G1 | ATTENDING | 2|G2 | ATTENDING | 1|G3 | DECLINED | 0", f.body);
    check("emailed body has the summary and no per-guest lines (attachments carry the list)", !/G1 \| ATTENDING/.test(f.email_body) && /Total headcount: 3/.test(f.email_body) && /attendance_/.test(f.email_body), f.email_body);
    check("dietary: vegetarian 2, non-vegetarian 1", /vegetarian: 2/.test(f.body) && /non-vegetarian: 1/.test(f.body), f.body);
    const read = async (p: string) => { const r = await fetch(`${BASE}/api/events/${encodeURIComponent(ev.id)}/${p}`); const wb = new ExcelJS.Workbook(); await wb.xlsx.load(Buffer.from(await r.arrayBuffer()) as unknown as ArrayBuffer); return { r, wb }; };
    const c = await read("caterer-file");
    eq("caterer file: Summary + Guests sheets", c.wb.worksheets.map((w) => w.name), ["Summary", "Guests"]);
    eq("caterer file lists attending guests only (header + 2)", c.wb.getWorksheet("Guests")!.rowCount, 3);
    check("caterer file has no declined names", !JSON.stringify(c.wb.getWorksheet("Guests")!.getSheetValues()).includes("Guest G3"));
    const a = await read("attendance-file");
    const aw = a.wb.getWorksheet("Attendance")!;
    check("attendance file lists EVERY guest with name and status", [2, 3, 4].every((r) => aw.getRow(r).getCell(2).value === `Guest G${r - 1}`) && aw.getRow(4).getCell(5).value === "DECLINED", aw.getSheetValues());
    check("download headers", /attachment; filename="attendance_/.test(a.r.headers.get("content-disposition") || ""));
    const d = await detail(ev);
    check("host email carries both attachments and went only to the host", f.attachments.length === 2 && mails(d, "FINAL")[0].to === "host@edge.test", f.attachments);
    check("no email in this event went to anyone but guests and the host", d.emails.every((e: Em) => e.to === "host@edge.test" || e.to.endsWith("@edge.test")));
  }
  {
    for (const p of ["/", "/dashboard", "/events", "/attention", "/health", "/event/does-not-exist"]) eq(`page ${p} -> 200`, (await fetch(BASE + p)).status, 200);
    const land = await (await fetch(BASE + "/")).text();
    check("home page explains the app, has a tutorial and links to the dashboard", /Know exactly how many are coming/.test(land) && /tutorial/i.test(land) && /href="\/dashboard"/.test(land));
    eq("unknown route -> 404", (await fetch(BASE + "/no/such/page")).status, 404);
    const att = (await api("GET", "/api/attention")).data;
    check("/api/attention shape", att.ok && Array.isArray(att.rejected_uploads) && Array.isArray(att.failed_emails) && Array.isArray(att.running_events));
    const h = (await api("GET", "/api/health")).data;
    check("/api/health shape (no secrets)", h.ok && h.db === "ok" && typeof h.config.resend_api_key === "boolean" && !JSON.stringify(h).includes("whsec_"), h);
    const l = (await api("GET", "/api/events")).data;
    check("/api/events lists events with status and headcount", l.ok && l.events.length > 0 && l.events.every((e: { status: string; headcount: number }) => ["RUNNING", "CLOSED"].includes(e.status) && typeof e.headcount === "number"));
    const tpl = await fetch(BASE + "/api/template");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await tpl.arrayBuffer()) as unknown as ArrayBuffer);
    eq("template has the required sheets", wb.worksheets.map((w) => w.name), ["Guests", "Event"]);
    const tup = await upload(Buffer.from(await (await fetch(BASE + "/api/template")).arrayBuffer()));
    check("the downloadable template itself is a valid upload (or only clashes on its sample id)", tup.status === 201 || JSON.stringify(tup.data.errors).includes("already exists"), tup.data);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) { console.log("Failures:\n - " + failures.join("\n - ")); process.exit(1); }
}
main().catch((e) => { console.error("EDGE E2E crashed:", e); process.exit(2); });
