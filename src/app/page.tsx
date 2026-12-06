import Tutorial from "@/components/Tutorial";

export const metadata = {
  title: "Basil & Brass RSVP Headcount: know exactly how many are coming",
  description: "Upload one Excel guest list and Basil & Brass takes care of the rest: invitations, reminders, replies and a dependable final headcount for the host.",
};

const green = "#1f6b47";
const REPO = "https://github.com/nakshatramsandeep-code/basil-brass-rsvp";

const FEATURES = [
  { icon: "M12 16V4m0 0l-4 4m4-4l4 4M4 20h16", title: "Upload once, fix everything at once", text: "Drop in your Excel file and every problem is listed together, with the sheet, row, column and how to fix it. No guest is emailed until the file is clean." },
  { icon: "M3 6h18v12H3zM3 7l9 6 9-6", title: "Reads replies the way people write them", text: "“Will bring my wife.” “Veg please, no onions.” Even Hinglish and typos. We work out who is coming, how many are with them, and what they eat." },
  { icon: "M12 7v5l3 2M21 12a9 9 0 11-18 0 9 9 0 0118 0z", title: "Follows up so you don’t have to", text: "Up to two reminders for guests who haven’t replied, one gentle follow-up for unclear answers, and full respect for “please stop emailing me”." },
  { icon: "M4 6h16M4 12h10M4 18h6", title: "Seating that’s fair and never overbooked", text: "VIPs are seated first, then everyone else in the order they replied. Parties stay together, the venue limit is never exceeded, and waitlisted guests are told clearly." },
  { icon: "M12 3l10 18H2L12 3zM12 10v5M12 18h.01", title: "VIPs never fall through the cracks", text: "If a VIP doesn’t reply, the host gets a separate email naming them. The decision stays with the host." },
  { icon: "M7 3h7l5 5v13H7zM14 3v5h5", title: "One clear answer at the end", text: "The host receives a single email with the total headcount and dietary counts, plus an attendance sheet and a caterer file that’s ready to forward." },
];

const RULES = [
  ["The RSVP window", "It opens when you upload and closes after the time you set, even if everyone has replied early."],
  ["Reminders", "At most two, sent only to guests who haven’t replied at all, and never at or after the close."],
  ["Unclear replies", "A guest gets one clarifying email. If the answer is still unclear, or never arrives, they’re counted as not attending, with the reason shown."],
  ["Changing their mind", "Guests can change their answer until the window closes. The most recent clear reply counts."],
  ["Late replies", "Replies after the close are recorded but not counted, so the final headcount stays fixed."],
  ["Seating", "VIPs first, then by reply time. A party is seated together or waitlisted, and smaller parties further down the list can still take the remaining seats."],
];

const FAQ = [
  ["Do guests need an account or a form?", "No. They simply reply to the email, in their own words."],
  ["Will my caterer receive any emails?", "Never. The app has no caterer address at all. The caterer file is attached to the host’s email, and the host forwards it."],
  ["What happens if my Excel file has mistakes?", "You’ll see every problem at once, each with a clear fix, and the host gets the same list by email. Nothing is sent to guests until you upload a corrected file."],
  ["Can I upload the same event twice?", "No. An existing event is never overwritten, so each upload needs a new event_id."],
  ["What do guests hear if the venue is full?", "They get a clear email saying they’re on the waitlist, are not confirmed, and will only be contacted if a seat opens up."],
  ["Where can I follow progress?", "On the dashboard. Each event page shows a live countdown, running totals, the guest list, VIP alerts and a full log of every email."],
];

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6" aria-hidden>
      <path d={d} />
    </svg>
  );
}

export default function Landing() {
  return (
    <div className="bg-[#f4f3ee] text-stone-900">
      {/* ---------- top bar ---------- */}
      <header className="sticky top-0 z-20 border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
          <a href="/" className="flex items-center gap-2 font-semibold">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-sm font-bold text-white" style={{ background: green }}>B&amp;B</span>
            <span>Basil &amp; Brass <span className="hidden font-normal text-stone-500 sm:inline">RSVP Headcount</span></span>
          </a>
          <nav className="ml-auto hidden items-center gap-6 text-sm font-medium text-stone-600 md:flex" aria-label="Sections">
            <a href="#what" className="hover:text-stone-900">What it does</a>
            <a href="#tutorial" className="hover:text-stone-900">Tutorial</a>
            <a href="#rules" className="hover:text-stone-900">Rules</a>
            <a href="#faq" className="hover:text-stone-900">FAQ</a>
          </nav>
          <a href="/dashboard" className="ml-auto rounded-xl px-4 py-2 text-sm font-semibold text-white md:ml-0" style={{ background: green }}>Open dashboard</a>
        </div>
      </header>

      {/* ---------- hero ---------- */}
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-12 md:grid-cols-[1.1fr_0.9fr] md:pt-16">
        <div>
          <span className="inline-block rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">Built for event teams</span>
          <h1 className="mt-4 font-serif text-4xl font-semibold leading-tight sm:text-5xl">Know exactly how many are coming, without chasing a single guest.</h1>
          <p className="mt-4 max-w-xl text-lg leading-relaxed text-stone-600">
            Upload <b>one Excel guest list</b>. We invite every guest, follow up with the ones who go quiet, understand what they write back, and send the host a <b>dependable final headcount</b>, with a file the caterer can use.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a href="/dashboard" className="rounded-xl px-5 py-3 font-semibold text-white shadow-sm" style={{ background: green }}>Upload a guest list</a>
            <a href="#tutorial" className="rounded-xl border-2 bg-white px-5 py-3 font-semibold" style={{ borderColor: green, color: green }}>See how it works</a>
          </div>
          <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-stone-600">
            {["No login or setup", "Excel in, headcount out", "We never email your caterer"].map((t) => (
              <li key={t} className="flex items-center gap-1.5"><span className="font-bold" style={{ color: green }}>&#10003;</span>{t}</li>
            ))}
          </ul>
        </div>

        {/* product glimpse */}
        <div aria-hidden className="rounded-3xl bg-white p-5 shadow-lg ring-1 ring-black/5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-mono font-semibold text-stone-500">EV-01 &middot; Annual Client Dinner</span>
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800">RUNNING</span>
          </div>
          <div className="mt-3 rounded-2xl p-5 text-white" style={{ background: green }}>
            <div className="text-[11px] font-semibold uppercase tracking-widest text-emerald-100/80">Confirmed headcount &middot; incl. plus-ones</div>
            <div className="mt-2 flex items-end gap-3"><span className="font-serif text-6xl leading-none">7</span><span className="pb-1 text-emerald-100">of 8 seats</span></div>
            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/20"><div className="h-full w-[88%] rounded-full" style={{ background: "#d9ab3b" }} /></div>
          </div>
          <ul className="mt-4 space-y-2 text-sm">
            <li className="flex items-center justify-between rounded-lg bg-stone-50 px-3 py-2"><span>Neha Joshi <b className="text-[10px] text-amber-700">VIP</b></span><span className="text-xs text-stone-500">&ldquo;will bring my husband&rdquo; &rarr; party of 2</span></li>
            <li className="flex items-center justify-between rounded-lg bg-stone-50 px-3 py-2"><span>Priya Nair</span><span className="text-xs text-stone-500">&ldquo;maybe, let me check&rdquo; &rarr; follow-up sent</span></li>
            <li className="flex items-center justify-between rounded-lg bg-stone-50 px-3 py-2"><span>Karan Mehta</span><span className="text-xs font-semibold text-amber-700">Waitlisted</span></li>
            <li className="flex items-center justify-between rounded-lg bg-amber-50 px-3 py-2"><span>Dev Malhotra <b className="text-[10px] text-amber-700">VIP</b></span><span className="text-xs font-semibold text-amber-800">No reply &rarr; host alerted</span></li>
          </ul>
        </div>
      </section>

      {/* ---------- the problem ---------- */}
      <section className="bg-white">
        <div className="mx-auto max-w-6xl px-4 py-12">
          <div className="grid gap-8 md:grid-cols-[1fr_1.4fr] md:items-center">
            <div>
              <h2 className="font-serif text-3xl font-semibold">The problem we solve</h2>
              <p className="mt-3 leading-relaxed text-stone-600">Counting guests by hand is slow and easy to get wrong. Replies arrive as casual messages, plus-ones are mentioned in passing, and the caterer needs one firm number. When that number is off, the food bill shows it.</p>
            </div>
            <div>
              <div className="grid gap-4 sm:grid-cols-3">
                {[["1 in 3", "events used to end with the wrong headcount"], ["₹40-60k", "of food over-ordered each time that happened"], ["0", "team members left chasing guests"]].map(([n, t]) => (
                  <div key={n} className="rounded-2xl bg-[#f4f3ee] p-5">
                    <div className="font-serif text-3xl font-semibold" style={{ color: green }}>{n}</div>
                    <div className="mt-1 text-sm text-stone-600">{t}</div>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs text-stone-500">Based on Basil &amp; Brass Events’ own client dinners and offsites in Pune.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- what it does ---------- */}
      <section id="what" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14">
        <h2 className="font-serif text-3xl font-semibold">What it does for you</h2>
        <p className="mt-2 max-w-2xl text-stone-600">Everything between “here’s the guest list” and “here’s the final number”, taken care of.</p>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50" style={{ color: green }}><Icon d={f.icon} /></span>
              <h3 className="mt-4 font-semibold">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-stone-600">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- tutorial ---------- */}
      <section id="tutorial" className="scroll-mt-20 bg-[#dfe9e2]">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="font-serif text-3xl font-semibold">How it works, in five steps</h2>
          <p className="mt-2 max-w-2xl text-stone-700">A two-minute walkthrough, from your Excel file to the final headcount. Click through each step.</p>
          <div className="mt-8"><Tutorial /></div>
        </div>
      </section>

      {/* ---------- rules ---------- */}
      <section id="rules" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14">
        <h2 className="font-serif text-3xl font-semibold">The rules, in plain terms</h2>
        <p className="mt-2 max-w-2xl text-stone-600">Simple and predictable, so you can trust the number.</p>
        <dl className="mt-8 grid gap-4 md:grid-cols-2">
          {RULES.map(([k, v]) => (
            <div key={k} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
              <dt className="font-semibold" style={{ color: green }}>{k}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-stone-600">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-6 flex flex-wrap items-center gap-2 text-sm text-stone-600">
          <span className="font-semibold text-stone-800">Every guest ends up as one of:</span>
          {[["ATTENDING", "bg-emerald-100 text-emerald-800"], ["DECLINED", "bg-stone-200 text-stone-700"], ["WAITLISTED", "bg-amber-100 text-amber-800"], ["NO_REPLY", "bg-sky-100 text-sky-800"]].map(([s, c]) => (
            <span key={s} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${c}`}>{s}</span>
          ))}
        </div>
      </section>

      {/* ---------- faq ---------- */}
      <section id="faq" className="bg-white">
        <div className="mx-auto max-w-3xl scroll-mt-20 px-4 py-14">
          <h2 className="font-serif text-3xl font-semibold">Frequently asked questions</h2>
          <div className="mt-6 divide-y divide-stone-200 rounded-2xl border border-stone-200">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group p-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                  {q}
                  <span className="text-xl leading-none text-stone-400 transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 leading-relaxed text-stone-600">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- call to action ---------- */}
      <section className="px-4 py-14">
        <div className="mx-auto max-w-4xl rounded-3xl p-8 text-center text-white sm:p-12" style={{ background: "linear-gradient(135deg,#17361f,#1f6b47 60%,#2f8f5e)" }}>
          <h2 className="font-serif text-3xl font-semibold sm:text-4xl">Ready for a headcount you can rely on?</h2>
          <p className="mx-auto mt-3 max-w-xl leading-relaxed text-emerald-50/90">Download the template, add your guests and event details, and upload it. Invitations go out the moment your file is accepted.</p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <a href="/dashboard" className="rounded-xl bg-white px-5 py-3 font-semibold" style={{ color: green }}>Upload a guest list</a>
            <a href="/api/template" className="rounded-xl border-2 border-white/70 px-5 py-3 font-semibold text-white hover:bg-white/10">Download the template</a>
          </div>
        </div>
      </section>

      {/* ---------- footer ---------- */}
      <footer className="border-t border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-6 text-sm text-stone-600">
          <span className="font-semibold text-stone-800">Basil &amp; Brass Events</span>
          <a href="/dashboard" className="hover:underline">Dashboard</a>
          <a href="/events" className="hover:underline">All events</a>
          <a href="/health" className="hover:underline">System health</a>
          <a href="/api/template" className="hover:underline">Template</a>
          <a href={REPO} className="hover:underline" rel="noopener">Source code</a>
        </div>
      </footer>
    </div>
  );
}
