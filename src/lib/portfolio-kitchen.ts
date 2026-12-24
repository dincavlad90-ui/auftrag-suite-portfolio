import { choicesOf, shortName, type RealMenu } from "./robot/real-menu";
import type { Job, JobStatus } from "./types";

/** Explicit public contract: approved test contacts only; no names, raw notes, IDs or transcripts. */
export type PublicKitchenOrder = {
  ref: string;
  createdAt: string;
  status: JobStatus;
  city: string | null;
  publicPhone?: string;
  publicAddress?: string;
  pickup: boolean;
  callback: boolean;
  needsCheck: boolean;
  addressCheck: boolean;
  total: number | null;
  items: {
    nr: string;
    name: string;
    qty: string;
    size: string;
    price: number | null;
    extras: string[];
    note: string;
    issue: string | null;
  }[];
};

export type PortfolioRow = {
  created_at: string;
  status: string;
  address: string | null;
  customer_phone?: string | null;
  data: unknown;
};
const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const price = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100_000 ? v : null;
/** Owner-approved contact values, kept out of Git in a server-side Worker secret. */
export type PublicContactAllowlist = { phones: string[]; addresses: string[] };

const normalizedPhone = (value: unknown) => {
  const raw = text(value);
  if (!/^[+0-9\s()./-]+$/.test(raw)) return "";
  const number = raw.replace(/[\s()./-]/g, "").replace(/^00/, "+");
  return /^\+?\d{5,18}$/.test(number) ? number : "";
};
const normalizedAddress = (value: unknown) =>
  text(value).normalize("NFC").replace(/\s+/g, " ").toLocaleLowerCase("de-DE");

export function parsePublicContacts(raw: string | undefined): PublicContactAllowlist {
  const empty = { phones: [], addresses: [] };
  if (!raw) return empty;
  try {
    const value = record(JSON.parse(raw));
    if (!Array.isArray(value.phones) || !Array.isArray(value.addresses)) return empty;
    return {
      phones: value.phones.slice(0, 20).map(normalizedPhone).filter(Boolean),
      addresses: value.addresses
        .slice(0, 30)
        .map(text)
        .filter((a) => a.length > 0 && a.length <= 300 && !/[\x00-\x1f]/.test(a)),
    };
  } catch {
    return empty;
  }
}

const knownCities = ["Hiltenfingen", "Langerringen", "Schwabmünchen", "Großaitingen"];
const placeKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/ü/g, "ue")
    .replace(/ö/g, "oe")
    .replace(/ä/g, "ae")
    .replace(/[^a-z]/g, "");

function cityOnly(address: string | null) {
  const part = address?.split(",").pop() ?? "";
  return knownCities.find((city) => placeKey(city) === placeKey(part)) ?? null;
}

const ingredients = [
  "Salami",
  "Schinken",
  "Pilze",
  "Champignons",
  "Zwiebeln",
  "Knoblauch",
  "Käse",
  "Oliven",
  "Paprika",
  "Mais",
  "Tomaten",
  "Peperoni",
  "Thunfisch",
  "Ananas",
  "Brokkoli",
  "Mozzarella",
  "Garnelen",
  "Rucola",
  "Spinat",
  "Ei",
  "Sardellen",
  "Artischocken",
  "Jalapeños",
];
const extrasAllowed = ["Käserand", "überbacken", ...ingredients.map((x) => "extra " + x)];
const notesAllowed = [
  "gut durch",
  "scharf",
  "nicht scharf",
  "gut gekühlt",
  "wenig Käse",
  ...ingredients.map((x) => "ohne " + x),
];
const canonical = (v: unknown, allowed: string[]) =>
  allowed.find((x) => x.toLocaleLowerCase("de-DE") === text(v).toLocaleLowerCase("de-DE"));

/** Map untrusted stored receipt text onto the restaurant's canonical menu and fixed phrases. */
function projectItem(raw: unknown, menu: RealMenu): PublicKitchenOrder["items"][number] {
  const d = record(raw);
  const nr = text(d.nr);
  const item = menu.items.find((m) => m.nr === nr && m.aktiv !== false);
  const quantity =
    typeof d.qty === "number" ? d.qty : /^\d{1,3}$/.test(text(d.qty)) ? Number(d.qty) : NaN;
  const qty = Number.isInteger(quantity) && quantity > 0 && quantity <= 999 ? String(quantity) : "";
  const size = item
    ? (canonical(
        d.size,
        Object.keys(item.preise).filter((x) => x !== "Preis"),
      ) ?? "")
    : "";
  const allowedNotes = [...(item ? choicesOf(item).map((c) => c.option) : []), ...notesAllowed];
  const noteParts = text(d.note)
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 12);
  const safeNotes = noteParts.map(
    (x) => canonical(x, allowedNotes) ?? "Weitere Anmerkung (anonymisiert)",
  );
  const extras = Array.isArray(d.extras)
    ? d.extras.slice(0, 12).map((x) => canonical(x, extrasAllowed) ?? "Weitere Zutat")
    : [];
  const issue =
    d.issue || !item || !qty || price(d.price) === null
      ? !item
        ? "Produkt prüfen"
        : !qty
          ? "Menge prüfen"
          : "Preis / Auswahl prüfen"
      : null;
  return {
    nr: item?.nr ?? "",
    name: item ? shortName(item) : "Produkt nicht eindeutig",
    size,
    qty,
    price: price(d.price),
    issue,
    extras: [...new Set(extras)],
    note: [...new Set(safeNotes)].join(", "),
  };
}

const statuses: readonly string[] = [
  "neu",
  "geplant",
  "in_arbeit",
  "fertig",
  "unterwegs",
  "erledigt",
  "storniert",
];

/** Explicitly construct every output field; never spread DB rows or raw order data. */
export function projectPortfolioOrders(
  rows: PortfolioRow[],
  menu: RealMenu,
  contacts: PublicContactAllowlist = { phones: [], addresses: [] },
): PublicKitchenOrder[] {
  return rows.slice(0, 12).flatMap((row, i) => {
    const time = Date.parse(row.created_at);
    if (!Number.isFinite(time) || !statuses.includes(row.status)) return [];
    const d = record(row.data);
    const pickup = d.pickup === true;
    const phone = normalizedPhone(row.customer_phone);
    const publicPhone = phone && contacts.phones.includes(phone) ? phone : undefined;
    // Address is released only for the approved caller and an explicitly approved test destination.
    const publicAddress =
      !pickup && publicPhone && row.address
        ? contacts.addresses.find((a) => normalizedAddress(a) === normalizedAddress(row.address))
        : undefined;
    const items = Array.isArray(d.items)
      ? d.items.slice(0, 30).map((raw) => projectItem(raw, menu))
      : [];
    return [
      {
        ref: `order-${i + 1}`,
        createdAt: new Date(Math.floor(time / 60_000) * 60_000).toISOString(),
        status: row.status as JobStatus,
        city: pickup ? null : cityOnly(row.address),
        ...(publicPhone ? { publicPhone } : {}),
        ...(publicAddress ? { publicAddress } : {}),
        pickup,
        callback: d.callback === true,
        needsCheck: d.needs_check === true || items.some((x) => x.issue !== null),
        addressCheck: !pickup && !!record(d.address_check).note,
        total: price(d.total),
        items,
      },
    ];
  });
}

/** Adapter for the actual KitchenCard, using only the public projection. */
export function toPublicKitchenJob(order: PublicKitchenOrder): Job {
  return {
    id: order.ref,
    org_id: "portfolio",
    job_type_id: null,
    title: "Telefonbestellung",
    source: "telefon",
    status: order.status,
    created_at: order.createdAt,
    updated_at: order.createdAt,
    scheduled_date: null,
    scheduled_time: null,
    address: order.publicAddress ?? order.city,
    customer_phone: order.publicPhone ?? null,
    customer_name: null,
    customer_email: null,
    notes: null,
    assignees: [],
    created_by: null,
    completed_at: null,
    data: {
      pickup: order.pickup,
      portfolio_public_phone: !!order.publicPhone,
      portfolio_public_address: !!order.publicAddress,
      callback: order.callback,
      needs_check: order.needsCheck,
      ...(order.addressCheck ? { address_check: { note: "Adresse prüfen" } } : {}),
      items: order.items,
      total: order.total,
    },
  };
}

export type PortfolioKitchenDeps = {
  enabled: boolean;
  allow: () => Promise<boolean>;
  read: () => Promise<PublicKitchenOrder[]>;
};

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });

/** Fixed read-only endpoint. Disabled by default; limit before reading the service-role DB. */
export async function handlePortfolioKitchen(deps: PortfolioKitchenDeps): Promise<Response> {
  if (!deps.enabled) return json({ error: "disabled" }, 404);
  try {
    if (!(await deps.allow())) return json({ error: "rate_limited" }, 429);
    return json({ orders: await deps.read() }, 200);
  } catch {
    return json({ error: "unavailable" }, 503);
  }
}
