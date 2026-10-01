import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Container, PageTitle } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

export const Route = createFileRoute("/owner/settings")({
  head: () => ({
    meta: [
      { title: "Settings | Halloran Appliance Repair" },
      { name: "description", content: "Sam's business settings: hours, area, prices, van stock and WhatsApp." },
      { property: "og:title", content: "Settings | Halloran Appliance Repair" },
      { property: "og:description", content: "Sam's business settings: hours, area, prices, van stock and WhatsApp." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsPage,
});

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

type Settings = {
  business_name: string;
  base_postcode: string;
  coverage_km: number;
  whatsapp_number: string | null;
  phone: string | null;
  diagnostic_price: number;
  supplier_lead_days: number;
  north_cutoff_time: string;
  owner_first_name: string;
};
type Hour = { weekday: number; start_time: string | null; end_time: string | null; is_working: boolean };
type Blocked = { id: string; weekday: number; start_time: string; end_time: string; label: string };
type Price = { id: string; appliance: string; from_price: number };
type Part = { id: string; part_name: string; part_number: string | null; fits_appliance: string; fits_brand: string | null; qty: number };

type Data = { settings: Settings; hours: Hour[]; blocked: Blocked[]; north: string[]; prices: Price[]; stock: Part[] };

const hhmm = (t: string | null) => (t ? t.slice(0, 5) : "");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");

async function loadAll(): Promise<Data> {
  const [s, h, b, n, p, v] = await Promise.all([
    supabase.from("settings").select("*").eq("id", 1).single(),
    supabase.from("working_hours").select("*"),
    supabase.from("blocked_windows").select("*").order("weekday"),
    supabase.from("north_areas").select("*").order("postcode_district"),
    supabase.from("prices").select("*").order("appliance"),
    supabase.from("van_stock").select("*").order("part_name"),
  ]);
  const err = s.error || h.error || b.error || n.error || p.error || v.error;
  if (err) throw err;
  return {
    settings: s.data as unknown as Settings,
    hours: (h.data ?? []) as Hour[],
    blocked: (b.data ?? []) as Blocked[],
    north: (n.data ?? []).map((r) => r.postcode_district),
    prices: (p.data ?? []) as unknown as Price[],
    stock: (v.data ?? []) as Part[],
  };
}

async function updateSettings(patch: Partial<Settings> & Record<string, unknown>) {
  const { error } = await supabase.from("settings").update(patch as never).eq("id", 1);
  return error ? "Couldn't save. Try again." : null;
}

function toE164(raw: string): string | null {
  const d = raw.replace(/[\s()-]/g, "");
  let m: RegExpMatchArray | null;
  if ((m = d.match(/^(?:\+44|0044|0)(7\d{9})$/))) return `+44${m[1]}`;
  return null;
}

/* ---------- Building blocks ---------- */

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-[16px] bg-card p-6 shadow-card">
      <h2 className="text-card-title mb-4">{title}</h2>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function SavedLabel({ show }: { show: boolean }) {
  return (
    <span
      aria-live="polite"
      className={`text-sm text-muted-foreground transition-opacity duration-500 ${show ? "opacity-100" : "opacity-0"}`}
    >
      Saved
    </span>
  );
}

function useSaved() {
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(false), 2000);
    return () => clearTimeout(t);
  }, [saved]);
  return [saved, () => setSaved(true)] as const;
}

/** A text-like input that saves on blur. `save` returns an error message or null. */
function AutoField({
  label,
  initial,
  save,
  type = "text",
  mono,
  inputMode,
  hideLabel,
  placeholder,
}: {
  label: string;
  initial: string;
  save: (v: string) => Promise<string | null>;
  type?: string;
  mono?: boolean;
  inputMode?: "numeric" | "decimal" | "tel" | "text";
  hideLabel?: boolean;
  placeholder?: string;
}) {
  const [value, setValue] = useState(initial);
  const [last, setLast] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saved, flash] = useSaved();
  const id = `f-${label.replace(/\W+/g, "-").toLowerCase()}-${Math.random().toString(36).slice(2, 7)}`;
  const [fieldId] = useState(id);

  async function onBlur() {
    if (value === last) return;
    const err = await save(value);
    setError(err);
    if (!err) {
      setLast(value);
      flash();
    }
  }

  return (
    <div className="min-w-0">
      <div className={`mb-1 flex items-center justify-between gap-2 ${hideLabel ? "sr-only" : ""}`}>
        <label htmlFor={fieldId} className="text-sm font-semibold">
          {label}
        </label>
        {!hideLabel && <SavedLabel show={saved} />}
      </div>
      <Input
        id={fieldId}
        type={type}
        inputMode={inputMode}
        value={value}
        placeholder={placeholder}
        aria-invalid={!!error}
        className={mono ? "font-mono" : type === "time" || inputMode === "decimal" ? "num" : undefined}
        onChange={(e) => setValue(e.target.value)}
        onBlur={onBlur}
      />
      {hideLabel && <SavedLabel show={saved} />}
      {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
    </div>
  );
}

/* ---------- Page ---------- */

function SettingsPage() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState(false);

  const load = () => {
    setError(false);
    loadAll().then(setData).catch(() => setError(true));
  };
  useEffect(load, []);

  return (
    <>
      <PageTitle>Settings</PageTitle>
      <Container>
        <div className="mx-auto max-w-2xl space-y-6 pb-16">
          {error ? (
            <div className="rounded-[16px] bg-card p-6 shadow-card">
              <p className="mb-4">Couldn't load your settings.</p>
              <Button onClick={load}>Try again</Button>
            </div>
          ) : !data ? (
            <p className="text-muted-foreground">Loading your settings…</p>
          ) : (
            <SettingsForm data={data} />
          )}
        </div>
      </Container>
    </>
  );
}

function SettingsForm({ data }: { data: Data }) {
  const s = data.settings;
  return (
    <>
      <Card title="Business">
        <AutoField
          label="Business name"
          initial={s.business_name}
          save={(v) => (v.trim() ? updateSettings({ business_name: v.trim() }) : Promise.resolve("Enter a business name"))}
        />
        <AutoField
          label="Base postcode"
          initial={s.base_postcode}
          save={async (v) => {
            const pc = v.trim().toUpperCase();
            try {
              const r = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(pc)}`);
              if (r.status === 404) return "That postcode doesn't look right";
              if (!r.ok) return "Can't check the postcode right now. Try again.";
              const j = await r.json();
              return updateSettings({ base_postcode: j.result.postcode, base_lat: j.result.latitude, base_lng: j.result.longitude });
            } catch {
              return "Can't check the postcode right now. Try again.";
            }
          }}
        />
        <AutoField
          label="Coverage radius (km)"
          inputMode="decimal"
          initial={String(s.coverage_km)}
          save={(v) => {
            const n = Number(v);
            return !v.trim() || !Number.isFinite(n) || n <= 0 || n > 100
              ? Promise.resolve("Enter a distance between 1 and 100 km")
              : updateSettings({ coverage_km: n });
          }}
        />
        <AutoField
          label="WhatsApp number (UK mobile)"
          type="tel"
          inputMode="tel"
          initial={s.whatsapp_number ?? ""}
          save={(v) => {
            if (!v.trim()) return updateSettings({ whatsapp_number: null });
            const e = toE164(v);
            return e ? updateSettings({ whatsapp_number: e }) : Promise.resolve("Enter a UK mobile, like 07700 900123");
          }}
        />
        <AutoField
          label="Phone"
          type="tel"
          inputMode="tel"
          initial={s.phone ?? ""}
          save={(v) => {
            const d = v.replace(/[\s()-]/g, "");
            if (!d) return updateSettings({ phone: null });
            return /^(\+44|0)\d{9,10}$/.test(d) ? updateSettings({ phone: v.trim() }) : Promise.resolve("Enter a UK phone number");
          }}
        />
        <AutoField
          label="Your first name"
          initial={s.owner_first_name}
          save={(v) => (v.trim() ? updateSettings({ owner_first_name: v.trim() }) : Promise.resolve("Enter your first name"))}
        />
      </Card>

      <HoursCard hours={data.hours} />
      <BlockedCard initial={data.blocked} />
      <AreaCard initial={data.north} cutoff={s.north_cutoff_time} />

      <Card title="Prices">
        <AutoField
          label="Diagnostic price (£)"
          inputMode="decimal"
          initial={String(s.diagnostic_price)}
          save={(v) => {
            const n = Number(v);
            return !v.trim() || !Number.isFinite(n) || n < 0 ? Promise.resolve("Enter a price in pounds") : updateSettings({ diagnostic_price: n });
          }}
        />
        {data.prices.map((p) => (
          <AutoField
            key={p.id}
            label={`${cap(p.appliance)} from (£)`}
            inputMode="decimal"
            initial={String(p.from_price)}
            save={async (v) => {
              const n = Number(v);
              if (!v.trim() || !Number.isFinite(n) || n < 0) return "Enter a price in pounds";
              const { error } = await supabase.from("prices").update({ from_price: n }).eq("id", p.id);
              return error ? "Couldn't save. Try again." : null;
            }}
          />
        ))}
      </Card>

      <StockCard initial={data.stock} appliances={data.prices.map((p) => p.appliance)} />

      <Card title="Parts supplier">
        <AutoField
          label="Lead time (days)"
          inputMode="numeric"
          initial={String(s.supplier_lead_days)}
          save={(v) => {
            const n = Number(v);
            return !Number.isInteger(n) || n < 0 || n > 30 || !v.trim()
              ? Promise.resolve("Enter whole days, 0 to 30")
              : updateSettings({ supplier_lead_days: n });
          }}
        />
      </Card>

      <Card title="WhatsApp">
        <p>
          <span className="font-semibold">Send by tap:</span> messages open in WhatsApp on your phone, prefilled for you to send.
        </p>
      </Card>
    </>
  );
}

/* ---------- Hours ---------- */

function HoursCard({ hours }: { hours: Hour[] }) {
  const byDay = new Map(hours.map((h) => [h.weekday, h]));
  return (
    <Card title="Hours">
      <p className="text-sm text-muted-foreground">UK time</p>
      {DAY_ORDER.map((d) => (
        <HourRow key={d} weekday={d} initial={byDay.get(d) ?? { weekday: d, start_time: null, end_time: null, is_working: false }} />
      ))}
    </Card>
  );
}

function HourRow({ weekday, initial }: { weekday: number; initial: Hour }) {
  const [row, setRow] = useState({ ...initial, start_time: hhmm(initial.start_time), end_time: hhmm(initial.end_time) });
  const [error, setError] = useState<string | null>(null);
  const [saved, flash] = useSaved();

  async function persist(next: typeof row) {
    if (next.is_working) {
      if (!next.start_time || !next.end_time) return setError("Set a start and end time");
      if (next.end_time <= next.start_time) return setError("End must be after start");
    }
    const { error: e } = await supabase.from("working_hours").upsert({
      weekday,
      is_working: next.is_working,
      start_time: next.start_time || null,
      end_time: next.end_time || null,
    });
    if (e) return setError("Couldn't save. Try again.");
    setError(null);
    flash();
  }

  return (
    <div className="border-b border-border pb-4 last:border-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex w-36 items-center gap-2 font-semibold">
          <Switch
            checked={row.is_working}
            onCheckedChange={(v) => {
              const next = { ...row, is_working: v, start_time: row.start_time || "08:00", end_time: row.end_time || "17:30" };
              setRow(next);
              persist(next);
            }}
          />
          {DAYS[weekday]}
        </label>
        {row.is_working ? (
          <div className="flex items-center gap-2">
            <Input aria-label={`${DAYS[weekday]} start`} type="time" className="num w-28" value={row.start_time}
              onChange={(e) => setRow({ ...row, start_time: e.target.value })} onBlur={() => persist(row)} />
            <span>to</span>
            <Input aria-label={`${DAYS[weekday]} end`} type="time" className="num w-28" value={row.end_time}
              onChange={(e) => setRow({ ...row, end_time: e.target.value })} onBlur={() => persist(row)} />
          </div>
        ) : (
          <span className="text-muted-foreground">Not working</span>
        )}
        <SavedLabel show={saved} />
      </div>
      {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
    </div>
  );
}

/* ---------- Blocked windows ---------- */

function BlockedCard({ initial }: { initial: Blocked[] }) {
  const [list, setList] = useState(initial);
  const [draft, setDraft] = useState({ weekday: 1, start_time: "", end_time: "", label: "" });
  const [error, setError] = useState<string | null>(null);
  const [saved, flash] = useSaved();

  async function add() {
    if (!draft.label.trim()) return setError("Give it a label, like Parts run");
    if (!draft.start_time || !draft.end_time) return setError("Set a start and end time");
    if (draft.end_time <= draft.start_time) return setError("End must be after start");
    const { data, error: e } = await supabase.from("blocked_windows").insert({ ...draft, label: draft.label.trim() }).select().single();
    if (e || !data) return setError("Couldn't save. Try again.");
    setList([...list, data as Blocked]);
    setDraft({ weekday: 1, start_time: "", end_time: "", label: "" });
    setError(null);
    flash();
  }

  async function remove(id: string) {
    const { error: e } = await supabase.from("blocked_windows").delete().eq("id", id);
    if (e) return setError("Couldn't remove. Try again.");
    setList(list.filter((b) => b.id !== id));
    flash();
  }

  return (
    <Card title="Blocked windows">
      {list.length === 0 ? (
        <p className="text-muted-foreground">No blocked windows. Every working hour can be booked.</p>
      ) : (
        <ul className="space-y-2">
          {list.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-3 rounded-[12px] border border-border px-4 py-2">
              <span>
                <span className="font-semibold">{b.label}</span>, {DAYS[b.weekday]}{" "}
                <span className="num">{hhmm(b.start_time)} to {hhmm(b.end_time)}</span> UK time
              </span>
              <Button variant="outline" size="sm" onClick={() => remove(b.id)}>Remove</Button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <select aria-label="Day" className="h-10 rounded-[12px] border border-input bg-background px-3"
          value={draft.weekday} onChange={(e) => setDraft({ ...draft, weekday: Number(e.target.value) })}>
          {DAY_ORDER.map((d) => <option key={d} value={d}>{DAYS[d]}</option>)}
        </select>
        <Input aria-label="Label" placeholder="Label, like Parts run" value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
        <Input aria-label="Start" type="time" className="num" value={draft.start_time} onChange={(e) => setDraft({ ...draft, start_time: e.target.value })} />
        <Input aria-label="End" type="time" className="num" value={draft.end_time} onChange={(e) => setDraft({ ...draft, end_time: e.target.value })} />
      </div>
      <div className="flex items-center gap-3">
        <Button onClick={add}>Add blocked window</Button>
        <SavedLabel show={saved} />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </Card>
  );
}

/* ---------- Area rules ---------- */

function AreaCard({ initial, cutoff }: { initial: string[]; cutoff: string }) {
  const [list, setList] = useState(initial);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, flash] = useSaved();

  async function add() {
    const d = draft.trim().toUpperCase();
    if (!/^[A-Z]{1,2}\d[A-Z\d]?$/.test(d)) return setError("Enter a postcode district, like M8");
    if (list.includes(d)) return setError("That district is already on the list");
    const { error: e } = await supabase.from("north_areas").insert({ postcode_district: d });
    if (e) return setError("Couldn't save. Try again.");
    setList([...list, d].sort());
    setDraft("");
    setError(null);
    flash();
  }

  async function remove(d: string) {
    const { error: e } = await supabase.from("north_areas").delete().eq("postcode_district", d);
    if (e) return setError("Couldn't remove. Try again.");
    setList(list.filter((x) => x !== d));
    flash();
  }

  return (
    <Card title="Area rules">
      <p className="text-sm font-semibold">North districts</p>
      {list.length === 0 ? (
        <p className="text-muted-foreground">No north districts set.</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {list.map((d) => (
            <li key={d} className="flex items-center gap-2 rounded-full border border-border py-1 pl-3 pr-1">
              <span className="tabular-nums">{d}</span>
              <Button variant="outline" size="sm" className="h-7 rounded-full px-2" aria-label={`Remove ${d}`} onClick={() => remove(d)}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-2">
        <Input aria-label="Add district" placeholder="M8" className="w-28 tabular-nums" value={draft}
          onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
        <Button onClick={add}>Add</Button>
        <SavedLabel show={saved} />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <AutoField
        label="North of the M60 jobs finish by (UK time)"
        type="time"
        initial={hhmm(cutoff)}
        save={(v) => (v ? updateSettings({ north_cutoff_time: v }) : Promise.resolve("Set a cutoff time"))}
      />
    </Card>
  );
}

/* ---------- Van stock ---------- */

function StockCard({ initial, appliances }: { initial: Part[]; appliances: string[] }) {
  const [list, setList] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const empty = { part_name: "", part_number: "", fits_appliance: appliances[0] ?? "", fits_brand: "", qty: "1" };
  const [draft, setDraft] = useState(empty);

  async function patch(id: string, p: Partial<Part>) {
    const { error: e } = await supabase.from("van_stock").update(p).eq("id", id);
    if (e) return "Couldn't save. Try again.";
    setList((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));
    return null;
  }

  async function add() {
    const qty = Number(draft.qty);
    if (!draft.part_name.trim()) return setError("Enter a part name");
    if (!Number.isInteger(qty) || qty < 0) return setError("Quantity must be a whole number");
    const { data, error: e } = await supabase.from("van_stock").insert({
      part_name: draft.part_name.trim(),
      part_number: draft.part_number.trim() || null,
      fits_appliance: draft.fits_appliance,
      fits_brand: draft.fits_brand.trim() || null,
      qty,
    }).select().single();
    if (e || !data) return setError("Couldn't save. Try again.");
    setList([...list, data as Part]);
    setDraft(empty);
    setError(null);
  }

  async function remove(id: string) {
    const { error: e } = await supabase.from("van_stock").delete().eq("id", id);
    if (e) return setError("Couldn't remove. Try again.");
    setList(list.filter((x) => x.id !== id));
  }

  return (
    <Card title="Van stock">
      {list.length === 0 && <p className="text-muted-foreground">Nothing on the van yet. Add parts below.</p>}
      {list.map((p) => (
        <div key={p.id} className="space-y-3 rounded-[12px] border border-border p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <AutoField label="Part name" initial={p.part_name}
              save={(v) => (v.trim() ? patch(p.id, { part_name: v.trim() }) : Promise.resolve("Enter a part name"))} />
            <AutoField label="Part number (optional)" mono initial={p.part_number ?? ""}
              save={(v) => patch(p.id, { part_number: v.trim() || null })} />
            <div>
              <label className="mb-1 block text-sm font-semibold" htmlFor={`app-${p.id}`}>Appliance</label>
              <select id={`app-${p.id}`} className="h-10 w-full rounded-[12px] border border-input bg-background px-3"
                defaultValue={p.fits_appliance} onChange={(e) => patch(p.id, { fits_appliance: e.target.value })}>
                {Array.from(new Set([...appliances, p.fits_appliance])).map((a) => <option key={a} value={a}>{cap(a)}</option>)}
              </select>
            </div>
            <AutoField label="Brand (optional)" initial={p.fits_brand ?? ""}
              save={(v) => patch(p.id, { fits_brand: v.trim() || null })} />
            <AutoField label="Qty" inputMode="numeric" initial={String(p.qty)}
              save={(v) => {
                const n = Number(v);
                return !v.trim() || !Number.isInteger(n) || n < 0 ? Promise.resolve("Quantity must be a whole number") : patch(p.id, { qty: n });
              }} />
          </div>
          <Button variant="outline" size="sm" onClick={() => remove(p.id)}>Remove</Button>
        </div>
      ))}
      <div className="space-y-3 rounded-[12px] border border-dashed border-border p-4">
        <p className="text-sm font-semibold">Add a part</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Input aria-label="New part name" placeholder="Part name" value={draft.part_name} onChange={(e) => setDraft({ ...draft, part_name: e.target.value })} />
          <Input aria-label="New part number" placeholder="Part number (optional)" className="font-mono" value={draft.part_number} onChange={(e) => setDraft({ ...draft, part_number: e.target.value })} />
          <select aria-label="New part appliance" className="h-10 rounded-[12px] border border-input bg-background px-3"
            value={draft.fits_appliance} onChange={(e) => setDraft({ ...draft, fits_appliance: e.target.value })}>
            {appliances.map((a) => <option key={a} value={a}>{cap(a)}</option>)}
          </select>
          <Input aria-label="New part brand" placeholder="Brand (optional)" value={draft.fits_brand} onChange={(e) => setDraft({ ...draft, fits_brand: e.target.value })} />
          <Input aria-label="New part quantity" inputMode="numeric" placeholder="Qty" value={draft.qty} onChange={(e) => setDraft({ ...draft, qty: e.target.value })} />
        </div>
        <Button onClick={add}>Add part</Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </Card>
  );
}
