import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const tokenSchema = z.object({
  request_id: z.string().uuid(),
  public_token: z.string().min(32),
});

const BAD_LINK = "This booking link is not valid. Start again from the first step.";

async function loadRequest(request_id: string, public_token: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("requests")
    .select("id, status, read_runs, voice_path, video_path, plate_path, typed_description, appliance_hint")
    .eq("id", request_id)
    .eq("public_token", public_token)
    .maybeSingle();
  if (error || !data) throw new Error(BAD_LINK);
  return { admin: supabaseAdmin, req: data };
}

async function latestRead(admin: any, request_id: string) {
  const { data } = await admin
    .from("job_reads")
    .select("*")
    .eq("request_id", request_id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data as any;
}

/** Step 1: check token and run count, open a new read. */
export const startRead = createServerFn({ method: "POST" })
  .inputValidator((d) => tokenSchema.parse(d))
  .handler(async ({ data }) => {
    const { admin, req } = await loadRequest(data.request_id, data.public_token);
    if (!req.plate_path) throw new Error("We need a photo of the rating plate first.");
    if ((req.read_runs ?? 0) >= 3) return { limited: true as const };
    const rl = await import("./rate-limit.server");
    await rl.limitIp("read", 10, rl.MSG_READS);
    // Global daily AI cap (UTC day). Over it, skip the AI: the plate step marks it read_failed.
    const aiCapped = !(await rl.hit("ai:global", rl.DAY, 150));
    await admin
      .from("requests")
      .update({ read_runs: (req.read_runs ?? 0) + 1, status: "reading" })
      .eq("id", req.id);
    const { error } = await admin.from("job_reads").insert({ request_id: req.id, raw: aiCapped ? { ai_capped: true } : {} });
    if (error) throw new Error("We couldn't start reading your job. Try again in a minute.");
    return { limited: false as const, hasVoice: !aiCapped && !!req.voice_path, hasVideo: !aiCapped && !!req.video_path };
  });

/** Step 2: transcribe the voice note. Failure is fine, we carry on. */
export const transcribeStep = createServerFn({ method: "POST" })
  .inputValidator((d) => tokenSchema.parse(d))
  .handler(async ({ data }) => {
    const { admin, req } = await loadRequest(data.request_id, data.public_token);
    const read = await latestRead(admin, req.id);
    if (!read || !req.voice_path) return { ok: false };
    try {
      const { downloadFile, transcribe } = await import("./read.server");
      const blob = await downloadFile(admin, req.voice_path);
      const text = await transcribe(blob, req.voice_path.split("/").pop() ?? "voice.webm");
      await admin.from("job_reads").update({ transcript: text || null }).eq("id", read.id);
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });

/** Step 3: watch the video. Large videos need 3 frames from the browser. */
export const videoStep = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    tokenSchema
      .extend({ frames: z.array(z.string().startsWith("data:image/").max(2_000_000)).max(3).optional() })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { admin, req } = await loadRequest(data.request_id, data.public_token);
    const read = await latestRead(admin, req.id);
    if (!read || !req.video_path) return { ok: false as const };
    const { downloadFile, blobToDataUrl, watchVideo, MAX_VIDEO_BYTES } = await import("./read.server");
    let media: string[];
    if (data.frames && data.frames.length > 0) {
      media = data.frames;
    } else {
      const blob = await downloadFile(admin, req.video_path);
      if (blob.size > MAX_VIDEO_BYTES) {
        const { data: signed } = await admin.storage.from("intake").createSignedUrl(req.video_path, 600);
        return { ok: false as const, needFrames: true, videoUrl: signed?.signedUrl ?? null };
      }
      media = [await blobToDataUrl(blob, "video/mp4")];
    }
    try {
      const observations = await watchVideo(media);
      await admin
        .from("job_reads")
        .update({ raw: { ...(read.raw ?? {}), video_observations: observations, video_as_frames: !!data.frames?.length } })
        .eq("id", read.id);
      return { ok: true as const };
    } catch {
      return { ok: false as const };
    }
  });

/** Step 4: read the plate and produce the final structured read. */
export const plateStep = createServerFn({ method: "POST" })
  .inputValidator((d) => tokenSchema.parse(d))
  .handler(async ({ data }) => {
    const { admin, req } = await loadRequest(data.request_id, data.public_token);
    const read = await latestRead(admin, req.id);
    if (!read) throw new Error("We couldn't find this job. Start again from the booking page.");
    if (read.raw?.ai_capped) {
      await admin.from("requests").update({ status: "read_failed" }).eq("id", req.id);
      return { status: "read_failed" as const };
    }
    const { downloadFile, blobToDataUrl, readJob, matchParts, READ_MODEL } = await import("./read.server");

    let plateDataUrl: string | null = null;
    if (req.plate_path) {
      try {
        plateDataUrl = await blobToDataUrl(await downloadFile(admin, req.plate_path), "image/jpeg");
      } catch {
        plateDataUrl = null;
      }
    }

    const result = await readJob({
      transcript: read.transcript,
      typed: req.typed_description,
      applianceHint: req.appliance_hint,
      videoObservations: (read.raw?.video_observations as string[] | undefined) ?? [],
      plateDataUrl,
    }).catch(() => null);

    if (!result) {
      await admin.from("job_reads").update({ model_used: READ_MODEL }).eq("id", read.id);
      await admin.from("requests").update({ status: "read_failed" }).eq("id", req.id);
      return { status: "read_failed" as const };
    }

    // Confidence is decided here, never by the model alone.
    const high =
      result.plate_readable && result.model_number !== null && result.evidence.length >= 2 && result.self_confidence === "high";
    const { data: stock } = await admin.from("van_stock").select("part_name, part_number, fits_appliance, qty");
    const parts = matchParts(result.parts, result.appliance, stock ?? []);

    await admin
      .from("job_reads")
      .update({
        appliance: result.appliance,
        brand: result.brand,
        model_number: result.model_number,
        plate_readable: result.plate_readable,
        fault: result.fault,
        error_code: result.error_code,
        evidence: result.evidence,
        parts,
        job_minutes: high ? result.job_minutes : 30,
        confidence: high ? "high" : "low",
        raw: { ...(read.raw ?? {}), model_output: result },
        model_used: READ_MODEL,
      })
      .eq("id", read.id);
    await admin.from("requests").update({ status: "read" }).eq("id", req.id);
    return { status: "read" as const };
  });

/** Current read for the result screen. */
export const getRead = createServerFn({ method: "POST" })
  .inputValidator((d) => tokenSchema.parse(d))
  .handler(async ({ data }) => {
    const { admin, req } = await loadRequest(data.request_id, data.public_token);
    const read = await latestRead(admin, req.id);
    const { data: settings } = await admin.from("settings").select("diagnostic_price").limit(1).single();
    let plateUrl: string | null = null;
    if (req.plate_path) {
      const { data: signed } = await admin.storage.from("intake").createSignedUrl(req.plate_path, 600);
      plateUrl = signed?.signedUrl ?? null;
    }
    return {
      status: req.status as string,
      readRuns: req.read_runs ?? 0,
      diagnosticPrice: settings ? Number(settings.diagnostic_price) : null,
      plateUrl,
      read:
        read && read.confidence
          ? {
              appliance: read.appliance as string,
              brand: read.brand as string | null,
              model_number: read.model_number as string | null,
              plate_readable: !!read.plate_readable,
              fault: read.fault as string,
              evidence: (read.evidence ?? []) as string[],
              parts: (read.parts ?? []) as Array<{ name: string; part_number: string | null; status: "on_van" | "order_needed" }>,
              confidence: read.confidence as "high" | "low",
              corrections: (read.corrections ?? []) as Array<{ field: string; ai_value: string | null; customer_value: string | null }>,
            }
          : null,
    };
  });

const FIELDS = ["appliance", "brand", "model_number", "fault"] as const;

/** Customer corrections. Stored alongside the AI values; confidence is never raised. */
export const saveCorrections = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    tokenSchema
      .extend({
        appliance: z.string().trim().max(60),
        brand: z.string().trim().max(60),
        model_number: z.string().trim().max(60),
        fault: z.string().trim().max(300),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { admin, req } = await loadRequest(data.request_id, data.public_token);
    const read = await latestRead(admin, req.id);
    if (!read || !read.confidence) throw new Error("There's no read to correct yet.");
    const corrections: Array<{ field: string; ai_value: string | null; customer_value: string | null }> = [];
    for (const f of FIELDS) {
      const ai = (read[f] as string | null) ?? null;
      const customer = data[f] || null;
      if ((ai ?? "") !== (customer ?? "")) corrections.push({ field: f, ai_value: ai, customer_value: customer });
    }
    const { error } = await admin.from("job_reads").update({ corrections }).eq("id", read.id);
    if (error) throw new Error("We couldn't save your changes. Tap save again.");
    return { corrections };
  });
