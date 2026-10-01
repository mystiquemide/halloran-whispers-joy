import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Container } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { createRequest, getUploadUrl, submitRequest, haversineKm } from "@/lib/intake.functions";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/book/")({
  validateSearch: (s: Record<string, unknown>): { retake?: boolean } => (s["retake"] === true || s["retake"] === "true" ? { retake: true } : {}),
  head: () => ({
    meta: [
      { title: "Book a repair | Halloran Appliance Repair" },
      { name: "description", content: "Book a washer, dishwasher or oven repair in Stockport with a voice note and a photo. Sam turns up with the right part." },
      { property: "og:title", content: "Book a repair | Halloran Appliance Repair" },
      { property: "og:description", content: "Book a washer, dishwasher or oven repair in Stockport with a voice note and a photo. Sam turns up with the right part." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:url", content: "https://halloran-whispers-joy.lovable.app/book" },
      { property: "og:image", content: "https://halloran-whispers-joy.lovable.app/images/og.jpg" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:image", content: "https://halloran-whispers-joy.lovable.app/images/og.jpg" },
    ],
  }),
  component: BookPage,
});

const APPLIANCES = [
  { value: "washing_machine", label: "Washing machine" },
  { value: "dishwasher", label: "Dishwasher" },
  { value: "oven", label: "Oven" },
  { value: "tumble_dryer", label: "Tumble dryer" },
] as const;

type Appliance = (typeof APPLIANCES)[number]["value"];
type UploadKind = "voice" | "video" | "plate";

type UploadState = {
  status: "idle" | "uploading" | "done" | "failed";
  progress: number;
  attempts: number;
};

const idleUpload: UploadState = { status: "idle", progress: 0, attempts: 0 };

function loadSession() {
  try {
    const id = sessionStorage.getItem("halloran_request_id");
    const token = sessionStorage.getItem("halloran_token");
    const coverageRaw = sessionStorage.getItem("halloran_coverage");
    return {
      id,
      token,
      coverage: coverageRaw ? (JSON.parse(coverageRaw) as { base_lat: number; base_lng: number; coverage_km: number }) : null,
    };
  } catch {
    return { id: null, token: null, coverage: null };
  }
}

function BookPage() {
  const navigate = useNavigate();
  const { retake } = Route.useSearch();
  const [step, setStep] = useState(retake ? 3 : 1);
  const [session, setSession] = useState<{ id: string; token: string; coverage: { base_lat: number; base_lng: number; coverage_km: number } | null } | null>(null);
  const [startError, setStartError] = useState<string | null>(null);

  const [appliance, setAppliance] = useState<Appliance | null>(null);
  const [typed, setTyped] = useState("");
  const [voiceBlob, setVoiceBlob] = useState<Blob | null>(null);
  const [voiceUrl, setVoiceUrl] = useState<string | null>(null);
  const [micDenied, setMicDenied] = useState(false);

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [plateError, setPlateError] = useState<string | null>(null);

  const [plateFile, setPlateFile] = useState<File | null>(null);
  const [plateUrl, setPlateUrl] = useState<string | null>(null);

  const [uploads, setUploads] = useState<Record<UploadKind, UploadState>>({ voice: idleUpload, video: idleUpload, plate: idleUpload });

  const [postcode, setPostcode] = useState("");
  const [postcodeState, setPostcodeState] = useState<{ status: "idle" | "checking" | "ok" | "outside" | "invalid" | "unverified"; minutes?: number }>({ status: "idle" });
  const [geo, setGeo] = useState<{ lat: number; lng: number } | null>(null);
  const [firstName, setFirstName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [accessNotes, setAccessNotes] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const existing = loadSession();
    if (existing.id && existing.token) {
      setSession({ id: existing.id, token: existing.token, coverage: existing.coverage });
      return;
    }
    createRequest()
      .then((res) => {
        sessionStorage.setItem("halloran_request_id", res.id);
        sessionStorage.setItem("halloran_token", res.public_token);
        if (res.coverage) sessionStorage.setItem("halloran_coverage", JSON.stringify(res.coverage));
        setSession({ id: res.id, token: res.public_token, coverage: res.coverage });
      })
      .catch((e: Error) => setStartError(e.message));
  }, []);

  const uploadFile = useCallback(
    async (kind: UploadKind, file: Blob, contentType: string, attempt: number) => {
      if (!session) return;
      setUploads((u) => ({ ...u, [kind]: { status: "uploading", progress: 0, attempts: attempt } }));
      try {
        const { path, token } = await getUploadUrl({
          data: { request_id: session.id, public_token: session.token, kind, content_type: contentType },
        });
        await new Promise<void>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          const url = `${import.meta.env["VITE_SUPABASE_URL"]}/storage/v1/object/upload/sign/intake/${path}?token=${encodeURIComponent(token)}`;
          xhr.open("PUT", url);
          xhr.setRequestHeader("content-type", contentType);
          xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable) {
              setUploads((u) => ({ ...u, [kind]: { status: "uploading", progress: Math.round((ev.loaded / ev.total) * 100), attempts: attempt } }));
            }
          };
          xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error("upload failed")));
          xhr.onerror = () => reject(new Error("network"));
          xhr.send(file);
        });
        setUploads((u) => ({ ...u, [kind]: { status: "done", progress: 100, attempts: attempt } }));
      } catch {
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 1200));
          return uploadFile(kind, file, contentType, attempt + 1);
        }
        setUploads((u) => ({ ...u, [kind]: { status: "failed", progress: 0, attempts: attempt } }));
      }
    },
    [session],
  );

  // Start pending uploads once the session exists.
  const pendingRef = useRef<Array<{ kind: UploadKind; file: Blob; type: string }>>([]);
  useEffect(() => {
    if (!session) return;
    const pending = pendingRef.current.splice(0);
    for (const p of pending) uploadFile(p.kind, p.file, p.type, 1);
  }, [session, uploadFile]);

  const startUpload = useCallback(
    (kind: UploadKind, file: Blob, type: string) => {
      if (!session) {
        pendingRef.current.push({ kind, file, type });
        setUploads((u) => ({ ...u, [kind]: { status: "uploading", progress: 0, attempts: 1 } }));
        return;
      }
      uploadFile(kind, file, type, 1);
    },
    [session, uploadFile],
  );

  // Postcode live check.
  useEffect(() => {
    const pc = postcode.trim();
    if (pc.length < 5) {
      setPostcodeState({ status: "idle" });
      setGeo(null);
      return;
    }
    const t = setTimeout(async () => {
      setPostcodeState({ status: "checking" });
      try {
        const res = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(pc)}`);
        if (res.status === 404) {
          setPostcodeState({ status: "invalid" });
          setGeo(null);
          return;
        }
        if (!res.ok) throw new Error("down");
        const json = await res.json();
        const lat = json.result.latitude as number;
        const lng = json.result.longitude as number;
        setGeo({ lat, lng });
        const cov = session?.coverage;
        if (cov) {
          const km = haversineKm(cov.base_lat, cov.base_lng, lat, lng);
          if (km > cov.coverage_km) {
            setPostcodeState({ status: "outside" });
            return;
          }
          const minutes = Math.ceil(((km * 1.3) / 30) * 60 / 5) * 5;
          setPostcodeState({ status: "ok", minutes });
        } else {
          setPostcodeState({ status: "ok" });
        }
      } catch {
        setPostcodeState({ status: "unverified" });
        setGeo(null);
      }
    }, 500);
    return () => clearTimeout(t);
  }, [postcode, session]);

  if (startError) {
    return (
      <Container>
        <p className="py-12 text-body text-warm-gray">{startError}</p>
      </Container>
    );
  }

  const step1Ok = appliance !== null && (voiceBlob !== null || typed.trim().length > 0);
  const voiceUploading = voiceBlob !== null && uploads.voice.status !== "done";
  const videoUploading = videoFile !== null && uploads.video.status !== "done";
  const plateReady = plateFile !== null && uploads.plate.status === "done";
  const detailsOk =
    (postcodeState.status === "ok" || postcodeState.status === "unverified") &&
    firstName.trim().length > 0 &&
    /^(\+44|0)7\d{9}$/.test(mobile.replace(/\s/g, "")) &&
    /^\S+@\S+\.\S+$/.test(email);

  async function onSubmit() {
    if (!session || !appliance) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitRequest({
        data: {
          request_id: session.id,
          public_token: session.token,
          appliance,
          typed_description: typed.trim() || null,
          postcode: postcode.trim(),
          lat: geo?.lat ?? null,
          lng: geo?.lng ?? null,
          postcode_unverified: postcodeState.status === "unverified",
          first_name: firstName.trim(),
          mobile: mobile.replace(/\s/g, ""),
          email: email.trim(),
          access_notes: accessNotes.trim() || null,
        },
      });
      navigate({ to: "/book/read", search: { fresh: true } });
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : "That didn't work. Check your signal and try again.");
      setSubmitting(false);
    }
  }

  return (
    <Container>
      <div className="mx-auto max-w-[560px] py-8 pb-24">
        <p className="text-eyebrow mb-2">Step {step} of 4</p>

        {step === 1 && (
          <section>
            <h1 className="text-heading mb-6">What's broken?</h1>
            <div className="mb-6 flex flex-wrap gap-2">
              {APPLIANCES.map((a) => (
                <button
                  key={a.value}
                  type="button"
                  onClick={() => setAppliance(a.value)}
                  className={`rounded-full border px-5 py-3 text-[15px] font-medium ${
                    appliance === a.value ? "border-baba-red bg-blush text-ink" : "border-divider bg-white text-soft-ink"
                  }`}
                >
                  {a.label}
                </button>
              ))}
            </div>

            {!micDenied ? (
              <VoiceRecorder
                onDenied={() => setMicDenied(true)}
                onRecorded={(blob) => {
                  setVoiceBlob(blob);
                  if (voiceUrl) URL.revokeObjectURL(voiceUrl);
                  setVoiceUrl(URL.createObjectURL(blob));
                  startUpload("voice", blob, blob.type || "audio/webm");
                }}
              />
            ) : (
              <p className="mb-3 text-[15px] text-warm-gray">No mic? Type it instead.</p>
            )}

            {voiceUrl && (
              <div className="mt-4 rounded-2xl border border-divider bg-white p-4">
                <audio controls src={voiceUrl} className="w-full" />
                <UploadLine state={uploads.voice} onRetry={() => voiceBlob && startUpload("voice", voiceBlob, voiceBlob.type || "audio/webm")} />
              </div>
            )}

            <label className="mt-6 block text-[15px] font-medium text-ink" htmlFor="typed">
              Or type it
            </label>
            <textarea
              id="typed"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              rows={4}
              placeholder="The washer fills with water but won't drain, and it shows E18."
              className="mt-2 w-full rounded-xl border border-divider bg-white p-3 text-[15px] text-ink outline-none focus:border-ink"
            />

            <Button className="mt-8 w-full" disabled={!step1Ok || voiceUploading} onClick={() => setStep(2)}>
              Next
            </Button>
          </section>
        )}

        {step === 2 && (
          <section>
            <h1 className="text-heading mb-6">Show Sam the fault</h1>
            {!videoUrl ? (
              <label className="flex min-h-[160px] cursor-pointer flex-col items-center justify-center gap-2 rounded-[32px] border border-divider bg-white p-6 text-center">
                <span className="text-[15px] font-medium text-ink">Record or upload a video</span>
                <span className="text-[13px] text-warm-gray">Max 15 seconds</span>
                <input
                  type="file"
                  accept="video/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    if (f.type && !f.type.startsWith("video/")) {
                      setVideoError("That file isn't a video. Record a short clip of the fault instead.");
                      return;
                    }
                    if (f.size > 50 * 1024 * 1024) {
                      setVideoError("That video is too large. Keep it under 50MB.");
                      return;
                    }
                    setVideoError(null);
                    const url = URL.createObjectURL(f);
                    const probe = document.createElement("video");
                    probe.preload = "metadata";
                    probe.onloadedmetadata = () => {
                      if (probe.duration > 15.5) {
                        URL.revokeObjectURL(url);
                        setVideoError("That video is longer than 15 seconds. Try a shorter clip.");
                        return;
                      }
                      setVideoFile(f);
                      setVideoUrl(url);
                      startUpload("video", f, f.type || "video/mp4");
                    };
                    // Some phones record formats this browser can't preview (for example .mov).
                    // Don't block the customer: accept it and let the server-side read handle it.
                    probe.onerror = () => {
                      setVideoFile(f);
                      setVideoUrl(url);
                      startUpload("video", f, f.type || "video/mp4");
                    };
                    probe.src = url;
                  }}
                />
              </label>
            ) : (
              <div className="rounded-[32px] border border-divider bg-white p-4">
                <video controls playsInline src={videoUrl} className="w-full rounded-2xl" />
                <UploadLine state={uploads.video} onRetry={() => videoFile && startUpload("video", videoFile, videoFile.type || "video/mp4")} />
                <button
                  type="button"
                  className="mt-3 text-[15px] font-medium text-baba-red"
                  onClick={() => {
                    if (videoUrl) URL.revokeObjectURL(videoUrl);
                    setVideoFile(null);
                    setVideoUrl(null);
                    setUploads((u) => ({ ...u, video: idleUpload }));
                  }}
                >
                  Replace
                </button>
              </div>
            )}
            {videoError && <p className="mt-3 text-[15px] text-baba-red">{videoError}</p>}

            <div className="mt-8 flex flex-col gap-3">
              <Button className="w-full" disabled={videoUploading} onClick={() => setStep(3)}>
                Next
              </Button>
              <button type="button" className="text-[15px] font-medium text-warm-gray" onClick={() => setStep(3)}>
                Skip this step
                <span className="block text-[13px] font-normal">No video? That's fine, the read will be less sure.</span>
              </button>
            </div>
          </section>
        )}

        {step === 3 && (
          <section>
            <h1 className="text-heading mb-6">Photo of the rating plate</h1>
            <img src="/images/rating-plate.webp" alt="A hand photographing a washing machine rating plate" className="w-full rounded-[32px]" />
            <p className="mt-4 text-[15px] text-soft-ink">
              It's a sticker with the model number. On washers and dishwashers it's usually inside the door rim. On ovens, on the frame when the door is open.
            </p>

            {!plateUrl ? (
              <>
              <label className="mt-6 flex min-h-[120px] cursor-pointer flex-col items-center justify-center gap-2 rounded-[32px] border border-divider bg-white p-6 text-center">
                <span className="text-[15px] font-medium text-ink">Take a photo</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    if (f.type && !f.type.startsWith("image/")) {
                      setPlateError("That file isn't a photo. Take a photo of the rating plate instead.");
                      return;
                    }
                    setPlateError(null);
                    setPlateFile(f);
                    setPlateUrl(URL.createObjectURL(f));
                    startUpload("plate", f, f.type || "image/jpeg");
                  }}
                />
              </label>
              {plateError && <p className="mt-3 text-[15px] text-baba-red">{plateError}</p>}
              </>
            ) : (
              <div className="mt-6 rounded-[32px] border border-divider bg-white p-4">
                <img src={plateUrl} alt="Your rating plate photo" className="w-full rounded-2xl" />
                <UploadLine state={uploads.plate} onRetry={() => plateFile && startUpload("plate", plateFile, plateFile.type || "image/jpeg")} />
                <button
                  type="button"
                  className="mt-3 text-[15px] font-medium text-baba-red"
                  onClick={() => {
                    if (plateUrl) URL.revokeObjectURL(plateUrl);
                    setPlateFile(null);
                    setPlateUrl(null);
                    setUploads((u) => ({ ...u, plate: idleUpload }));
                  }}
                >
                  Retake
                </button>
              </div>
            )}

            <Button className="mt-8 w-full" disabled={!plateReady} onClick={() => (retake ? navigate({ to: "/book/read", search: { fresh: true } }) : setStep(4))}>
              {retake ? "Read it again" : "Next"}
            </Button>
          </section>
        )}

        {step === 4 && (
          <section>
            <h1 className="text-heading mb-6">Where and who</h1>
            <div className="flex flex-col gap-5">
              <div>
                <label className="text-[15px] font-medium text-ink" htmlFor="postcode">Postcode</label>
                <input
                  id="postcode"
                  value={postcode}
                  onChange={(e) => setPostcode(e.target.value.toUpperCase())}
                  placeholder="SK4 2AB"
                  className="mt-2 w-full rounded-xl border border-divider bg-white p-3 text-[15px] text-ink outline-none focus:border-ink"
                />
                {postcodeState.status === "checking" && <p className="mt-2 text-[13px] text-warm-gray">Checking the postcode…</p>}
                {postcodeState.status === "invalid" && <p className="mt-2 text-[13px] text-baba-red">That postcode doesn't look right.</p>}
                {postcodeState.status === "outside" && <p className="mt-2 text-[13px] text-baba-red">That's outside Sam's area.</p>}
                {postcodeState.status === "unverified" && <p className="mt-2 text-[13px] text-warm-gray">Can't check the postcode right now. Sam will confirm.</p>}
                {postcodeState.status === "ok" && postcodeState.minutes != null && (
                  <p className="mt-2 text-[13px] text-warm-gray">About {postcodeState.minutes} min from Sam's base.</p>
                )}
              </div>
              <div>
                <label className="text-[15px] font-medium text-ink" htmlFor="firstName">First name</label>
                <input
                  id="firstName"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-divider bg-white p-3 text-[15px] text-ink outline-none focus:border-ink"
                />
              </div>
              <div>
                <label className="text-[15px] font-medium text-ink" htmlFor="mobile">Mobile</label>
                <input
                  id="mobile"
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="07700 900123"
                  className="mt-2 w-full rounded-xl border border-divider bg-white p-3 text-[15px] text-ink outline-none focus:border-ink"
                />
                {mobile.length > 0 && !/^(\+44|0)7\d{9}$/.test(mobile.replace(/\s/g, "")) && (
                  <p className="mt-2 text-[13px] text-baba-red">That mobile number doesn't look right.</p>
                )}
              </div>
              <div>
                <label className="text-[15px] font-medium text-ink" htmlFor="email">Email</label>
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-divider bg-white p-3 text-[15px] text-ink outline-none focus:border-ink"
                />
              </div>
              <div>
                <label className="text-[15px] font-medium text-ink" htmlFor="access">Access notes (optional)</label>
                <textarea
                  id="access"
                  value={accessNotes}
                  onChange={(e) => setAccessNotes(e.target.value)}
                  rows={3}
                  placeholder="Parking, gate codes, dogs"
                  className="mt-2 w-full rounded-xl border border-divider bg-white p-3 text-[15px] text-ink outline-none focus:border-ink"
                />
              </div>
            </div>

            {submitError && <p className="mt-4 text-[15px] text-baba-red">{submitError}</p>}
            <Button
              className="mt-8 w-full"
              disabled={!detailsOk || submitting || postcodeState.status === "outside"}
              onClick={onSubmit}
            >
              {submitting ? "Sending your job to Sam…" : "Read my job"}
            </Button>
          </section>
        )}
      </div>
    </Container>
  );
}

function UploadLine({ state, onRetry }: { state: UploadState; onRetry: () => void }) {
  if (state.status === "idle") return null;
  if (state.status === "done") return <p className="mt-3 text-[13px] text-warm-gray">Uploaded.</p>;
  if (state.status === "failed") {
    return (
      <div className="mt-3 flex items-center gap-3">
        <p className="text-[13px] text-baba-red">Upload paused.</p>
        <button type="button" onClick={onRetry} className="text-[13px] font-medium text-baba-red underline">
          Retry
        </button>
      </div>
    );
  }
  return (
    <div className="mt-3">
      <div className="h-2 w-full overflow-hidden rounded-full bg-divider">
        <div className="h-full rounded-full bg-baba-red transition-all" style={{ width: `${state.progress}%` }} />
      </div>
      <p className="mt-1 text-[13px] text-warm-gray">Uploading… {state.progress}%</p>
    </div>
  );
}

function VoiceRecorder({ onRecorded, onDenied }: { onRecorded: (blob: Blob) => void; onDenied: () => void }) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stop = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    recorderRef.current?.stop();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setRecording(false);
  }, []);

  useEffect(() => stop, [stop]);

  async function start() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const rec = new MediaRecorder(stream);
      recorderRef.current = rec;
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        if (chunks.length > 0) onRecorded(new Blob(chunks, { type: rec.mimeType || "audio/webm" }));
      };
      rec.start();
      setSeconds(0);
      setRecording(true);
      timerRef.current = setInterval(() => {
        setSeconds((s) => {
          if (s + 1 >= 60) {
            stop();
            return 60;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      onDenied();
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <button
        type="button"
        onPointerDown={start}
        onPointerUp={stop}
        onPointerLeave={() => recording && stop()}
        className={`rounded-xl px-6 py-4 text-[15px] font-medium text-white ${recording ? "bg-baba-red" : "bg-signal-red"}`}
      >
        {recording ? "Recording… let go to stop" : "Hold to record"}
      </button>
      {recording && <p className="num text-[15px] text-ink">0:{String(seconds).padStart(2, "0")} / 1:00</p>}
      {!recording && <p className="text-[13px] text-warm-gray">Up to <span className="num">60</span> seconds.</p>}
    </div>
  );
}
