"use client";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { cx, usePoll } from "./ui";

export const ICON: Record<string, string> = {
  home: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  events: "M7 3h10a2 2 0 012 2v14a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2zM9 8h6M9 12h6M9 16h3",
  alert: "M12 3l10 18H2L12 3zM12 10v5M12 18h.01",
  pulse: "M3 12h4l2-6 4 12 2-6h6",
  upload: "M12 16V4m0 0l-4 4m4-4l4 4M4 20h16",
  arrow: "M9 6l6 6-6 6",
  check: "M5 13l4 4L19 7",
  file: "M7 3h7l5 5v13H7zM14 3v5h5",
  mail: "M3 6h18v12H3zM3 7l9 6 9-6",
  db: "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
  inbox: "M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5",
  brain: "M9 4a3 3 0 00-3 3 3 3 0 00-2 5 3 3 0 002 5 3 3 0 006 0V7a3 3 0 00-3-3zM15 4a3 3 0 013 3 3 3 0 012 5 3 3 0 01-2 5 3 3 0 01-3 2",
  clock: "M12 7v5l3 2M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
};
export function Icon({ name, className }: { name: keyof typeof ICON; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={cx("h-5 w-5", className)} aria-hidden>
      <path d={ICON[name]} />
    </svg>
  );
}

export const card = "rounded-2xl bg-white shadow-sm ring-1 ring-black/5";

const NAV = [
  { label: "How it works", href: "/", icon: "file" as const },
  { label: "Dashboard", href: "/dashboard", icon: "home" as const },
  { label: "All events", href: "/events", icon: "events" as const },
  { label: "Needs attention", href: "/attention", icon: "alert" as const },
  { label: "System health", href: "/health", icon: "pulse" as const },
];

interface Health { ok: boolean; db: string; email_mode: string; llm: string }

/** App shell used by Home, All events, Needs attention and System health. */
export default function Shell({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  const path = usePathname();
  const [health, setHealth] = useState<Health | null>(null);
  usePoll(async () => {
    const r = await fetch("/api/health", { cache: "no-store" });
    if (r.ok) setHealth(await r.json());
  }, 30000);

  return (
    <div className="min-h-screen bg-[#dfe9e2] p-3 sm:p-5">
      <div className={cx("mx-auto grid max-w-[1240px] gap-4", right ? "lg:grid-cols-[230px_minmax(0,1fr)_300px]" : "lg:grid-cols-[230px_minmax(0,1fr)]")}>
        <aside className="flex flex-col gap-4">
          <div className={cx(card, "p-4")}>
            <a href="/" className="mb-4 flex items-center gap-2 px-1 font-semibold text-stone-900">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#1f6b47] text-sm font-bold text-white">B&amp;B</span>
              Basil &amp; Brass
            </a>
            <nav className="space-y-1">
              {NAV.map((n) => {
                const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
                return (
                  <a key={n.label} href={n.href} className={cx("flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium", active ? "bg-[#e8f1ec] text-[#1f6b47]" : "text-stone-600 hover:bg-stone-50")}>
                    <Icon name={n.icon} className="h-4 w-4" />
                    {n.label}
                  </a>
                );
              })}
            </nav>
          </div>
          <a href="/health" className={cx(card, "block p-4 hover:bg-stone-50")}>
            <div className="text-xs font-semibold uppercase tracking-widest text-stone-500">System status</div>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-stone-500">Database</dt><dd className="font-medium">{health?.db === "ok" ? "Online" : health ? "Down" : "..."}</dd></div>
              <div className="flex justify-between"><dt className="text-stone-500">Email</dt><dd className="font-medium">{health ? (health.email_mode === "live" ? "Live" : "Log only") : "..."}</dd></div>
              <div className="flex justify-between"><dt className="text-stone-500">Reply AI</dt><dd className="font-medium">{health ? (health.llm === "enabled" ? "Gemini" : "Rules") : "..."}</dd></div>
            </dl>
          </a>
        </aside>
        <div className="flex min-w-0 flex-col gap-4">{children}</div>
        {right && <aside className="flex flex-col gap-4">{right}</aside>}
      </div>
    </div>
  );
}
