import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { approveRequest, declineRequest, getRequestDetail, ownerSlots } from "@/lib/owner.functions";
import { cutoffLabel } from "@/lib/parts-wording";

const timeOnly = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" });
const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const slotText = (s: string, e: string) => `${dayFmt.format(new Date(s))} ${timeFmt.format(new Date(s))} to ${timeFmt.format(new Date(e))}`;

type Detail = Awaited<ReturnType<typeof getRequestDetail>>;
type Part = NonNullable<Detail["read"]>["parts"][number];

const APPLIANCE: Record<string, string> = {
  washing_machine: "Washing machine",
  dishwasher: "Dishwasher",
  oven: "Oven",
  tumble_dryer: "Tumble dryer",
  other: "Other",
};
const FIELD: Record<string, string> = { appliance: "appliance", brand: "brand", model_number: "model", fault: "fault" };

export function Pill({ c }: { c: "high" | "low" | null }) {
  if (!c) return <span className="rounded-full border border-divider px-2 py-0.5 text-[13px] text-warm-gray">No read</span>;
  return (
    <span className={`rounded-full px-2 py-0.5 text-[13px] font-semibold ${c === "high" ? "bg-blush text-ink" : "bg-baba-red text-primary-foreground"}`}>
      {c === "high" ? "High" : "Low"}
    </span>
  );
}

export type DetailApi = {
  fetch: () => Promise<Detail>;
  approve: (adjust: { job_minutes: number; parts: Part[]; start: string | null } | null) => Promise<{ message: string; waUrl: string | null; email: string }>;
  decline: (reason: string) => Promise<{ message: string; waUrl: string | null }>;
  slots: (job_minutes: number, parts: Part[]) => Promise<Array<{ start: string; end: string; travel_minutes: number }>>;
};

function useOwnerApi(id: string): DetailApi {
  const f = useServerFn(getRequestDetail);
  const a = useServerFn(approveRequest);
  const d = useServerFn(declineRequest);
  const s = useServerFn(ownerSlots);
  return useMemo(() => ({
    fetch: () => f({ data: { id } }),
    approve: (adjust) => a({ data: { id, adjust } }),
    decline: (reason) => d({ data: { id, reason } }),
    slots: (job_minutes, parts) => s({ data: { id, job_minutes, parts } }),
  }), [f, a, d, s, id]);
}

export function DetailPane({ id, onChanged, api }: { id: string; onChanged: () => void; api?: DetailApi }) {
  const ownerApi = useOwnerApi(id);
  const { fetch: fetchApi, approve: approveApi, decline: declineApi, slots: slotsApi } = api ?? ownerApi;
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mode, setMode] = useState<"view" | "adjust" | "decline">("view");
  const [busy, setBusy] = useState(false);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [sent, setSent] = useState<{ message: string; waUrl: string | null } | null>(null);

  const [len, setLen] = useState(30);
  const [parts, setParts] = useState<Part[]>([]);
  const [slots, setSlots] = useState<Array<{ start: string; end: string; travel_minutes: number }> | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    setErr(null);
    try {
      const x = await fetchApi();
      setD(x);
      setLen(x.booking?.job_minutes ?? x.jobMinutes);
      setParts(x.read?.parts ?? []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't load this request. Close it and open it again.");
    }
  }, [fetchApi]);
  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (mode !== "adjust") return;
    setSlots(null);
    const t = setTimeout(() => {
      slotsApi(len, parts)
        .then((s) => {
          setSlots(s);
          setPick((p) => (p && s.some((x) => x.start === p) ? p : (s[0]?.start ?? null)));
        })
        .catch(() => setSlots([]));
    }, 250);
    return () => clearTimeout(t);
  }, [mode, len, parts, slotsApi]);

  async function doApprove(adjust: boolean) {
    // Open the tab now so the browser doesn't block it after the wait.
    const tab = window.open("", "_blank");
    setBusy(true);
    setActionErr(null);
    try {
      const res = await approveApi(adjust ? { job_minutes: len, parts, start: pick } : null);
      if (res.waUrl && tab) tab.location.href = res.waUrl;
      else tab?.close();
      setSent({ message: res.message, waUrl: res.waUrl });
      const emailNote = res.email === "sent" ? " Confirmation email sent." : " Email not sent.";
      toast((res.waUrl ? "Booked. WhatsApp is open with the message ready to send." : "Booked. This mobile number can't open WhatsApp, so copy the message instead.") + emailNote);
      setMode("view");
      await load();
      onChanged();
    } catch (e) {
      tab?.close();
      setActionErr(e instanceof Error ? e.message : "Couldn't approve that one. Tap Approve again.");
    } finally {
      setBusy(false);
    }
  }

  async function doDecline() {
    const tab = window.open("", "_blank");
    setBusy(true);
    setActionErr(null);
    try {
      const res = await declineApi(reason);
      if (res.waUrl && tab) tab.location.href = res.waUrl;
      else tab?.close();
      toast(res.waUrl ? "Declined. WhatsApp is open with your reason ready to send." : "Declined. They'll see your reason on their booking page.");
      setMode("view");
      await load();
      onChanged();
    } catch (e) {
      tab?.close();
      setActionErr(e instanceof Error ? e.message : "Couldn't decline that one. Tap Decline again.");
    } finally {
      setBusy(false);
    }
  }

  if (err) return <div className="rounded-2xl bg-white p-5 shadow-card"><p className="text-body text-soft-ink">{err}</p><Button className="mt-3" onClick={load}>Try again</Button></div>;
  if (!d) return <div className="h-[420px] animate-pulse rounded-2xl bg-white" aria-busy="true" />;

  const r = d.read;
  const shown = (f: string, ai: string | null) => {
    const c = r?.corrections.find((x) => x.field === f);
    return c ? c.customer_value : ai;
  };
  const label = (f: string, v: string | null) => (f === "appliance" && v ? (APPLIANCE[v] ?? v) : v ?? "nothing");
  const slotStart = d.booking?.start ?? d.requested_start;
  const slotEnd = d.booking?.end ?? d.requested_end;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-white p-5 shadow-card">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-card-title">{d.name ?? "No name"}</h2>
          <span className="text-[14px] text-warm-gray">{d.status === "requested" ? "Needs you" : d.status === "approved" ? "Approved" : d.status === "declined" ? "Declined" : d.status}</span>
        </div>
        <dl className="mt-3 grid grid-cols-[100px_1fr] gap-x-3 gap-y-2 text-[15px]">
          <dt className="text-warm-gray">Mobile</dt>
          <dd>{d.mobile ? (d.mobile.includes("•") ? <span className="num">{d.mobile}</span> : <a className="text-baba-red" href={`tel:${d.mobile}`}>{d.mobile}</a>) : "Not given"}</dd>
          <dt className="text-warm-gray">Email</dt>
          <dd className="break-all">{d.email ?? "Not given"}</dd>
          <dt className="text-warm-gray">Postcode</dt>
          <dd>{d.postcode ?? "Not given"}</dd>
          <dt className="text-warm-gray">Access</dt>
          <dd>{d.access_notes ?? "No notes"}</dd>
        </dl>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {d.videoUrl ? (
          <video src={d.videoUrl} controls playsInline className="w-full rounded-[32px] bg-ink" />
        ) : (
          <div className="flex min-h-[160px] items-center justify-center rounded-[32px] border border-divider bg-white text-[15px] text-warm-gray">No video sent</div>
        )}
        {d.plateUrl ? (
          <a href={d.plateUrl} target="_blank" rel="noreferrer"><img src={d.plateUrl} alt="Rating plate photo" className="w-full rounded-[32px] object-cover" /></a>
        ) : (
          <div className="flex min-h-[160px] items-center justify-center rounded-[32px] border border-divider bg-white text-[15px] text-warm-gray">No plate photo</div>
        )}
      </div>

      <div className="rounded-2xl bg-white p-5 shadow-card">
        <h3 className="text-[17px] font-semibold">Voice note</h3>
        {d.voiceUrl && <audio src={d.voiceUrl} controls className="mt-2 w-full" />}
        <p className="mt-2 text-[15px] text-soft-ink">{r?.transcript ? `"${r.transcript}"` : d.voiceUrl ? "No transcript." : "No voice note."}</p>
        {d.typed && <p className="mt-2 text-[15px] text-soft-ink">Typed: "{d.typed}"</p>}
      </div>

      <div className="rounded-2xl bg-white p-5 shadow-card">
        <h3 className="text-[17px] font-semibold">AI read</h3>
        {!r || !r.confidence ? (
          <p className="mt-2 text-[15px] text-soft-ink">The AI couldn't read this one. Look at the video and photo.</p>
        ) : (
          <dl className="mt-3 grid grid-cols-[100px_1fr] gap-x-3 gap-y-2 text-[15px]">
            <dt className="text-warm-gray">Appliance</dt><dd>{label("appliance", shown("appliance", r.appliance))}</dd>
            <dt className="text-warm-gray">Brand</dt><dd>{shown("brand", r.brand) ?? "Not sure"}</dd>
            <dt className="text-warm-gray">Model</dt><dd className="font-mono">{shown("model_number", r.model_number) ?? <span className="font-sans text-warm-gray">Couldn't read it</span>}</dd>
            <dt className="text-warm-gray">Likely fault</dt><dd>{shown("fault", r.fault)}</dd>
            <dt className="text-warm-gray">Confidence</dt><dd><Pill c={r.confidence} /></dd>
            {r.evidence.length > 0 && (<><dt className="text-warm-gray">Why</dt><dd><ul className="list-disc pl-5 text-soft-ink">{r.evidence.map((e, i) => <li key={i}>{e}</li>)}</ul></dd></>)}
          </dl>
        )}
        {r?.corrections.map((c, i) => (
          <p key={i} className="mt-2 rounded-xl bg-blush px-3 py-2 text-[14px] text-ink">
            Customer changed {FIELD[c.field] ?? c.field} from {label(c.field, c.ai_value)} to {label(c.field, c.customer_value)}
          </p>
        ))}
      </div>

      <div className="rounded-2xl bg-white p-5 shadow-card">
        <h3 className="text-[17px] font-semibold">Slot <span className="text-[13px] font-normal text-warm-gray">UK time</span></h3>
        <p className="mt-2 text-[15px]">
          {slotStart && slotEnd ? <span className="num">{slotText(slotStart, slotEnd)}</span> : "No time picked."}
          {" · "}{d.booking?.job_minutes ?? d.jobMinutes} min
          {d.driveMinutes != null && ` · approx ${d.driveMinutes} min from ${d.driveFrom}`}
        </p>
        {d.northCutoff && slotEnd && (
          <p className="mt-1 text-[14px] text-soft-ink">North of the M60 after <span className="num">{cutoffLabel(d.northCutoff)}</span>, so this job finishes by <span className="num">{timeOnly.format(new Date(slotEnd))}</span></p>
        )}
        <h3 className="mt-4 text-[17px] font-semibold">Parts</h3>
        {(r?.parts.length ?? 0) === 0 ? (
          <p className="mt-2 text-[15px] text-soft-ink">No parts named. Bring the diagnostic kit.</p>
        ) : (
          <ul className="mt-2 space-y-1 text-[15px]">
            {r!.parts.map((p, i) => (
              <li key={i}>
                {p.name}{p.part_number && <span className="ml-2 font-mono text-[14px]">{p.part_number}</span>}
                <span className={`ml-2 rounded-full px-2 py-0.5 text-[13px] ${p.status === "on_van" ? "bg-blush text-ink" : "border border-divider text-soft-ink"}`}>
                  {p.status === "on_van" ? "On van" : d.booking?.part_eta ? `Order needed, arrives ${dayFmt.format(new Date(d.booking.part_eta))}` : "Order needed"}
                </span>
              </li>
            ))}
          </ul>
        )}
        {d.status === "declined" && d.declined_reason && <p className="mt-4 text-[15px] text-soft-ink">Reason given: {d.declined_reason}</p>}
        {d.status === "approved" && d.booking && (
          <p className="mt-4 text-[14px] text-warm-gray">
            {d.booking.email_sent ? "Confirmation email sent." : d.email ? "Email not sent." : "Email not sent. No email address given."}
          </p>
        )}
      </div>

      {sent && (
        <div className="rounded-2xl bg-white p-5 shadow-card">
          <p className="text-[15px] text-soft-ink">{sent.message}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            {sent.waUrl && <Button asChild variant="outline"><a href={sent.waUrl} target="_blank" rel="noreferrer">Open WhatsApp again</a></Button>}
            <Button
              variant="outline"
              className={sent.waUrl ? "hidden md:inline-flex" : ""}
              onClick={async () => {
                try { await navigator.clipboard.writeText(sent.message); toast("Message copied."); } catch { toast("Couldn't copy. Select the text instead."); }
              }}
            >
              Copy message
            </Button>
          </div>
        </div>
      )}

      {d.status === "requested" && (
        <div className="rounded-2xl bg-white p-5 shadow-card">
          {mode === "view" && (
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button className="w-full sm:flex-1" disabled={busy || !slotStart} onClick={() => doApprove(false)}>{busy ? "Booking" : "Approve and send"}</Button>
              <Button variant="outline" className="sm:flex-1" onClick={() => setMode("adjust")}>Adjust</Button>
              <Button variant="secondary" className="sm:flex-1" onClick={() => setMode("decline")}>Decline</Button>
            </div>
          )}
          {mode === "view" && !slotStart && <p className="mt-3 text-[14px] text-warm-gray">No time was picked. Use Adjust to choose one.</p>}

          {mode === "adjust" && (
            <div className="space-y-5">
              <div>
                <p className="text-[15px] font-medium">Job length</p>
                <div className="mt-2 flex items-center gap-3">
                  <Button variant="outline" size="sm" aria-label="15 minutes less" disabled={len <= 15} onClick={() => setLen((l) => l - 15)}>−</Button>
                  <span className="min-w-[72px] text-center text-[17px]"><span className="num">{len}</span> min</span>
                  <Button variant="outline" size="sm" aria-label="15 minutes more" disabled={len >= 480} onClick={() => setLen((l) => l + 15)}>+</Button>
                </div>
              </div>
              {parts.length > 0 && (
                <div>
                  <p className="text-[15px] font-medium">Parts</p>
                  <ul className="mt-2 space-y-2">
                    {parts.map((p, i) => (
                      <li key={i} className="flex flex-wrap items-center justify-between gap-2 text-[15px]">
                        <span>{p.name}</span>
                        <button
                          className={`rounded-full px-3 py-1 text-[14px] font-medium ${p.status === "on_van" ? "bg-blush text-ink" : "border border-divider text-soft-ink"}`}
                          onClick={() => setParts((ps) => ps.map((x, j) => (j === i ? { ...x, status: x.status === "on_van" ? "order_needed" : "on_van" } : x)))}
                        >
                          {p.status === "on_van" ? "On van" : "Needs ordering"}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div>
                <p className="text-[15px] font-medium">Time <span className="text-[13px] font-normal text-warm-gray">UK time</span></p>
                {!slots ? (
                  <div className="mt-2 h-[120px] animate-pulse rounded-2xl bg-cream" />
                ) : slots.length === 0 ? (
                  <p className="mt-2 text-[15px] text-soft-ink">No free times in the next 7 working days for this length.</p>
                ) : (
                  <div className="mt-2 space-y-2" role="radiogroup">
                    {slots.map((s) => (
                      <button
                        key={s.start}
                        role="radio"
                        aria-checked={pick === s.start}
                        onClick={() => setPick(s.start)}
                        className={`flex w-full items-center justify-between rounded-xl border-2 px-4 py-3 text-left ${pick === s.start ? "border-ink" : "border-divider"}`}
                      >
                        <span className="num text-[15px]">{slotText(s.start, s.end)}</span>
                        <span className="text-[13px] text-warm-gray">approx {s.travel_minutes} min drive</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Button className="w-full sm:flex-1" disabled={busy || !pick} onClick={() => doApprove(true)}>{busy ? "Booking" : "Approve and send"}</Button>
                <Button variant="outline" onClick={() => setMode("view")}>Cancel</Button>
              </div>
            </div>
          )}

          {mode === "decline" && (
            <div className="space-y-3">
              <label className="block">
                <span className="mb-1 block text-[15px] font-medium">Reason the customer will see</span>
                <textarea className="w-full rounded-xl border border-divider bg-white px-3 py-2 text-[15px] focus:outline-none focus:ring-2 focus:ring-ring" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
              </label>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Button className="w-full sm:flex-1" disabled={busy || reason.trim().length < 3} onClick={doDecline}>{busy ? "Declining…" : "Decline and tell them"}</Button>
                <Button variant="outline" onClick={() => setMode("view")}>Cancel</Button>
              </div>
            </div>
          )}
          {actionErr && <p className="mt-3 text-[14px] text-baba-red">{actionErr}</p>}
        </div>
      )}
    </div>
  );
}
