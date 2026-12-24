/*
 * Validarea adresei de livrare pentru restaurantul real (public.address_streets).
 * Întâi localitatea (tolerant la greșeli mici), apoi strada DOAR din străzile ei.
 * Potrivire clară → scrierea oficială din tabel. Altfel textul clientului + „Adresse prüfen".
 * Funcții pure; citirea din DB vine injectată (AddressLookup), ca să poată fi testată.
 */
import { similarity } from "./similarity";

export const NOTE_CHECK = "Adresse prüfen";
export const NOTE_INCOMPLETE = "Adresse unvollständig";

/** Pragurile de similaritate (Ratcliff/Obershelp, ca la produse) + distanța minimă față de locul 2. */
export const CITY_CUTOFF = 0.8;
export const STREET_CUTOFF = 0.85;
export const MIN_GAP = 0.05;

/** Un rând din public.address_streets. */
export type StreetRow = { city: string; plz: string | null; street: string };

/** Citirea din DB (pe server cu service-role, cu cache). */
export type AddressLookup = {
  /** Toate denumirile de localități din tabel. */
  cities(): Promise<string[]>;
  /** Străzile localității (toate variantele de scriere ale aceleiași localități). */
  streets(cities: string[]): Promise<StreetRow[]>;
};

/** Ce poate trimite Gemini: câmpurile noi sau formatul vechi (adresa + oras). */
export type AddressInput = {
  strasse?: unknown;
  hausnummer?: unknown;
  plz?: unknown;
  ort?: unknown;
  adresa?: unknown;
  oras?: unknown;
};

export type AddressResult = {
  strasse: string | null;
  hausnummer: string | null;
  plz: string | null;
  ort: string | null;
  /** Strada și localitatea au fost găsite în tabel (scrierea oficială). */
  verified: boolean;
  /** null = totul e în regulă. */
  note: typeof NOTE_CHECK | typeof NOTE_INCOMPLETE | null;
};

const text = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/\s+/g, " ").trim();
  return s && s.toLowerCase() !== "null" ? s : null;
};

/** Cod poștal: 5 cifre; "", "EMPTY" sau altceva = lipsă. */
export function cleanPlz(v: unknown): string | null {
  const s = String(v ?? "").replace(/\s+/g, "");
  return /^\d{5}$/.test(s) ? s : null;
}

/**
 * Forma de comparat: ß→ss, ä→ae, ö→oe, ü→ue, minuscule, fără puncte/cratime/spații duble,
 * "Str." / "Strasse" / "Straße" la fel, "St." = "Sankt".
 */
export function normalizeAddress(v: unknown): string {
  return String(v ?? "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[.,\-/]/g, " ")
    .replace(/\bst\b/g, "sankt")
    .replace(/str\b/g, "strasse")
    .replace(/\s+/g, " ")
    .trim();
}

/** Cheia de potrivire: forma normalizată fără spații ("Haupt Str." = "Hauptstraße"). */
export const addressKey = (v: unknown) => normalizeAddress(v).replace(/ /g, "");

/** "Hauptstraße 5a" → ["Hauptstraße", "5a"]; fără număr → [text, null]. */
export function splitStreet(v: unknown): [string | null, string | null] {
  const s = text(v);
  if (!s) return [null, null];
  const m = s.match(/^(.*?\D)[\s,]*(\d+\s*[a-zA-Z]?(?:\s*[-/]\s*\d+\s*[a-zA-Z]?)?)$/);
  return m ? [text(m[1].replace(/,\s*$/, "")), m[2].replace(/\s+/g, "")] : [s, null];
}

/** Cea mai bună potrivire după cheie, doar dacă e clară (peste prag și departe de locul 2). */
export function bestMatch(query: string, keys: string[], cutoff: number): string | null {
  if (!query) return null;
  if (keys.includes(query)) return query;
  const scored = keys
    .map((k) => ({ k, score: similarity(query, k) }))
    .sort((a, b) => b.score - a.score);
  const [first, second] = scored;
  if (!first || first.score < cutoff) return null;
  if (second && first.score - second.score < MIN_GAP) return null;
  return first.k;
}

/** Grupează după cheie: aceeași localitate/stradă scrisă puțin diferit e o singură intrare. */
function groupBy<T>(rows: T[], key: (r: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    if (!k) continue;
    const list = map.get(k);
    if (list) list.push(r);
    else map.set(k, [r]);
  }
  return map;
}

/** Codul poștal al străzii din tabel; dacă sunt mai multe, cel spus de client dacă e printre ele. */
function plzFor(rows: StreetRow[], said: string | null): string | null {
  const known = [...new Set(rows.map((r) => cleanPlz(r.plz)).filter((p): p is string => !!p))];
  if (known.length === 1) return known[0];
  if (said && (known.length === 0 || known.includes(said))) return said;
  return known.length ? null : said;
}

/**
 * Verifică adresa extrasă. Nu aruncă niciodată: o eroare la citire înseamnă
 * adresa clientului, neverificată, cu „Adresse prüfen".
 * Fără `lookup` (neconfigurat) se verifică doar dacă adresa e completă.
 */
export async function checkAddress(
  input: AddressInput | null | undefined,
  lookup?: AddressLookup,
): Promise<AddressResult> {
  const c = input ?? {};
  let strasse = text(c.strasse);
  let hausnummer = text(c.hausnummer)?.replace(/\s+/g, "") ?? null;
  if (!strasse && c.adresa != null) [strasse, hausnummer] = splitStreet(c.adresa);
  else if (strasse && !hausnummer) {
    // Gemini a pus numărul în stradă ("Hauptstraße 5").
    const [s, n] = splitStreet(strasse);
    if (n) [strasse, hausnummer] = [s, n];
  }
  let ort = text(c.ort) ?? text(c.oras);
  let plz = cleanPlz(c.plz);
  if (ort && !plz) {
    // „86830 Schwabmünchen" într-un singur câmp.
    const m = ort.match(/^(\d{5})\s+(.+)$/);
    if (m) [plz, ort] = [m[1], m[2]];
  }

  const incomplete = !strasse || !hausnummer || !ort;
  const result = (verified: boolean, problem: boolean): AddressResult => ({
    strasse,
    hausnummer,
    plz,
    ort,
    verified,
    note: incomplete ? NOTE_INCOMPLETE : problem ? NOTE_CHECK : null,
  });

  if (!lookup) return result(false, false);
  if (!ort) return result(false, true);

  try {
    const cities = groupBy(await lookup.cities(), addressKey);
    const cityKey = bestMatch(addressKey(ort), [...cities.keys()], CITY_CUTOFF);
    if (!cityKey) return result(false, true);
    const variants = cities.get(cityKey)!;
    ort = variants[0];
    if (!strasse) return result(false, true);

    const streets = groupBy(await lookup.streets(variants), (r) => addressKey(r.street));
    const streetKey = bestMatch(addressKey(strasse), [...streets.keys()], STREET_CUTOFF);
    if (!streetKey) return result(false, true);
    const rows = streets.get(streetKey)!;
    strasse = rows[0].street;
    plz = plzFor(rows, plz);
    return result(true, false);
  } catch {
    return result(false, true);
  }
}

/** Rândul de stradă de pe bon: „Hauptstraße 5". */
export const streetLine = (a: AddressResult) =>
  [a.strasse, a.hausnummer].filter(Boolean).join(" ") || null;

/** Rândul de localitate de pe bon: „86856 Hiltenfingen". */
export const cityLine = (a: AddressResult) => [a.plz, a.ort].filter(Boolean).join(" ") || null;
