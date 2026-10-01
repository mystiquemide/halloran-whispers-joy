import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { allCandidates, postcodeDistrict, proposeSlots, roundUp, type SlotInput } from "./slots";
import { northLine } from "./parts-wording";

const tokenSchema = z.object({
  request_id: z.string().uuid(),
  public_token: z.string().min(32),
});

const BAD_LINK = "This booking link is not valid. Start again from the first step.";

export type SlotOverrides = { jobMinutes?: number; toOrder?: Array<{ name: string }> };

/** public_token null = caller is a verified owner. */
export async function buildInput(request_id: string, public_token: string | null, overrides: SlotOverrides = {}) {
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  let q = admin.from("requests").select("id, public_token, status, postcode, lat, lng").eq("id", request_id);
  if (public_token !== null) q = q.eq("public_token", public_token);
  const { data: req } = await q.maybeSingle();
  if (!req) throw new Error(BAD_LINK);

  const [settingsRes, hoursRes, blockedRes, northRes, readRes] = await Promise.all([
    admin.from("settings").select("base_lat, base_lng, supplier_lead_days, north_cutoff_time").limit(1).single(),
    admin.from("working_hours").select("weekday, start_time, end_time, is_working"),
    admin.from("blocked_windows").select("weekday, start_time, end_time"),
    admin.from("north_areas").select("postcode_district"),
    admin
      .from("job_reads")
      .select("confidence, job_minutes, parts")
      .eq("request_id", req.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const settings = settingsRes.data;
  if (!settings || settings.base_lat == null || settings.base_lng == null) throw new Error("Sam's diary isn't open for bookings yet. Message him on WhatsApp instead.");

  const read = readRes.data;
  const diagnostic = !read || read.confidence !== "high" || !read.job_minutes;
  const jobMinutes = overrides.jobMinutes ?? (diagnostic ? 30 : roundUp(read.job_minutes!, 15));
  const parts = ((read?.parts as Array<{ name: string; status: string }> | null) ?? []);
  const toOrder = overrides.toOrder ?? (diagnostic ? [] : parts.filter((p) => p.status === "order_needed"));
  const leadDays = Number(settings.supplier_lead_days);
  const earliestDayOffset = toOrder.length > 0 ? Math.max(1, leadDays) : 1;

  const now = new Date();
  const horizon = new Date(now.getTime() + (earliestDayOffset + 21) * 86400000).toISOString();
  const [bookingsRes, requestedRes] = await Promise.all([
    admin
      .from("bookings")
      .select("start_at, end_at, requests!inner(status, lat, lng)")
      .gte("end_at", now.toISOString())
      .lte("start_at", horizon),
    admin
      .from("requests")
      .select("requested_start, requested_end, lat, lng")
      .in("status", ["requested", "approved"])
      .neq("id", req.id)
      .gte("requested_end", now.toISOString())
      .lte("requested_start", horizon),
  ]);
  const busy: SlotInput["busy"] = [];
  for (const b of (bookingsRes.data ?? []) as any[]) {
    const r = b.requests;
    if (r && (r.status === "declined" || r.status === "cancelled")) continue;
    busy.push({ start: new Date(b.start_at), end: new Date(b.end_at), loc: r?.lat != null && r?.lng != null ? { lat: r.lat, lng: r.lng } : null });
  }
  for (const r of requestedRes.data ?? []) {
    if (!r.requested_start || !r.requested_end) continue;
    busy.push({ start: new Date(r.requested_start), end: new Date(r.requested_end), loc: r.lat != null && r.lng != null ? { lat: r.lat, lng: r.lng } : null });
  }

  const district = postcodeDistrict(req.postcode);
  const isNorth = !!district && (northRes.data ?? []).some((n) => n.postcode_district.toUpperCase() === district);

  const input: SlotInput = {
    now,
    hours: hoursRes.data ?? [],
    blocked: blockedRes.data ?? [],
    busy,
    base: { lat: settings.base_lat, lng: settings.base_lng },
    customer: req.lat != null && req.lng != null ? { lat: req.lat, lng: req.lng } : null,
    isNorth,
    northCutoff: String(settings.north_cutoff_time).slice(0, 5),
    jobMinutes,
    earliestDayOffset,
  };
  return { admin, req, input, diagnostic, toOrder, isNorth, district, leadDays };
}

const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short" });
const finishFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export const proposeSlotsFn = createServerFn({ method: "POST" })
  .inputValidator((d) => tokenSchema.parse(d))
  .handler(async ({ data }) => {
    const { req, input, diagnostic, toOrder, isNorth } = await buildInput(data.request_id, data.public_token);
    const slots = proposeSlots(input);
    const firstDay = slots[0] ? dayFmt.format(slots[0].start) : null;
    const reasonBase = diagnostic
      ? `${input.jobMinutes} min diagnostic visit`
      : toOrder.length > 0
        ? `after the ${toOrder[0]!.name.toLowerCase()} arrives${firstDay ? ` ${firstDay}` : ""}`
        : `${input.jobMinutes} min, part on the van`;
    return {
      status: req.status as string,
      public_token: req.public_token as string,
      jobMinutes: input.jobMinutes,
      diagnostic,
      orderPart: toOrder[0]?.name ?? null,
      partsOnVan: !diagnostic && toOrder.length === 0,
      slots: slots.map((s) => ({
        start: s.start.toISOString(),
        end: s.end.toISOString(),
        travel_minutes: s.travel_minutes,
        reason: isNorth ? `${reasonBase}. ${northLine(input.northCutoff, finishFmt.format(s.end))}` : reasonBase,
      })),
    };
  });

export const requestSlotFn = createServerFn({ method: "POST" })
  .inputValidator((d) => tokenSchema.extend({ start: z.string().datetime().nullable() }).parse(d))
  .handler(async ({ data }) => {
    const { admin, req, input } = await buildInput(data.request_id, data.public_token);
    if (["requested", "approved"].includes(req.status)) return { result: "ok" as const, public_token: req.public_token as string };
    if (!["read", "read_failed"].includes(req.status)) throw new Error("Finish the earlier steps first.");

    if (data.start === null) {
      // "Send request without a time" when Sam is full.
      await admin.from("requests").update({ status: "requested", requested_start: null, requested_end: null }).eq("id", req.id);
      return { result: "ok" as const, public_token: req.public_token as string };
    }

    const startMs = new Date(data.start).getTime();
    const match = allCandidates(input).find((c) => c.start.getTime() === startMs);
    if (!match) return { result: "taken" as const };

    const { data: res, error } = await admin.rpc("request_slot", {
      p_request_id: req.id,
      p_start: match.start.toISOString(),
      p_end: match.end.toISOString(),
    });
    if (error) throw new Error("We couldn't save that time. Pick it again.");
    if (res === "taken") return { result: "taken" as const };
    return { result: "ok" as const, public_token: req.public_token as string };
  });
