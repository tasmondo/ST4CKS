import { weekContaining, weekFromId, weekStartingOn, isWithinWeek, formatWeekRange, publicationTarget, isoWeekId, localDate } from "@/features/discovery/week";

describe("DISC-09 Europe/London weekly boundaries", () => {
  it("a normal winter week is Mon 00:00 GMT to next Mon 00:00 GMT (168h)", () => {
    const w = weekStartingOn(2026, 11, 30);
    expect(w.startUtc.toISOString()).toBe("2026-11-30T00:00:00.000Z");
    expect(w.endUtc.toISOString()).toBe("2026-12-07T00:00:00.000Z");
    expect(formatWeekRange(w)).toBe("30 Nov – 6 Dec 2026");
  });
  it("a summer week starts at 23:00 UTC on Sunday (BST)", () => {
    const w = weekStartingOn(2026, 7, 6);
    expect(w.startUtc.toISOString()).toBe("2026-07-05T23:00:00.000Z");
    expect((w.endUtc.getTime() - w.startUtc.getTime()) / 3.6e6).toBe(168);
  });
  it("the spring-forward week (clocks change Sun 29 Mar 2026) is 167 hours", () => {
    const w = weekStartingOn(2026, 3, 23);
    expect(w.startUtc.toISOString()).toBe("2026-03-23T00:00:00.000Z");
    expect(w.endUtc.toISOString()).toBe("2026-03-29T23:00:00.000Z");
    expect((w.endUtc.getTime() - w.startUtc.getTime()) / 3.6e6).toBe(167);
  });
  it("the autumn-back week (clocks change Sun 25 Oct 2026) is 169 hours", () => {
    const w = weekStartingOn(2026, 10, 19);
    expect(w.startUtc.toISOString()).toBe("2026-10-18T23:00:00.000Z");
    expect(w.endUtc.toISOString()).toBe("2026-10-26T00:00:00.000Z");
    expect((w.endUtc.getTime() - w.startUtc.getTime()) / 3.6e6).toBe(169);
  });
  it("instants near midnight are assigned by local (London) time, not UTC", () => {
    // Sunday 23:30 BST = Sunday 22:30 UTC → still the old week.
    const sun = new Date("2026-07-12T22:30:00Z");
    expect(weekContaining(sun).id).toBe(weekStartingOn(2026, 7, 6).id);
    // Sunday 23:30 UTC in summer = Monday 00:30 BST → new week.
    const mon = new Date("2026-07-12T23:30:00Z");
    expect(weekContaining(mon).id).toBe(weekStartingOn(2026, 7, 13).id);
    expect(localDate(mon)).toBe("2026-07-13");
  });
  it("isWithinWeek uses a half-open interval", () => {
    const w = weekStartingOn(2026, 11, 30);
    expect(isWithinWeek(w.startUtc, w)).toBe(true);
    expect(isWithinWeek(w.endUtc, w)).toBe(false);
  });
  it("ISO week ids round-trip, including year boundaries", () => {
    expect(isoWeekId(2026, 12, 31)).toBe("2026-W53");
    expect(isoWeekId(2027, 1, 4)).toBe("2027-W01");
    for (const id of ["2026-W01", "2026-W13", "2026-W44", "2026-W49", "2027-W01"]) expect(weekFromId(id).id).toBe(id);
  });
  it("publication target is Monday 09:00 London after the week ends", () => {
    expect(publicationTarget(weekStartingOn(2026, 11, 30)).toISOString()).toBe("2026-12-07T09:00:00.000Z");
    expect(publicationTarget(weekStartingOn(2026, 3, 23)).toISOString()).toBe("2026-03-30T08:00:00.000Z");
  });
});
