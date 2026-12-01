import type { Metadata } from "next";
import { Fraunces } from "next/font/google";
import SiteHeader from "@/components/SiteHeader";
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
        <SiteHeader />
        <main>{children}</main>
      </body>
    </html>
  );
}
