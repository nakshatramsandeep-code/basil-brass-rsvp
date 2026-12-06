# Basil & Brass - RSVP Headcount System

Upload **one Excel guest list per event**. The system emails every guest, chases non-repliers, understands free-text replies ("will bring my wife", "maybe, let me check", "veg please, no onions", Hinglish, typos), enforces venue capacity with VIP priority, and at window close emails the **host** a reliable final headcount, dietary summary and a caterer-ready file. Nobody on the team chases a guest.

> **Hard rule:** the system talks to guests and the host only. It never emails a caterer and no caterer address exists anywhere. The `caterer_<EVENT_ID>.xlsx` file is attached to the host's email; the host forwards it.

Stack: Next.js 15 (App Router) + TypeScript + Tailwind, Neon Postgres (Drizzle ORM), Resend (send + inbound), ExcelJS, Zod, Vitest. Optional Google Gemini API (`gemini-3.8-flash`) for reply parsing with a deterministic regex fallback. **No login anywhere.**

## Architecture

```
                         +-----------------------------+
 Host/grader  -------->  |  Next.js on Vercel           |
 POST /api/events        |  /api/events  (upload)       |
 (xlsx)                  |  /api/events/[id]/replies    | <---- dashboard "Simulate reply"
                         |  /api/inbound/resend  <------+----- Resend inbound webhook (svix-verified)
 Dashboard (polls 15s)-> |  /api/cron/tick  (idempotent)| <---- cron-job.org every minute, vercel.json daily,
                         +--------------+--------------+       upload, inbound reply, dashboard polling
                                        |
        pure, unit-tested modules       |  Drizzle / pg
   workbook -> validate -> allocate     v
   reply-parser -> schedule      +--------------+      +-----------------------+
   final-email (text/html/xlsx)  | Neon Postgres|      | emails (outbox)       |
                                 | events,guests|----->| unique dedupe_key,    |----> Resend /emails(/batch)
                                 | replies,...  |      | FOR UPDATE SKIP LOCKED|      (or EMAIL_MODE=log: DB only)
                                 +--------------+      +-----------------------+
```

* **Database-driven scheduler.** Serverless cannot sleep for 45 minutes, so `GET|POST /api/cron/tick` computes what is due from the stored `t0` and settings (never from process memory): reminders, window close, then drains the outbox. Everything is stored in UTC.
* **Transactional outbox.** Every email is a row with a unique `dedupe_key` (`EVENT:GUEST:TYPE:SEQ`). Rows are claimed with `SELECT ... FOR UPDATE SKIP LOCKED`, so concurrent ticks never double-send. Failures are retried with backoff (attempts + error stored); Resend 429s honour `retry-after`; up to 50 plain mails go out per `/emails/batch` call.
* **One allocation function** (`src/lib/allocate.ts`) feeds the dashboard (provisional), the API and the final email, so the numbers can never disagree.
* The tick is triggered by: (a) every successful upload, (b) every inbound reply, (c) the dashboard every 15 s, (d) `vercel.json` cron (daily backup), (e) an external pinger every minute (below).

## State machines

Guest reply state (`NONE` is "no reply of any kind"):

```
            YES(+n, diet)        NO              OPT_OUT          UNCLEAR
 NONE  ------------------> YES   ----> NO        ----> OPT_OUT    ----> UNCLEAR  (exactly ONE clarification email)
  |  latest decisive reply wins (YES<->NO<->OPT_OUT) until close   UNCLEAR + unclear again / silence => DECLINED (reason UNCLEAR)
  |  reminders (max 2) only while NONE and strictly before close
```

At close each guest becomes one of `ATTENDING | DECLINED | WAITLISTED | NO_REPLY`:

```
YES  -> allocate(): VIPs first (reply-time order), then others; a party is seated only if the WHOLE party fits,
        otherwise WAITLISTED (0 seats) and the queue continues so smaller later parties still fit.
NO / OPT_OUT / UNCLEAR -> DECLINED (reason NO / OPTED_OUT / UNCLEAR) | 0
NONE -> NO_REPLY | 0   (silent VIP => one ESCALATION email to the host, before the final email)
```

Event: `RUNNING --(now >= t0 + rsvp_window_minutes, or demo close helper)--> CLOSED`. Closing is one transaction that locks the event row, queues escalations, confirmed/waitlist mails and the single final email, and cancels any unsent reminder/clarification. Replies after close are logged (`AFTER_CLOSE`) and ignored.

## Setup

```powershell
npm install
copy .env.example .env      # fill in values
npm run db:migrate          # applies ./drizzle SQL to DATABASE_URL
npm run dev                 # http://localhost:3000
```

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Neon pooled connection string |
| `RESEND_API_KEY`, `RESEND_FROM` | Sending. `RESEND_FROM` must be on a **verified domain** (see below) |
| `RESEND_WEBHOOK_SECRET` | Signing secret of the `email.received` webhook (svix `whsec_...`) |
| `REPLY_TO_DOMAIN` | Inbound domain. Reply-To becomes `rsvp+EV-01.G001@<domain>` |
| `GEMINI_API_KEY` (optional), `GEMINI_MODEL` | LLM reply parsing; regex fallback is used when unset or failing |
| `CRON_SECRET` | Lets callers use the `?now=` time-travel override on the tick (used only by the e2e script) and authenticates Vercel Cron |
| `EMAIL_MODE` | `live` = send through Resend; `log` = write to the DB email log only (nothing leaves the system) |

### Resend domain + inbound

1. **Sending:** Resend Dashboard -> Domains -> add your domain, copy the DKIM/SPF DNS records, wait for *verified*. Set `RESEND_FROM="Basil & Brass <events@yourdomain.com>"`. (Without a verified domain Resend only lets you send test mail to your own account address, so keep `EMAIL_MODE=log`.)
2. **Inbound:** Resend Dashboard -> Emails -> Receiving. Either use the free `<id>.resend.app` address or add the MX record Resend shows for your domain (use a subdomain such as `rsvp.yourdomain.com` if the root already has MX records). Set `REPLY_TO_DOMAIN` to that domain.
3. **Webhook:** Dashboard -> Webhooks -> add `https://<your-app>.vercel.app/api/inbound/resend`, event **`email.received`**; copy the signing secret into `RESEND_WEBHOOK_SECRET`.
4. The webhook carries no body; the app fetches it with `GET https://api.resend.com/emails/receiving/{id}`, verifies the Svix signature (`svix-id`, `svix-timestamp`, `svix-signature`, HMAC-SHA256, 5-minute tolerance), is idempotent on the message id, decodes the guest from `rsvp+EVENT.GUEST@...` and **falls back to matching the sender's email** against the guests of running events.

### cron-job.org pinger (every minute)

1. Create a free account at cron-job.org -> *Create cronjob*.
2. URL: `https://<your-app>.vercel.app/api/cron/tick`, schedule **every 1 minute**, method GET.
3. (Optional) add header `x-cron-secret: <CRON_SECRET>`. Not required: the tick only performs work that is already due and is idempotent.

Vercel Hobby only allows daily crons, so `vercel.json` registers a daily backup tick; the pinger gives minute resolution.

## API

| Endpoint | Notes |
|---|---|
| `POST /api/events` | multipart `file` (or raw `.xlsx` body). `201 {ok,event_id,guests,t0,closes_at}` or `422 {ok:false,errors:[{sheet,row,column,message,fix}]}`. 2 MB limit |
| `GET /api/events`, `GET /api/events/[id]` | full state: event, per-guest status/plus_ones/dietary/reminders_sent/last_reply, totals, dietary, timeline, email log |
| `GET /api/events/[id]/final` | exact final-email subject + body (409 until closed) |
| `GET /api/events/[id]/caterer-file` | xlsx download (host-facing only) |
| `POST /api/events/[id]/replies` | `{from, body, received_at?}` - same pipeline as the webhook |
| `POST /api/events/[id]/close` | **demo/testing helper**: closes now through the natural close path |
| `POST /api/inbound/resend` | Resend webhook, signature verified |
| `GET\|POST /api/cron/tick` | idempotent scheduler |
| `GET /api/health`, `GET /api/template` | |

Bad input always returns structured 4xx JSON; unexpected errors return a generic JSON 5xx with no internals or secrets.

## Final email format

By default the host email carries the **summary** (total headcount, dietary counts, notes) and two attachments: `attendance_<EVENT_ID>.xlsx` (every guest with name, email, status, seats, dietary) and `caterer_<EVENT_ID>.xlsx` (attending guests only). The exact per-guest lines below are always returned by `GET /api/events/[id]/final` as `body`; set `FINAL_EMAIL_GUEST_LINES=true` to also put them in the emailed body (use this if a script parses the email itself).

### Parseable format (API `body`, or the email body when `FINAL_EMAIL_GUEST_LINES=true`)

```
To: host_email only
Subject: [EV-01] Final headcount

G001 | ATTENDING | 2
G002 | DECLINED | 0
G003 | WAITLISTED | 0
G004 | NO_REPLY | 0

Total headcount: 2
Dietary requirements:
vegetarian: 2

Notes
- VIP G004 (...) did not reply after 2 reminder(s) ...
- Waitlisted parties: 1
- Venue capacity: 60; seats left: 58
```

Plain-text and HTML parts carry identical content; `caterer_EV-01.xlsx` (sheets `Summary`, `Guests`) is attached. The final email is sent exactly once (`dedupe_key = EV:FINAL:1`).

## Testing

```powershell
npm test                      # vitest: allocation edge cases, validation matrix, reply phrases, schedule, final email
npm run fixtures              # regenerate fixtures/ (happy-path.xlsx + one broken file per validation rule)
$env:CRON_SECRET="..."; npm run e2e -- https://<your-app>.vercel.app
```

`scripts/e2e.ts` behaves like the grader: rejects every broken fixture (422, nothing sent), uploads `happy-path.xlsx` under a fresh event id, simulates replies, time-travels the tick to check reminders (needs `CRON_SECRET`), closes the window, and asserts the exact final-email lines, notes, escalation, confirmations, waitlist email, idempotency and the caterer workbook.

## Assumptions

1. **Reply-time ordering** uses the `received_at` of the guest's latest *decisive YES*; ties break by upload order. VIPs are always queued before non-VIPs.
2. A decisive reply (YES/NO/OPT_OUT) overrides earlier ones. An unclear reply after a decisive one is ignored (no clarification, no state change). A YES after an opt-out is treated as the guest changing their mind.
3. An unclear reply (maybe, gibberish, out-of-office, confidence < 0.6) from a guest who has not replied yet triggers exactly one clarification; a second unclear reply or silence means `DECLINED` with reason `UNCLEAR`. Guests in `UNCLEAR` get no reminders (they replied).
4. Dietary counts are people, including plus-ones, only for `ATTENDING` parties. A dietary statement without a scope ("veg please") applies to the whole party; "for me", "my husband", "one vegan", "both" scope it explicitly.
5. "non-veg" is not a restriction. Unrecognised needs are stored as `other: <text>`.
6. Reminder #1 at T0+gap and #2 at T0+2*gap, only if strictly before close. If ticks are late, #2 goes out on a later tick; nothing is sent at or after close.
7. `reminder_gap >= rsvp_window` is a **warning** (accepted, no reminders fire), not a rejection.
8. A re-upload of an existing `event_id` is rejected (422, host emailed) and never overwrites a live event.
9. If `host_email` is invalid no email can be sent; errors appear in the API response and the dashboard only.
10. Emails are matched case-insensitively; guest emails are stored lower-case. Sheet and header names are matched case-insensitively with whitespace trimmed.
11. `EMAIL_MODE=log` records emails as `LOGGED` without sending, which is how the public demo/grader deployment avoids mailing fake `example.com` addresses.
12. Vercel Hobby crons are daily; the minute-level heartbeat comes from the upload/reply/dashboard triggers plus the cron-job.org pinger.

## 3-minute demo video script

1. **0:00 Home page** - open the deployed URL (no login). Show the drag-and-drop box and "Download blank template".
2. **0:20 Bad file** - drop `fixtures/broken-many-problems.xlsx`. Show the table of *every* problem with sheet/row/column/fix, "nothing was sent to any guest", and the rejection email `[EV-01] Action needed: fix your guest list` in the log.
3. **0:50 Good file** - drop `fixtures/happy-path.xlsx` (change `event_id` if it already exists). Open the event: countdown, PROVISIONAL KPIs, 10 INVITE emails in the email log.
4. **1:15 Replies** - reply from a real inbox (or `POST /api/events/<id>/replies` with `{from, body}`): "yes, vegetarian for me and Jain for my husband", "Count me in +2, one vegan", "maybe, let me check" (one clarification appears), "please stop emailing me", "can't make it". Show the live numbers update on the event page.
5. **1:50 Reminders** - show reminders #1/#2 going only to silent guests (via the 15 s tick or `GET /api/cron/tick`).
6. **2:10 Close** - wait for the window to close, or call `POST /api/events/<id>/close` (same path as the natural close). Show the VIP **ESCALATION [G004]** email, the confirmed/waitlist emails, and no emails to declined/opted-out guests.
7. **2:30 Final** - show the `[EV-01] Final headcount` email with its two attachments (`attendance_EV-01.xlsx`, `caterer_EV-01.xlsx`), the exact graded lines at `GET /api/events/<id>/final`, a late reply being ignored, and that the numbers match the dashboard.
8. **2:50 Wrap** - GitHub repo, `npm test` and `scripts/e2e.ts` passing.

## Recording the demo video

`scripts/record-demo.ts` drives your installed Chrome through the whole story (bad file, good file, replies, reminders, close, final numbers, other pages) with on-screen captions and stitches the frames with ffmpeg. Run it against a server in `EMAIL_MODE=log` on a disposable database:

```powershell
$env:BASE_URL="http://localhost:3000"; $env:CRON_SECRET="..."; npx tsx scripts/record-demo.ts   # -> demo/basil-brass-demo.mp4
```

### Narration

`record-demo.ts` also generates a spoken track (offline Windows text-to-speech, voice `Microsoft Zira Desktop`; override with `VOICE_NAME`) and mixes each line in at the exact moment its scene starts, so the voice and the screen stay in sync. Outputs in `demo/`: `basil-brass-demo.mp4` (narrated), `basil-brass-demo-silent.mp4` (no audio) and `narration-script.txt` (the lines in order). Set `NARRATE=0` for a silent recording.

To use **your own voice** instead, read `narration-script.txt` while watching the silent video, record it, then replace the audio:

```powershell
ffmpeg -i demo/basil-brass-demo-silent.mp4 -i my-voice.m4a -map 0:v -map 1:a -c:v copy -c:a aac -shortest demo/my-demo.mp4
```
