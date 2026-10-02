import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Container } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { DetailPane, Pill } from "@/components/RequestDetail";
import { approveRequest, declineRequest, getRequestDetail, listRequests, ownerSlots } from "@/lib/owner.functions";
import { cutoffLabel } from "@/lib/parts-wording";

const timeOnly = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export const Route = createFileRoute("/owner/")({
  head: () => ({
    meta: [
      { title: "Requests | Halloran Appliance Repair" },
      { name: "description", content: "Sam's inbox: every repair request with its video, plate photo, AI read and requested time." },
      { property: "og:title", content: "Requests | Halloran Appliance Repair" },
      { property: "og:description", content: "Sam's inbox: every repair request with its video, plate photo, AI read and requested time." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Inbox,
});

type Row = {
  id: string;
  status: "requested" | "approved" | "declined";
  name: string | null;
  area: string | null;
  appliance: string | null;
  confidence: "high" | "low" | null;
  start: string | null;
  end: string | null;
  created_at: string;
};
type List = { nextToday: { start: string; area: string | null } | null; rows: Row[] };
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
const FILTERS = [
  { key: "requested", label: "Needs you" },
  { key: "approved", label: "Approved" },
  { key: "declined", label: "Declined" },
] as const;

const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" });
const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const slotText = (s: string, e: string) => `${dayFmt.format(new Date(s))} ${timeFmt.format(new Date(s))} to ${timeFmt.format(new Date(e))}`;

function age(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}


function Inbox() {
  const fetchList = useServerFn(listRequests);
  const [list, setList] = useState<List | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<Row["status"]>("requested");
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      setList((await fetchList()) as List);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't load your requests. Refresh to try again.");
    }
  }, [fetchList]);
  useEffect(() => {
    load();
  }, [load]);

  const rows = list?.rows.filter((r) => r.status === filter) ?? [];
  const needCount = list?.rows.filter((r) => r.status === "requested").length ?? 0;

  return (
    <Container>
      <div className="py-6 md:py-8">
        <h1 className="text-heading">Requests{list ? ` (${needCount})` : ""}</h1>
        <div className="mt-4 flex flex-wrap gap-2" role="tablist">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              role="tab"
              aria-selected={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={`rounded-full px-4 py-2 text-[15px] font-medium ${filter === f.key ? "bg-ink text-cream" : "border border-divider bg-white text-soft-ink"}`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-[minmax(0,380px)_1fr]">
          <div>
            {err && (
              <div className="rounded-2xl bg-white p-5 shadow-card">
                <p className="text-body text-soft-ink">{err}</p>
                <Button className="mt-3" onClick={load}>Try again</Button>
              </div>
            )}
            {!list && !err && (
              <div className="space-y-3" aria-busy="true">
                {[0, 1, 2].map((i) => <div key={i} className="h-[88px] animate-pulse rounded-2xl bg-white" />)}
              </div>
            )}
            {list && rows.length === 0 && (
              <div className="rounded-2xl bg-white p-5 shadow-card">
                {filter === "requested" ? (
                  <>
                    <p className="text-body text-ink">No new requests.</p>
                    <p className="mt-2 text-body text-soft-ink">
                      {list.nextToday
                        ? <>Next job: <span className="num">{timeFmt.format(new Date(list.nextToday.start))}</span>{list.nextToday.area ? ` in ${list.nextToday.area}` : ""}</>
                        : "Nothing booked today."}
                    </p>
                  </>
                ) : (
                  <p className="text-body text-soft-ink">Nothing here yet.</p>
                )}
              </div>
            )}
            <ul className="space-y-3">
              {rows.map((r) => (
                <li key={r.id}>
                  <button
                    onClick={() => setOpenId(r.id)}
                    className={`w-full rounded-2xl border-2 bg-white p-4 text-left ${openId === r.id ? "border-ink" : "border-transparent shadow-card"}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[17px] font-semibold text-ink">{r.name ?? "No name"}</span>
                      <span className="text-[13px] text-warm-gray">{age(r.created_at)}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[14px] text-soft-ink">
                      <span>{r.area ?? "No postcode"}</span>
                      <span aria-hidden>·</span>
                      <span>{r.appliance ? (APPLIANCE[r.appliance] ?? r.appliance) : "Appliance not given"}</span>
                      <Pill c={r.confidence} />
                    </div>
                    <div className="mt-1 text-[14px] text-ink">{r.start && r.end ? <span className="num">{slotText(r.start, r.end)}</span> : <span className="text-warm-gray">No time picked</span>}</div>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="hidden md:block">
            {openId ? (
              <DetailPane key={openId} id={openId} onChanged={load} />
            ) : (
              list && rows.length > 0 && <p className="text-body text-warm-gray">Pick a request to see the details.</p>
            )}
          </div>
        </div>
      </div>

      {openId && (
        <MobileSheet onClose={() => setOpenId(null)}>
          <DetailPane key={openId} id={openId} onChanged={load} />
        </MobileSheet>
      )}
    </Container>
  );
}

function MobileSheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!window.matchMedia("(max-width: 767px)").matches) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      if (e.key !== "Tab" || !ref.current) return;
      const f = [...ref.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input,textarea,select,video,[tabindex]:not([tabindex="-1"])')];
      if (!f.length) return;
      const first = f[0]!, last = f[f.length - 1]!;
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); prev?.focus(); };
  }, [onClose]);
  return (
    <div ref={ref} className="fixed inset-0 z-50 overflow-y-auto bg-cream md:hidden" role="dialog" aria-modal="true" aria-label="Request details">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-divider bg-cream px-4 py-3">
        <span className="text-[17px] font-semibold">Request</span>
        <Button variant="outline" size="sm" onClick={onClose}>Close</Button>
      </div>
      <div className="p-4 pb-24">{children}</div>
    </div>
  );
}
