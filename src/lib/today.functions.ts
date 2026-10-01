import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { londonParts, londonToUtc, postcodeDistrict, travelMinutes, toMinutes } from "./slots";
import { whatsappDigits } from "./owner.functions";

const APPLIANCE: Record<string, string> = {
  washing_machine: "Washing machine",
  dishwasher: "Dishwasher",
  oven: "Oven",
  tumble_dryer: "Tumble dryer",
  other: "Appliance",
};
const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" });

async function assertOwner(supabase: any) {
  const { data, error } = await supabase.rpc("is_owner");
  if (error || data !== true) throw new Error("This account can't open Sam's tools.");
}

function dayRange(key: string) {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  return { y, m, d, from: londonToUtc(y, m, d, 0), to: londonToUtc(y, m, d, 24 * 60), weekday: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}

function nextKey(key: string) {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

async function bookingsFor(admin: any, key: string) {
  const r = dayRange(key);
  const { data: bookings } = await admin
    .from("bookings")
    .select("*")
    .gte("start_at", r.from.toISOString())
    .lt("start_at", r.to.toISOString())
    .order("start_at");
  const ids = (bookings ?? []).map((b: any) => b.request_id);
  const { data: reqs } = ids.length
    ? await admin.from("requests").select("id, customer_name, postcode, mobile, appliance_hint, lat, lng, status").in("id", ids)
    : { data: [] };
  const { data: reads } = ids.length
    ? await admin.from("job_reads").select("request_id, appliance, corrections, created_at").in("request_id", ids).order("created_at", { ascending: false })
    : { data: [] };
  const readMap = new Map<string, any>();
  for (const x of reads ?? []) if (!readMap.has(x.request_id)) readMap.set(x.request_id, x);
  const reqMap = new Map<string, any>((reqs ?? []).map((x: any) => [x.id, x]));
  return (bookings ?? [])
    .map((b: any) => {
      const q = reqMap.get(b.request_id);
      if (!q || q.status !== "approved") return null;
      const read = readMap.get(b.request_id);
      const fix = (read?.corrections ?? []).find((c: any) => c.field === "appliance");
      const appliance = (fix ? fix.customer_value : read?.appliance) ?? q.appliance_hint ?? "other";
      return { b, q, appliance: APPLIANCE[appliance] ?? "Appliance" };
    })
    .filter(Boolean) as { b: any; q: any; appliance: string }[];
}

export const getDay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertOwner(context.supabase);
    const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
    const key = data.date ?? londonParts(new Date()).key;
    const r = dayRange(key);
    const [{ data: settings }, { data: hours }, { data: blocked }] = await Promise.all([
      admin.from("settings").select("base_lat, base_lng").eq("id", 1).single(),
      admin.from("working_hours").select("*").eq("weekday", r.weekday).maybeSingle(),
      admin.from("blocked_windows").select("*").eq("weekday", r.weekday).order("start_time"),
    ]);
    const rows = await bookingsFor(admin, key);
    const base = settings?.base_lat != null && settings?.base_lng != null ? { lat: settings.base_lat, lng: settings.base_lng } : null;
    let prev = base;
    const jobs = rows.map(({ b, q, appliance }) => {
      const loc = q.lat != null && q.lng != null ? { lat: q.lat, lng: q.lng } : null;
      const drive = travelMinutes(prev, loc);
      prev = loc;
      const s = londonParts(new Date(b.start_at)).minutes;
      return {
        id: b.id,
        startMin: s,
        endMin: s + b.job_minutes,
        start: timeFmt.format(new Date(b.start_at)),
        end: timeFmt.format(new Date(b.end_at)),
        minutes: b.job_minutes as number,
        name: (q.customer_name as string | null) ?? "Customer",
        area: postcodeDistrict(q.postcode) ?? "Area unknown",
        appliance,
        parts: b.parts_status as "on_van" | "order_needed",
        late: b.late_notice_minutes as number | null,
        drive,
        canMessage: !!whatsappDigits(q.mobile),
      };
    });

    const tKey = nextKey(key);
    const tomorrow = (await bookingsFor(admin, tKey)).map(({ b, q, appliance }) => ({
      id: b.id,
      name: (q.customer_name as string | null) ?? "Customer",
      time: timeFmt.format(new Date(b.start_at)),
      appliance,
      waSent: b.whatsapp_reminder_sent_at as string | null,
      emailSent: b.email_reminder_sent_at as string | null,
      canMessage: !!whatsappDigits(q.mobile),
    }));

    const ws = hours?.is_working && hours.start_time ? toMinutes(hours.start_time) : 8 * 60;
    const we = hours?.is_working && hours.end_time ? toMinutes(hours.end_time) : 18 * 60;
    const dayStart = Math.min(ws, ...jobs.map((j) => j.startMin), ...(blocked ?? []).map((x) => toMinutes(x.start_time)));
    const dayEnd = Math.max(we, ...jobs.map((j) => j.endMin), ...(blocked ?? []).map((x) => toMinutes(x.end_time)));
    const label = dayFmt.format(londonToUtc(r.y, r.m, r.d, 12 * 60));
    const tLabel = (() => { const t = dayRange(tKey); return dayFmt.format(londonToUtc(t.y, t.m, t.d, 12 * 60)); })();

    return {
      key,
      label,
      tomorrowLabel: tLabel,
      isToday: key === londonParts(new Date()).key,
      working: !!hours?.is_working,
      dayStart: Math.floor(dayStart / 60) * 60,
      dayEnd: Math.ceil(dayEnd / 60) * 60,
      blocked: (blocked ?? []).map((x) => ({ id: x.id, label: x.label, startMin: toMinutes(x.start_time), endMin: toMinutes(x.end_time), start: x.start_time.slice(0, 5), end: x.end_time.slice(0, 5) })),
      jobs,
      tomorrow,
    };
  });

async function loadBooking(admin: any, id: string) {
  const { data: b } = await admin.from("bookings").select("*").eq("id", id).maybeSingle();
  if (!b) throw new Error("That booking doesn't exist any more.");
  const { data: q } = await admin.from("requests").select("customer_name, mobile").eq("id", b.request_id).single();
  const { data: s } = await admin.from("settings").select("owner_first_name").eq("id", 1).single();
  return { b, q, owner: (s?.owner_first_name as string | null) ?? "Sam" };
}

export const runningLate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid(), minutes: z.union([z.literal(15), z.literal(30), z.literal(45)]) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertOwner(context.supabase);
    const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
    const { b, q, owner } = await loadBooking(admin, data.id);
    const { error } = await admin.from("bookings").update({ late_notice_minutes: data.minutes }).eq("id", b.id);
    if (error) throw new Error("Couldn't save that. Tap the time again.");
    const arrival = timeFmt.format(new Date(new Date(b.start_at).getTime() + data.minutes * 60000));
    const message = `Hi ${q.customer_name ?? "there"}, it's ${owner}. I'm running about ${data.minutes} min late, sorry. New arrival around ${arrival} (UK time).`;
    const digits = whatsappDigits(q.mobile);
    return { message, waUrl: digits ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : null };
  });

export const sendReminder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertOwner(context.supabase);
    const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
    const { b, q, owner } = await loadBooking(admin, data.id);
    const start = new Date(b.start_at);
    const message = `Hi ${q.customer_name ?? "there"}, it's ${owner} from Halloran. Just a reminder I'm coming tomorrow, ${dayFmt.format(start)}, at ${timeFmt.format(start)} (UK time). Reply here if anything changes.`;
    const digits = whatsappDigits(q.mobile);
    if (!digits) throw new Error("This customer's mobile number doesn't work on WhatsApp.");
    await admin.from("bookings").update({ whatsapp_reminder_sent_at: new Date().toISOString() }).eq("id", b.id);
    return { waUrl: `https://wa.me/${digits}?text=${encodeURIComponent(message)}` };
  });
