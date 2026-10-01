import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Container } from "@/components/AppShell";
import { HalloranLogo } from "@/components/HalloranLogo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { checkCoverage, getLandingInfo, type LandingInfo } from "@/lib/landing.functions";

const landingQuery = queryOptions({ queryKey: ["landing"], queryFn: () => getLandingInfo() });

const DESC =
  "Book a washer, dishwasher or oven repair in Stockport with a voice note and a photo. Sam turns up with the right part.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Halloran Appliance Repair, Stockport" },
      { name: "description", content: DESC },
      { property: "og:title", content: "Halloran Appliance Repair, Stockport" },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:url", content: "https://halloran-whispers-joy.lovable.app/" },
      { property: "og:image", content: "https://halloran-whispers-joy.lovable.app/images/og.jpg" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:image", content: "https://halloran-whispers-joy.lovable.app/images/og.jpg" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(landingQuery),
  component: Landing,
});

const SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const ORDER = [1, 2, 3, 4, 5, 6, 0];

function openDays(hours: LandingInfo["hours"]) {
  const on = ORDER.filter((d) => hours.find((h) => h.weekday === d)?.is_working);
  if (!on.length) return null;
  // contiguous run in Mon..Sun order
  const idx = on.map((d) => ORDER.indexOf(d));
  const contiguous = idx.every((v, i) => i === 0 || v === idx[i - 1]! + 1);
  if (contiguous && on.length > 2) return `${SHORT[on[0]!]} to ${SHORT[on[on.length - 1]!]}`;
  return on.map((d) => SHORT[d]).join(", ");
}

const t = (s: string | null) => (s ? s.slice(0, 5) : "");
const PRICE_ORDER = ["washing_machine", "dishwasher", "oven", "tumble_dryer"];
const PRICE_LABELS: Record<string, string> = {
  washing_machine: "Washing machine",
  dishwasher: "Dishwasher",
  oven: "Oven",
  tumble_dryer: "Tumble dryer",
};

function hoursLine(hours: LandingInfo["hours"]) {
  const groups: { days: number[]; time: string }[] = [];
  for (const d of ORDER) {
    const h = hours.find((x) => x.weekday === d);
    if (!h?.is_working) continue;
    const time = `${t(h.start_time)} to ${t(h.end_time)}`;
    const last = groups[groups.length - 1];
    if (last && last.time === time && ORDER.indexOf(last.days[last.days.length - 1]!) === ORDER.indexOf(d) - 1) last.days.push(d);
    else groups.push({ days: [d], time });
  }
  return groups
    .map((g) => `${SHORT[g.days[0]!]}${g.days.length > 1 ? ` to ${SHORT[g.days[g.days.length - 1]!]}` : ""} ${g.time}`)
    .join(", ");
}

function Landing() {
  const { data } = useSuspenseQuery(landingQuery);
  return (
    <>
      <Hero info={data} />
      <How />
      <Statement />
      {data.prices.length > 0 && <Prices info={data} />}
      <Faq phone={data.phone} />
      <Closing />
      <Footer info={data} />
    </>
  );
}

function Hero({ info }: { info: LandingInfo }) {
  const [open, setOpen] = useState(false);
  const [pc, setPc] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const days = openDays(info.hours);

  async function check(e: React.FormEvent) {
    e.preventDefault();
    if (!pc.trim()) return;
    setBusy(true);
    setResult(null);
    try {
      const r = await checkCoverage({ data: { postcode: pc } });
      setResult(
        r.kind === "ok"
          ? `Yes, about ${r.minutes} min from Sam`
          : r.kind === "outside"
            ? "That's outside Sam's area."
            : r.kind === "invalid"
              ? "That postcode doesn't look right."
              : "We couldn't check that just now. Try again in a minute.",
      );
    } catch {
      setResult("We couldn't check that just now. Try again in a minute.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="bg-baba-field">
      <Container>
        <div className="grid items-center gap-10 py-14 md:grid-cols-2 md:py-20">
          <div>
            <p className="text-[13px] font-semibold tracking-[0.12em] text-white">STOCKPORT AND SOUTH MANCHESTER</p>
            <h1 className="text-display mt-4 text-white">Fixed on the first visit</h1>
            <p className="mt-5 max-w-[460px] text-[18px] leading-relaxed text-white">
              Send a voice note, a short video and a photo of the rating plate. Sam turns up with the right part.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild variant="light" size="lg">
                <Link to="/book">Book a repair</Link>
              </Button>
              <Button variant="outline-cream" size="lg" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
                Do you cover me?
              </Button>
            </div>
            {open && (
              <form onSubmit={check} className="mt-5 max-w-[420px]">
                <label htmlFor="pc" className="text-[14px] text-white">Your postcode</label>
                <div className="mt-2 flex gap-2">
                  <Input id="pc" value={pc} onChange={(e) => setPc(e.target.value.toUpperCase())} placeholder="SK4 1AA" autoComplete="postal-code" className="bg-white text-ink" />
                  <Button type="submit" variant="light" disabled={busy}>{busy ? "Checking…" : "Check"}</Button>
                </div>
                {result && <p role="status" className="mt-3 text-[16px] font-medium text-white">{result}</p>}
              </form>
            )}
          </div>
          <div className="relative overflow-hidden rounded-[32px]">
            <img src="/images/hero.webp" alt="Sam repairing a washing machine in a customer's kitchen" className="aspect-[4/3] w-full object-cover" />
            <div aria-hidden className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-ink/70 to-transparent" />
            <div className="absolute inset-x-4 bottom-4 flex flex-wrap gap-2">
              {["Washers, dishwashers, ovens", info.diagnostic_price ? `£${info.diagnostic_price} diagnostic` : null, days].filter(Boolean).map((p) => (
                <span key={p} className="rounded-full bg-white/12 px-3 py-1.5 text-[14px] text-white backdrop-blur">{p}</span>
              ))}
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}

const STEPS = [
  { title: "Tell Sam what's wrong", body: "Pick the appliance and hold to record a short voice note.", img: "/images/van.webp", alt: "Sam's red van" },
  { title: "Show him the rating plate", body: "A clear photo gives Sam the model number, so he can bring the right part.", img: "/images/rating-plate.webp", alt: "An appliance rating plate" },
  { title: "Pick a time that fits the job", body: "You see times that allow for the repair length and Sam's drive.", img: "/images/van.webp", alt: "Sam's red van on the way" },
];

function How() {
  const [active, setActive] = useState(0);
  const step = STEPS[active]!;
  return (
    <section id="how" className="scroll-mt-4 bg-baba-red py-10 md:py-14">
      <Container>
        <div className="grid gap-8 rounded-[32px] bg-how-panel p-6 md:grid-cols-2 md:p-10">
          <div>
            <h2 className="text-section text-white">How it works</h2>
            <ol className="mt-6">
              {STEPS.map((s, i) => (
                <li key={s.title} className="border-t border-white/20 last:border-b">
                  <button type="button" onClick={() => setActive(i)} aria-pressed={active === i} className={`flex w-full gap-4 border-l-4 py-5 pl-3 text-left ${active === i ? "border-white" : "border-transparent"}`}>
                    <span className="tabular-nums text-[15px] text-white">0{i + 1}</span>
                    <span>
                      <span className="block text-[19px] font-semibold text-white">{s.title}</span>
                      <span className="mt-1 block text-[16px] text-white">{s.body}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </div>
          <img key={active} src={step.img} alt={step.alt} className="aspect-[4/3] w-full rounded-[32px] object-cover md:h-full" />
        </div>
      </Container>
    </section>
  );
}

function Statement() {
  return (
    <section className="py-12 md:py-16">
      <Container>
        <div className="rounded-[32px] bg-blush p-8 md:p-14">
          <p className="text-heading max-w-[820px] text-ink">
            Most second visits happen because the engineer brought the wrong part. Sam reads your model number before he leaves the house.
          </p>
        </div>
      </Container>
    </section>
  );
}

function Row({ label, price }: { label: string; price: string }) {
  return (
    <li className="flex items-baseline gap-3 border-b border-divider py-4 text-[17px]">
      <span>{label}</span>
      <span aria-hidden className="flex-1 border-b border-dotted border-warm-gray" />
      <span className="font-semibold">{price}</span>
    </li>
  );
}

function Prices({ info }: { info: LandingInfo }) {
  return (
    <section id="prices" className="scroll-mt-4 py-12 md:py-16">
      <Container>
        <h2 className="text-section">Prices</h2>
        <ul className="mt-6 max-w-[640px]">
          {info.diagnostic_price > 0 && <Row label="Diagnostic visit" price={`£${info.diagnostic_price}`} />}
          {[...info.prices].sort((a, b) => {
            const aIndex = PRICE_ORDER.indexOf(a.appliance);
            const bIndex = PRICE_ORDER.indexOf(b.appliance);
            return (aIndex < 0 ? PRICE_ORDER.length : aIndex) - (bIndex < 0 ? PRICE_ORDER.length : bIndex);
          }).map((p) => (
            <Row key={p.appliance} label={`${PRICE_LABELS[p.appliance] ?? p.appliance} repair`} price={`from £${p.from_price}`} />
          ))}
        </ul>
        <p className="mt-4 text-[16px] text-soft-ink">Parts are extra and Sam tells you the price before he fits them.</p>
      </Container>
    </section>
  );
}

function Faq({ phone }: { phone: string | null }) {
  const items = [
    { q: "Where is the rating plate?", a: "On washers and dishwashers it's usually inside the door rim. On ovens, on the frame when the door is open. On tumble dryers, inside the door or on the back." },
    { q: "What if the read is wrong?", a: "You can correct it before you pick a time, and Sam checks every request before he confirms." },
    { q: "What if you need to order a part?", a: "You'll only see times after the part arrives, so Sam comes once with the right one." },
    { q: "What happens to my video and photos?", a: "Only Sam sees them, and only to prepare for your repair." },
    ...(phone ? [{ q: "Can I just call?", a: `Yes, on ${phone}.` }] : []),
  ];
  const [open, setOpen] = useState<number | null>(null);
  return (
    <section id="faq" className="scroll-mt-4 py-12 md:py-16">
      <Container>
        <div className="grid gap-8 md:grid-cols-[1fr_2fr]">
          <h2 className="text-section">Questions</h2>
          <ul>
            {items.map((it, i) => (
              <li key={it.q} className="border-t border-divider last:border-b">
                <button type="button" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i} className="flex w-full items-center justify-between gap-4 py-5 text-left text-[18px] font-semibold">
                  {it.q}
                  <ChevronDown className={`size-5 shrink-0 transition-transform ${open === i ? "rotate-180" : ""}`} />
                </button>
                {open === i && <p className="pb-5 text-[16px] text-soft-ink">{it.a}</p>}
              </li>
            ))}
          </ul>
        </div>
      </Container>
    </section>
  );
}

function Closing() {
  return (
    <section className="bg-baba-field">
      <Container>
        <div className="flex flex-col items-start justify-between gap-8 py-14 md:flex-row md:items-center">
          <div>
            <h2 className="text-section text-white">Broken today? Book in two minutes.</h2>
            <Button asChild variant="light" size="lg" className="mt-6">
              <Link to="/book">Book a repair</Link>
            </Button>
          </div>
          <figure className="flex flex-col items-center gap-3">
            <img src="/images/sam-avatar.webp" alt="Sam Halloran" className="size-24 rounded-full object-cover" />
            <figcaption className="text-[15px] text-white">Sam Halloran, your engineer</figcaption>
          </figure>
        </div>
      </Container>
    </section>
  );
}

function Footer({ info }: { info: LandingInfo }) {
  const hours = hoursLine(info.hours);
  return (
    <footer className="bg-baba-red py-8 text-white">
      <Container>
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <HalloranLogo variant="white" />
          <div className="text-[14px] text-white md:text-right">
            <p>
              Halloran Appliance Repair, Stockport{hours && ` · ${hours} (UK time)`}
              {info.whatsapp_number && ` · WhatsApp ${info.whatsapp_number}`}
            </p>
            <p className="mt-1 text-white">© 2026 Halloran Appliance Repair</p>
          </div>
        </div>
      </Container>
    </footer>
  );
}
