import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { travelMinutes, haversineKm } from "./slots";

async function getAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export type LandingInfo = {
  diagnostic_price: number;
  phone: string | null;
  whatsapp_number: string | null;
  prices: { appliance: string; from_price: number }[];
  hours: { weekday: number; start_time: string | null; end_time: string | null; is_working: boolean }[];
};

export const getLandingInfo = createServerFn({ method: "GET" }).handler(async (): Promise<LandingInfo> => {
  const admin = await getAdmin();
  const [s, p, h] = await Promise.all([
    admin.from("settings").select("diagnostic_price, phone, whatsapp_number").limit(1).maybeSingle(),
    admin.from("prices").select("appliance, from_price").order("from_price", { ascending: false }),
    admin.from("working_hours").select("weekday, start_time, end_time, is_working"),
  ]);
  if (s.error || p.error || h.error) throw new Error("Could not load Sam's details.");
  return {
    diagnostic_price: Number(s.data?.diagnostic_price ?? 0),
    phone: s.data?.phone ?? null,
    whatsapp_number: s.data?.whatsapp_number ?? null,
    prices: (p.data ?? []).map((r) => ({ appliance: r.appliance, from_price: Number(r.from_price) })),
    hours: h.data ?? [],
  };
});

export const checkCoverage = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ postcode: z.string().trim().min(2).max(10) }).parse(d))
  .handler(async ({ data }) => {
    const rl = await import("./rate-limit.server");
    await rl.limitIp("coverage", 30, rl.MSG_TRIES);
    const res = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(data.postcode)}`);
    if (res.status === 404) return { kind: "invalid" as const };
    if (!res.ok) return { kind: "unknown" as const };
    const json = (await res.json()) as { result?: { latitude: number | null; longitude: number | null } };
    const lat = json.result?.latitude;
    const lng = json.result?.longitude;
    if (lat == null || lng == null) return { kind: "unknown" as const };
    const admin = await getAdmin();
    const { data: s } = await admin.from("settings").select("base_lat, base_lng, coverage_km").limit(1).maybeSingle();
    if (!s || s.base_lat == null || s.base_lng == null) return { kind: "unknown" as const };
    const base = { lat: s.base_lat, lng: s.base_lng };
    const here = { lat, lng };
    if (haversineKm(base, here) > Number(s.coverage_km)) return { kind: "outside" as const };
    return { kind: "ok" as const, minutes: travelMinutes(base, here) };
  });
