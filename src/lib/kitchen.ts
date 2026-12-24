/*
 * Logica ecranului de bucătărie (/app/kueche): filtrare, sortare, formatare.
 * Funcții pure, fără rețea și fără React, testate în kitchen.test.ts.
 */
import type { Job, JobStatus, Locale } from "./types";

/** Statusurile care apar pe ecranul de bucătărie. */
export const KITCHEN_STATUSES: readonly JobStatus[] = ["neu", "in_arbeit"];

/** Reîncărcarea de rezervă, dacă Realtime pică sau pierde un eveniment. */
export const KITCHEN_POLL_MS = 15_000;

export function isKitchenOrder(job: Pick<Job, "status">): boolean {
  return KITCHEN_STATUSES.includes(job.status);
}

/** Doar comenzile deschise, cele mai noi sus. Nu modifică lista primită. */
export function kitchenOrders<J extends Pick<Job, "status" | "created_at">>(jobs: J[]): J[] {
  return jobs
    .filter(isKitchenOrder)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

type ItemLike = {
  qty?: unknown;
  name?: unknown;
  size?: unknown;
  nr?: unknown;
  extras?: unknown;
  note?: unknown;
};

/**
 * Produsele, câte unul pe rând:
 * - comenzile robotului: data.items (qty, name, size);
 * - comenzile introduse de mână: câmpul „gerichte" din șablonul gastro (un rând pe produs);
 * - altfel: titlul comenzii.
 */
export function kitchenItems(job: Pick<Job, "title" | "data">): string[] {
  const d = job.data ?? {};
  if (Array.isArray(d.items) && d.items.length) {
    return (d.items as ItemLike[])
      .map((i) => {
        const name = String(i?.name ?? "").trim();
        if (!name) return "";
        const qty = String(i?.qty ?? "").trim();
        const size = String(i?.size ?? "").trim();
        const nr = String(i?.nr ?? "").trim();
        // Meniul real: extra-urile (Käserand, extra Zutat, überbacken) și notița clientului.
        const extras = Array.isArray(i?.extras) ? i.extras.map(String).filter(Boolean) : [];
        const note = String(i?.note ?? "").trim();
        return (
          `${qty ? `${qty} × ` : ""}${nr ? `${nr} ` : ""}${name}${size ? ` (${size})` : ""}` +
          extras.map((e) => ` + ${e}`).join("") +
          (note ? ` – ${note}` : "")
        );
      })
      .filter(Boolean);
  }
  if (typeof d.gerichte === "string" && d.gerichte.trim()) {
    return d.gerichte
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
  }
  return job.title?.trim() ? [job.title.trim()] : [];
}

/** Totalul: data.total (robot) sau data.betrag (formular). null dacă lipsește. */
export function kitchenTotal(job: Pick<Job, "data">): number | null {
  const d = job.data ?? {};
  for (const v of [d.total, d.betrag]) {
    const n = typeof v === "string" && v.trim() ? Number(v) : v;
    if (typeof n === "number" && Number.isFinite(n)) return n;
  }
  return null;
}

/** Abholung: clientul ridică singur (fără adresă, fără șofer). */
export function isPickupOrder(job: Pick<Job, "data">): boolean {
  return job.data?.pickup === true;
}

/** Comanda trebuie verificată de om (bon de avarie sau produse fără preț). */
export function needsCheck(job: Pick<Job, "data">): boolean {
  return job.data?.needs_check === true;
}

/**
 * Clientul a cerut un om: „order" = bon normal cu notița de rückruf,
 * „only" = bonul RÜCKRUF fără produse, null = nimic.
 */
export function callbackKind(job: Pick<Job, "data">): "order" | "only" | null {
  const d = job.data ?? {};
  if (d.callback !== true) return null;
  return Array.isArray(d.items) && d.items.length ? "order" : "only";
}

const intlLocale = (lang: Locale) => (lang === "ro" ? "ro-RO" : "de-DE");

/** Ora comenzii, „18:05". */
export function formatTime(iso: string, lang: Locale): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(intlLocale(lang), { hour: "2-digit", minute: "2-digit" });
}

/** „16,00 €" (de) / „16,00 €" (ro). */
export function formatMoney(n: number, lang: Locale): string {
  return n.toLocaleString(intlLocale(lang), { style: "currency", currency: "EUR" });
}

/** Câte minute au trecut de la comandă (niciodată negativ). */
export function minutesAgo(iso: string, now: number = Date.now()): number {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return 0;
  return Math.max(0, Math.floor((now - t) / 60_000));
}

/**
 * Comenzile telefonice noi, care nu au sunat încă. Se folosește la fiecare încărcare
 * (eveniment Realtime sau reîncărcarea de 15 s), deci sună și când Realtime e căzut,
 * dar o singură dată pe comandă.
 */
export function newPhoneOrders<J extends Pick<Job, "id" | "source">>(
  jobs: J[],
  announced: ReadonlySet<string>,
): J[] {
  return jobs.filter((j) => j.source === "telefon" && !announced.has(j.id));
}

export type LiveState = "connecting" | "live" | "down";

/** Starea canalului Supabase Realtime → ce arătăm pe ecran. */
export function liveState(status: string): LiveState {
  if (status === "SUBSCRIBED") return "live";
  if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") return "down";
  return "connecting";
}

/** Un produs pe bonul de bucătărie, pregătit pentru afișare. */
export type KitchenLine = {
  qty: string;
  nr: string;
  /** Numele scurt: fără „Pizza " în față; la băuturi, sorta (Cola). */
  name: string;
  /** Mărimea; goală la „Normal" (mărimea obișnuită nu se mai scrie). */
  size: string;
  /** Extra-uri cu plată: „Käserand", „Salami (1,00 €)" → verde. */
  extras: string[];
  /** „ohne Zwiebeln" → roșu. */
  without: string[];
  /** Alte dorințe („gut durch") → galben. */
  notes: string[];
  /** Problema de verificat (preț lipsă, produs necunoscut). */
  issue: string | null;
};

const DRINK = /^(Dose|Flasche)\s*\(([^)]+)\)/i;
const HIDDEN_SIZES = new Set(["normal", "standard", ""]);

/**
 * Produsele ca rânduri structurate, pentru bonul nou din bucătărie:
 * nume scurt, mărimea doar când nu e Normal, extra-urile / „ohne" / notițele separat,
 * iar la băuturi sorta devine numele („601 Cola (1 l)" în loc de „Flasche (1 l) – Cola").
 */
export function kitchenLines(job: Pick<Job, "title" | "data">): KitchenLine[] {
  const d = job.data ?? {};
  if (!Array.isArray(d.items) || !d.items.length) {
    return kitchenItems(job).map((name) => ({
      qty: "",
      nr: "",
      name,
      size: "",
      extras: [],
      without: [],
      notes: [],
      issue: null,
    }));
  }
  return (d.items as (ItemLike & { issue?: unknown })[])
    .map((i): KitchenLine | null => {
      let name = String(i?.name ?? "").trim();
      if (!name) return null;
      let size = String(i?.size ?? "").trim();
      const parts = String(i?.note ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const drink = name.match(DRINK);
      if (drink && parts.length) {
        // Băutura: sorta e numele, recipientul e mărimea.
        name = parts.shift()!;
        size = drink[1].toLowerCase() === "dose" ? `Dose ${drink[2]}` : drink[2];
      }
      const nr = String(i?.nr ?? "").trim();
      name = name.replace(/^pizza\s+/i, "");
      // Produs din meniu (are număr): bucătarul știe rețeta după număr, deci fără „mit …".
      if (nr) name = name.replace(/\s+mit\s.*$/i, "");
      if (HIDDEN_SIZES.has(size.toLowerCase())) size = "";
      const extras = Array.isArray(i?.extras) ? i.extras.map(String).filter(Boolean) : [];
      const issue = String(i?.issue ?? "").trim() || null;
      return {
        qty: String(i?.qty ?? "").trim(),
        nr,
        name,
        size,
        extras,
        without: parts.filter((p) => /^ohne\b/i.test(p)),
        notes: parts.filter((p) => !/^ohne\b/i.test(p)),
        issue,
      };
    })
    .filter((l): l is KitchenLine => l !== null);
}

/**
 * Motivele concrete pentru care comanda trebuie verificată (în loc de „MANUELL PRÜFEN" general).
 * Gol = nimic de verificat. „?" = robotul n-a înțeles comanda (bon de avarie).
 * La Abholung adresa nu contează.
 */
export function kitchenReasons(job: Pick<Job, "data" | "address">): string[] {
  if (!needsCheck(job)) return [];
  const d = job.data ?? {};
  const items = Array.isArray(d.items) ? (d.items as { issue?: unknown; price?: unknown }[]) : [];
  if (!items.length) return d.callback === true ? [] : ["?"];
  const reasons = new Set<string>();
  for (const it of items) {
    const issue = String(it?.issue ?? "").trim();
    if (issue) issue.split(";").forEach((x) => x.trim() && reasons.add(x.trim()));
    else if (it?.price == null) reasons.add("Preis prüfen");
  }
  if (!isPickupOrder(job)) {
    const note = (d.address_check as { note?: unknown } | undefined)?.note;
    if (typeof note === "string" && note) reasons.add(note);
    else if (!job.address) reasons.add("Adresse fehlt");
  }
  return [...reasons];
}

/** De verificat în bucătărie (vezi kitchenReasons). */
export function kitchenCheck(job: Pick<Job, "data" | "address">): boolean {
  return kitchenReasons(job).length > 0;
}

/** Culoarea vârstei comenzii: sub 10 min verde, până la 20 galben, peste roșu. */
export function ageTone(mins: number): "ok" | "warn" | "late" {
  return mins < 10 ? "ok" : mins <= 20 ? "warn" : "late";
}

/**
 * Minutele promise de robot la telefon (promptul Vapi, pasul 12).
 * Dacă schimbi timpii în Vapi, schimbă-i și aici.
 */
export const PICKUP_MINUTES = 20;
export const DELIVERY_MINUTES: Record<string, number> = {
  hiltenfingen: 30,
  langerringen: 35,
  schwabmuenchen: 40,
  grossaitingen: 40,
};

const placeKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/ü/g, "ue")
    .replace(/ö/g, "oe")
    .replace(/ä/g, "ae")
    .replace(/[^a-z]/g, "");

/**
 * Ora promisă clientului: Abholung = comanda + 20 min; livrare = comanda + minutele orașului.
 * null la livrare în alt oraș sau fără adresă (robotul a spus că un om confirmă ora).
 */
export function promisedTime(job: Pick<Job, "data" | "address" | "created_at">): Date | null {
  const start = Date.parse(job.created_at);
  if (Number.isNaN(start)) return null;
  let mins: number | undefined;
  if (isPickupOrder(job)) mins = PICKUP_MINUTES;
  else if (job.address) {
    // Orașul e ultima parte a adresei: "Musterstraße 1, Beispielort".
    const city = job.address.split(",").pop() ?? "";
    mins = DELIVERY_MINUTES[placeKey(city.replace(/\d+/g, ""))];
  }
  return mins === undefined ? null : new Date(start + mins * 60_000);
}
