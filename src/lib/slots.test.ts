import { describe, expect, it } from "vitest";
import { allCandidates, londonParts, proposeSlots, type SlotInput } from "./slots";

const hours = [
  { weekday: 0, start_time: null, end_time: null, is_working: false },
  ...[1, 2, 3, 4, 5].map((w) => ({ weekday: w, start_time: "08:00", end_time: "17:30", is_working: true })),
  { weekday: 6, start_time: "09:00", end_time: "13:00", is_working: true },
];
const base = { lat: 53.408836, lng: -2.161806 };
const input = (over: Partial<SlotInput> = {}): SlotInput => ({
  now: new Date("2026-10-01T12:00:00Z"), // Thursday
  hours,
  blocked: [{ weekday: 2, start_time: "08:00", end_time: "11:00" }],
  busy: [],
  base,
  customer: { lat: 53.41, lng: -2.15 },
  isNorth: false,
  northCutoff: "15:00",
  jobMinutes: 75,
  earliestDayOffset: 1,
  ...over,
});

describe("slot engine", () => {
  it("never offers Tuesday 08:00 to 11:00", () => {
    for (const s of allCandidates(input())) {
      const p = londonParts(s.start);
      const weekday = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
      if (weekday === 2) expect(p.minutes).toBeGreaterThanOrEqual(11 * 60);
    }
  });

  it("north jobs end by the cutoff", () => {
    const all = allCandidates(input({ isNorth: true, customer: { lat: 53.51, lng: -2.2 } }));
    expect(all.length).toBeGreaterThan(0);
    for (const s of all) expect(londonParts(s.end).minutes).toBeLessThanOrEqual(15 * 60);
  });

  it("lead time pushes the first slot", () => {
    const [first] = proposeSlots(input({ earliestDayOffset: 2 }));
    expect(londonParts(first!.start).key >= "2026-10-03").toBe(true);
  });

  it("returns 3 slots over at least 2 days, on 15 minute marks", () => {
    const slots = proposeSlots(input());
    expect(slots).toHaveLength(3);
    expect(new Set(slots.map((s) => s.day)).size).toBeGreaterThanOrEqual(2);
    for (const s of slots) expect(londonParts(s.start).minutes % 15).toBe(0);
  });

  it("avoids existing bookings plus travel", () => {
    const busy = [{ start: new Date("2026-10-02T08:00:00Z"), end: new Date("2026-10-02T15:00:00Z"), loc: base }];
    for (const s of allCandidates(input({ busy }))) {
      expect(s.start >= busy[0]!.end || s.end <= busy[0]!.start).toBe(true);
    }
  });
});
