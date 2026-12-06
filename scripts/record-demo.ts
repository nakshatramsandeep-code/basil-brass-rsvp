/**
 * Records the demo walkthrough (silent) with your installed Chrome, plus a timed narration script.
 *   BASE_URL=http://localhost:3300 CRON_SECRET=demosecret npx tsx scripts/record-demo.ts
 * Run it against a server in EMAIL_MODE=log on a disposable database.
 * Outputs in demo/: basil-brass-demo-silent.mp4, timeline.json, narration-script.txt
 * Then record your own voice with:  npm run demo:studio
 */
import ExcelJS from "exceljs";
import { chromium, type Page } from "playwright-core";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const BASE = (process.env.BASE_URL || "http://localhost:3300").replace(/\/$/, "");
const SECRET = process.env.CRON_SECRET || "demosecret";
const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "demo");
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------- the narration, in the order it is spoken ----------
 * Each scene lasts at least as long as a calm human needs to read its line (about 2.4 words a second). */
export const LINES: Record<string, string> = {
  intro: "This is Basil and Brass RSVP headcount. Upload one Excel guest list, and nobody has to chase a guest.",
  home: "This is the home page. There's no login, just drag in a guest list.",
  bad1: "First, a broken file. Every problem is listed at once, with the sheet, row, column, and how to fix it.",
  bad2: "Nothing is sent to any guest. The host gets the same list by email.",
  good1: "Now the corrected file: ten guests, capacity eight, with VIPs and plus-ones.",
  good2: "It's accepted, and invitations go out straight away.",
  event1: "The event page shows a live countdown to the end of the window, and all ten invitations in the email log.",
  replies1: "Guests reply in their own words: plus-ones, dietary needs, even Hinglish. The latest clear answer wins.",
  replies2: "A maybe gets exactly one clarifying email, and an opt-out is never emailed again.",
  reminders1: "Reminders go only to guests who haven't replied, and never more than two.",
  close1: "When the window closes, VIPs are seated first, and a party is seated only if it fits whole.",
  close2: "Seven of eight seats are filled. The party of three is waitlisted, and the silent VIP is escalated to the host.",
  files1: "The host's final email carries the headcount, an attendance sheet, and a caterer file. Nothing is ever sent to a caterer.",
  pages: "All events, needs attention, and system health round it out.",
  outro: "Basil and Brass: a reliable headcount, with zero chasing. Thanks for watching.",
};
const WORDS_PER_SEC = 1.55; // relaxed spoken pace including natural pauses
const readSecs = (t: string) => t.trim().split(/\s+/).length / WORDS_PER_SEC;
const cues: { key: string; at: number }[] = []; // wall-clock ms when each line starts

/* ---------- overlay helpers (re-applied after every navigation) ---------- */
const OVERLAY = `
(() => {
  if (window.__demo || !document.documentElement) return;
  const css = document.createElement('style');
  css.textContent = \`
   #__cap{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);max-width:1040px;width:max-content;z-index:2147483646;
     background:rgba(17,24,39,.94);color:#fff;font:600 21px/1.35 system-ui,Segoe UI,sans-serif;padding:14px 24px;border-radius:14px;
     box-shadow:0 10px 30px rgba(0,0,0,.35);text-align:center;opacity:0;transition:opacity .35s}
   #__cap.on{opacity:1}
   #__cur{position:fixed;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:rgba(239,68,68,.55);border:2px solid #fff;
     z-index:2147483647;pointer-events:none;transition:transform .12s;left:-50px;top:-50px}
   #__cur.down{transform:scale(1.6);background:rgba(239,68,68,.85)}
   #__card{position:fixed;inset:0;z-index:2147483645;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;text-align:center;
     background:linear-gradient(135deg,#17361f,#1f6b47 60%,#2f8f5e);color:#fff;font-family:Georgia,'Times New Roman',serif;padding:60px;opacity:0;transition:opacity .5s;pointer-events:none}
   #__card.on{opacity:1}
   #__card h1{font-size:64px;line-height:1.1;margin:0}
   #__card p{font:500 26px/1.4 system-ui,Segoe UI,sans-serif;margin:0;max-width:980px;color:#d7efe0}
   #__card small{font:500 18px system-ui,sans-serif;color:#b7dcc5;margin-top:10px}
  \`;
  document.documentElement.appendChild(css);
  const cap = document.createElement('div'); cap.id='__cap'; document.documentElement.appendChild(cap);
  const cur = document.createElement('div'); cur.id='__cur'; document.documentElement.appendChild(cur);
  const card = document.createElement('div'); card.id='__card'; document.documentElement.appendChild(card);
  addEventListener('mousemove', e => { cur.style.left=e.clientX+'px'; cur.style.top=e.clientY+'px'; }, true);
  addEventListener('mousedown', () => cur.classList.add('down'), true);
  addEventListener('mouseup', () => cur.classList.remove('down'), true);
  window.__demo = true;
  window.__say = (t) => { cap.textContent = t || ''; cap.classList.toggle('on', !!t); };
  window.__card = (h, p, s) => { card.innerHTML = h ? '<h1>'+h+'</h1><p>'+(p||'')+'</p><small>'+(s||'')+'</small>' : ''; card.classList.toggle('on', !!h); };
})();`;

let currentCaption = "";
async function prep(page: Page) {
  await page.evaluate(OVERLAY).catch(() => undefined);
  // a full page navigation wipes the overlay: put the caption back
  if (currentCaption) await page.evaluate((t) => (window as unknown as { __say: (s: string) => void }).__say?.(t), currentCaption).catch(() => undefined);
}
type Opts = { min?: number; during?: () => Promise<void> };

/** Show a caption and (optionally) run actions while the line is being spoken. Never ends before the line could be read. */
async function say(page: Page, text: string, voice: string | null, o: Opts = {}) {
  currentCaption = text;
  await prep(page);
  await page.evaluate((t) => (window as unknown as { __say: (s: string) => void }).__say(t), text);
  if (voice) cues.push({ key: voice, at: Date.now() });
  const need = Math.max(o.min ?? 2.5, voice ? readSecs(LINES[voice]) + 1.2 : 0) * 1000;
  await Promise.all([o.during ? o.during() : Promise.resolve(), sleep(need)]);
}
async function card(page: Page, h: string, p: string, s: string, voice: string) {
  currentCaption = "";
  await prep(page);
  await page.evaluate(([a, b, c]) => (window as unknown as { __card: (...x: string[]) => void }).__card(a, b, c), [h, p, s]);
  cues.push({ key: voice, at: Date.now() });
  await sleep((readSecs(LINES[voice]) + 2) * 1000);
  await page.evaluate(() => (window as unknown as { __card: (...x: string[]) => void }).__card(""));
  await sleep(500);
}
async function scrollTo(page: Page, y: number, wait = 1500) {
  await page.evaluate((top) => window.scrollTo({ top, behavior: "smooth" }), y);
  await sleep(wait);
}
async function moveClick(page: Page, selector: string) {
  const el = page.locator(selector).first();
  await el.scrollIntoViewIfNeeded();
  const box = await el.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 24 });
    await sleep(300);
  }
  await el.click();
}
const ready = async (page: Page) => {
  await page.waitForSelector('[data-testid="headcount"]', { timeout: 30000 });
  await sleep(1200);
  await prep(page);
};

/* ---------- data helpers ---------- */
async function api(method: string, p: string, json?: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(BASE + p, { method, headers: { ...(json ? { "content-type": "application/json" } : {}), ...headers }, body: json ? JSON.stringify(json) : undefined });
  return r.json().catch(() => ({}));
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

async function main() {
  const stamp = Date.now().toString(36).toUpperCase().slice(-5);
  const EV = `EV-DINNER-${stamp}`;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path.join(ROOT, "fixtures", "happy-path.xlsx"));
  wb.getWorksheet("Event")!.getRow(2).getCell(1).value = EV;
  wb.getWorksheet("Event")!.getRow(2).getCell(2).value = "Annual Client Dinner";
  const goodFile = path.join(os.tmpdir(), `guest-list-${stamp}.xlsx`);
  await wb.xlsx.writeFile(goodFile);
  const badFile = path.join(ROOT, "fixtures", "broken-many-problems.xlsx");

  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--force-device-scale-factor=1", "--hide-scrollbars"] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();

  // screencast -> JPEG frames with timestamps (stitched with ffmpeg at the end)
  const framesDir = fs.mkdtempSync(path.join(os.tmpdir(), "bb-frames-"));
  const frames: { file: string; t: number }[] = [];
  const cdp = await ctx.newCDPSession(page);
  cdp.on("Page.screencastFrame", (f: { data: string; sessionId: number; metadata: { timestamp?: number } }) => {
    const file = path.join(framesDir, `f${String(frames.length).padStart(6, "0")}.jpg`);
    fs.writeFileSync(file, Buffer.from(f.data, "base64"));
    frames.push({ file, t: f.metadata.timestamp ?? Date.now() / 1000 });
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => undefined);
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 85, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });

  /* ---- title ---- */
  await page.goto(BASE + "/health", { waitUntil: "domcontentloaded" });
  await card(page, "Basil &amp; Brass", "RSVP Headcount System", "Upload one Excel guest list. Nobody chases a guest.", "intro");

  /* ---- home ---- */
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="file-input"]', { state: "attached", timeout: 30000 });
  await sleep(900);
  await say(page, "Home: drag in an .xlsx guest list. No login.", "home");

  /* ---- broken file ---- */
  await say(page, "A broken file: every problem listed, with how to fix it.", "bad1", {
    during: async () => {
      await sleep(900);
      await page.setInputFiles('[data-testid="file-input"]', badFile);
      await page.waitForSelector("text=problems found", { timeout: 20000 });
      await sleep(1000);
      await scrollTo(page, 340, 1500);
    },
  });
  await say(page, "Nothing is sent to any guest. The host is emailed the same list.", "bad2", {
    during: async () => {
      await sleep(1800);
      await scrollTo(page, 0, 900);
    },
  });

  /* ---- corrected file ---- */
  await say(page, "The corrected list: 10 guests, capacity 8, VIPs, plus-ones.", "good1", {
    during: async () => {
      await sleep(800);
      await page.setInputFiles('[data-testid="file-input"]', goodFile);
      await page.waitForSelector(`text=Accepted ${EV}`, { timeout: 30000 });
    },
  });
  await say(page, "Accepted. Invites go out to every guest immediately.", "good2", {
    during: async () => {
      await sleep(500);
      await moveClick(page, `a:has-text("Open ${EV}")`);
      await ready(page);
    },
  });

  /* ---- event page ---- */
  const t0 = new Date(((await api("GET", `/api/events/${EV}`)) as { event: { t0: string } }).event.t0).getTime();
  await say(page, "Event page: live countdown, headcount, and 10 invitations in the email log.", "event1", {
    during: async () => {
      await sleep(3800);
      await scrollTo(page, 520, 1500);
    },
  });

  /* ---- replies ---- */
  const reply = (guest: string, text: string, sec: number) => api("POST", `/api/events/${EV}/replies`, { from: guest, body: text, received_at: new Date(t0 + sec * 1000).toISOString() });
  const people: Record<string, string> = { G001: "neha.joshi", G002: "arjun.rao", G003: "meera.iyer", G004: "dev.malhotra", G005: "priya.nair", G006: "rohan.das", G007: "sneha.kulkarni", G008: "karan.mehta", G009: "isha.bhatt", G010: "vikram.singh" };
  const G = (id: string) => `${people[id]}@example.com`;
  await say(page, "Guests reply in plain language: free text, typos, Hinglish.", "replies1", {
    during: async () => {
      await scrollTo(page, 0, 600);
      await reply(G("G001"), "yes, vegetarian for me and Jain for my husband", 1);
      await reply(G("G002"), "Count me in +2, one vegan", 2);
      await reply(G("G003"), "Sorry, can't make it", 3);
      await reply(G("G005"), "maybe, let me check", 4);
      await reply(G("G006"), "can't make it", 5);
      await reply(G("G007"), "please stop emailing me", 6);
      await reply(G("G003"), "Actually yes, count me in!", 7);
      await page.reload({ waitUntil: "domcontentloaded" });
      await ready(page);
      await scrollTo(page, 700, 1500);
    },
  });
  await say(page, "'Maybe' gets one clarifying email. An opt-out is never emailed again.", "replies2", {
    during: async () => {
      await sleep(1500);
      await scrollTo(page, 1250, 1400);
    },
  });

  /* ---- reminders ---- */
  const tick = (min: number) => api("GET", `/api/cron/tick?now=${encodeURIComponent(new Date(t0 + min * 60000).toISOString())}`, undefined, { "x-cron-secret": SECRET });
  await say(page, "Reminders go only to guests with no reply. Never more than two.", "reminders1", {
    during: async () => {
      await sleep(2200);
      await tick(16);
      await reply(G("G008"), "yes +2, veg please", 20 * 60);
      await reply(G("G009"), "yes, coming alone. no onion no garlic please", 21 * 60);
      await tick(31);
      await page.reload({ waitUntil: "domcontentloaded" });
      await ready(page);
      await scrollTo(page, 1250, 1200);
    },
  });

  /* ---- close ---- */
  await say(page, "The window closes. (Forced here for the demo.) VIPs are seated first.", "close1", {
    during: async () => {
      await scrollTo(page, 0, 600);
      await sleep(1500);
      await api("POST", `/api/events/${EV}/close`);
      await sleep(1200);
      await page.reload({ waitUntil: "domcontentloaded" });
      await ready(page);
    },
  });
  await say(page, "7 of 8 seats. The party of 3 is waitlisted; the silent VIP is escalated.", "close2", {
    during: async () => {
      await sleep(2800);
      await scrollTo(page, 330, 1400);
      await moveClick(page, 'button:has-text("Waitlisted")');
    },
  });

  /* ---- files + log ---- */
  await say(page, "The host's final email: headcount, attendance sheet, caterer file.", "files1", {
    during: async () => {
      await sleep(1500);
      await scrollTo(page, 1500, 1800);
      await scrollTo(page, 2300, 1500);
    },
  });

  /* ---- other pages ---- */
  await say(page, "All events, Needs attention and System health.", "pages", {
    during: async () => {
      await moveClick(page, 'a:has-text("All events")');
      await page.waitForSelector("text=Annual Client Dinner", { timeout: 15000 });
      await sleep(1500);
      await moveClick(page, 'a:has-text("Needs attention")');
      await sleep(2000);
      await moveClick(page, 'a:has-text("System health")');
      await sleep(2000);
    },
  });

  /* ---- outro ---- */
  await card(page, "Reliable headcount. Zero chasing.", "Next.js on Vercel  -  Neon Postgres  -  Resend  -  Gemini with a rule-based fallback", "github.com/nakshatramsandeep-code/basil-brass-rsvp   |   basil-brass-rsvp-black.vercel.app", "outro");

  await sleep(600);
  await cdp.send("Page.stopScreencast").catch(() => undefined);
  await ctx.close();
  await browser.close();

  /* ---- encode: ffconcat list with real inter-frame durations (no clamping, so timing stays exact) ---- */
  const norm = (p: string) => p.replace(/\\/g, "/");
  const list: string[] = [];
  frames.forEach((f, i) => {
    list.push(`file '${norm(f.file)}'`);
    list.push(`duration ${Math.max(0.001, (frames[i + 1]?.t ?? f.t + 1) - f.t).toFixed(3)}`);
  });
  list.push(`file '${norm(frames[frames.length - 1].file)}'`);
  const listFile = path.join(framesDir, "frames.txt");
  fs.writeFileSync(listFile, list.join("\n"));
  const silent = path.join(OUT, "basil-brass-demo-silent.mp4");
  const r = spawnSync(FFMPEG, ["-y", "-f", "concat", "-safe", "0", "-i", listFile, "-vf", "fps=25,scale=1280:720,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "21", "-movflags", "+faststart", silent], { stdio: "pipe" });
  if (r.status !== 0) {
    console.error(r.stderr?.toString().slice(-1500));
    throw new Error("ffmpeg failed");
  }

  /* ---- timeline + script: when each line should start, in video seconds ---- */
  const originMs = frames[0].t * 1000;
  const total = (frames[frames.length - 1].t * 1000 - originMs) / 1000 + 1;
  const starts = cues.map((c) => Math.max(0, (c.at - originMs) / 1000));
  const timeline = cues.map((c, i) => ({ key: c.key, text: LINES[c.key], start: +starts[i].toFixed(2), end: +(starts[i + 1] ?? total).toFixed(2) }));
  timeline.forEach((t) => {
    const need = readSecs(t.text);
    if (t.end - t.start < need) console.warn(`  note: "${t.key}" has ${(t.end - t.start).toFixed(1)}s for ~${need.toFixed(1)}s of reading`);
  });
  fs.writeFileSync(path.join(OUT, "timeline.json"), JSON.stringify({ duration: +total.toFixed(2), lines: timeline }, null, 2));
  fs.writeFileSync(
    path.join(OUT, "narration-script.txt"),
    "NARRATION SCRIPT  (read each line when its time comes; the studio shows them for you)\n\n" +
      timeline.map((t) => `[${mmss(t.start)} - ${mmss(t.end)}]  ${t.text}`).join("\n\n") +
      `\n\nTotal length: ${mmss(total)}\n`,
  );
  console.log(`video: ${silent}`);
  console.log(`length: ${mmss(total)} (${total.toFixed(1)}s), frames: ${frames.length}, lines: ${timeline.length}`);
  console.log("cue starts (s):", timeline.map((t) => `${t.key}@${t.start}`).join(" "));
  fs.rmSync(framesDir, { recursive: true, force: true });
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
