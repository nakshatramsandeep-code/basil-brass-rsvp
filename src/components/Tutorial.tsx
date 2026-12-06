"use client";
import { useState } from "react";

const green = "#1f6b47";
const chip = "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold";

function Mini({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl border border-stone-200 bg-white text-sm shadow-sm">
      <div className="border-b border-stone-100 bg-stone-50 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-widest text-stone-500">{title}</div>
      <div className="p-3">{children}</div>
    </div>
  );
}

function Sheet({ name, cols, rows }: { name: string; cols: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto">
      <div className="mb-1 text-xs font-semibold text-stone-500">Sheet: {name}</div>
      <table className="min-w-full border-collapse text-xs">
        <thead>
          <tr>{cols.map((c) => <th key={c} className="border border-stone-200 bg-emerald-50 px-2 py-1 text-left font-mono font-semibold text-emerald-900">{c}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>{r.map((c, j) => <td key={j} className="whitespace-nowrap border border-stone-200 px-2 py-1">{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const STEPS = [
  {
    title: "Prepare your Excel file",
    short: "Prepare",
    body: (
      <>
        <p>Each event needs one workbook with two sheets. Start from the blank template, or copy the layout shown here. Column names aren’t case-sensitive.</p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-stone-600">
          <li><b>vip</b> accepts yes, no, y, n, true, false, 1 or 0.</li>
          <li>Every event needs a fresh <b>event_id</b>. An existing event is never overwritten.</li>
          <li>Keep <b>reminder_gap_minutes</b> smaller than <b>rsvp_window_minutes</b>, otherwise no reminders will be sent.</li>
        </ul>
        <a href="/api/template" className="mt-5 inline-block rounded-xl px-4 py-2 text-sm font-semibold text-white" style={{ background: green }}>Download the blank template</a>
      </>
    ),
    visual: (
      <div className="space-y-3">
        <Mini title="Your Excel workbook">
          <div className="space-y-3">
            <Sheet name="Guests" cols={["guest_id", "name", "email", "vip"]} rows={[["G001", "Neha Joshi", "neha.joshi@example.com", "Yes"], ["G002", "Arjun Rao", "arjun.rao@example.com", "No"]]} />
            <Sheet name="Event (one row)" cols={["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"]} rows={[["EV-01", "Annual Client Dinner", "60", "host@example.com", "15", "45"]]} />
          </div>
        </Mini>
      </div>
    ),
  },
  {
    title: "Upload it on the dashboard",
    short: "Upload",
    body: (
      <>
        <p>Open the dashboard and drop in your file. We check everything in one go.</p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-stone-600">
          <li><b>If something’s wrong,</b> you get a table of every problem with its sheet, row, column and fix. Nothing is sent to guests, and the host receives the same list by email.</li>
          <li><b>If it’s all good,</b> the event begins. Every guest is invited straight away and the countdown to your RSVP deadline starts.</li>
        </ul>
        <a href="/dashboard" className="mt-5 inline-block rounded-xl px-4 py-2 text-sm font-semibold text-white" style={{ background: green }}>Open the dashboard</a>
      </>
    ),
    visual: (
      <Mini title="The dashboard">
        <div className="rounded-lg border-2 border-dashed border-emerald-300 bg-emerald-50/60 px-4 py-6 text-center text-stone-700">Click or drag your guest list here</div>
        <div className="mt-3 flex items-center justify-between rounded-lg bg-stone-50 px-3 py-2">
          <span className="font-medium">guest-list.xlsx</span>
          <span className="text-xs font-semibold text-emerald-700">&#10003; Accepted: 10 guests</span>
        </div>
        <div className="mt-2 flex items-center justify-between rounded-lg bg-stone-50 px-3 py-2">
          <span className="font-medium">broken-list.xlsx</span>
          <span className="text-xs font-semibold text-red-700">Rejected: 8 problems found</span>
        </div>
      </Mini>
    ),
  },
  {
    title: "Guests reply in their own words",
    short: "Replies",
    body: (
      <>
        <p>Guests just reply to the email. There’s no account and no form. We read free text, typos and Hinglish, and pick out whether they’re coming, how many are with them, and any dietary needs.</p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-stone-600">
          <li>The <b>most recent clear reply</b> counts, so people can change their minds until the window closes.</li>
          <li>An unclear reply gets <b>one friendly follow-up</b>. If it’s still unclear, or never comes, the guest is counted as not attending.</li>
          <li>Anyone who asks to stop is <b>never emailed again</b>.</li>
        </ul>
      </>
    ),
    visual: (
      <Mini title="How we read replies">
        <table className="min-w-full text-xs">
          <thead><tr className="text-left text-stone-500"><th className="pb-1 pr-2">A guest writes</th><th className="pb-1">We record</th></tr></thead>
          <tbody className="divide-y divide-stone-100 align-top">
            {[
              ["will bring my wife", "Attending, party of 2", "ok"],
              ["Count me in +2, one vegan", "Attending, party of 3, 1 vegan", "ok"],
              ["yes, vegetarian for me and Jain for my husband", "Attending, party of 2, 1 vegetarian, 1 Jain", "ok"],
              ["haan bhai aaunga, 2 colleagues bhi", "Attending, party of 3", "ok"],
              ["maybe, let me check", "Unclear: one follow-up sent", "warn"],
              ["can’t make it", "Declined", "no"],
              ["please stop emailing me", "Opted out: never emailed again", "no"],
            ].map(([a, b, k]) => (
              <tr key={a}>
                <td className="py-1.5 pr-2 italic text-stone-700">&ldquo;{a}&rdquo;</td>
                <td className="py-1.5"><span className={`${chip} ${k === "ok" ? "bg-emerald-100 text-emerald-800" : k === "warn" ? "bg-amber-100 text-amber-800" : "bg-stone-200 text-stone-700"}`}>{b}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Mini>
    ),
  },
  {
    title: "The RSVP window runs itself",
    short: "Window",
    body: (
      <>
        <p>From the moment you upload, the app keeps the clock. No one on your team needs to chase anyone.</p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-stone-600">
          <li><b>Reminders:</b> up to two, spaced by your reminder gap. They go only to guests who haven’t replied at all, and never at or after the close.</li>
          <li><b>Live numbers:</b> the event page shows a countdown and a provisional headcount that updates with every reply.</li>
          <li><b>Full length:</b> the window always runs to the end, even if everyone has already replied.</li>
        </ul>
      </>
    ),
    visual: (
      <Mini title="Example timeline (15-minute gap, 45-minute window)">
        <ol className="relative ml-2 space-y-4 border-l-2 border-emerald-200 pl-5">
          {[
            ["0 min", "Upload accepted. Every guest is invited.", "bg-emerald-600"],
            ["15 min", "First reminder to guests who haven’t replied.", "bg-amber-500"],
            ["30 min", "Second reminder to anyone still silent.", "bg-amber-500"],
            ["45 min", "The window closes. The headcount is final.", "bg-stone-800"],
          ].map(([t, d, c]) => (
            <li key={t} className="relative">
              <span className={`absolute -left-[27px] top-1 h-3 w-3 rounded-full ${c}`} />
              <div className="text-xs font-semibold text-stone-500">{t}</div>
              <div>{d}</div>
            </li>
          ))}
        </ol>
        <div className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Replies after the close are recorded but not counted.</div>
      </Mini>
    ),
  },
  {
    title: "Seats are allocated and the host gets the answer",
    short: "Final",
    body: (
      <>
        <p>When the window closes, seats are allocated fairly and the host receives one email with the final numbers.</p>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-stone-600">
          <li><b>VIPs are seated first,</b> then everyone else by reply time. A party is seated together or not at all, and smaller parties can still take the remaining seats.</li>
          <li><b>Waitlisted guests</b> are told clearly that they aren’t confirmed. Seated guests receive a confirmation.</li>
          <li>If a <b>VIP never replied,</b> the host gets an escalation email and makes the call.</li>
          <li>The <b>caterer file</b> is attached for the host to forward. The app never emails a caterer.</li>
        </ul>
        <a href="/events" className="mt-5 inline-block rounded-xl border-2 px-4 py-2 text-sm font-semibold" style={{ borderColor: green, color: green }}>See your events</a>
      </>
    ),
    visual: (
      <div className="space-y-3">
        <Mini title="Capacity">
          <div className="flex items-baseline justify-between"><span className="font-serif text-3xl font-semibold">7</span><span className="text-xs text-stone-500">of 8 seats filled</span></div>
          <div className="mt-2 h-3 overflow-hidden rounded-full bg-stone-100"><div className="h-full w-[88%] rounded-full" style={{ background: "#d9ab3b" }} /></div>
          <ul className="mt-3 space-y-1 text-xs">
            <li className="flex justify-between"><span>Neha Joshi (VIP)</span><span className={`${chip} bg-emerald-100 text-emerald-800`}>Attending, 2 seats</span></li>
            <li className="flex justify-between"><span>Arjun Rao (VIP)</span><span className={`${chip} bg-emerald-100 text-emerald-800`}>Attending, 3 seats</span></li>
            <li className="flex justify-between"><span>Karan Mehta</span><span className={`${chip} bg-amber-100 text-amber-800`}>Waitlisted</span></li>
            <li className="flex justify-between"><span>Dev Malhotra (VIP)</span><span className={`${chip} bg-sky-100 text-sky-800`}>No reply: host alerted</span></li>
          </ul>
        </Mini>
        <Mini title="The host’s final email">
          <div className="text-xs text-stone-500">Subject</div>
          <div className="font-semibold">[EV-01] Final headcount</div>
          <div className="mt-2 text-stone-700">Total headcount: 7<br />Dietary: 1 vegetarian, 1 Jain, 1 vegan</div>
          <div className="mt-2 flex flex-wrap gap-2"><span className={`${chip} bg-stone-100 text-stone-700`}>attendance_EV-01.xlsx</span><span className={`${chip} bg-stone-100 text-stone-700`}>caterer_EV-01.xlsx</span></div>
        </Mini>
      </div>
    ),
  },
];

export default function Tutorial() {
  const [i, setI] = useState(0);
  const s = STEPS[i];
  return (
    <div>
      <div role="tablist" aria-label="Tutorial steps" className="flex gap-2 overflow-x-auto pb-2">
        {STEPS.map((st, k) => (
          <button
            key={st.short}
            role="tab"
            aria-selected={k === i}
            onClick={() => setI(k)}
            className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold ring-1 ring-inset transition ${k === i ? "text-white ring-transparent" : "bg-white text-stone-700 ring-stone-300 hover:bg-stone-50"}`}
            style={k === i ? { background: green } : undefined}
          >
            <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${k === i ? "bg-white/25" : "bg-stone-100"}`}>{k + 1}</span>
            {st.short}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="mt-4 grid gap-6 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5 md:grid-cols-2 md:p-7">
        <div>
          <div className="text-xs font-semibold uppercase tracking-widest text-stone-500">Step {i + 1} of {STEPS.length}</div>
          <h3 className="mt-1 font-serif text-2xl font-semibold text-stone-900">{s.title}</h3>
          <div className="mt-3 leading-relaxed text-stone-700">{s.body}</div>
          <div className="mt-6 flex gap-3">
            <button onClick={() => setI(Math.max(0, i - 1))} disabled={i === 0} className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 disabled:opacity-40">Back</button>
            <button onClick={() => setI(Math.min(STEPS.length - 1, i + 1))} disabled={i === STEPS.length - 1} className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Next step</button>
          </div>
        </div>
        <div className="min-w-0">{s.visual}</div>
      </div>
    </div>
  );
}
