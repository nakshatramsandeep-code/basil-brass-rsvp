import { describe, expect, it } from "vitest";
import { extractNewestText, parseReplyRegex as p } from "@/lib/reply-parser";

describe("reply parser (regex fallback)", () => {
  it("will bring my wife", () => {
    const r = p("Yes, I will bring my wife");
    expect(r).toMatchObject({ intent: "YES", plusOnes: 1 });
    expect(p("Will bring my wife.")).toMatchObject({ intent: "YES", plusOnes: 1 });
  });
  it("maybe, let me check -> UNCLEAR", () => {
    expect(p("maybe, let me check").intent).toBe("UNCLEAR");
  });
  it("Count me in +2, one vegan", () => {
    const r = p("Count me in +2, one vegan");
    expect(r.intent).toBe("YES");
    expect(r.plusOnes).toBe(2);
    expect(r.dietary).toEqual(["vegan"]);
    expect(r.dietaryCounts.vegan).toBe(1);
  });
  it("can't make it -> NO", () => {
    expect(p("Sorry, can't make it").intent).toBe("NO");
    expect(p("cant make it").intent).toBe("NO");
  });
  it("please stop emailing me -> OPT_OUT", () => {
    expect(p("please stop emailing me").intent).toBe("OPT_OUT");
    expect(p("Unsubscribe").intent).toBe("OPT_OUT");
    expect(p("don't email me again").intent).toBe("OPT_OUT");
  });
  it("yes, vegetarian for me and Jain for my husband", () => {
    const r = p("yes, vegetarian for me and Jain for my husband");
    expect(r.intent).toBe("YES");
    expect(r.plusOnes).toBe(1);
    expect(r.dietary.sort()).toEqual(["jain", "vegetarian"]);
    expect(r.dietaryCounts).toEqual({ vegetarian: 1, jain: 1 });
  });
  it("me and 2 colleagues", () => {
    expect(p("I'll come, me and 2 colleagues").plusOnes).toBe(2);
  });
  it("+1", () => expect(p("yes +1")).toMatchObject({ intent: "YES", plusOnes: 1 }));
  it("alone / none -> 0", () => {
    expect(p("Yes, coming alone").plusOnes).toBe(0);
    expect(p("yes, just me").plusOnes).toBe(0);
  });
  it("veg please, no onions", () => {
    const r = p("veg please, no onions");
    expect(r.intent).toBe("YES");
    expect(r.dietary.sort()).toEqual(["no-onion-garlic", "vegetarian"]);
  });
  it("non-veg is recorded as non-vegetarian, never vegetarian", () => {
    expect(p("yes, non-veg is fine").dietary).toEqual(["non-vegetarian"]);
    expect(p("hello, yes i am coming alone and i eat non veg").dietary).toEqual(["non-vegetarian"]);
    expect(p("yes, no non-veg please").dietary).toEqual(["vegetarian"]);
  });
  it("Hinglish", () => {
    expect(p("haan bhai aaunga, pakka").intent).toBe("YES");
    expect(p("nahi aa paunga yaar").intent).toBe("NO");
    expect(p("shayad, dekhta hoon").intent).toBe("UNCLEAR");
  });
  it("typos", () => {
    expect(p("yess i will atend, vegitarian").dietary).toEqual(["vegetarian"]);
    expect(p("confrim").intent).toBe("YES");
  });
  it("gibberish / out of office -> UNCLEAR", () => {
    expect(p("asdf qwerty").intent).toBe("UNCLEAR");
    expect(p("I am out of office until Monday").intent).toBe("UNCLEAR");
    expect(p("").intent).toBe("UNCLEAR");
  });
  it("low confidence -> UNCLEAR", () => expect(p("yes maybe").intent).toBe("UNCLEAR"));
  it("a referent that cannot come is not a plus-one", () => {
    expect(p("yes I'll be there but my wife can't make it").plusOnes).toBe(0);
    expect(p("yes I'll be there but my wife can't make it").intent).toBe("YES");
  });
  it("party size phrases", () => {
    expect(p("Yes, family of 4").plusOnes).toBe(3);
    expect(p("yes we are 3").plusOnes).toBe(2);
  });
  it("unqualified diet applies to whole party; 'both' too", () => {
    expect(p("yes +1, veg please").dietaryCounts.vegetarian).toBe(2);
    expect(p("yes, bringing my wife, we are both vegetarian").dietaryCounts.vegetarian).toBe(2);
    expect(p("yes, bringing my wife, I'm vegetarian").dietaryCounts.vegetarian).toBe(1);
  });
  it("other dietary", () => {
    expect(p("yes, allergic to shellfish").dietary).toContain("other: shellfish allergy");
    expect(p("yes, nut allergy").dietary).toEqual(["nut-allergy"]);
  });
});

describe("newest text extraction", () => {
  it("strips quoted history and signature", () => {
    const body = "Yes, I'll be there!\n\nOn Mon, 3 Mar 2026 at 10:00, Basil & Brass <events@x.com> wrote:\n> Are you coming? no, can't make it\n> bye";
    expect(extractNewestText(body)).toBe("Yes, I'll be there!");
    expect(p(body).intent).toBe("YES");
  });
  it("strips > quoted lines, Original Message, mobile signature", () => {
    expect(extractNewestText("count me in\n> Are you coming?")).toBe("count me in");
    expect(extractNewestText("no\n-----Original Message-----\nFrom: x\nyes please")).toBe("no");
    expect(extractNewestText("yes\n\nSent from my iPhone")).toBe("yes");
    expect(extractNewestText("yes\n-- \nNeha Joshi\nnot coming")).toBe("yes");
  });
  it("body that is entirely quoted is unclear", () => {
    expect(p("> yes\n> yes").intent).toBe("UNCLEAR");
  });
});
