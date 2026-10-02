import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { adjustSchema, approveAdjustSchema, approveCore, declineCore, detailCore, slotsCore } from "./owner.functions";

// No-login "Sam's view": the public_token authorises one request only.
const token = z.string().min(32).max(128).regex(/^[a-f0-9]+$/i);
const MAX_ACTIONS = 5;

async function requestIdFor(t: string) {
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  const { data } = await admin.from("requests").select("id").eq("public_token", t).maybeSingle();
  if (!data) throw new Error("This booking link is not valid.");
  return { admin, id: data.id as string };
}

async function countAction(admin: any, id: string, action: string) {
  const { count } = await admin.from("sam_view_actions").select("id", { count: "exact", head: true }).eq("request_id", id);
  if ((count ?? 0) >= MAX_ACTIONS) throw new Error("This booking has had too many tries. Ask Sam to take it from here.");
  await admin.from("sam_view_actions").insert({ request_id: id, action });
}

function maskMobile(m: string | null) {
  if (!m) return null;
  const d = m.replace(/\D/g, "");
  const local = d.startsWith("44") ? `0${d.slice(2)}` : d;
  if (local.length < 6) return "•••";
  return `${local.slice(0, 2)}••• •••${local.slice(-3)}`;
}
function maskEmail(e: string | null) {
  if (!e || !e.includes("@")) return e ? "•••" : null;
  const [u, dom] = e.split("@");
  return `${(u ?? "").slice(0, 1)}•••@${dom}`;
}

export const getSamView = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ token }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
    const { data: r } = await admin.from("requests").select("id").eq("public_token", data.token).maybeSingle();
    if (!r) return null;
    const d = await detailCore(admin, r.id);
    return {
      ...d,
      name: d.name ? (d.name.trim().split(/\s+/)[0] ?? null) : null,
      mobile: maskMobile(d.mobile),
      email: maskEmail(d.email),
    };
  });

export const samSlots = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => adjustSchema.omit({ id: true }).extend({ token }).parse(d))
  .handler(async ({ data }) => {
    const rl = await import("./rate-limit.server");
    await rl.limitIp("sam-adjust", 20, rl.MSG_TRIES);
    const { id } = await requestIdFor(data.token);
    return slotsCore({ id, job_minutes: data.job_minutes, parts: data.parts });
  });

export const samApprove = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ token, adjust: approveAdjustSchema }).parse(d))
  .handler(async ({ data }) => {
    const rl = await import("./rate-limit.server");
    await rl.limitIp("sam-action", 20, rl.MSG_TRIES);
    const { admin, id } = await requestIdFor(data.token);
    await countAction(admin, id, "approve");
    return approveCore({ id, adjust: data.adjust });
  });

export const samDecline = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ token, reason: z.string().trim().min(3).max(500) }).parse(d))
  .handler(async ({ data }) => {
    const rl = await import("./rate-limit.server");
    await rl.limitIp("sam-action", 20, rl.MSG_TRIES);
    const { admin, id } = await requestIdFor(data.token);
    await countAction(admin, id, "decline");
    return declineCore({ id, reason: data.reason });
  });
