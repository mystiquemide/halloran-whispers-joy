import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { allCandidates, postcodeDistrict, proposeSlots, travelMinutes, londonParts } from "./slots";
import { buildInput } from "./slots.functions";
import { partsPhrase } from "./parts-wording";

const APPLIANCE_LABEL: Record<string, string> = {
  washing_machine: "washing machine",
  dishwasher: "dishwasher",
  oven: "oven",
  tumble_dryer: "tumble dryer",
  other: "appliance",
};

async function assertOwner(supabase: any) {
  const { data, error } = await supabase.rpc("is_owner");
  if (error || data !== true) throw new Error("This account can't open Sam's tools.");
}

type Part = { name: string; part_number: string | null; status: "on_van" | "order_needed" };
type Correction = { field: string; ai_value: string | null; customer_value: string | null };

function corrected(read: any, field: string): string | null {
  const c = ((read?.corrections ?? []) as Correction[]).find((x) => x.field === field);
  return c ? c.customer_value : (read?.[field] ?? null);
}

export function whatsappDigits(mobile: string | null) {
  if (!mobile) return null;
  let m = mobile.replace(/[^\d+]/g, "");
  if (m.startsWith("+")) m = m.slice(1);
  else if (m.startsWith("0")) m = `44${m.slice(1)}`;
  return /^\d{10,15}$/.test(m) ? m : null;
}

const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" });
const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function kitPhrase(parts: Part[], diagnostic: boolean, fallback = "my diagnostic kit") {
  return diagnostic ? fallback : partsPhrase(parts.map((p) => p.name), fallback);
}

function waMessage(o: { name: string | null; owner: string; start: Date; end: Date; appliance: string; parts: Part[]; diagnostic: boolean }) {
  const kit = kitPhrase(o.parts, o.diagnostic);
  return `Hi ${o.name ?? "there"}, it's ${o.owner} from Halloran. You're booked ${dayFmt.format(o.start)} ${timeFmt.format(o.start)} to ${timeFmt.format(o.end)} (UK time) for your ${o.appliance}. I'll bring ${kit}. Reply here if anything changes.`;
}

type EmailState = "sent" | "not_sent" | "no_address";

async function sendConfirmation(admin: any, r: any, b: any, appliance: string, parts: Part[], diagnostic: boolean): Promise<EmailState> {
  if (b.confirmation_email_sent_at) return "sent";
  if (!r.email) return "no_address";
  try {
    const { sendTemplateEmail } = await import("./email-templates/send-email");
    const { getRequest } = await import("@tanstack/react-start/server");
    const siteUrl = process.env["VITE_SITE_URL"] ?? new URL(getRequest().url).origin;
    const start = new Date(b.start_at);
    const end = new Date(b.end_at);
    const res = await sendTemplateEmail("booking-confirmation", r.email, {
      templateData: {
        firstName: (r.customer_name ?? "").split(" ")[0] || "there",
        dayLabel: dayFmt.format(start),
        startLabel: timeFmt.format(start),
        endLabel: timeFmt.format(end),
        appliance,
        bring: kitPhrase(parts, diagnostic, "his diagnostic kit"),
        postcode: r.postcode ?? "",
        statusUrl: r.public_token ? `${siteUrl}/r/${r.public_token}` : "",
      },
      idempotencyKey: `booking-confirmation-${b.id}`,
    });
    if (!res.sent) return "not_sent";
    await admin.from("bookings").update({ confirmation_email_sent_at: new Date().toISOString() }).eq("id", b.id);
    return "sent";
  } catch (err) {
    console.error("confirmation email failed", b.id, err instanceof Error ? err.message : err);
    return "not_sent";
  }
}

async function latestReads(supabase: any, ids: string[]) {
  if (ids.length === 0) return new Map<string, any>();
  const { data } = await supabase
    .from("job_reads")
    .select("*")
    .in("request_id", ids)
    .order("created_at", { ascending: false });
  const map = new Map<string, any>();
  for (const r of data ?? []) if (!map.has(r.request_id)) map.set(r.request_id, r);
  return map;
}

export const listRequests = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const sb = context.supabase as any;
    await assertOwner(sb);
    const { data: reqs, error } = await sb
      .from("requests")
      .select("id, status, customer_name, postcode, appliance_hint, requested_start, requested_end, created_at")
      .in("status", ["requested", "approved", "declined"])
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error("Couldn't load your requests. Refresh to try again.");
    const reads = await latestReads(sb, (reqs ?? []).map((r: any) => r.id));
    const { data: bookings } = await sb.from("bookings").select("request_id, start_at, end_at");
    const bookingBy = new Map<string, any>((bookings ?? []).map((b: any) => [b.request_id, b]));

    // Next real job today for the empty state.
    const now = new Date();
    const todayKey = londonParts(now).key;
    const approved = new Map<string, any>((reqs ?? []).filter((r: any) => r.status === "approved").map((r: any) => [r.id, r]));
    const nextToday = (bookings ?? [])
      .filter((b: any) => approved.has(b.request_id) && new Date(b.end_at) > now && londonParts(new Date(b.start_at)).key === todayKey)
      .sort((a: any, b: any) => a.start_at.localeCompare(b.start_at))[0];

    return {
      nextToday: nextToday
        ? { start: nextToday.start_at as string, area: postcodeDistrict(approved.get(nextToday.request_id)?.postcode) }
        : null,
      rows: (reqs ?? []).map((r: any) => {
        const read = reads.get(r.id);
        const b = bookingBy.get(r.id);
        return {
          id: r.id as string,
          status: r.status as "requested" | "approved" | "declined",
          name: r.customer_name as string | null,
          area: postcodeDistrict(r.postcode),
          appliance: (corrected(read, "appliance") ?? r.appliance_hint) as string | null,
          confidence: (read?.confidence ?? null) as "high" | "low" | null,
          start: (b?.start_at ?? r.requested_start) as string | null,
          end: (b?.end_at ?? r.requested_end) as string | null,
          created_at: r.created_at as string,
        };
      }),
    };
  });

export const getRequestDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    await assertOwner(sb);
    return detailCore(sb, data.id);
  });

/** Shared by the owner inbox and the token-based Sam's view. Caller must authorise first. */
export async function detailCore(sb: any, id: string) {
    const { data: r } = await sb.from("requests").select("*").eq("id", id).maybeSingle();
    if (!r) throw new Error("That request doesn't exist.");
    const read = (await latestReads(sb, [r.id])).get(r.id) ?? null;
    const { data: booking } = await sb.from("bookings").select("*").eq("request_id", r.id).maybeSingle();

    const sign = async (path: string | null) => {
      if (!path) return null;
      const { data: s } = await sb.storage.from("intake").createSignedUrl(path, 600);
      return (s?.signedUrl as string) ?? null;
    };
    const [videoUrl, plateUrl, voiceUrl] = await Promise.all([sign(r.video_path), sign(r.plate_path), sign(r.voice_path)]);

    const { input, isNorth } = await buildInput(r.id, null);
    const start = booking?.start_at ?? r.requested_start;
    let driveMinutes: number | null = null;
    let driveFrom: "base" | "previous job" = "base";
    if (start && input.customer) {
      const s = new Date(start);
      const key = londonParts(s).key;
      const prev = input.busy
        .filter((b) => b.end <= s && londonParts(b.start).key === key)
        .sort((a, b) => b.end.getTime() - a.end.getTime())[0];
      driveMinutes = travelMinutes(prev?.loc ?? input.base, input.customer);
      if (prev) driveFrom = "previous job";
    }

    return {
      id: r.id as string,
      status: r.status as string,
      name: r.customer_name as string | null,
      mobile: r.mobile as string | null,
      email: r.email as string | null,
      postcode: r.postcode as string | null,
      access_notes: r.access_notes as string | null,
      typed: r.typed_description as string | null,
      declined_reason: r.declined_reason as string | null,
      appliance_hint: r.appliance_hint as string | null,
      requested_start: r.requested_start as string | null,
      requested_end: r.requested_end as string | null,
      videoUrl,
      plateUrl,
      voiceUrl,
      driveMinutes,
      driveFrom,
      jobMinutes: input.jobMinutes,
      northCutoff: isNorth ? input.northCutoff : null,
      read: read
        ? {
            transcript: read.transcript as string | null,
            appliance: read.appliance as string | null,
            brand: read.brand as string | null,
            model_number: read.model_number as string | null,
            fault: read.fault as string | null,
            evidence: (read.evidence ?? []) as string[],
            parts: (read.parts ?? []) as Part[],
            confidence: read.confidence as "high" | "low" | null,
            corrections: (read.corrections ?? []) as Correction[],
          }
        : null,
      booking: booking
        ? { start: booking.start_at as string, end: booking.end_at as string, job_minutes: booking.job_minutes as number, parts_status: booking.parts_status as string, part_eta: booking.part_eta as string | null, email_sent: !!(booking as any).confirmation_email_sent_at }
        : null,
    };
}

export const adjustSchema = z.object({
  id: z.string().uuid(),
  job_minutes: z.number().int().min(15).max(480).refine((n) => n % 15 === 0),
  parts: z.array(z.object({ name: z.string(), part_number: z.string().nullable(), status: z.enum(["on_van", "order_needed"]) })),
});

export async function slotsCore(data: z.infer<typeof adjustSchema>) {
  const { input } = await buildInput(data.id, null, {
    jobMinutes: data.job_minutes,
    toOrder: data.parts.filter((p) => p.status === "order_needed"),
  });
  return proposeSlots(input, 6).map((s) => ({ start: s.start.toISOString(), end: s.end.toISOString(), travel_minutes: s.travel_minutes }));
}

export const ownerSlots = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => adjustSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertOwner(context.supabase);
    return slotsCore(data);
  });

export const approveAdjustSchema = adjustSchema.omit({ id: true }).extend({ start: z.string().datetime().nullable() }).nullable();

export const approveRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid(), adjust: approveAdjustSchema }).parse(d))
  .handler(async ({ data, context }) => {
    await assertOwner(context.supabase);
    return approveCore(data);
  });

/** Shared approve logic. Caller must authorise first. */
export async function approveCore(data: { id: string; adjust: z.infer<typeof approveAdjustSchema> }) {
    const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
    const { data: r } = await admin.from("requests").select("*").eq("id", data.id).maybeSingle();
    if (!r) throw new Error("That request doesn't exist.");
    const { data: read } = await admin
      .from("job_reads")
      .select("*")
      .eq("request_id", r.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { data: settings } = await admin.from("settings").select("owner_first_name, supplier_lead_days").eq("id", 1).single();

    const appliance = APPLIANCE_LABEL[(corrected(read, "appliance") ?? r.appliance_hint ?? "other") as string] ?? "appliance";
    const finish = async (b: any, parts: Part[], diagnostic: boolean) => {
      const digits = whatsappDigits(r.mobile);
      const message = waMessage({
        name: r.customer_name,
        owner: settings?.owner_first_name ?? "Sam",
        start: new Date(b.start_at),
        end: new Date(b.end_at),
        appliance,
        parts,
        diagnostic,
      });
      const email = await sendConfirmation(admin, r, b, appliance, parts, diagnostic);
      return {
        message,
        waUrl: digits ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : null,
        name: r.customer_name as string | null,
        email,
      };
    };

    const readParts = ((read?.parts ?? []) as Part[]);
    const diagnosticRead = !read || read.confidence !== "high";

    // Idempotent: an existing booking is returned as-is.
    const { data: existing } = await admin.from("bookings").select("*").eq("request_id", r.id).maybeSingle();
    if (existing) return finish(existing, readParts, diagnosticRead);
    if (r.status !== "requested") throw new Error("This request can't be approved any more.");

    const parts = data.adjust?.parts ?? readParts;
    const diagnostic = data.adjust ? diagnosticRead && parts.length === 0 : diagnosticRead;
    const { input } = await buildInput(r.id, null, data.adjust
      ? { jobMinutes: data.adjust.job_minutes, toOrder: parts.filter((p) => p.status === "order_needed") }
      : {});

    let startIso = data.adjust?.start ?? r.requested_start;
    let endIso: string | null = null;
    if (!startIso) throw new Error("Pick a time first.");
    if (data.adjust?.start || data.adjust) {
      const match = allCandidates(input).find((c) => c.start.getTime() === new Date(startIso!).getTime());
      if (!match) throw new Error("That time no longer fits. Pick another.");
      startIso = match.start.toISOString();
      endIso = match.end.toISOString();
    } else {
      endIso = r.requested_end ?? new Date(new Date(startIso).getTime() + input.jobMinutes * 60000).toISOString();
    }

    const needsOrder = parts.some((p) => p.status === "order_needed");
    const eta = needsOrder ? new Date(Date.now() + Number(settings?.supplier_lead_days ?? 2) * 86400000).toISOString().slice(0, 10) : null;
    const { data: inserted, error } = await admin
      .from("bookings")
      .insert({
        request_id: r.id,
        start_at: startIso,
        end_at: endIso!,
        job_minutes: Math.round((new Date(endIso!).getTime() - new Date(startIso).getTime()) / 60000),
        parts_status: needsOrder ? "order_needed" : "on_van",
        part_eta: eta,
        confirmed_at: new Date().toISOString(),
      })
      .select("*")
      .single();
    let booking = inserted;
    if (error) {
      // A second click raced us: the unique index kept it to one booking.
      const { data: again } = await admin.from("bookings").select("*").eq("request_id", r.id).maybeSingle();
      if (!again) throw new Error("Couldn't create the booking. Tap Approve again.");
      booking = again;
    }
    if (data.adjust && read) {
      await admin.from("job_reads").update({ parts, job_minutes: data.adjust.job_minutes }).eq("id", read.id);
    }
    await admin
      .from("requests")
      .update({ status: "approved", requested_start: booking!.start_at, requested_end: booking!.end_at })
      .eq("id", r.id);
    return finish(booking!, parts, diagnostic);
}

export const declineRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid(), reason: z.string().trim().min(3).max(500) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertOwner(context.supabase);
    return declineCore(data);
  });

/** Shared decline logic. Caller must authorise first. */
export async function declineCore(data: { id: string; reason: string }) {
    const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
    const { data: r } = await admin.from("requests").select("status, customer_name, mobile, public_token").eq("id", data.id).maybeSingle();
    if (!r) throw new Error("That request doesn't exist.");
    if (r.status !== "requested") throw new Error("Only new requests can be declined.");
    const { error } = await admin.from("requests").update({ status: "declined", declined_reason: data.reason }).eq("id", data.id);
    if (error) throw new Error("Couldn't decline that one. Tap Decline again.");
    const { data: settings } = await admin.from("settings").select("owner_first_name").eq("id", 1).single();
    const { getRequest } = await import("@tanstack/react-start/server");
    const origin = process.env["VITE_SITE_URL"] ?? new URL(getRequest().url).origin;
    const owner = settings?.owner_first_name ?? "Sam";
    const reason = data.reason.replace(/[.!?]?$/, ".");
    const message = `Hi ${r.customer_name ?? "there"}, it's ${owner} from Halloran. Sorry, I can't do that one: ${reason} You can pick another time here: ${origin}/r/${r.public_token}`;
    const digits = whatsappDigits(r.mobile);
    return {
      email: "unavailable" as const,
      message,
      waUrl: digits ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : null,
    };
}
