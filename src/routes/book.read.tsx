import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Container } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { getRead, plateStep, saveCorrections, startRead, transcribeStep, videoStep } from "@/lib/read.functions";

export const Route = createFileRoute("/book/read")({
  validateSearch: (s: Record<string, unknown>): { fresh?: boolean } => (s["fresh"] === true || s["fresh"] === "true" ? { fresh: true } : {}),
  head: () => ({
    meta: [
      { title: "Check your job | Halloran Appliance Repair" },
      { name: "description", content: "See what Sam will see: the appliance, the likely fault and whether the part is already on his van." },
      { property: "og:title", content: "Check your job | Halloran Appliance Repair" },
      { property: "og:description", content: "See what Sam will see: the appliance, the likely fault and whether the part is already on his van." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ReadPage,
});

const APPLIANCE_LABEL: Record<string, string> = {
  washing_machine: "Washing machine",
  dishwasher: "Dishwasher",
  oven: "Oven",
  tumble_dryer: "Tumble dryer",
  other: "Other",
};

type Stage = { key: "voice" | "video" | "plate"; label: string; done: boolean };
type ReadData = Awaited<ReturnType<typeof getRead>>;

function grabFrames(url: string): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const v = document.createElement("video");
    v.crossOrigin = "anonymous";
    v.muted = true;
    v.preload = "auto";
    v.src = url;
    const frames: string[] = [];
    const points = [0.25, 0.5, 0.75];
    v.onerror = () => reject(new Error("video"));
    v.onloadedmetadata = () => {
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 960 / (v.videoWidth || 960));
      canvas.width = Math.round((v.videoWidth || 960) * scale);
      canvas.height = Math.round((v.videoHeight || 540) * scale);
      const next = () => {
        if (frames.length === points.length) return resolve(frames);
        v.currentTime = v.duration * (points[frames.length] ?? 0.5);
      };
      v.onseeked = () => {
        canvas.getContext("2d")?.drawImage(v, 0, 0, canvas.width, canvas.height);
        frames.push(canvas.toDataURL("image/jpeg", 0.8));
        next();
      };
      next();
    };
  });
}

function ReadPage() {
  const { fresh } = Route.useSearch();
  const navigate = useNavigate();
  const [session, setSession] = useState<{ request_id: string; public_token: string } | null>(null);
  const [missing, setMissing] = useState(false);
  const [phase, setPhase] = useState<"loading" | "running" | "done" | "limited" | "error">("loading");
  const [stages, setStages] = useState<Stage[]>([]);
  const [slow, setSlow] = useState(false);
  const [data, setData] = useState<ReadData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const runId = useRef(0);

  useEffect(() => {
    const id = sessionStorage.getItem("halloran_request_id");
    const token = sessionStorage.getItem("halloran_token");
    if (!id || !token) setMissing(true);
    else setSession({ request_id: id, public_token: token });
  }, []);

  const run = useCallback(async () => {
    if (!session) return;
    const my = ++runId.current;
    setPhase("running");
    setSlow(false);
    setError(null);
    const timer = setTimeout(() => runId.current === my && setSlow(true), 30000);
    const mark = (key: Stage["key"]) => runId.current === my && setStages((s) => s.map((x) => (x.key === key ? { ...x, done: true } : x)));
    try {
      const start = await startRead({ data: session });
      if (start.limited) {
        setData(await getRead({ data: session }));
        setPhase("limited");
        return;
      }
      setStages([
        ...(start.hasVoice ? [{ key: "voice" as const, label: "Listening to your voice note", done: false }] : []),
        ...(start.hasVideo ? [{ key: "video" as const, label: "Watching the video", done: false }] : []),
        { key: "plate", label: "Reading the plate", done: false },
      ]);
      if (start.hasVoice) {
        await transcribeStep({ data: session });
        mark("voice");
      }
      if (start.hasVideo) {
        const v = await videoStep({ data: session });
        if (!v.ok && "needFrames" in v && v.needFrames && v.videoUrl) {
          const frames = await grabFrames(v.videoUrl).catch(() => null);
          if (frames) await videoStep({ data: { ...session, frames } });
        }
        mark("video");
      }
      await plateStep({ data: session });
      mark("plate");
      if (runId.current !== my) return;
      setData(await getRead({ data: session }));
      setPhase("done");
    } catch (e) {
      if (runId.current !== my) return;
      setError(e instanceof Error ? e.message : "That didn't work. Check your signal and try again.");
      setPhase("error");
    } finally {
      clearTimeout(timer);
    }
  }, [session]);

  useEffect(() => {
    if (!session) return;
    if (fresh) {
      navigate({ to: "/book/read", search: {}, replace: true });
      run();
      return;
    }
    getRead({ data: session })
      .then((d) => {
        if (d.read || d.status === "read_failed") {
          setData(d);
          setPhase("done");
        } else run();
      })
      .catch((e: Error) => {
        setError(e.message);
        setPhase("error");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  if (missing) {
    return (
      <Container>
        <div className="mx-auto max-w-[560px] py-12">
          <h1 className="text-heading">Here's what Sam will see</h1>
          <p className="mt-4 text-body text-soft-ink">We couldn't find your booking on this device.</p>
          <Button asChild className="mt-6">
            <Link to="/book">Start a booking</Link>
          </Button>
        </div>
      </Container>
    );
  }

  return (
    <Container>
      <div className="mx-auto max-w-[880px] py-8 pb-24">
        <h1 className="text-heading">Here's what Sam will see</h1>

        {(phase === "loading" || phase === "running") && (
          <div className="mt-8 rounded-2xl bg-white p-6 shadow-card">
            <ul className="space-y-4" aria-live="polite">
              {stages.length === 0 && <li className="text-body text-warm-gray">Getting ready</li>}
              {stages.map((s) => (
                <li key={s.key} className="flex items-center gap-3 text-body">
                  <span
                    aria-hidden
                    className={`h-3 w-3 rounded-full ${s.done ? "bg-ink" : "animate-pulse bg-baba-red"}`}
                  />
                  <span className={s.done ? "text-ink" : "text-soft-ink"}>
                    {s.label}
                    {s.done ? "" : "..."}
                  </span>
                </li>
              ))}
            </ul>
            {slow && (
              <div className="mt-6 border-t border-divider pt-4">
                <p className="text-body text-soft-ink">Taking longer than usual.</p>
                <Button variant="outline" className="mt-3" onClick={run}>
                  Try again
                </Button>
              </div>
            )}
          </div>
        )}

        {phase === "error" && (
          <div className="mt-8 rounded-2xl bg-white p-6 shadow-card">
            <p className="text-body text-soft-ink">{error}</p>
            {error?.includes("not valid") ? (
              <Button asChild className="mt-4">
                <Link to="/book">Start a booking</Link>
              </Button>
            ) : (
              <Button className="mt-4" onClick={run}>
                Try again
              </Button>
            )}
          </div>
        )}

        {phase === "limited" && (
          <div className="mt-8 rounded-2xl bg-white p-6 shadow-card">
            <p className="text-body text-soft-ink">
              We've tried reading this job 3 times. Sam will look at your video and photo himself and book a 30 minute diagnostic visit
              {data?.diagnosticPrice != null ? ` (£${data.diagnosticPrice})` : ""}.
            </p>
            <Button asChild className="mt-4">
              <Link to="/book/slots">Pick a time</Link>
            </Button>
          </div>
        )}

        {phase === "done" && data && session && (
          <Result data={data} session={session} onUpdated={setData} />
        )}
      </div>
    </Container>
  );
}

function Result({
  data,
  session,
  onUpdated,
}: {
  data: ReadData;
  session: { request_id: string; public_token: string };
  onUpdated: (d: ReadData) => void;
}) {
  const [editing, setEditing] = useState(false);
  const r = data.read;

  if (data.status === "read_failed" || !r) {
    return (
      <div className="mt-8 rounded-2xl bg-white p-6 shadow-card">
        <p className="text-body text-soft-ink">We couldn't read this one. Sam will look at your video and photo himself.</p>
        <Button asChild className="mt-4">
          <Link to="/book/slots">Pick a time</Link>
        </Button>
      </div>
    );
  }

  const shown = (field: string, ai: string | null) => {
    const c = r.corrections.find((x) => x.field === field);
    return c ? c.customer_value : ai;
  };
  const applianceValue = shown("appliance", r.appliance);

  return (
    <>
      <div className="mt-8 grid gap-6 rounded-2xl bg-white p-6 shadow-card md:grid-cols-[240px_1fr]">
        {data.plateUrl ? (
          <img src={data.plateUrl} alt="Your rating plate photo" className="w-full rounded-2xl object-cover md:h-[240px]" />
        ) : (
          <div className="hidden md:block" />
        )}

        {editing ? (
          <EditForm
            r={r}
            shown={shown}
            session={session}
            onCancel={() => setEditing(false)}
            onSaved={(corrections) => {
              onUpdated({ ...data, read: { ...r, corrections } });
              setEditing(false);
            }}
          />
        ) : (
          <dl className="grid grid-cols-[110px_1fr] gap-x-4 gap-y-3 text-body">
            <dt className="text-warm-gray">Appliance</dt>
            <dd className="text-ink">{applianceValue ? (APPLIANCE_LABEL[applianceValue] ?? applianceValue) : "Not sure"}</dd>
            <dt className="text-warm-gray">Brand</dt>
            <dd className="text-ink">{shown("brand", r.brand) ?? "Not sure"}</dd>
            <dt className="text-warm-gray">Model</dt>
            <dd className="font-mono text-ink">{shown("model_number", r.model_number) ?? <span className="font-sans text-warm-gray">Couldn't read it</span>}</dd>
            <dt className="text-warm-gray">Likely fault</dt>
            <dd className="text-ink">{shown("fault", r.fault)}</dd>
            <dt className="text-warm-gray">Confidence</dt>
            <dd>
              <span
                className={`inline-block rounded-full px-3 py-1 text-[14px] font-semibold ${
                  r.confidence === "high" ? "bg-blush text-ink" : "bg-baba-red text-primary-foreground"
                }`}
              >
                {r.confidence === "high" ? "High" : "Low"}
              </span>
            </dd>
            {r.evidence.length > 0 && (
              <>
                <dt className="text-warm-gray">Why</dt>
                <dd>
                  <ul className="list-disc space-y-1 pl-5 text-soft-ink">
                    {r.evidence.map((e, i) => (
                      <li key={i}>{e}</li>
                    ))}
                  </ul>
                </dd>
              </>
            )}
            {r.parts.length > 0 && (
              <>
                <dt className="text-warm-gray">Parts</dt>
                <dd>
                  <ul className="space-y-2">
                    {r.parts.map((p, i) => (
                      <li key={i} className="text-ink">
                        {p.name}
                        {p.part_number && <span className="ml-2 font-mono text-[14px]">{p.part_number}</span>}
                        <span
                          className={`ml-2 inline-block rounded-full px-2 py-0.5 text-[13px] font-medium ${
                            p.status === "on_van" ? "bg-blush text-ink" : "border border-divider text-soft-ink"
                          }`}
                        >
                          {p.status === "on_van" ? "On the van" : "Needs ordering"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </dd>
              </>
            )}
          </dl>
        )}
      </div>

      {r.confidence === "low" && (
        <p className="mt-6 text-body text-ink">
          Sam needs to look first. We'll book a 30 minute diagnostic visit
          {data.diagnosticPrice != null ? ` (£${data.diagnosticPrice})` : ""}.
        </p>
      )}

      {!r.plate_readable && (
        <div className="mt-6 rounded-2xl border border-divider bg-white p-5">
          <p className="text-body text-ink">We couldn't read the plate. Retake it in better light.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button asChild variant="outline">
              <Link to="/book" search={{ retake: true }}>
                Retake the photo
              </Link>
            </Button>
            <Button asChild variant="secondary">
              <Link to="/book/slots">Continue anyway</Link>
            </Button>
          </div>
        </div>
      )}

      {!editing && (
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Button asChild className="sm:flex-1">
            <Link to="/book/slots">That's right</Link>
          </Button>
          <Button variant="outline" className="sm:flex-1" onClick={() => setEditing(true)}>
            Something's wrong
          </Button>
        </div>
      )}
    </>
  );
}

function EditForm({
  r,
  shown,
  session,
  onCancel,
  onSaved,
}: {
  r: NonNullable<ReadData["read"]>;
  shown: (f: string, ai: string | null) => string | null;
  session: { request_id: string; public_token: string };
  onCancel: () => void;
  onSaved: (c: NonNullable<ReadData["read"]>["corrections"]) => void;
}) {
  const [appliance, setAppliance] = useState(shown("appliance", r.appliance) ?? "");
  const [brand, setBrand] = useState(shown("brand", r.brand) ?? "");
  const [model, setModel] = useState(shown("model_number", r.model_number) ?? "");
  const [fault, setFault] = useState(shown("fault", r.fault) ?? "");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const input = "w-full rounded-xl border border-divider bg-white px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-ring";

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        setErr(null);
        try {
          const res = await saveCorrections({ data: { ...session, appliance, brand, model_number: model, fault } });
          onSaved(res.corrections);
        } catch (x) {
          setErr(x instanceof Error ? x.message : "Could not save your changes.");
          setSaving(false);
        }
      }}
    >
      <label className="block">
        <span className="mb-1 block text-[14px] text-warm-gray">Appliance</span>
        <select className={input} value={appliance} onChange={(e) => setAppliance(e.target.value)}>
          {Object.entries(APPLIANCE_LABEL).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-[14px] text-warm-gray">Brand</span>
        <input className={input} value={brand} onChange={(e) => setBrand(e.target.value)} maxLength={60} />
      </label>
      <label className="block">
        <span className="mb-1 block text-[14px] text-warm-gray">Model</span>
        <input className={`${input} font-mono`} value={model} onChange={(e) => setModel(e.target.value)} maxLength={60} />
      </label>
      <label className="block">
        <span className="mb-1 block text-[14px] text-warm-gray">Likely fault</span>
        <textarea className={input} rows={3} value={fault} onChange={(e) => setFault(e.target.value)} maxLength={300} />
      </label>
      {err && <p className="text-[14px] text-baba-red">{err}</p>}
      <div className="flex gap-3">
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save changes"}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
