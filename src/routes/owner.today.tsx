import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Check } from "lucide-react";
import { Container } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { getDay, runningLate, sendReminder } from "@/lib/today.functions";
import { sendRemindersNow } from "@/lib/reminders.functions";

export const Route = createFileRoute("/owner/today")({
  head: () => ({
    meta: [
      { title: "Today | Halloran Appliance Repair" },
      { name: "description", content: "Sam's day: booked jobs on a timeline with drive times, blocked time and tomorrow's reminders." },
      { property: "og:title", content: "Today | Halloran Appliance Repair" },
      { property: "og:description", content: "Sam's day: booked jobs on a timeline with drive times, blocked time and tomorrow's reminders." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Today,
});

type Day = Awaited<ReturnType<typeof getDay>>;
const PX = 1.6; // pixels per minute

function shift(key: string, n: number) {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

function openWa(url: string | null, tab: Window | null) {
  if (url && tab) tab.location.href = url;
  else if (url) window.open(url, "_blank", "noopener");
  else tab?.close();
}

function Today() {
  const fetchDay = useServerFn(getDay);
  const late = useServerFn(runningLate);
  const remind = useServerFn(sendReminder);
  const [date, setDate] = useState<string | null>(null);
  const [day, setDay] = useState<Day | null>(null);
  const [error, setError] = useState(false);
  const [lateFor, setLateFor] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async (d: string | null) => {
    setError(false);
    try {
      setDay(await fetchDay({ data: { date: d } }));
    } catch {
      setError(true);
    }
  }, [fetchDay]);

  useEffect(() => {
    void load(date);
  }, [date, load]);

  const go = (n: number) => {
    if (!day) return;
    setDay(null);
    setDate(shift(day.key, n));
  };

  async function onLate(id: string, minutes: 15 | 30 | 45) {
    const tab = window.open("", "_blank");
    setBusy(id);
    try {
      const r = await late({ data: { id, minutes } });
      openWa(r.waUrl, tab);
      toast.success(r.waUrl ? `Saved. WhatsApp is ready with the ${minutes} min message.` : "Saved. This mobile number doesn't work on WhatsApp.");
      setLateFor(null);
      void load(date);
    } catch (e) {
      tab?.close();
      toast.error(e instanceof Error ? e.message : "Couldn't save that. Tap the time again.");
    } finally {
      setBusy(null);
    }
  }

  const sendEmails = useServerFn(sendRemindersNow);

  async function onEmailReminders() {
    setBusy("emails");
    try {
      const r = await sendEmails({ data: {} });
      if (r.due === 0) toast.success("Nothing to send. Tomorrow's reminders are all done.");
      else if (r.failed === 0) toast.success(`Sent ${r.sent} reminder${r.sent === 1 ? "" : "s"} for tomorrow.`);
      else toast.error(`Sent ${r.sent}. ${r.failed} couldn't be delivered, so check that customer's email address or remind them on WhatsApp.`);
      void load(date);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't send the emails. Tap the button again.");
    } finally {
      setBusy(null);
    }
  }

  async function onRemind(id: string) {
    const tab = window.open("", "_blank");
    setBusy(id);
    try {
      const r = await remind({ data: { id } });
      openWa(r.waUrl, tab);
      void load(date);
    } catch (e) {
      tab?.close();
      toast.error(e instanceof Error ? e.message : "Couldn't open WhatsApp. Tap Send again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Container>
      <div className="mx-auto max-w-2xl py-6">
        <div className="flex items-center justify-between gap-3">
          <Button variant="outline" size="icon" aria-label="Previous day" onClick={() => go(-1)} disabled={!day}>
            <ChevronLeft />
          </Button>
          <h1 className="font-display text-2xl font-semibold text-foreground">
            {day ? (day.isToday ? `Today, ${day.label}` : day.label) : "Loading your day…"}
          </h1>
          <Button variant="outline" size="icon" aria-label="Next day" onClick={() => go(1)} disabled={!day}>
            <ChevronRight />
          </Button>
        </div>
        <p className="mt-1 text-center text-sm text-muted-foreground">Times are UK time.</p>

        {error && (
          <div className="mt-8 rounded-2xl border border-border bg-card p-6 text-center">
            <p className="text-foreground">We couldn't load this day.</p>
            <Button className="mt-4" onClick={() => load(date)}>Try again</Button>
          </div>
        )}

        {!day && !error && (
          <div className="mt-8 space-y-3" aria-hidden>
            {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-muted" />)}
          </div>
        )}

        {day && (
          <>
            {day.jobs.length === 0 && (
              <p className="mt-6 rounded-2xl border border-border bg-card p-5 text-center text-foreground">
                Nothing booked for {day.label}.{!day.working && " It's a day off."}
              </p>
            )}

            <div className="relative mt-6" style={{ height: (day.dayEnd - day.dayStart) * PX }}>
              {Array.from({ length: (day.dayEnd - day.dayStart) / 60 + 1 }, (_, i) => day.dayStart + i * 60).map((m) => (
                <div key={m} className="absolute inset-x-0 flex items-start gap-2" style={{ top: (m - day.dayStart) * PX }}>
                  <span className="num -mt-2 w-12 shrink-0 text-xs text-muted-foreground">{hhmm(m)}</span>
                  <span className="mt-0 h-px flex-1 bg-border" />
                </div>
              ))}

              {day.blocked.map((b) => (
                <div
                  key={b.id}
                  className="absolute left-14 right-0 flex items-center rounded-2xl border border-dashed border-border bg-muted/70 px-4 text-sm text-muted-foreground"
                  style={{ top: (b.startMin - day.dayStart) * PX, height: (b.endMin - b.startMin) * PX }}
                >
                  {b.label} <span className="num ml-2">{b.start} to {b.end}</span>
                </div>
              ))}

              {day.jobs.map((j) => (
                <div key={j.id}>
                  {j.drive > 0 && j.startMin - j.drive >= day.dayStart && (
                    <div
                      className="absolute left-14 right-0 flex items-center justify-center text-xs text-muted-foreground"
                      style={{ top: (j.startMin - j.drive - day.dayStart) * PX, height: j.drive * PX }}
                    >
                      approx <span className="num">{j.drive}</span> min drive
                    </div>
                  )}
                  <article
                    className="absolute left-14 right-0 overflow-hidden rounded-2xl border border-primary/30 bg-card p-3 shadow-sm"
                    style={{ top: (j.startMin - day.dayStart) * PX, height: Math.max(j.minutes * PX, 44) }}
                    aria-label={`${j.start} ${j.name}, ${j.minutes} minutes`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm text-foreground">
                          <span className="num">{j.start}</span> <span className="font-semibold">{j.name}</span> · {j.area} · {j.appliance}
                        </p>
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span className={`rounded-full px-2 py-0.5 ${j.parts === "on_van" ? "bg-secondary text-secondary-foreground" : "bg-accent text-accent-foreground"}`}>
                            {j.parts === "on_van" ? "Parts on van" : "Part ordered"}
                          </span>
                          <span><span className="num">{j.minutes}</span> min</span>
                          {j.late && <span>Told <span className="num">{j.late}</span> min late</span>}
                        </p>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => setLateFor(lateFor === j.id ? null : j.id)} aria-expanded={lateFor === j.id}>
                        Running late
                      </Button>
                    </div>
                  </article>
                  {lateFor === j.id && (
                    <div
                      className="absolute right-0 z-10 flex gap-2 rounded-xl border border-border bg-card p-2 shadow-md"
                      style={{ top: (j.startMin - day.dayStart) * PX + 48 }}
                    >
                      {([15, 30, 45] as const).map((n) => (
                        <Button key={n} size="sm" disabled={busy === j.id} onClick={() => onLate(j.id, n)}>
                          <span className="num">{n}</span> min
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <section className="mt-10" aria-labelledby="reminders">
              <h2 id="reminders" className="font-display text-xl font-semibold text-foreground">
                Reminders for {day.tomorrowLabel}
              </h2>
              {day.tomorrow.length === 0 ? (
                <p className="mt-3 text-muted-foreground">Nothing booked for {day.tomorrowLabel}.</p>
              ) : (
                <ul className="mt-3 divide-y divide-border rounded-2xl border border-border bg-card">
                  {day.tomorrow.map((t) => (
                    <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                      <div>
                        <p className="text-foreground"><span className="num">{t.time}</span> {t.name} · {t.appliance}</p>
                        <p className="text-xs text-muted-foreground">{t.emailSent ? "Email reminder sent" : "Email reminder not sent"}</p>
                      </div>
                      {t.waSent ? (
                        <span className="flex items-center gap-1 text-sm text-foreground"><Check className="size-4 text-primary" /> Sent on WhatsApp</span>
                      ) : (
                        <Button size="sm" disabled={!t.canMessage || busy === t.id} onClick={() => onRemind(t.id)}>
                          {t.canMessage ? "Send on WhatsApp" : "No WhatsApp number"}
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-4">
                <Button variant="outline" size="sm" disabled={busy === "emails"} onClick={onEmailReminders}>
                  {busy === "emails" ? "Sending…" : "Send tomorrow's email reminders now"}
                </Button>
                <p className="mt-2 text-xs text-muted-foreground">
                  Emails also go out on their own every evening at <span className="num">18:00</span> (UK time). This button is the backup.
                </p>
              </div>
            </section>
          </>
        )}
      </div>
    </Container>
  );
}
