// Pure slot engine. No I/O, so it can be unit tested.
// All wall-clock times are Europe/London; returned instants are UTC Dates.

export type LatLng = { lat: number; lng: number };
export type Hours = { weekday: number; start_time: string | null; end_time: string | null; is_working: boolean };
export type Blocked = { weekday: number; start_time: string; end_time: string };
export type Busy = { start: Date; end: Date; loc: LatLng | null };

export type SlotInput = {
  now: Date;
  hours: Hours[];
  blocked: Blocked[];
  busy: Busy[];
  base: LatLng;
  customer: LatLng | null;
  isNorth: boolean;
  northCutoff: string; // "HH:MM"
  jobMinutes: number;
  earliestDayOffset: number; // 1 = tomorrow
  workingDays?: number; // default 7
};

export type Slot = { start: Date; end: Date; travel_minutes: number; added_travel: number; day: string };

const TZ = "Europe/London";
const UNKNOWN_TRAVEL = 20; // used when the customer's postcode couldn't be checked

export function roundUp(n: number, step: number) {
  return Math.ceil(n / step) * step;
}

export function haversineKm(a: LatLng, b: LatLng) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function travelMinutes(a: LatLng | null, b: LatLng | null) {
  if (!a || !b) return UNKNOWN_TRAVEL;
  return Math.max(5, roundUp(((haversineKm(a, b) * 1.3) / 30) * 60, 5));
}

export function toMinutes(t: string) {
  const [h, m] = t.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

const partsFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** London wall-clock parts of a UTC instant. */
export function londonParts(d: Date) {
  const p = Object.fromEntries(partsFmt.formatToParts(d).map((x) => [x.type, x.value]));
  const y = Number(p["year"]), m = Number(p["month"]), day = Number(p["day"]);
  return { y, m, d: day, minutes: Number(p["hour"]) * 60 + Number(p["minute"]), key: `${p["year"]}-${p["month"]}-${p["day"]}` };
}

/** UTC instant for a London wall-clock date + minutes after midnight. */
export function londonToUtc(y: number, m: number, d: number, minutes: number) {
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  const lp = londonParts(new Date(guess));
  const asUtc = Date.UTC(lp.y, lp.m - 1, lp.d, 0, lp.minutes);
  const offset = asUtc - guess; // London minus UTC
  return new Date(guess - offset);
}

type Day = { y: number; m: number; d: number; weekday: number; key: string };

export function workingDaysFrom(input: Pick<SlotInput, "now" | "hours" | "earliestDayOffset" | "workingDays">): Day[] {
  const today = londonParts(input.now);
  const out: Day[] = [];
  const want = input.workingDays ?? 7;
  for (let i = input.earliestDayOffset; out.length < want && i < input.earliestDayOffset + 60; i++) {
    const dt = new Date(Date.UTC(today.y, today.m - 1, today.d + i));
    const weekday = dt.getUTCDay();
    const h = input.hours.find((x) => x.weekday === weekday);
    if (!h || !h.is_working || !h.start_time || !h.end_time) continue;
    const y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, d = dt.getUTCDate();
    out.push({ y, m, d, weekday, key: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` });
  }
  return out;
}

/** Every start that fits, across the working days. */
export function allCandidates(input: SlotInput): Slot[] {
  const job = input.jobMinutes;
  const cutoff = toMinutes(input.northCutoff);
  const out: Slot[] = [];

  for (const day of workingDaysFrom(input)) {
    const h = input.hours.find((x) => x.weekday === day.weekday)!;
    const ws = toMinutes(h.start_time!);
    const we = toMinutes(h.end_time!);

    type Ob = { s: number; e: number; loc: LatLng | null; kind: "blocked" | "busy" };
    const obs: Ob[] = [];
    for (const b of input.blocked.filter((x) => x.weekday === day.weekday)) {
      obs.push({ s: toMinutes(b.start_time), e: toMinutes(b.end_time), loc: input.base, kind: "blocked" });
    }
    for (const b of input.busy) {
      const s = londonParts(b.start);
      const e = londonParts(b.end);
      if (s.key !== day.key) continue;
      obs.push({ s: s.minutes, e: e.key === day.key ? e.minutes : 24 * 60, loc: b.loc, kind: "busy" });
    }
    obs.sort((a, b) => a.s - b.s);

    // Walk gaps between obstacles.
    let cursor = ws;
    let prevLoc: LatLng | null = input.base;
    const gaps: Array<{ s: number; e: number; from: LatLng | null; to: LatLng | null; toIsBooking: boolean }> = [];
    for (const o of obs) {
      if (o.s > cursor) gaps.push({ s: cursor, e: Math.min(o.s, we), from: prevLoc, to: o.loc, toIsBooking: o.kind === "busy" });
      if (o.e > cursor) {
        cursor = o.e;
        prevLoc = o.loc;
      }
    }
    if (cursor < we) gaps.push({ s: cursor, e: we, from: prevLoc, to: null, toIsBooking: false });

    for (const g of gaps) {
      if (g.e <= g.s) continue;
      const tin = travelMinutes(g.from, input.customer);
      const tout = g.to ? travelMinutes(input.customer, g.to) : 0;
      for (let s = roundUp(g.s + tin, 15); s + job + tout <= g.e; s += 15) {
        if (s < ws || s + job > we) continue;
        if (input.isNorth && s + job > cutoff) continue;
        out.push({
          start: londonToUtc(day.y, day.m, day.d, s),
          end: londonToUtc(day.y, day.m, day.d, s + job),
          travel_minutes: tin,
          added_travel: tin + tout,
          day: day.key,
        });
      }
    }
  }
  return out;
}

/** Rank by earliest start then least travel; 3 slots spread over 2+ days when possible. */
export function proposeSlots(input: SlotInput, count = 3): Slot[] {
  const all = allCandidates(input).sort(
    (a, b) => a.start.getTime() - b.start.getTime() || a.added_travel - b.added_travel,
  );
  const days = new Set(all.map((s) => s.day));
  const perDayCap = days.size >= 2 ? count - 1 : count;
  const picks: Slot[] = [];
  const overlaps = (a: Slot, b: Slot) => a.start < b.end && b.start < a.end;
  for (const c of all) {
    if (picks.length >= count) break;
    if (picks.filter((p) => p.day === c.day).length >= perDayCap) continue;
    if (picks.some((p) => overlaps(p, c))) continue;
    picks.push(c);
  }
  return picks.sort((a, b) => a.start.getTime() - b.start.getTime());
}

export function postcodeDistrict(postcode: string | null) {
  if (!postcode) return null;
  const pc = postcode.toUpperCase().replace(/\s+/g, "");
  if (pc.length < 5) return null;
  return pc.slice(0, pc.length - 3);
}
