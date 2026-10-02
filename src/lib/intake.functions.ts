import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const tokenSchema = z.object({
  request_id: z.string().uuid(),
  public_token: z.string().min(32),
});

async function getAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function checkToken(request_id: string, public_token: string) {
  const admin = await getAdmin();
  const { data, error } = await admin
    .from("requests")
    .select("id")
    .eq("id", request_id)
    .eq("public_token", public_token)
    .maybeSingle();
  if (error || !data) throw new Error("This booking link is not valid. Start again from the first step.");
  return admin;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export const createRequest = createServerFn({ method: "POST" }).handler(async () => {
  const rl = await import("./rate-limit.server");
  await rl.limitIp("create", 5, rl.MSG_REQUESTS);
  await rl.limitIp("create", 15, rl.MSG_REQUESTS, rl.DAY);
  const admin = await getAdmin();
  const { data, error } = await admin
    .from("requests")
    .insert({})
    .select("id, public_token")
    .single();
  if (error || !data) throw new Error("We couldn't start your booking. Check your signal and try again.");

  const { data: settings } = await admin
    .from("settings")
    .select("base_lat, base_lng, coverage_km")
    .limit(1)
    .single();

  return {
    id: data.id as string,
    public_token: data.public_token as string,
    coverage:
      settings && settings.base_lat != null && settings.base_lng != null
        ? { base_lat: settings.base_lat, base_lng: settings.base_lng, coverage_km: Number(settings.coverage_km) }
        : null,
  };
});

const uploadSchema = tokenSchema.extend({
  kind: z.enum(["voice", "video", "plate"]),
  content_type: z.string().min(3),
});

const EXT_BY_MIME: Record<string, string> = {
  "audio/webm": "webm",
  "audio/mp4": "m4a",
  "audio/mpeg": "mp3",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "video/webm": "webm",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
};

const KIND_PREFIX = { voice: "audio/", video: "video/", plate: "image/" } as const;

export const getUploadUrl = createServerFn({ method: "POST" })
  .inputValidator((data) => uploadSchema.parse(data))
  .handler(async ({ data }) => {
    const rl = await import("./rate-limit.server");
    await rl.limitIp("upload", 20, rl.MSG_TRIES);
    const admin = await checkToken(data.request_id, data.public_token);

    if (!data.content_type.startsWith(KIND_PREFIX[data.kind])) {
      throw new Error("That file type is not allowed here.");
    }
    const ext = EXT_BY_MIME[data.content_type] ?? data.content_type.split("/")[1]?.split(";")[0] ?? "bin";
    const path = `${data.request_id}/${data.kind}.${ext}`;

    const { data: signed, error } = await admin.storage.from("intake").createSignedUploadUrl(path);
    if (error || !signed) throw new Error("Could not prepare the upload. Try again.");

    const patch =
      data.kind === "voice" ? { voice_path: path } : data.kind === "video" ? { video_path: path } : { plate_path: path };
    await admin.from("requests").update(patch).eq("id", data.request_id);

    return { path, token: signed.token, signedUrl: signed.signedUrl };
  });

const submitSchema = tokenSchema.extend({
  appliance: z.enum(["washing_machine", "dishwasher", "oven", "tumble_dryer"]),
  typed_description: z.string().max(2000).nullable(),
  postcode: z.string().min(5).max(8),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  postcode_unverified: z.boolean(),
  first_name: z.string().min(1).max(60),
  mobile: z.string().min(10).max(16),
  email: z.string().email().max(120),
  access_notes: z.string().max(500).nullable(),
});

export const submitRequest = createServerFn({ method: "POST" })
  .inputValidator((data) => submitSchema.parse(data))
  .handler(async ({ data }) => {
    const admin = await checkToken(data.request_id, data.public_token);

    // Rate limit: max 5 requests per mobile number per 24 hours.
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { count } = await admin
      .from("requests")
      .select("id", { count: "exact", head: true })
      .eq("mobile", data.mobile)
      .gte("created_at", since);
    if ((count ?? 0) >= 5) {
      throw new Error("You've sent a few requests already. Try again in an hour, or message Sam on WhatsApp.");
    }

    const { data: settings } = await admin
      .from("settings")
      .select("base_lat, base_lng, coverage_km")
      .limit(1)
      .single();

    if (!data.postcode_unverified && data.lat != null && data.lng != null && settings && settings.base_lat != null && settings.base_lng != null) {
      const km = haversineKm(settings.base_lat, settings.base_lng, data.lat, data.lng);
      if (km > Number(settings.coverage_km)) {
        throw new Error("That's outside Sam's area.");
      }
    }

    const { error } = await admin
      .from("requests")
      .update({
        appliance_hint: data.appliance,
        typed_description: data.typed_description,
        postcode: data.postcode.toUpperCase(),
        lat: data.lat,
        lng: data.lng,
        postcode_unverified: data.postcode_unverified,
        customer_name: data.first_name,
        mobile: data.mobile,
        email: data.email,
        access_notes: data.access_notes,
      })
      .eq("id", data.request_id);
    if (error) throw new Error("We couldn't save your details. Check your signal and tap again.");

    return { ok: true };
  });
