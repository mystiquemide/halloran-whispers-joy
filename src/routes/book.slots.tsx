import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Container } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { cutoffLabel } from "@/lib/parts-wording";
import { proposeSlotsFn, requestSlotFn } from "@/lib/slots.functions";

export const Route = createFileRoute("/book/slots")({
  head: () => ({
    meta: [
      { title: "Pick a time | Halloran Appliance Repair" },
      { name: "description", content: "Pick a repair time that fits the job and Sam's route, after any part arrives." },
      { property: "og:title", content: "Pick a time | Halloran Appliance Repair" },
      { property: "og:description", content: "Pick a repair time that fits the job and Sam's route, after any part arrives." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SlotsPage,
});

type Data = Awaited<ReturnType<typeof proposeSlotsFn>>;

const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" });
const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function SlotsPage() {
  const navigate = useNavigate();
  const [session, setSession] = useState<{ request_id: string; public_token: string } | null>(null);
  const [missing, setMissing] = useState(false);
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  useEffect(() => {
    const id = sessionStorage.getItem("halloran_request_id");
    const token = sessionStorage.getItem("halloran_token");
    if (!id || !token) setMissing(true);
    else setSession({ request_id: id, public_token: token });
  }, []);

  const load = useCallback(async () => {
    if (!session) return;
    setLoadError(null);
    setData(null);
    setPicked(null);
    try {
      const d = await proposeSlotsFn({ data: session });
      if (d.status === "requested" || d.status === "approved") {
        navigate({ to: "/r/$id", params: { id: d.public_token } });
        return;
      }
      setData(d);
      setPicked(d.slots[0]?.start ?? null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "We couldn't load Sam's times. Refresh to try again.");
    }
  }, [session, navigate]);

  useEffect(() => {
    load();
  }, [load]);

  async function send(start: string | null) {
    if (!session) return;
    setSending(true);
    setSendError(null);
    try {
      const res = await requestSlotFn({ data: { ...session, start } });
      if (res.result === "taken") {
        setNotice("That time just went. Here are fresh ones.");
        setSending(false);
        await load();
        return;
      }
      navigate({ to: "/r/$id", params: { id: res.public_token } });
    } catch (e) {
      setSendError(e instanceof Error ? e.message : "We couldn't send your request. Tap it again.");
      setSending(false);
    }
  }

  if (missing) {
    return (
      <Container>
        <div className="mx-auto max-w-[560px] py-12">
          <h1 className="text-heading">Pick a time</h1>
          <p className="mt-4 text-body text-soft-ink">We couldn't find your booking on this device.</p>
          <Button asChild className="mt-6">
            <Link to="/book">Start a booking</Link>
          </Button>
        </div>
      </Container>
    );
  }

  const summary = data
    ? `${data.jobMinutes} min · ${data.diagnostic ? "Diagnostic visit" : data.partsOnVan ? "Part on the van" : "Part needs ordering"}`
    : null;

  return (
    <Container>
      <div className="mx-auto max-w-[560px] py-8 pb-24">
        <h1 className="text-heading">Pick a time</h1>

        {loadError && (
          <div className="mt-8 rounded-2xl bg-white p-6 shadow-card">
            <p className="text-body text-soft-ink">{loadError}</p>
            {loadError.includes("not valid") ? (
              <Button asChild className="mt-4">
                <Link to="/book">Start a booking</Link>
              </Button>
            ) : (
              <Button className="mt-4" onClick={load}>
                Try again
              </Button>
            )}
          </div>
        )}

        {!data && !loadError && (
          <div className="mt-8 space-y-3" aria-busy="true" aria-label="Finding times">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-[76px] animate-pulse rounded-2xl bg-white" />
            ))}
          </div>
        )}

        {data && (
          <>
            <p className="mt-4 text-body text-soft-ink">Job length {summary}</p>

            {data.northCutoff && (
              <p className="mt-4 text-body text-soft-ink">North of the M60: Sam finishes jobs here by <span className="num">{cutoffLabel(data.northCutoff)}</span>.</p>
            )}

            {notice && <p className="mt-4 rounded-2xl bg-white p-4 text-body text-baba-red shadow-card">{notice}</p>}

            {data.orderPart && (
              <p className="mt-4 rounded-2xl bg-blush p-4 text-body text-ink">
                Sam needs to order the {data.orderPart.toLowerCase()}. The earliest time is after it arrives.
              </p>
            )}

            {data.slots.length === 0 ? (
              <div className="mt-8 rounded-2xl bg-white p-6 shadow-card">
                <p className="text-body text-ink">Sam's full this week. Send your request and he'll message you with a time.</p>
                <Button className="mt-4 w-full" disabled={sending} onClick={() => send(null)}>
                  {sending ? "Sending to Sam…" : "Send request without a time"}
                </Button>
              </div>
            ) : (
              <>
                <p className="text-eyebrow mt-8 mb-3">UK time</p>
                <div role="radiogroup" aria-label="Available times" className="space-y-3">
                  {data.slots.map((s) => {
                    const on = picked === s.start;
                    return (
                      <button
                        key={s.start}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => setPicked(s.start)}
                        className={`flex min-h-[76px] w-full flex-col items-start justify-center rounded-2xl border-2 bg-white px-5 py-3 text-left transition-colors ${
                          on ? "border-ink" : "border-transparent shadow-card"
                        }`}
                      >
                        <span className="flex w-full flex-wrap items-baseline justify-between gap-2">
                          <span className="text-[17px] font-semibold text-ink">{dayFmt.format(new Date(s.start))}</span>
                          <span className="num text-[16px] text-ink">
                            {timeFmt.format(new Date(s.start))} to {timeFmt.format(new Date(s.end))}
                          </span>
                        </span>
                        <span className="mt-1 text-[14px] text-warm-gray">
                          approx {s.travel_minutes} min drive · {s.reason}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {sendError && <p className="mt-4 text-[14px] text-baba-red">{sendError}</p>}
                <Button className="mt-8 w-full" disabled={!picked || sending} onClick={() => send(picked)}>
                  {sending ? "Sending to Sam…" : "Request this time"}
                </Button>
              </>
            )}
          </>
        )}
      </div>
    </Container>
  );
}
