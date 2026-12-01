import type { Metadata } from "next";
import { Fraunces } from "next/font/google";
import "./globals.css";

const serif = Fraunces({ subsets: ["latin"], variable: "--font-serif", display: "swap" });

export const metadata: Metadata = {
  title: "Basil & Brass - RSVP Headcount",
  description: "Automated RSVP collection, VIP-aware seating and a reliable final headcount for client dinners.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={serif.variable}>
      <body className="min-h-screen bg-[#f4f3ee] text-stone-900 antialiased">
        <header className="border-b border-stone-200 bg-white">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
            <a href="/" className="flex items-center gap-2 font-semibold text-basil-900">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-basil-600 text-sm font-bold text-white">B&amp;B</span>
              Basil &amp; Brass <span className="hidden font-normal text-stone-500 sm:inline">- RSVP Headcount</span>
            </a>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
