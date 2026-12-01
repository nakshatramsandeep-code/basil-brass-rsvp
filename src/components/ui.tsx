"use client";
import { useEffect, useRef, useState } from "react";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

const CHIP: Record<string, string> = {
  RUNNING: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  CLOSED: "bg-stone-200 text-stone-700 ring-stone-300",
  REJECTED: "bg-red-100 text-red-800 ring-red-200",
  VALIDATING: "bg-amber-100 text-amber-800 ring-amber-200",
  ATTENDING: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  DECLINED: "bg-stone-200 text-stone-700 ring-stone-300",
  WAITLISTED: "bg-amber-100 text-amber-800 ring-amber-200",
  NO_REPLY: "bg-sky-100 text-sky-800 ring-sky-200",
  SENT: "bg-emerald-100 text-emerald-800 ring-emerald-200",
  LOGGED: "bg-violet-100 text-violet-800 ring-violet-200",
  PENDING: "bg-amber-100 text-amber-800 ring-amber-200",
  SENDING: "bg-amber-100 text-amber-800 ring-amber-200",
  FAILED: "bg-red-100 text-red-800 ring-red-200",
  CANCELLED: "bg-stone-100 text-stone-500 ring-stone-200",
};
export function Chip({ label }: { label: string }) {
  return <span className={cx("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset", CHIP[label] ?? "bg-stone-100 text-stone-700 ring-stone-200")}>{label.replace("_", " ")}</span>;
}

export function Card({ title, children, right, className }: { title?: string; children: React.ReactNode; right?: React.ReactNode; className?: string }) {
  return (
    <section className={cx("rounded-xl border border-stone-200 bg-white shadow-sm", className)}>
      {(title || right) && (
        <div className="flex items-center justify-between gap-2 border-b border-stone-100 px-4 py-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-600">{title}</h2>
          {right}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Kpi({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: string; tone?: "good" | "warn" | "bad" | "info" }) {
  const t = tone === "good" ? "text-basil-700" : tone === "warn" ? "text-amber-700" : tone === "bad" ? "text-red-700" : tone === "info" ? "text-sky-700" : "text-stone-900";
  return (
    <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm">
      <div className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</div>
      <div className={cx("mt-1 text-3xl font-bold tabular-nums", t)}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-stone-500">{hint}</div>}
    </div>
  );
}

/** Polls `fn` immediately and every `ms` while the tab is open. */
export function usePoll(fn: () => Promise<void>, ms: number) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    let stop = false;
    const run = async () => {
      if (stop) return;
      try {
        await ref.current();
      } catch {
        /* keep polling */
      }
    };
    run();
    const id = setInterval(run, ms);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [ms]);
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export const fmtTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "-";

export function Issues({ errors }: { errors: { sheet: string | null; row: number | null; column: string | null; message: string; fix: string }[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-red-200">
      <table className="min-w-full divide-y divide-red-100 text-sm">
        <thead className="bg-red-50 text-left text-xs uppercase tracking-wide text-red-800">
          <tr>
            <th className="px-3 py-2">Sheet</th><th className="px-3 py-2">Row</th><th className="px-3 py-2">Column</th><th className="px-3 py-2">Problem</th><th className="px-3 py-2">How to fix</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100 bg-white">
          {errors.map((e, i) => (
            <tr key={i} className="align-top">
              <td className="whitespace-nowrap px-3 py-2">{e.sheet ?? "-"}</td>
              <td className="px-3 py-2">{e.row ?? "-"}</td>
              <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{e.column ?? "-"}</td>
              <td className="px-3 py-2">{e.message}</td>
              <td className="px-3 py-2 text-stone-600">{e.fix}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
