import { describe, expect, it } from "vitest";
import { allocate, dietaryTotals, type AllocGuest } from "@/lib/allocate";

const g = (id: string, o: Partial<AllocGuest> = {}): AllocGuest => ({
  guestId: id, vip: false, order: Number(id.replace(/\D/g, "")) || 0, state: "YES", plusOnes: 0, decidedAt: 1000, ...o,
});
const st = (r: ReturnType<typeof allocate>, id: string) => r.results.find((x) => x.guestId === id)!;

describe("allocate", () => {
  it("seats everyone when capacity allows", () => {
    const r = allocate(10, [g("G1", { plusOnes: 1 }), g("G2")]);
    expect(r.totalHeadcount).toBe(3);
    expect(r.seatsLeft).toBe(7);
  });
  it("VIPs first even if they replied later", () => {
    const r = allocate(2, [g("G1", { decidedAt: 1 }), g("G2", { vip: true, decidedAt: 99 }), g("G3", { decidedAt: 2 })]);
    expect(st(r, "G2").status).toBe("ATTENDING");
    expect(st(r, "G1").status).toBe("ATTENDING");
    expect(st(r, "G3").status).toBe("WAITLISTED");
  });
  it("party larger than total capacity is waitlisted", () => {
    const r = allocate(3, [g("G1", { plusOnes: 5 }), g("G2")]);
    expect(st(r, "G1")).toMatchObject({ status: "WAITLISTED", seats: 0 });
    expect(st(r, "G2").status).toBe("ATTENDING");
  });
  it("whole party must fit; later smaller parties still seated", () => {
    const r = allocate(5, [g("G1", { plusOnes: 2, decidedAt: 1 }), g("G2", { plusOnes: 2, decidedAt: 2 }), g("G3", { decidedAt: 3 }), g("G4", { decidedAt: 4 })]);
    expect(st(r, "G1").seats).toBe(3);
    expect(st(r, "G2").status).toBe("WAITLISTED"); // needs 3, only 2 left
    expect(st(r, "G3").seats).toBe(1);
    expect(st(r, "G4").seats).toBe(1);
    expect(r.totalHeadcount).toBe(5);
    expect(r.seatsLeft).toBe(0);
  });
  it("capacity exhausted: everyone else waitlisted", () => {
    const r = allocate(2, [g("G1", { plusOnes: 1, decidedAt: 1 }), g("G2", { decidedAt: 2 }), g("G3", { decidedAt: 3 })]);
    expect(r.seatsLeft).toBe(0);
    expect(r.waitlisted).toBe(2);
  });
  it("capacity 0 seats nobody", () => {
    const r = allocate(0, [g("G1"), g("G2", { vip: true })]);
    expect(r.totalHeadcount).toBe(0);
    expect(r.waitlisted).toBe(2);
  });
  it("ties in reply time break by upload order", () => {
    const r = allocate(1, [g("G2", { decidedAt: 5, order: 1 }), g("G1", { decidedAt: 5, order: 0 })]);
    expect(st(r, "G1").status).toBe("ATTENDING");
    expect(st(r, "G2").status).toBe("WAITLISTED");
  });
  it("VIP plus-ones pushing past capacity: VIP waitlisted, non-VIP still seated", () => {
    const r = allocate(4, [g("G1", { vip: true, plusOnes: 4 }), g("G2", { plusOnes: 1 })]);
    expect(st(r, "G1").status).toBe("WAITLISTED");
    expect(st(r, "G2").seats).toBe(2);
  });
  it("all VIPs exceed capacity: order by reply time, never exceed", () => {
    const r = allocate(5, [g("G1", { vip: true, plusOnes: 2, decidedAt: 3 }), g("G2", { vip: true, plusOnes: 2, decidedAt: 1 }), g("G3", { vip: true, plusOnes: 2, decidedAt: 2 })]);
    expect(st(r, "G2").status).toBe("ATTENDING");
    expect(st(r, "G3").status).toBe("WAITLISTED");
    expect(st(r, "G1").status).toBe("WAITLISTED");
    expect(r.totalHeadcount).toBeLessThanOrEqual(5);
  });
  it("maps other states", () => {
    const r = allocate(5, [g("G1", { state: "NO" }), g("G2", { state: "OPT_OUT" }), g("G3", { state: "UNCLEAR" }), g("G4", { state: "NONE" })]);
    expect(r.results.map((x) => x.status)).toEqual(["DECLINED", "DECLINED", "DECLINED", "NO_REPLY"]);
    expect(st(r, "G2").reason).toBe("OPTED_OUT");
    expect(st(r, "G3").reason).toBe("UNCLEAR");
  });
  it("total seated never exceeds capacity (property)", () => {
    for (let seed = 1; seed < 200; seed++) {
      let x = seed;
      const rnd = () => (x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
      const guests = Array.from({ length: 30 }, (_, i) => g(`G${i}`, { vip: rnd() < 0.2, plusOnes: Math.floor(rnd() * 5), decidedAt: Math.floor(rnd() * 20), order: i }));
      const cap = Math.floor(rnd() * 40);
      expect(allocate(cap, guests).totalHeadcount).toBeLessThanOrEqual(cap);
    }
  });
  it("dietary totals count only attending parties", () => {
    const guests = [g("G1", { plusOnes: 1, dietaryCounts: { vegetarian: 2 } }), g("G2", { plusOnes: 3, dietaryCounts: { vegan: 4 } })];
    const r = allocate(2, guests);
    expect(dietaryTotals(guests, r.results)).toEqual({ vegetarian: 2 });
  });
});
