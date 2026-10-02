import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { getRequestStatus, rebookDeclined } from "@/lib/status.functions";
import { partsPhrase } from "@/lib/parts-wording";
import { Button } from "@/components/ui/button";

const desc = "Check your repair request with Sam at Halloran Appliance Repair, Stockport. See your time, parts and whether it is approved.";

export const Route = createFileRoute("/r/$id")({
  head: () => ({
    meta: [
      { title: "Your repair request | Halloran Appliance Repair" },
      { name: "description", content: desc },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Your repair request | Halloran Appliance Repair" },
      { property: "og:description", content: desc },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ params }) => {
    if (!/^[a-f0-9]{32,128}$/i.test(params.id)) throw notFound();
    const s = await getRequestStatus({ data: { token: params.id } });
    if (!s) throw notFound();
    return s;
  },
  component: StatusPage,
});

type S = NonNullable<Awaited<ReturnType<typeof getRequestStatus>>>;

const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long" });
const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function icsDate(iso: string) {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function downloadIcs(s: S) {
  if (!s.start || !s.end) return;
  const esc = (t: string) => t.replace(/[\\,;]/g, (m) => "\\" + m).replace(/\n/g, "\\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Halloran Appliance Repair//Booking//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${s.request_id}@halloran-repair`,
    `DTSTAMP:${icsDate(new Date().toISOString())}`,
    `DTSTART:${icsDate(s.start)}`,
    `DTEND:${icsDate(s.end)}`,
    `SUMMARY:${esc(`${s.owner} from ${s.business}: ${(s.appliance ?? "appliance").replace(/_/g, " ")} repair`)}`,
    s.postcode ? `LOCATION:${esc(s.postcode)}` : "",
    `DESCRIPTION:${esc(`${s.owner} is coming to fix your ${(s.appliance ?? "appliance").replace(/_/g, " ")}.`)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean);
  const blob = new Blob([lines.join("\r\n") + "\r\n"], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "halloran-repair.ics";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function StatusPage() {
  const initial = Route.useLoaderData();
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const fetchStatus = useServerFn(getRequestStatus);
  const rebook = useServerFn(rebookDeclined);
  const [s, setS] = useState<S>(initial);
  const [stale, setStale] = useState(false);
  const [rebooking, setRebooking] = useState(false);
  const [rebookError, setRebookError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const t = setInterval(async () => {
      try {
        const next = await fetchStatus({ data: { token: id } });
        if (alive && next) {
          setS(next);
          setStale(false);
        }
      } catch {
        if (alive) setStale(true);
      }
    }, 10000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [id, fetchStatus]);

  async function bookAgain() {
    setRebooking(true);
    setRebookError(null);
    try {
      const r = await rebook({ data: { token: id } });
      sessionStorage.setItem("halloran_request_id", r.request_id);
      sessionStorage.setItem("halloran_token", id);
      navigate({ to: "/book/slots" });
    } catch (e) {
      setRebookError(e instanceof Error ? e.message : "We couldn't reopen your request. Check your signal and try again.");
      setRebooking(false);
    }
  }

  const approved = s.status === "approved";
  const declined = s.status === "declined";
  const steps = [
    { label: "Sent", on: ["requested", "approved", "declined"].includes(s.status) },
    { label: `Approved by ${s.owner}`, on: approved },
    { label: "Reminder sent", on: approved && s.reminder_sent },
    { label: "Done", on: approved && s.done },
  ];

  if (!["requested", "approved", "declined"].includes(s.status)) {
    return (
      <div className="mx-auto max-w-xl px-4 py-10">
        <h1 className="font-display text-3xl font-semibold">Your repair request</h1>
        <p className="mt-3 text-muted-foreground">This request hasn't been sent to {s.owner} yet.</p>
        <Button className="mt-6" onClick={bookAgain} disabled={rebooking}>Pick a time</Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <h1 className="font-display text-3xl font-semibold">Your repair request</h1>

      <ol className="mt-6 grid grid-cols-4 gap-2" aria-label="Request progress">
        {steps.map((st) => (
          <li key={st.label} className="flex flex-col gap-2">
            <span className={`h-2 rounded-full ${st.on ? "bg-primary" : "bg-muted"}`} />
            <span className={`text-xs leading-tight ${st.on ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
              {st.label}
            </span>
          </li>
        ))}
      </ol>

      <div className="mt-6 rounded-2xl border bg-card p-5">
        {s.start && (
          <div>
            <div className="text-sm text-muted-foreground">{declined ? "Time you asked for" : "Time"}</div>
            <div className="mt-1 font-semibold">{dayFmt.format(new Date(s.start))}</div>
            <div className="num text-lg">
              {timeFmt.format(new Date(s.start))}
              {s.end ? ` to ${timeFmt.format(new Date(s.end))}` : ""} <span className="font-sans text-sm font-normal text-muted-foreground">UK time</span>
            </div>
          </div>
        )}
        {!s.start && <div className="text-sm text-muted-foreground">No time picked. {s.owner} will suggest one.</div>}
        <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-muted-foreground">Appliance</dt>
            <dd className="font-medium first-letter:uppercase">{s.appliance ? s.appliance.replace(/_/g, " ") : "Not known yet"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Job length</dt>
            <dd className="font-medium">{s.job_minutes ? `About ${s.job_minutes} min` : "Not known yet"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Postcode</dt>
            <dd className="font-medium">{s.postcode ?? "Not given"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Sam will bring</dt>
            <dd className="font-medium">
              {partsPhrase(s.parts, "his diagnostic kit")}
              {s.parts_status === "order_needed" && <span className="block text-xs text-muted-foreground">Being ordered</span>}
              {s.parts_status === "on_van" && s.parts.length > 0 && <span className="block text-xs text-muted-foreground">On the van</span>}
            </dd>
          </div>
        </dl>
      </div>

      <div className="mt-6">
        {s.status === "requested" && (
          <>
            <p className="text-lg">{s.owner} usually replies between jobs.</p>
            <Button asChild variant="secondary" className="mt-4">
              <Link to="/r/$id/sam" params={{ id }}>See this as Sam</Link>
            </Button>
          </>
        )}
        {approved && (
          <>
            <p className="text-lg">You're booked. {s.owner} has sent you the details on WhatsApp.</p>
            {s.start && s.end && (
              <Button className="mt-4" onClick={() => downloadIcs(s)}>Add to calendar</Button>
            )}
          </>
        )}
        {declined && (
          <>
            <p className="text-lg">{s.owner} can't do this one.</p>
            {s.declined_reason && (
              <blockquote className="mt-3 rounded-2xl bg-muted p-4 text-base">"{s.declined_reason}"</blockquote>
            )}
            <Button className="mt-4" onClick={bookAgain} disabled={rebooking}>
              {rebooking ? "Opening times..." : "Book a different time"}
            </Button>
            {rebookError && <p className="mt-2 text-sm text-destructive">{rebookError}</p>}
          </>
        )}
      </div>

      {stale && <p className="mt-6 text-sm text-muted-foreground">Can't reach the server right now. Trying again every 10 seconds.</p>}
      <p className="mt-6 text-xs text-muted-foreground">This page updates by itself.</p>
    </div>
  );
}
