import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const tokenSchema = z.object({ token: z.string().min(32).max(128).regex(/^[a-f0-9]+$/i) });

async function getAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export const getRequestStatus = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => tokenSchema.parse(d))
  .handler(async ({ data }) => {
    const admin = await getAdmin();
    const { data: req } = await admin
      .from("requests")
      .select("id, status, postcode, appliance_hint, requested_start, requested_end, declined_reason")
      .eq("public_token", data.token)
      .maybeSingle();
    if (!req) return null;
    const [{ data: read }, { data: booking }, { data: settings }] = await Promise.all([
      admin.from("job_reads").select("appliance, job_minutes, parts, corrections").eq("request_id", req.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      admin.from("bookings").select("start_at, end_at, job_minutes, parts_status, part_eta, whatsapp_reminder_sent_at, email_reminder_sent_at").eq("request_id", req.id).maybeSingle(),
      admin.from("settings").select("business_name, owner_first_name").limit(1).maybeSingle(),
    ]);
    const corr = (read?.corrections ?? {}) as Record<string, unknown>;
    const parts = ((read?.parts as Array<{ name?: string }> | null) ?? []).map((p) => p?.name).filter((n): n is string => !!n);
    const start = booking?.start_at ?? req.requested_start;
    const end = booking?.end_at ?? req.requested_end;
    return {
      request_id: req.id as string,
      status: req.status as string,
      postcode: req.postcode as string | null,
      appliance: (typeof corr["appliance"] === "string" ? (corr["appliance"] as string) : null) ?? read?.appliance ?? req.appliance_hint ?? null,
      start: start as string | null,
      end: end as string | null,
      job_minutes: booking?.job_minutes ?? read?.job_minutes ?? (start && end ? Math.round((+new Date(end) - +new Date(start)) / 60000) : null),
      parts,
      parts_status: booking?.parts_status ?? null,
      part_eta: booking?.part_eta ?? null,
      reminder_sent: !!(booking?.whatsapp_reminder_sent_at || booking?.email_reminder_sent_at),
      done: !!booking && new Date(booking.end_at).getTime() < Date.now(),
      declined_reason: req.declined_reason as string | null,
      business: (settings?.business_name as string | undefined) ?? "Halloran Appliance Repair",
      owner: (settings?.owner_first_name as string | undefined) ?? "Sam",
    };
  });

export const rebookDeclined = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => tokenSchema.parse(d))
  .handler(async ({ data }) => {
    const admin = await getAdmin();
    const { data: req } = await admin.from("requests").select("id, status").eq("public_token", data.token).maybeSingle();
    if (!req) throw new Error("This booking link is not valid.");
    if (req.status === "declined") {
      const { error } = await admin
        .from("requests")
        .update({ status: "read", requested_start: null, requested_end: null })
        .eq("id", req.id)
        .eq("status", "declined");
      if (error) throw new Error("We couldn't reopen your request. Check your signal and try again.");
    }
    return { request_id: req.id as string };
  });
