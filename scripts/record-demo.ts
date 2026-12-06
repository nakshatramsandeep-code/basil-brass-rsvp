/**
 * Records the demo walkthrough as a video using your installed Chrome (no browser download).
 *   BASE_URL=http://localhost:3300 CRON_SECRET=demosecret npx tsx scripts/record-demo.ts
 * Run it against a server in EMAIL_MODE=log on a disposable database. Output: demo/basil-brass-demo.webm
 */
import ExcelJS from "exceljs";
import { chromium, type Page } from "playwright-core";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const BASE = (process.env.BASE_URL || "http://localhost:3300").replace(/\/$/, "");
const SECRET = process.env.CRON_SECRET || "demosecret";
const FFMPEG = process.env.FFMPEG_PATH || "C:/Users/SANDEEP/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.0-full_build/bin/ffmpeg.exe";
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "demo");
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------- narration (offline text-to-speech via Windows SAPI) ---------- */
const NARRATE = process.env.NARRATE !== "0";
const VOICE_NAME = process.env.VOICE_NAME || "Microsoft Zira Desktop";
const FFPROBE = FFMPEG.replace(/ffmpeg(\.exe)?$/i, "ffprobe$1");
export const VOICE: Record<string, string> = {
  intro: "This is the Basil and Brass R S V P headcount system. Upload one Excel guest list, and nobody has to chase a guest.",
  home: "This is the home page. There is no login. You simply drag in a guest list in Excel format.",
  bad1: "Let's start with a broken file, to show how the system protects you.",
  bad2: "Every problem is reported at once, with the sheet, the row and the column, and a plain instruction on how to fix it.",
  bad3: "Nothing is sent to any guest. The host receives the same list by email, so they know exactly what to correct.",
  good1: "Now the corrected file: ten guests, a venue capacity of eight, some VIPs, and some guests bringing plus ones.",
  good2: "The file is accepted, and invitations go out to every guest straight away.",
  event1: "On the event page we see a live countdown to the end of the R S V P window, and the headcount so far.",
  event2: "All ten invitations are recorded in the email log, one for each guest.",
  replies1: "Guests reply by email in their own words. The system understands free text, typing mistakes, and even Hinglish.",
  replies2: "A VIP says yes and brings her husband, with vegetarian and Jain meals. Another says count me in plus two, with one vegan. One guest declines, then changes their mind, and the latest clear answer wins.",
  replies3: "A guest who says maybe receives exactly one clarifying email. A guest who asks us to stop is never emailed again.",
  replies4: "Every message is in the email log, and the opted out guest received nothing beyond the original invite.",
  reminders1: "As time passes, reminders go out, but only to guests who have not replied at all, and never more than two.",
  reminders2: "Reminder one and reminder two went only to the guests who stayed silent.",
  close1: "When the R S V P window closes, the system allocates seats. In this demo we close it manually; normally this happens automatically.",
  close2: "The result is seven of eight seats filled. VIPs are seated first, and a party is only seated if the whole party fits.",
  close3: "A party of three no longer fits, so it is waitlisted, and the VIP who never replied is escalated to the host, who makes the call.",
  close4: "Waitlisted guests are told clearly that they are not confirmed.",
  files1: "The host's final email carries the total headcount and the dietary counts, plus two spreadsheets: one listing every guest, and a caterer file for attending guests only.",
  files2: "Confirmations, the waitlist notice, the V I P escalation and the final email are all logged. Nothing is ever sent to a caterer; the host forwards the file.",
  events1: "The all events page shows every event with its status, headcount and capacity.",
  attn1: "The needs attention page gathers rejected uploads, failed emails, and live events that need a decision.",
  health1: "And the system health page shows the database, email, inbound replies, reply parser, scheduler and outbox at a glance.",
  outro: "That is Basil and Brass: a reliable headcount, with zero chasing. Thank you for watching.",
};
type Clip = { wav: string; dur: number };
const clips: Record<string, Clip> = {};
const cues: { key: string; at: number }[] = []; // wall-clock ms when each line starts

function synthAll(dir: string) {
  const json = path.join(dir, "lines.json");
  fs.writeFileSync(json, JSON.stringify(VOICE));
  const ps1 = path.join(dir, "speak.ps1");
  fs.writeFileSync(
    ps1,
    [
      "param($json,$outDir)",
      "Add-Type -AssemblyName System.Speech",
      "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer",
      "$s.SelectVoice($env:VOICE_NAME)",
      "$s.Rate = 0",
      "$items = Get-Content $json -Raw | ConvertFrom-Json",
      "foreach ($p in $items.PSObject.Properties) {",
      "  $s.SetOutputToWaveFile((Join-Path $outDir ($p.Name + '.wav')))",
      "  $s.Speak([string]$p.Value)",
      "  $s.SetOutputToNull()",
      "}",
    ].join("\r\n"),
  );
  const r = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps1, json, dir], { env: { ...process.env, VOICE_NAME }, stdio: "pipe" });
  if (r.status !== 0) throw new Error("speech synthesis failed: " + r.stderr?.toString().slice(0, 400));
  for (const key of Object.keys(VOICE)) {
    const wav = path.join(dir, key + ".wav");
    const p = spawnSync(FFPROBE, ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", wav], { stdio: "pipe" });
    clips[key] = { wav, dur: parseFloat(p.stdout.toString()) };
  }
  console.log("narration:", Object.keys(clips).length, "lines,", Object.values(clips).reduce((a, c) => a + c.dur, 0).toFixed(1), "s of speech");
}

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
  window.__say = (t) => { cap.textContent = t || ''; cap.classList.toggle('on', !!t); };
  window.__demo = true;
  window.__card = (h, p, s) => { card.innerHTML = h ? '<h1>'+h+'</h1><p>'+(p||'')+'</p><small>'+(s||'')+'</small>' : ''; card.classList.toggle('on', !!h); };
})();`;

async function prep(page: Page) {
  await page.evaluate(OVERLAY).catch(() => undefined);
}
async function say(page: Page, text: string, hold = 3500, voice?: string) {
  await prep(page);
  await page.evaluate((t) => (window as unknown as { __say: (s: string) => void }).__say(t), text);
  if (NARRATE && voice && clips[voice]) {
    cues.push({ key: voice, at: Date.now() });
    hold = Math.max(hold, clips[voice].dur * 1000 + 450); // never cut a sentence off
  }
  await sleep(hold);
}
async function card(page: Page, h: string, p: string, s: string, hold: number, voice?: string) {
  await prep(page);
  await page.evaluate(([a, b, c]) => (window as unknown as { __card: (...x: string[]) => void }).__card(a, b, c), [h, p, s]);
  if (NARRATE && voice && clips[voice]) {
    cues.push({ key: voice, at: Date.now() });
    hold = Math.max(hold, clips[voice].dur * 1000 + 450);
  }
  await sleep(hold);
  await page.evaluate(() => (window as unknown as { __card: (...x: string[]) => void }).__card(""));
  await sleep(600);
}
async function scrollTo(page: Page, y: number, wait = 1600) {
  await page.evaluate((top) => window.scrollTo({ top, behavior: "smooth" }), y);
  await sleep(wait);
}
async function moveClick(page: Page, selector: string) {
  const el = page.locator(selector).first();
  await el.scrollIntoViewIfNeeded();
  const box = await el.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 28 });
    await sleep(350);
  }
  await el.click();
}

/* ---------- data helpers ---------- */
async function api(method: string, p: string, json?: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(BASE + p, { method, headers: { ...(json ? { "content-type": "application/json" } : {}), ...headers }, body: json ? JSON.stringify(json) : undefined });
  return r.json().catch(() => ({}));
}

async function main() {
  const stamp = Date.now().toString(36).toUpperCase().slice(-5);
  const EV = `EV-DINNER-${stamp}`;
  // happy-path fixture with a fresh event id
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path.join(ROOT, "fixtures", "happy-path.xlsx"));
  wb.getWorksheet("Event")!.getRow(2).getCell(1).value = EV;
  wb.getWorksheet("Event")!.getRow(2).getCell(2).value = "Annual Client Dinner";
  const goodFile = path.join(os.tmpdir(), `guest-list-${stamp}.xlsx`);
  await wb.xlsx.writeFile(goodFile);
  const badFile = path.join(ROOT, "fixtures", "broken-many-problems.xlsx");

  const voiceDir = fs.mkdtempSync(path.join(os.tmpdir(), "bb-voice-"));
  if (NARRATE) synthAll(voiceDir);
  let firstFrameWall = 0;
  let firstFrameTs = 0; // ms, in the screencast clock
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--force-device-scale-factor=1", "--hide-scrollbars"] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();

  // screencast -> numbered JPEG frames with timestamps (stitched with ffmpeg at the end)
  const framesDir = fs.mkdtempSync(path.join(os.tmpdir(), "bb-frames-"));
  const frames: { file: string; t: number }[] = [];
  const cdp = await ctx.newCDPSession(page);
  cdp.on("Page.screencastFrame", (f: { data: string; sessionId: number; metadata: { timestamp?: number } }) => {
    if (frames.length === 0) {
      firstFrameWall = Date.now();
      firstFrameTs = (f.metadata.timestamp ?? Date.now() / 1000) * 1000;
    }
    const file = path.join(framesDir, `f${String(frames.length).padStart(6, "0")}.jpg`);
    fs.writeFileSync(file, Buffer.from(f.data, "base64"));
    frames.push({ file, t: f.metadata.timestamp ?? Date.now() / 1000 });
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => undefined);
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 85, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });

  /* ---- 0. title ---- */
  await page.goto(BASE + "/health", { waitUntil: "domcontentloaded" });
  await card(page, "Basil &amp; Brass", "RSVP Headcount System", "Upload one Excel guest list. Nobody chases a guest.", 4500, "intro");

  /* ---- 1. home ---- */
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="file-input"]', { state: "attached", timeout: 30000 });
  await sleep(1500);
  await say(page, "Home: drag in an .xlsx guest list. No login, nothing to set up.", 4000, "home");

  /* ---- 2. broken file ---- */
  await say(page, "First, a broken file...", 1800, "bad1");
  await page.setInputFiles('[data-testid="file-input"]', badFile);
  await page.waitForSelector("text=problems found", { timeout: 20000 });
  await say(page, "Every problem is listed at once: sheet, row, column and exactly how to fix it.", 4200, "bad2");
  await scrollTo(page, 340, 2000);
  await say(page, "Nothing was sent to any guest. The host is emailed the same list.", 4200, "bad3");
  await scrollTo(page, 0, 1200);

  /* ---- 3. good file ---- */
  await say(page, "Now the corrected list: 10 guests, capacity 8, VIPs, plus-ones.", 3000, "good1");
  await page.setInputFiles('[data-testid="file-input"]', goodFile);
  await page.waitForSelector(`text=Accepted ${EV}`, { timeout: 30000 });
  await say(page, "Accepted. Invites go out to every guest immediately.", 3500, "good2");
  await moveClick(page, `a:has-text("Open ${EV}")`);
  await page.waitForSelector('[data-testid="headcount"]', { timeout: 20000 });

  /* ---- 4. event page ---- */
  const d0 = (await api("GET", `/api/events/${EV}`)) as { event: { t0: string } };
  const t0 = new Date(d0.event.t0).getTime();
  await say(page, "The event page: a live countdown to the RSVP window and the headcount so far.", 4200, "event1");
  await scrollTo(page, 520, 1800);
  await say(page, "10 invitations are in the email log, one per guest.", 3800, "event2");
  await scrollTo(page, 0, 800);

  /* ---- 5. replies ---- */
  const reply = (guest: string, text: string, sec: number) => api("POST", `/api/events/${EV}/replies`, { from: guest, body: text, received_at: new Date(t0 + sec * 1000).toISOString() });
  const em = (n: string) => `${n}@example.com`;
  const people: Record<string, string> = { G001: "neha.joshi", G002: "arjun.rao", G003: "meera.iyer", G004: "dev.malhotra", G005: "priya.nair", G006: "rohan.das", G007: "sneha.kulkarni", G008: "karan.mehta", G009: "isha.bhatt", G010: "vikram.singh" };
  const G = (id: string) => em(people[id]);

  await say(page, "Guests reply by email in plain language. We understand free text, typos and Hinglish.", 4200, "replies1");
  await reply(G("G001"), "yes, vegetarian for me and Jain for my husband", 1);
  await reply(G("G002"), "Count me in +2, one vegan", 2);
  await reply(G("G003"), "Sorry, can't make it", 3);
  await reply(G("G005"), "maybe, let me check", 4);
  await reply(G("G006"), "can't make it", 5);
  await reply(G("G007"), "please stop emailing me", 6);
  await reply(G("G003"), "Actually yes, count me in!", 7);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="headcount"]', { timeout: 30000 });
  await sleep(1800);
  await say(page, "Plus-ones and split dietary needs parsed. The latest decisive reply wins.", 4000, "replies2");
  await scrollTo(page, 700, 2000);
  await say(page, "'Maybe' gets exactly one clarifying email. An opt-out is never emailed again.", 4800, "replies3");
  await scrollTo(page, 1250, 1800);
  await say(page, "Every email is logged: invites, the clarification, and nothing to the opted-out guest.", 4200, "replies4");
  await scrollTo(page, 0, 700);

  /* ---- 6. reminders ---- */
  await sleep(2500);
  const tick = (min: number) => api("GET", `/api/cron/tick?now=${encodeURIComponent(new Date(t0 + min * 60000).toISOString())}`, undefined, { "x-cron-secret": SECRET });
  await say(page, "Time passes. After the reminder gap, only guests with no reply at all are chased.", 3600, "reminders1");
  await tick(16);
  await reply(G("G008"), "yes +2, veg please", 20 * 60);
  await reply(G("G009"), "yes, coming alone. no onion no garlic please", 21 * 60);
  await tick(31);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="headcount"]', { timeout: 30000 });
  await sleep(1800);
  await scrollTo(page, 1250, 1500);
  await say(page, "Reminder 1 and 2 (never more than two) went only to guests who had not replied.", 4600, "reminders2");
  await scrollTo(page, 0, 700);

  /* ---- 7. close ---- */
  await say(page, "The RSVP window closes. (Forced here for the demo; normally automatic.)", 3500, "close1");
  await api("POST", `/api/events/${EV}/close`);
  await sleep(1500);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="headcount"]', { timeout: 30000 });
  await sleep(1800);
  await say(page, "Final numbers: 7 of 8 seats. VIPs are seated first, and a party is seated whole.", 4800, "close2");
  await say(page, "The party of 3 that no longer fits is waitlisted, and the silent VIP is escalated to the host.", 5000, "close3");
  await scrollTo(page, 330, 1800);
  await moveClick(page, 'button:has-text("Waitlisted")');
  await say(page, "Waitlisted guests are told plainly they are not confirmed.", 3600, "close4");
  await scrollTo(page, 1500, 1800);

  /* ---- 8. files + email log ---- */
  await say(page, "The host's final email carries the headcount plus two sheets: everyone, and the caterer file.", 4800, "files1");
  await scrollTo(page, 2300, 1800);
  await say(page, "Confirmations, the waitlist notice, the VIP escalation and the final email are all logged. Nothing goes to a caterer.", 5200, "files2");
  await scrollTo(page, 0, 800);

  /* ---- 9. other pages ---- */
  await moveClick(page, 'a:has-text("All events")');
  await page.waitForSelector("text=Annual Client Dinner", { timeout: 15000 });
  await say(page, "All events at a glance, with status, headcount and capacity.", 3800, "events1");
  await moveClick(page, 'a:has-text("Needs attention")');
  await sleep(2500);
  await say(page, "Needs attention: rejected uploads, failed emails and live events that need a decision.", 4200, "attn1");
  await moveClick(page, 'a:has-text("System health")');
  await sleep(2500);
  await say(page, "System health: database, email, inbound replies, reply parser, scheduler and outbox.", 4500, "health1");

  /* ---- 10. outro ---- */
  await card(page, "Reliable headcount. Zero chasing.", "Next.js on Vercel  -  Neon Postgres  -  Resend  -  Gemini with a rule-based fallback", "github.com/nakshatramsandeep-code/basil-brass-rsvp   |   basil-brass-rsvp-black.vercel.app", 6000, "outro");

  await sleep(800);
  await cdp.send("Page.stopScreencast").catch(() => undefined);
  await ctx.close();
  await browser.close();

  // ffconcat list using the real inter-frame durations, then encode to H.264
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
  const dest = path.join(OUT, "basil-brass-demo.mp4");
  const r = spawnSync(FFMPEG, ["-y", "-f", "concat", "-safe", "0", "-i", listFile, "-vf", "fps=25,scale=1280:720,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "21", "-movflags", "+faststart", silent], { stdio: "pipe" });
  if (r.status !== 0) {
    console.error(r.stderr?.toString().slice(-1500));
    throw new Error("ffmpeg failed");
  }
  console.log("frames:", frames.length, "-> silent", silent);
  if (NARRATE && cues.length) {
    const skew = firstFrameWall - firstFrameTs;
    const origin = Math.abs(skew) < 15000 ? firstFrameTs : firstFrameWall;
    console.log(`first-frame skew: receipt - frame clock = ${skew.toFixed(0)} ms (using ${origin === firstFrameTs ? "frame clock" : "receipt time"})`);
    const startsMs = cues.map((c) => Math.max(0, Math.round(c.at - origin)));
    cues.forEach((c, i) => {
      const end = startsMs[i] + clips[c.key].dur * 1000;
      const next = startsMs[i + 1] ?? Infinity;
      if (end > next + 50) throw new Error(`narration overlap: "${c.key}" ends at ${(end / 1000).toFixed(1)}s but the next line starts at ${(next / 1000).toFixed(1)}s`);
    });
    console.log("cue timeline (s):", cues.map((c, i) => `${c.key}@${(startsMs[i] / 1000).toFixed(1)}`).join(" "));
    const inputs = ["-i", silent];
    const chains: string[] = [];
    cues.forEach((c, i) => {
      inputs.push("-i", clips[c.key].wav);
      const d = startsMs[i];
      chains.push(`[${i + 1}:a]adelay=${d}|${d},aresample=48000[a${i}]`);
    });
    const mix = cues.map((_, i) => `[a${i}]`).join("") + `amix=inputs=${cues.length}:normalize=0:dropout_transition=0,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[aout]`;
    const m = spawnSync(FFMPEG, ["-y", ...inputs, "-filter_complex", [...chains, mix].join(";"), "-map", "0:v", "-map", "[aout]", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", dest], { stdio: "pipe" });
    if (m.status !== 0) {
      console.error(m.stderr?.toString().slice(-1500));
      throw new Error("mixing narration failed");
    }
    const lines = cues.map((c) => VOICE[c.key]).join("\n\n");
    fs.writeFileSync(path.join(OUT, "narration-script.txt"), "NARRATION SCRIPT (in the order spoken)\n\n" + lines + "\n");
    console.log("narrated video ->", dest);
  } else fs.copyFileSync(silent, dest);
  fs.rmSync(framesDir, { recursive: true, force: true });
}
main().catch((e) => { console.error(e); process.exit(1); });
