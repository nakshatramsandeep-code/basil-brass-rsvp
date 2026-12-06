import Tutorial from "@/components/Tutorial";

export const metadata = {
  title: "Basil & Brass - RSVP Headcount: know exactly how many are coming",
  description: "Upload one Excel guest list. The app invites every guest, chases the silent ones, understands free-text replies, seats VIPs first and emails the host a reliable final headcount.",
};

const green = "#1f6b47";
const REPO = "https://github.com/nakshatramsandeep-code/basil-brass-rsvp";

const FEATURES = [
  { icon: "M12 16V4m0 0l-4 4m4-4l4 4M4 20h16", title: "One upload, checked completely", text: "Drop an Excel file. Every problem is reported at once, with the sheet, row, column and how to fix it. Nothing reaches a guest until the file is clean." },
  { icon: "M3 6h18v12H3zM3 7l9 6 9-6", title: "Understands real replies", text: "“Will bring my wife”, “veg please, no onions”, Hinglish, typos. It works out who is coming, how many, and what they eat." },
  { icon: "M12 7v5l3 2M21 12a9 9 0 11-18 0 9 9 0 0118 0z", title: "Chases for you", text: "Up to two reminders to guests who have not replied, one follow-up for unclear answers, and a firm respect for “please stop emailing me”." },
  { icon: "M4 6h16M4 12h10M4 18h6", title: "Fair, capacity-safe seating", text: "VIPs first, then by reply time. A party sits together or waits. The total can never exceed the venue, and waitlisted guests are told clearly." },
  { icon: "M12 3l10 18H2L12 3zM12 10v5M12 18h.01", title: "VIP escalation", text: "If a VIP never answers, the host gets a separate email naming them. It is the host’s call, never a silent guess." },
  { icon: "M7 3h7l5 5v13H7zM14 3v5h5", title: "One final answer", text: "The host receives a single email: total headcount, dietary counts, an attendance sheet and a caterer-ready file to forward." },
];

const RULES = [
  ["The window", "Closes at upload time plus your RSVP window, even if everyone has already replied."],
  ["Reminders", "At most two, only to guests with no reply at all, and never at or after the close."],
  ["Unclear replies", "One clarifying email. Still unclear, or silent, counts as not attending and the reason is shown."],
  ["Changing your mind", "Allowed until the close. The latest clear reply wins."],
  ["After the close", "Late replies are logged and ignored. The headcount is frozen."],
  ["Seating", "VIPs first, then by reply time. A party is seated whole or waitlisted, and the queue keeps going so smaller parties still fit."],
];

const FAQ = [
  ["Do guests need an account or a form?", "No. Guests just reply to the email they receive, in their own words."],
  ["Does my caterer get any email?", "Never. There is no caterer address anywhere in the app. The caterer file is attached to the host’s email and the host forwards it."],
  ["What if my Excel file has mistakes?", "You see every problem at once with exactly how to fix it, the host is emailed the same list, and nothing is sent to any guest. Fix it and upload again."],
  ["What if I upload the same event twice?", "It is rejected. A live or finished event is never overwritten, so use a new event_id."],
  ["What does a guest see if the venue is full?", "A clear email saying they are on the waitlist, are not confirmed, and will only be contacted if a seat opens."],
  ["Where do I watch it happen?", "The dashboard lists your events. Each event page has a live countdown, provisional numbers, the guest table, VIP escalations and the full email log."],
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
          <span className="inline-block rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">For event teams who hate guessing headcounts</span>
          <h1 className="mt-4 font-serif text-4xl font-semibold leading-tight sm:text-5xl">Know exactly how many are coming, without chasing a single guest.</h1>
          <p className="mt-4 max-w-xl text-lg text-stone-600">
            Basil &amp; Brass RSVP Headcount turns <b>one Excel guest list</b> into invitations, reminders, understood replies and a <b>reliable final headcount</b>, emailed to the host with a caterer-ready file.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a href="/dashboard" className="rounded-xl px-5 py-3 font-semibold text-white shadow-sm" style={{ background: green }}>Upload a guest list</a>
            <a href="#tutorial" className="rounded-xl border-2 bg-white px-5 py-3 font-semibold" style={{ borderColor: green, color: green }}>See how it works</a>
          </div>
          <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-stone-600">
            {["No login, no setup", "Excel in, headcount out", "Never emails your caterer"].map((t) => (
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
            <li className="flex items-center justify-between rounded-lg bg-amber-50 px-3 py-2"><span>Dev Malhotra <b className="text-[10px] text-amber-700">VIP</b></span><span className="text-xs font-semibold text-amber-800">No reply &rarr; escalated to host</span></li>
          </ul>
        </div>
      </section>

      {/* ---------- why ---------- */}
      <section className="bg-white">
        <div className="mx-auto max-w-6xl px-4 py-12">
          <div className="grid gap-8 md:grid-cols-[1fr_1.4fr] md:items-center">
            <div>
              <h2 className="font-serif text-3xl font-semibold">Why this exists</h2>
              <p className="mt-3 text-stone-600">Client dinners and offsites run on a headcount that someone has to chase by hand. Replies come as casual messages, plus-ones are mentioned in passing, and the caterer needs one number. When that number is wrong, the food bill shows it.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              {[["1 in 3", "events ended with the wrong headcount"], ["₹40-60k", "over-ordered each time it went wrong"], ["0", "people chasing guests with this app"]].map(([n, t]) => (
                <div key={n} className="rounded-2xl bg-[#f4f3ee] p-5">
                  <div className="font-serif text-3xl font-semibold" style={{ color: green }}>{n}</div>
                  <div className="mt-1 text-sm text-stone-600">{t}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ---------- what it does ---------- */}
      <section id="what" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14">
        <h2 className="font-serif text-3xl font-semibold">What it does for you</h2>
        <p className="mt-2 max-w-2xl text-stone-600">Everything between &ldquo;here is the guest list&rdquo; and &ldquo;here is the final number&rdquo;, handled.</p>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50" style={{ color: green }}><Icon d={f.icon} /></span>
              <h3 className="mt-4 font-semibold">{f.title}</h3>
              <p className="mt-1.5 text-sm text-stone-600">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- tutorial ---------- */}
      <section id="tutorial" className="scroll-mt-20 bg-[#dfe9e2]">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="font-serif text-3xl font-semibold">A quick tutorial: from Excel to final headcount</h2>
          <p className="mt-2 max-w-2xl text-stone-700">Five steps, about two minutes to read. Click through them.</p>
          <div className="mt-8"><Tutorial /></div>
        </div>
      </section>

      {/* ---------- rules ---------- */}
      <section id="rules" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14">
        <h2 className="font-serif text-3xl font-semibold">The rules, at a glance</h2>
        <p className="mt-2 max-w-2xl text-stone-600">Predictable on purpose, so you can trust the number.</p>
        <dl className="mt-8 grid gap-4 md:grid-cols-2">
          {RULES.map(([k, v]) => (
            <div key={k} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
              <dt className="font-semibold" style={{ color: green }}>{k}</dt>
              <dd className="mt-1 text-sm text-stone-600">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-6 flex flex-wrap items-center gap-2 text-sm text-stone-600">
          <span className="font-semibold text-stone-800">Every guest ends as one of:</span>
          {[["ATTENDING", "bg-emerald-100 text-emerald-800"], ["DECLINED", "bg-stone-200 text-stone-700"], ["WAITLISTED", "bg-amber-100 text-amber-800"], ["NO_REPLY", "bg-sky-100 text-sky-800"]].map(([s, c]) => (
            <span key={s} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${c}`}>{s}</span>
          ))}
        </div>
      </section>

      {/* ---------- faq ---------- */}
      <section id="faq" className="bg-white">
        <div className="mx-auto max-w-3xl scroll-mt-20 px-4 py-14">
          <h2 className="font-serif text-3xl font-semibold">Questions people ask</h2>
          <div className="mt-6 divide-y divide-stone-200 rounded-2xl border border-stone-200">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group p-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                  {q}
                  <span className="text-xl leading-none text-stone-400 transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 text-stone-600">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- call to action ---------- */}
      <section className="px-4 py-14">
        <div className="mx-auto max-w-4xl rounded-3xl p-8 text-center text-white sm:p-12" style={{ background: "linear-gradient(135deg,#17361f,#1f6b47 60%,#2f8f5e)" }}>
          <h2 className="font-serif text-3xl font-semibold sm:text-4xl">Ready for a headcount you can trust?</h2>
          <p className="mx-auto mt-3 max-w-xl text-emerald-50/90">Download the template, fill in your guests and event, and upload it. Invitations go out the moment the file is accepted.</p>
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
