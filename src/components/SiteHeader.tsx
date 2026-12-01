"use client";
import { usePathname } from "next/navigation";

/** Top bar for event pages; the app-shell pages (home, events, attention, health) have their own sidebar. */
export default function SiteHeader() {
  const path = usePathname();
  if (!path.startsWith("/event/")) return null;
  return (
    <header className="border-b border-stone-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
        <a href="/" className="flex items-center gap-2 font-semibold text-stone-900">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#1f6b47] text-sm font-bold text-white">B&amp;B</span>
          Basil &amp; Brass <span className="hidden font-normal text-stone-500 sm:inline">- RSVP Headcount</span>
        </a>
      </div>
    </header>
  );
}
