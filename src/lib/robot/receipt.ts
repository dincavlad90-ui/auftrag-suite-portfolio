/*
 * Bonul comenzii telefonice, portat din primul-proiect-ai/demo.py.
 * AI-ul (Gemini) doar extrage produsele; prețurile și totalul le calculează
 * acest cod din MENU. Funcții pure, fără rețea, ușor de testat.
 */
import type { AddressResult } from "./address";
import { MENU } from "./menu";
import { closeMatches } from "./similarity";

/** Ce extrage AI-ul din convorbire (formatul din demo.py). */
export type ExtractedOrder = {
  adresa?: string | null;
  oras?: string | null;
  telefon?: string | null;
  /** true = clientul ridică singur (fără livrare, fără adresă). */
  abholung?: unknown;
  nume_client?: unknown;
  produse?: { nume?: unknown; cantitate?: unknown; marime?: unknown }[] | null;
};

export type ReceiptItem = {
  qty: string;
  name: string;
  size: string;
  /** Prețul liniei, sau null dacă nu poate fi calculat (de verificat). */
  price: number | null;
  issue: string | null;
  /** Doar la meniul din Supabase: numărul din meniu, extra-urile și notița clientului. */
  nr?: string;
  extras?: string[];
  note?: string | null;
};

export type Receipt = {
  address: string | null;
  city: string | null;
  phone: string | null;
  items: ReceiptItem[];
  total: number;
  /** De verificat de om: un produs fără preț sau adresa (vezi addressCheck). */
  needsCheck: boolean;
  /** Lipsește adresa sau telefonul. */
  missingContact: boolean;
  /** Textul bonului, identic cu cel din demo.py. */
  text: string;
  /** Doar la restaurantul real: rezultatul verificării adresei în address_streets. */
  addressCheck?: AddressResult;
  /** Clientul a cerut un om / să fie sunat înapoi (vezi callback.ts). */
  callback?: boolean;
  /** Abholung: clientul ridică singur, deci fără adresă și fără șofer. */
  pickup?: boolean;
  /** Numele spus de client (important la Abholung). */
  customerName?: string;
  /** Moneda bonului. Lipsă = EUR; „RON” doar la demo-ul în română. */
  currency?: "EUR" | "RON";
};

/** Numele clientului din extragere: text curat sau nimic. */
export function cleanName(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const s = v.replace(/\s+/g, " ").trim();
  return s && s.toLowerCase() !== "null" ? s.slice(0, 60) : undefined;
}

/** Gemini poate trimite true, "true" sau "ja". Orice altceva = livrare. */
export function isPickup(v: unknown): boolean {
  if (v === true) return true;
  return typeof v === "string" && ["true", "ja", "yes", "da"].includes(v.trim().toLowerCase());
}

export const PICKUP_LINE = "*** ABHOLUNG ***";

const lower: Record<string, string> = Object.fromEntries(
  Object.keys(MENU).map((n) => [n.toLowerCase(), n]),
);
/**
 * Mărimile care au prețul din meniu: fără mărime (""), mică și (confirmat de
 * proprietar, 21.10.2026) normală/standard. Restul => „Preis prüfen".
 */
const SMALL_SIZES = new Set([
  "",
  "klein",
  "kleine",
  "small",
  "mică",
  "mica",
  "mic",
  "normal",
  "normale",
  "standard",
]);

/** Ca gaseste_produs: [nume din meniu, null] sau [null, motiv]. */
export function findProduct(name: unknown): [string | null, string | null] {
  if (name === null || name === undefined || name === "") return [null, "kein Name"];
  const q = String(name).trim().toLowerCase();
  if (q in lower) return [lower[q], null];
  if ("pizza " + q in lower) return [lower["pizza " + q], null];
  const hits = Object.entries(lower)
    .filter(([low]) => low.includes(q))
    .map(([, orig]) => orig);
  if (hits.length === 1) return [hits[0], null];
  if (hits.length > 1) return [null, "unklar: " + hits.slice(0, 3).join(" / ")];
  const close = closeMatches(q, Object.keys(lower), 1, 0.75);
  if (close.length) return [lower[close[0]], null];
  return [null, "nicht im Menü"];
}

type CallMessage = { role?: string; message?: string; content?: string };
type CallLike = {
  artifact?: { transcript?: string; messages?: CallMessage[] } | null;
  transcript?: string;
  messages?: CallMessage[];
};

/** Ca transcript_din_apel. */
export function transcriptFromCall(call: CallLike): string {
  const art = call.artifact ?? {};
  if (art.transcript) return art.transcript;
  if (call.transcript) return call.transcript;
  const lines: string[] = [];
  for (const m of art.messages ?? call.messages ?? []) {
    const text = m.message ?? m.content;
    if ((m.role === "user" || m.role === "bot" || m.role === "assistant") && text) {
      lines.push((m.role === "user" ? "Client" : "Robot") + ": " + text);
    }
  }
  return lines.join("\n");
}

/** Python int(): acceptă numere întregi și text cu cifre ("2", " 3 "). */
export function toInt(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return Math.trunc(v);
  if (typeof v === "string" && /^\s*[+-]?\d+\s*$/.test(v)) return parseInt(v, 10);
  return null;
}

export const money = (n: number) => n.toFixed(2);

type Contact = Pick<ExtractedOrder, "adresa" | "oras">;

/**
 * Data și ora pe bon, mereu în ora Germaniei. Serverul (Cloudflare) rulează în UTC,
 * deci fără asta bonul arăta cu o oră mai puțin.
 */
export function berlinStamp(now: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("de-DE", {
      timeZone: "Europe/Berlin",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  return `${p.day}.${p.month}.${p.year}  ${p.hour}:${p.minute}`;
}

/** Antetul bonului (comun cu bonul din meniul Supabase). */
export function receiptHeader(
  c: Contact,
  phone: string | null,
  now: Date,
  pickup = false,
): string[] {
  return [
    "=".repeat(36),
    "PIZZA SERVICE HILTENFINGEN",
    berlinStamp(now),
    pickup
      ? PICKUP_LINE
      : "Adresse: " + (c.adresa || "Straße fehlt") + ", " + (c.oras || "Ort fehlt"),
    "Telefon: " + (phone || "fehlt"),
    "-".repeat(36),
  ];
}

/** Subsolul bonului + obiectul Receipt (comun cu bonul din meniul Supabase). */
export function finishReceipt(
  c: Contact,
  phone: string | null,
  lines: string[],
  items: ReceiptItem[],
  total: number,
  needsCheck: boolean,
  addressCheck?: AddressResult,
  pickup = false,
): Receipt {
  // La Abholung nu e nevoie de adresă și nici de verificarea ei.
  if (pickup) addressCheck = undefined;
  const missingContact = pickup ? !phone : !c.adresa || !phone;
  lines.push("-".repeat(36));
  lines.push(`GESAMT: ${money(total)} EUR`);
  if (needsCheck) lines.push("! ACHTUNG: Artikel prüfen, Summe unvollständig");
  if (missingContact)
    lines.push(pickup ? "! ACHTUNG: Telefon fehlt" : "! ACHTUNG: Adresse oder Telefon fehlt");
  if (addressCheck?.note) lines.push(`! ${addressCheck.note}`);
  lines.push("=".repeat(36));
  return {
    address: pickup ? null : c.adresa || null,
    city: pickup ? null : c.oras || null,
    phone,
    items,
    total: Math.round(total * 100) / 100,
    needsCheck: needsCheck || !!addressCheck?.note,
    missingContact,
    text: lines.join("\n"),
    ...(addressCheck ? { addressCheck } : {}),
    ...(pickup ? { pickup: true } : {}),
  };
}

/** Adaugă numele clientului pe bon (după antet) și în Receipt. */
export function withName(r: Receipt, raw: unknown): Receipt {
  const name = cleanName(raw);
  if (!name) return r;
  const lines = r.text.split("\n");
  // Antetul: =, nume pizzerie, dată, adresă/ABHOLUNG, telefon → numele vine după telefon.
  lines.splice(5, 0, "Name: " + name);
  return { ...r, customerName: name, text: lines.join("\n") };
}

/** Ca fa_bon. `now` se poate fixa în teste. */
export function buildReceipt(
  c: ExtractedOrder,
  phoneFromCall?: string | null,
  now = new Date(),
): Receipt {
  let total = 0;
  let needsCheck = false;
  // Numărul din apel e sigur; cel spus de client e doar rezervă.
  const phone = phoneFromCall || c.telefon || null;
  const pickup = isPickup(c.abholung);
  const items: ReceiptItem[] = [];
  const lines = receiptHeader(c, phone, now, pickup);

  for (const p of c.produse ?? []) {
    const rawQty = p.cantitate || 1;
    let [name, issue] = findProduct(p.nume);
    // Gemini poate trimite numere ca text ("2") sau mărimea ca număr (32).
    const size = String(p.marime ?? "").trim();
    const label = size ? ` (${size})` : "";
    const qty = toInt(rawQty);
    if (qty === null) [name, issue] = [null, "Menge unklar"];
    const qtyText = qty === null ? String(rawQty) : String(qty);

    if (name && !SMALL_SIZES.has(size.toLowerCase())) {
      // Meniul are doar prețul mărimii mici: nu inventăm un preț pentru altă mărime.
      needsCheck = true;
      lines.push(`${qtyText} x ${name}${label}`);
      lines.push("! Preis prüfen: Größe nicht im Menü hinterlegt");
      items.push({ qty: qtyText, name, size, price: null, issue: "Preis prüfen" });
    } else if (name) {
      const price = MENU[name] * (qty as number);
      total += price;
      lines.push(`${qtyText} x ${name}${label} - ${money(price)} EUR`);
      items.push({ qty: qtyText, name, size, price, issue: null });
    } else {
      needsCheck = true;
      lines.push(`! ${qtyText} x ${String(p.nume)}${label} (${issue})`);
      items.push({ qty: qtyText, name: String(p.nume), size, price: null, issue });
    }
  }

  return withName(
    finishReceipt(c, phone, lines, items, total, needsCheck, undefined, pickup),
    c.nume_client,
  );
}
