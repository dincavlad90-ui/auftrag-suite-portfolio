/*
 * Meniul restaurantului real, din Supabase (menu_items + menu_rules).
 * Gemini doar extrage: nr / nume, mărime, cantitate, extra-uri, notiță.
 * Prețurile (mărime + Käserand + ingrediente extra + überbacken) le calculează
 * acest cod. Funcții pure, fără rețea, ușor de testat.
 */
import { cityLine, streetLine, type AddressResult } from "./address";
import {
  finishReceipt,
  isPickup,
  money,
  receiptHeader,
  toInt,
  type Receipt,
  type ReceiptItem,
  withName,
} from "./receipt";
import { closeMatches } from "./similarity";

/** Un rând din public.menu_items. */
export type MenuItemRow = {
  nr: string;
  kategorie: string;
  name: string;
  /** {"Normal":11,"Groß":14,"Family":23.5,"Party":31.5} sau {"Preis":11.5}. */
  preise: Record<string, number>;
  aktiv?: boolean;
  sort?: number;
};

/** Partea din public.menu_rules.regeln folosită la calcul (restul e ignorat). */
export type MenuRules = {
  /** Mărimea din meniu → cuvintele clientului ("Normal": ["klein", …]). */
  groessen_synonyme?: Record<string, string[]>;
  /** Cheile sunt mărimea normalizată: normal / gross / family / party. */
  kaeserand_aufpreis?: Record<string, number>;
  extra_zutat_aufpreis_ohne_garnelen?: Record<string, number>;
  nudelgerichte_ueberbacken_aufpreis?: number;
  [key: string]: unknown;
};

export type RealMenu = { items: MenuItemRow[]; rules: MenuRules };

/** Ce extrage Gemini pentru meniul real. */
export type MenuOrderProduct = {
  nr?: unknown;
  nume?: unknown;
  marime?: unknown;
  cantitate?: unknown;
  kaeserand?: unknown;
  extra_zutaten?: unknown;
  ueberbacken?: unknown;
  notiz?: unknown;
};

export type MenuOrder = {
  /** Adresa pe câmpuri (promptul real); adresa/oras rămân pentru compatibilitate. */
  strasse?: string | null;
  hausnummer?: string | null;
  plz?: string | null;
  ort?: string | null;
  adresa?: string | null;
  oras?: string | null;
  telefon?: string | null;
  /** true = Abholung (clientul ridică singur). */
  abholung?: unknown;
  kunde_name?: unknown;
  produse?: MenuOrderProduct[] | null;
};

/** Cheia unui articol cu un singur preț. */
const SINGLE = "Preis";
/** Ingredientele extra fără preț fix (regula „ohne Garnelen"). */
const NO_FIXED_EXTRA = /garnel|scampi/i;
/** Pastele la care „überbacken" costă extra; Al Forno e deja überbacken. */
const PASTA = /nudelgericht/i;
const ALREADY_BAKED = /überbacken/i;

const norm = (v: unknown) =>
  String(v ?? "")
    .trim()
    .toLowerCase();

/** Cheia regulilor: "Groß" → "gross", "Family (46x33 cm)" → "family". */
export function ruleKey(size: string): string {
  return norm(size).replace(/ß/g, "ss").split(/[\s(]/)[0];
}

/** "Nr. 055" / "55" / " 3C " → "55" / "55" / "3c". */
export function normalizeNr(v: unknown): string {
  const s = norm(v)
    .replace(/^(nr\.?|nummer|no\.?|#)\s*/, "")
    .replace(/\s+/g, "");
  return s.replace(/^0+(?=[0-9a-z])/, "");
}

export const sizesOf = (item: MenuItemRow) => Object.keys(item.preise);
export const hasSizes = (item: MenuItemRow) => !(SINGLE in item.preise);

/**
 * Mărimea spusă de client → cheia din preise. "" = nespusă, null = necunoscută.
 * „klein" e Normal (din groessen_synonyme).
 */
export function resolveSize(raw: unknown, item: MenuItemRow, rules: MenuRules): string | null {
  const q = norm(raw);
  if (!q) return "";
  const sizes = sizesOf(item);
  for (const s of sizes) {
    if (norm(s) === q || ruleKey(s) === ruleKey(q)) return s;
  }
  for (const [canon, words] of Object.entries(rules.groessen_synonyme ?? {})) {
    if (!Array.isArray(words) || !words.some((w) => norm(w) === q)) continue;
    const hit = sizes.find((s) => ruleKey(s) === ruleKey(canon));
    if (hit) return hit;
  }
  return null;
}

/*
 * Băuturi cu alegerea sortei („Dose (0,33 l): Cola, Fanta, Mezzo-Mix, Sprite").
 * Articolul se recunoaște după începutul numelui din meniu (Dose / Flasche) și lista
 * de sorte după „:"; numerele (600/601) NU sunt fixate în cod, vin din rândurile meniului.
 * Singurul loc cu cuvinte fixe: ce spune clientul pentru fiecare recipient.
 */
export const DRINK_CONTAINERS = [
  {
    /** Numele articolului din meniu începe cu… */
    name: /^dose\b/i,
    /** …iar clientul spune: */
    said: /\b(dosen?|büchsen?|buechsen?|0[,.]33|330 ?ml)\b/,
  },
  {
    name: /^flasche\b/i,
    said: /\b(flaschen?|literflaschen?|liter|1[,.]0 ?l?|1 ?l|einen? liter)\b/,
  },
] as const;

/** „Cola-Light" / „cola light" / „  COLA  light" → „cola light". */
const flat = (v: unknown) => norm(v).replace(/[-\s]+/g, " ");
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** `word` apare în `text` ca termen întreg: „cola" nu se potrivește în „rucola". */
export function hasWord(text: string, word: string): boolean {
  if (!word) return false;
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(word)}($|[^\\p{L}\\p{N}])`, "u").test(text);
}

const containerOf = (item: MenuItemRow) =>
  DRINK_CONTAINERS.findIndex((c) => c.name.test(item.name.trim()));

/** Sortele unei băuturi cu alegere („Cola", „Fanta" …); [] pentru orice alt articol. */
export function flavorsOf(item: MenuItemRow): string[] {
  const i = item.name.indexOf(":");
  if (i < 0 || containerOf(item) < 0) return [];
  return item.name
    .slice(i + 1)
    .split(",")
    .map((f) => f.trim())
    .filter(Boolean);
}

/** Numele fără lista de sorte: „Dose (0,33 l): Cola, Fanta" → „Dose (0,33 l)". */
export function shortName(item: MenuItemRow): string {
  return flavorsOf(item).length ? item.name.slice(0, item.name.indexOf(":")).trim() : item.name;
}

/*
 * Articole cu alegere „oder" („Helles oder Weizen (0,5 l)", „Apfel- oder Orangensaft (1 l)",
 * „… mit Ketchup oder Mayonnaise"): opțiunile se deduc din nume, nu din numere fixe.
 * La compusele cu cratimă („Apfel- oder Orangensaft") partea comună vine din opțiunea din
 * dreapta: după cratimă („Mango-Creme" → „Erdbeer-Creme") sau unul din cuvintele de mai jos.
 */
export const COMPOUND_TAILS = ["saft", "schorle", "limonade", "wasser", "bier", "tee", "creme"];

/** O opțiune: cum scrie pe bon (`option`) și cum o poate spune clientul (`aliases`). */
export type Choice = { option: string; aliases: string[] };

const ODER = /\s+oder\s+/i;

/** „Orangen" → [„Orangen", „Orange"]; prea scurt → []. */
const stemAliases = (stem: string) =>
  stem.length < 4 ? [] : /n$/i.test(stem) && stem.length >= 5 ? [stem, stem.slice(0, -1)] : [stem];

/** Partea comună a compusului din opțiunea din dreapta: „-Creme" / „saft" / null. */
function compoundTail(right: string): string | null {
  const dash = right.lastIndexOf("-");
  if (dash > 0 && dash < right.length - 1) return right.slice(dash);
  const low = right.toLowerCase();
  const t = COMPOUND_TAILS.find((x) => low.endsWith(x) && low.length > x.length);
  return t ? right.slice(right.length - t.length) : null;
}

function oderChoices(name: string): Choice[] {
  const colon = name.indexOf(":");
  if (colon >= 0) {
    // „Mälzer&Fu (500 ml): Franzbrötchen, Kaiserschmarrn, Bienenstich oder Corn Flakes"
    return name
      .slice(colon + 1)
      .split(/,|\s+oder\s+/i)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((option) => ({ option, aliases: [option] }));
  }
  // Fără „:", câte un cuvânt de fiecare parte: „… mit Ketchup oder Mayonnaise", „Chianti oder Bardolino Rot".
  const body = name.replace(/\([^)]*\)/g, " ");
  const [leftPart, rightPart] = body.split(ODER);
  const left = leftPart?.trim().split(/\s+/).pop() ?? "";
  const right = rightPart?.trim().split(/\s+/)[0] ?? "";
  if (!left || !right) return [];
  const tail = compoundTail(right);
  const rightStem = tail ? right.slice(0, right.length - tail.length).replace(/-$/, "") : null;
  const out: Choice[] = [];
  if (left.endsWith("-")) {
    // „Apfel-" + „saft" = „Apfelsaft"; „Erdbeer-" + „-Creme" = „Erdbeer-Creme".
    const stem = left.slice(0, -1);
    const option = tail ? stem + tail : stem;
    out.push({ option, aliases: [option, ...stemAliases(stem)] });
  } else out.push({ option: left, aliases: [left] });
  out.push({ option: right, aliases: [right, ...(rightStem ? stemAliases(rightStem) : [])] });
  return out;
}

/**
 * Opțiunile unui articol cu alegere: sortele Dose/Flasche („Cola", „Fanta" …) sau
 * variantele „oder". [] = articol fără alegere.
 */
export function choicesOf(item: MenuItemRow): Choice[] {
  const flavors = flavorsOf(item);
  if (flavors.length) return flavors.map((f) => ({ option: f, aliases: [f] }));
  return ODER.test(item.name) ? oderChoices(item.name) : [];
}

/** „saft" pentru „Apfel- oder Orangensaft": clientul cere doar felul, fără să aleagă. */
function kindWord(item: MenuItemRow): string | null {
  if (flavorsOf(item).length || !ODER.test(item.name) || item.name.includes(":")) return null;
  const right = item.name
    .replace(/\([^)]*\)/g, " ")
    .split(ODER)[1]
    ?.trim()
    .split(/\s+/)[0];
  const tail = right ? compoundTail(right) : null;
  return tail ? tail.replace(/^-/, "") : null;
}

const choiceItems = (items: MenuItemRow[]) => items.filter((i) => choicesOf(i).length);

/**
 * Opțiunea spusă în `texts` (prima care o numește clar). Aliasul cel mai lung câștigă și
 * își „consumă" textul (Cola-Light nu mai e și Cola). Un text care numește mai multe opțiuni
 * („Helles oder Weizen", numele întreg din meniu) nu e o alegere.
 */
function saidChoice(choices: Choice[], texts: unknown[]): string | null {
  const pairs = choices
    .flatMap((c) => c.aliases.map((a) => ({ alias: flat(a), option: c.option })))
    .filter((p) => p.alias)
    .sort((a, b) => b.alias.length - a.alias.length);
  for (const t of texts) {
    let q = flat(t);
    const found = new Set<string>();
    for (const p of pairs) {
      if (!hasWord(q, p.alias)) continue;
      found.add(flat(p.option));
      q = q.replace(
        new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(p.alias)}(?=$|[^\\p{L}\\p{N}])`, "gu"),
        "$1 | ",
      );
    }
    if (found.size === 1) return choices.find((c) => flat(c.option) === [...found][0])!.option;
  }
  return null;
}

type ChoiceHit = { item: MenuItemRow; option: string | null } | { issue: string };

/**
 * „Cola Dose", „Flasche Cola", „Cola-Light", „Helles", „Apfelsaft", „Saft" → articolul
 * (și opțiunea, dacă a spus-o). null = textul nu numește nicio opțiune (potrivirea obișnuită).
 */
export function matchChoice(items: MenuItemRow[], said: unknown): ChoiceHit | null {
  const withChoice = choiceItems(items);
  if (!withChoice.length) return null;
  const q = flat(said);
  const option = saidChoice(withChoice.flatMap(choicesOf), [said]);
  if (!option) {
    // Doar felul („ein Saft"): articolul, fără opțiune → „Sorte fehlt" pe bon.
    const kind = withChoice.filter((i) => {
      const k = kindWord(i);
      return !!k && hasWord(q, flat(k));
    });
    return kind.length === 1 ? { item: kind[0], option: null } : null;
  }
  const container = DRINK_CONTAINERS.findIndex((c) => c.said.test(q));
  const hits = withChoice.filter(
    (i) =>
      choicesOf(i).some((c) => flat(c.option) === flat(option)) &&
      (container < 0 || containerOf(i) < 0 || containerOf(i) === container),
  );
  if (hits.length === 1) return { item: hits[0], option };
  if (!hits.length) return { issue: `${option} nicht in dieser Größe` };
  return { issue: "unklar: " + hits.map((i) => `${i.nr} ${shortName(i)}`).join(" / ") };
}

/** Articolul după nr (prioritar) sau după nume. [articol, null] sau [null, motiv]. */
export function findMenuItem(
  menu: RealMenu,
  nr: unknown,
  name: unknown,
): [MenuItemRow | null, string | null] {
  const items = menu.items.filter((i) => i.aktiv !== false);
  const n = normalizeNr(nr);
  if (n) {
    const hit = items.find((i) => normalizeNr(i.nr) === n);
    if (hit) return [hit, null];
  }
  const q = norm(name);
  if (!q) return [null, n ? `Nr. ${String(nr).trim()} nicht im Menü` : "kein Name"];
  const choice = matchChoice(items, name);
  if (choice) return "item" in choice ? [choice.item, null] : [null, choice.issue];
  const lower = items.map((i) => [i.name.toLowerCase(), i] as const);
  const exact = lower.find(([l]) => l === q || l === "pizza " + q);
  if (exact) return [exact[1], null];
  // Termen întreg, nu subșir: „cola" nu e în „pizza rucola".
  const hits = lower.filter(([l]) => hasWord(l, q));
  if (hits.length === 1) return [hits[0][1], null];
  if (hits.length > 1)
    return [
      null,
      "unklar: " +
        hits
          .slice(0, 3)
          .map(([, i]) => `${i.nr} ${i.name}`)
          .join(" / "),
    ];
  const close = closeMatches(
    q,
    lower.map(([l]) => l),
    1,
    0.75,
  );
  if (close.length) return [lower.find(([l]) => l === close[0])![1], null];
  return [null, "nicht im Menü"];
}

const asBool = (v: unknown) => v === true || norm(v) === "true" || norm(v) === "ja";
const asList = (v: unknown): string[] =>
  (Array.isArray(v) ? v : typeof v === "string" && v.trim() ? v.split(",") : [])
    .map((x) => String(x ?? "").trim())
    .filter(Boolean);

/** Lista compactă pentru Gemini: „nr | nume | mărimi" (un articol pe rând). */
export function compactMenu(menu: RealMenu): string {
  return menu.items
    .filter((i) => i.aktiv !== false)
    .map((i) => `${i.nr} | ${i.name}${hasSizes(i) ? ` | ${sizesOf(i).join("/")}` : ""}`)
    .join("\n");
}

type Line = { unit: number | null; extras: string[]; issue: string | null };

/** Prețul unei bucăți (bază + extra-uri) sau motivul pentru care nu se poate calcula. */
function priceLine(p: MenuOrderProduct, item: MenuItemRow, rules: MenuRules): Line {
  const extras: string[] = [];
  const issues: string[] = [];
  let unit = 0;

  let size: string | null = SINGLE;
  if (hasSizes(item)) {
    size = resolveSize(p.marime, item, rules);
    if (size === "") issues.push("Größe fehlt");
    else if (size === null) issues.push(`Größe unklar: ${String(p.marime)}`);
  }
  const key = size && size !== SINGLE ? ruleKey(size) : null;
  if (size) unit += item.preise[size];

  if (asBool(p.kaeserand)) {
    extras.push("Käserand");
    const add = key ? rules.kaeserand_aufpreis?.[key] : undefined;
    if (!hasSizes(item)) issues.push("Käserand nur bei Pizza");
    else if (key && typeof add !== "number") issues.push("Preis prüfen: Käserand");
    else if (typeof add === "number") unit += add;
  }

  for (const z of asList(p.extra_zutaten)) {
    extras.push(`extra ${z}`);
    const add = key ? rules.extra_zutat_aufpreis_ohne_garnelen?.[key] : undefined;
    if (!hasSizes(item)) issues.push(`Preis prüfen: extra ${z}`);
    else if (NO_FIXED_EXTRA.test(z)) issues.push(`Preis prüfen: extra ${z}`);
    else if (key && typeof add !== "number") issues.push(`Preis prüfen: extra ${z}`);
    else if (typeof add === "number") unit += add;
  }

  if (asBool(p.ueberbacken)) {
    extras.push("überbacken");
    const add = rules.nudelgerichte_ueberbacken_aufpreis;
    if (PASTA.test(item.kategorie) && typeof add === "number") unit += add;
    else if (!ALREADY_BAKED.test(item.kategorie) && !ALREADY_BAKED.test(item.name))
      issues.push("Preis prüfen: überbacken");
  }

  return issues.length
    ? { unit: null, extras, issue: issues.join("; ") }
    : { unit: Math.round(unit * 100) / 100, extras, issue: null };
}

/** Aliasul din notiță („Apfel", „Mezzo Mix") devine scrierea din meniu („Apfelsaft", „Mezzo-Mix"). */
function spellAsMenu(note: string, choice: Choice): string | null {
  const aliases = [...choice.aliases].sort((a, b) => b.length - a.length);
  for (const a of aliases) {
    const parts = flat(a).split(" ").map(escapeRe).join("[-\\s]+");
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])${parts}(?=$|[^\\p{L}\\p{N}])`, "iu");
    if (re.test(note)) return note.replace(re, `$1${choice.option}`);
  }
  return null;
}

/**
 * Opțiunea aleasă (sorta Dose/Flasche sau varianta „oder"), din notiță sau din nume, pusă
 * în notiță cu scrierea din meniu („Cola", „Helles", „Apfelsaft, gut gekühlt"), ca bucătăria
 * s-o vadă. Lipsă sau inexistentă la acest articol → issue (linia nu intră în total).
 */
function choiceLine(
  item: MenuItemRow,
  p: MenuOrderProduct,
  all: MenuItemRow[],
  note: string | null,
): { note: string | null; issue: string | null } {
  const own = choicesOf(item);
  if (!own.length) return { note, issue: null };
  // Toate opțiunile (Cola-Light e mai lungă decât Cola), ca „Cola-Light" la Dose să nu devină Cola.
  const said = saidChoice([...own, ...choiceItems(all).flatMap(choicesOf)], [p.notiz, p.nume]);
  if (!said) return { note, issue: "Sorte fehlt" };
  const choice = own.find((c) => flat(c.option) === flat(said));
  if (!choice) return { note, issue: `Sorte nicht verfügbar: ${said}` };
  const spelled = note ? spellAsMenu(note, choice) : null;
  if (spelled) return { note: spelled, issue: null };
  return { note: note ? `${choice.option}, ${note}` : choice.option, issue: null };
}

/**
 * Bonul pentru meniul din Supabase. Același antet/subsol ca buildReceipt.
 * Orice problemă (mărime lipsă, produs inexistent, preț necunoscut) → needsCheck,
 * iar linia nu intră în total. `address` (verificată în address_streets) înlocuiește
 * adresa/orașul de pe bon și, dacă are notiță, pune needsCheck; prețurile nu se schimbă.
 */
export function buildMenuReceipt(
  c: MenuOrder,
  menu: RealMenu,
  phoneFromCall?: string | null,
  now = new Date(),
  address?: AddressResult,
): Receipt {
  let total = 0;
  let needsCheck = false;
  const phone = phoneFromCall || c.telefon || null;
  const items: ReceiptItem[] = [];
  const pickup = isPickup(c.abholung);
  const contact = address && !pickup ? { adresa: streetLine(address), oras: cityLine(address) } : c;
  const lines = receiptHeader(contact, phone, now, pickup);

  for (const p of c.produse ?? []) {
    const rawQty = p.cantitate || 1;
    const qty = toInt(rawQty);
    const qtyText = qty === null ? String(rawQty) : String(qty);
    let note = String(p.notiz ?? "").trim() || null;
    const [item, missing] = findMenuItem(menu, p.nr, p.nume);

    if (!item) {
      needsCheck = true;
      const said = [p.nr, p.nume].filter((x) => x != null && String(x).trim()).join(" ");
      lines.push(`! ${qtyText} x ${said || "?"} (${missing})`);
      items.push({
        qty: qtyText,
        name: String(p.nume ?? p.nr ?? ""),
        size: String(p.marime ?? "").trim(),
        price: null,
        issue: missing,
        ...(p.nr != null ? { nr: String(p.nr) } : {}),
        note,
      });
      continue;
    }

    const line = priceLine(p, item, menu.rules);
    const size = hasSizes(item) ? (resolveSize(p.marime, item, menu.rules) ?? "") : "";
    let issue = line.issue;
    if (qty === null || qty < 1) issue = issue ? `Menge unklar; ${issue}` : "Menge unklar";
    const choice = choiceLine(item, p, menu.items, note);
    if (choice.issue) issue = issue ? `${issue}; ${choice.issue}` : choice.issue;
    note = choice.note;
    const price = issue || line.unit === null ? null : Math.round(line.unit * qty! * 100) / 100;
    const name = shortName(item);
    const label = `${qtyText} x ${item.nr} ${name}${size ? ` (${size})` : ""}`;

    if (price === null) {
      needsCheck = true;
      lines.push(label);
    } else {
      total += price;
      lines.push(`${label} - ${money(price)} EUR`);
    }
    for (const e of line.extras) lines.push(`  + ${e}`);
    if (note) lines.push(`  Notiz: ${note}`);
    if (issue) lines.push(`! ${issue}`);
    items.push({
      qty: qtyText,
      name,
      size,
      price,
      issue,
      nr: item.nr,
      extras: line.extras,
      note,
    });
  }

  return withName(
    finishReceipt(contact, phone, lines, items, total, needsCheck, address, pickup),
    c.kunde_name,
  );
}

/** Un cache simplu cu expirare. O eroare nu rămâne în cache. */
export function cachedLoader<T>(
  load: () => Promise<T>,
  ttlMs: number,
  clock: () => number = Date.now,
): () => Promise<T> {
  let entry: { at: number; value: Promise<T> } | null = null;
  return () => {
    const now = clock();
    if (entry && now - entry.at < ttlMs) return entry.value;
    const value = load();
    const mine = { at: now, value };
    entry = mine;
    value.catch(() => {
      if (entry === mine) entry = null;
    });
    return value;
  };
}
