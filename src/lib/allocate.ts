import type { FinalStatus, ReplyState } from "./types";

export interface AllocGuest {
  guestId: string;
  vip: boolean;
  /** upload order (0-based) – final tie-break */
  order: number;
  state: ReplyState;
  plusOnes: number;
  /** epoch ms of the latest decisive YES reply (used for queue ordering) */
  decidedAt: number | null;
  dietaryCounts?: Record<string, number>;
}

export interface AllocResult {
  guestId: string;
  status: FinalStatus;
  seats: number;
  reason: "NO" | "OPTED_OUT" | "UNCLEAR" | "NO_REPLY" | "WAITLIST_CAPACITY" | null;
}

export interface AllocSummary {
  results: AllocResult[]; // same order as input
  totalHeadcount: number;
  seatsLeft: number;
  attendingParties: number;
  declined: number;
  waitlisted: number;
  noReply: number;
}

const partySize = (g: AllocGuest) => 1 + Math.max(0, Math.floor(g.plusOnes || 0));
const t = (g: AllocGuest) => (g.decidedAt === null ? Number.MAX_SAFE_INTEGER : g.decidedAt);

/**
 * Pure seat allocation. VIP YES first (reply-time order), then non-VIP YES.
 * A party is seated only if the whole party fits; later smaller parties still can be seated.
 */
export function allocate(capacity: number, guests: AllocGuest[]): AllocSummary {
  const cap = Math.max(0, Math.floor(capacity));
  const byId = new Map<string, AllocResult>();
  const yes = guests.filter((g) => g.state === "YES");
  const cmp = (a: AllocGuest, b: AllocGuest) => t(a) - t(b) || a.order - b.order;
  const queue = [...yes.filter((g) => g.vip).sort(cmp), ...yes.filter((g) => !g.vip).sort(cmp)];
  let remaining = cap;
  for (const g of queue) {
    const size = partySize(g);
    if (size <= remaining) {
      remaining -= size;
      byId.set(g.guestId, { guestId: g.guestId, status: "ATTENDING", seats: size, reason: null });
    } else {
      byId.set(g.guestId, { guestId: g.guestId, status: "WAITLISTED", seats: 0, reason: "WAITLIST_CAPACITY" });
    }
  }
  const results: AllocResult[] = guests.map((g) => {
    const hit = byId.get(g.guestId);
    if (hit) return hit;
    switch (g.state) {
      case "NO":
        return { guestId: g.guestId, status: "DECLINED", seats: 0, reason: "NO" };
      case "OPT_OUT":
        return { guestId: g.guestId, status: "DECLINED", seats: 0, reason: "OPTED_OUT" };
      case "UNCLEAR":
        return { guestId: g.guestId, status: "DECLINED", seats: 0, reason: "UNCLEAR" };
      default:
        return { guestId: g.guestId, status: "NO_REPLY", seats: 0, reason: "NO_REPLY" };
    }
  });
  const count = (s: FinalStatus) => results.filter((r) => r.status === s).length;
  const totalHeadcount = results.reduce((a, r) => a + r.seats, 0);
  return {
    results,
    totalHeadcount,
    seatsLeft: cap - totalHeadcount,
    attendingParties: count("ATTENDING"),
    declined: count("DECLINED"),
    waitlisted: count("WAITLISTED"),
    noReply: count("NO_REPLY"),
  };
}

/** Dietary counts (people, incl. plus-ones) over ATTENDING parties only. */
export function dietaryTotals(guests: AllocGuest[], results: AllocResult[]): Record<string, number> {
  const out: Record<string, number> = {};
  const res = new Map(results.map((r) => [r.guestId, r]));
  for (const g of guests) {
    const r = res.get(g.guestId);
    if (!r || r.status !== "ATTENDING") continue;
    for (const [label, n] of Object.entries(g.dietaryCounts ?? {})) {
      const c = Math.min(Math.max(0, Math.floor(n)), r.seats);
      if (c > 0) out[label] = (out[label] ?? 0) + c;
    }
  }
  return out;
}

export function sortedDietary(d: Record<string, number>): [string, number][] {
  return Object.entries(d).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
