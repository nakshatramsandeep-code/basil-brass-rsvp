import type { ReplyState } from "./types";

const MIN = 60_000;
export const closesAt = (t0: Date, windowMin: number) => new Date(t0.getTime() + windowMin * MIN);
export const reminderDueAt = (t0: Date, gapMin: number, seq: 1 | 2) => new Date(t0.getTime() + seq * gapMin * MIN);
export const isWindowClosed = (now: Date, close: Date) => now.getTime() >= close.getTime();

/** Which reminder (1|2) should be sent now to a guest, or null. Pure. */
export function nextReminder(
  now: Date,
  p: { t0: Date; gapMin: number; windowMin: number; remindersSent: number; state: ReplyState },
): 1 | 2 | null {
  if (p.state !== "NONE" || p.remindersSent >= 2) return null;
  const seq = (p.remindersSent + 1) as 1 | 2;
  const due = reminderDueAt(p.t0, p.gapMin, seq);
  const close = closesAt(p.t0, p.windowMin);
  if (due.getTime() >= close.getTime()) return null; // would fire at/after close
  if (now.getTime() >= close.getTime()) return null; // never at/after close
  return now.getTime() >= due.getTime() ? seq : null;
}
