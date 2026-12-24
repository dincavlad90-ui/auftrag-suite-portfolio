import { describe, expect, it } from "vitest";
import {
  callbackKind,
  formatMoney,
  formatTime,
  isKitchenOrder,
  kitchenItems,
  kitchenOrders,
  kitchenTotal,
  liveState,
  minutesAgo,
  needsCheck,
  newPhoneOrders,
} from "./kitchen";
import type { Job, JobStatus } from "./types";

function job(over: Partial<Job> = {}): Job {
  return {
    id: "j1",
    org_id: "o1",
    job_type_id: null,
    title: "Bestellung",
    status: "neu",
    scheduled_date: null,
    scheduled_time: null,
    address: null,
    customer_name: null,
    customer_phone: null,
    customer_email: null,
    notes: null,
    data: {},
    assignees: [],
    source: "telefon",
    created_by: null,
    created_at: "2026-11-19T18:00:00.000Z",
    updated_at: "2026-11-19T18:00:00.000Z",
    completed_at: null,
    ...over,
  };
}

describe("filtrare și sortare", () => {
  it("arată doar 'neu' și 'in_arbeit'", () => {
    const all: JobStatus[] = ["neu", "geplant", "in_arbeit", "erledigt", "storniert"];
    expect(all.filter((status) => isKitchenOrder({ status }))).toEqual(["neu", "in_arbeit"]);
  });

  it("cele mai noi sus, fără să modifice lista primită", () => {
    const list = [
      job({ id: "a", created_at: "2026-11-19T17:00:00Z" }),
      job({ id: "b", created_at: "2026-11-19T19:00:00Z", status: "in_arbeit" }),
      job({ id: "c", created_at: "2026-11-19T18:00:00Z" }),
      job({ id: "d", created_at: "2026-11-19T20:00:00Z", status: "erledigt" }),
      job({ id: "e", created_at: "2026-11-19T21:00:00Z", status: "storniert" }),
    ];
    const before = list.map((j) => j.id);
    expect(kitchenOrders(list).map((j) => j.id)).toEqual(["b", "c", "a"]);
    expect(list.map((j) => j.id)).toEqual(before);
  });
});

describe("produse", () => {
  it("comanda robotului: cantitate, nume, mărime", () => {
    const j = job({
      data: {
        items: [
          { qty: "2", name: "Pizza Margherita", size: "", price: 16 },
          { qty: "1", name: "Pizza Salami", size: "groß", price: null },
          { qty: "1", name: "", size: "" },
        ],
      },
    });
    expect(kitchenItems(j)).toEqual(["2 × Pizza Margherita", "1 × Pizza Salami (groß)"]);
  });

  it("meniul real: numărul, extra-urile și notița apar în bucătărie", () => {
    const j = job({
      data: {
        items: [
          {
            qty: "1",
            nr: "55",
            name: "Pizza Hawaii",
            size: "Groß",
            extras: ["Käserand"],
            note: "gut durch",
          },
        ],
      },
    });
    expect(kitchenItems(j)).toEqual(["1 × 55 Pizza Hawaii (Groß) + Käserand – gut durch"]);
  });

  it("comanda introdusă de mână: un rând pe preparat din „gerichte”", () => {
    const j = job({ data: { gerichte: "1x Pizza Tonno\r\n\n  2x Cola  " } });
    expect(kitchenItems(j)).toEqual(["1x Pizza Tonno", "2x Cola"]);
  });

  it("fără produse: titlul; bonul de avarie (items gol, fără titlu util) nu crapă", () => {
    expect(kitchenItems(job({ title: "Telefonbestellung" }))).toEqual(["Telefonbestellung"]);
    expect(kitchenItems(job({ title: "  ", data: { items: [] } }))).toEqual([]);
    expect(kitchenItems(job({ data: null as unknown as Job["data"] }))).toEqual(["Bestellung"]);
  });
});

describe("total și verificare", () => {
  it("data.total (robot), apoi data.betrag (formular), altfel null", () => {
    expect(kitchenTotal(job({ data: { total: 16 } }))).toBe(16);
    expect(kitchenTotal(job({ data: { total: 0 } }))).toBe(0);
    expect(kitchenTotal(job({ data: { betrag: 23.5 } }))).toBe(23.5);
    expect(kitchenTotal(job({ data: { betrag: "12.9" } }))).toBe(12.9);
    expect(kitchenTotal(job({ data: { betrag: "abc" } }))).toBeNull();
    expect(kitchenTotal(job())).toBeNull();
  });

  it("needs_check doar când e exact true", () => {
    expect(needsCheck(job({ data: { needs_check: true } }))).toBe(true);
    expect(needsCheck(job({ data: { needs_check: "true" } }))).toBe(false);
    expect(needsCheck(job())).toBe(false);
  });

  it("rückruf: fără produse = only, cu produse = order, altfel null", () => {
    expect(callbackKind(job({ data: { callback: true, items: [] } }))).toBe("only");
    expect(callbackKind(job({ data: { callback: true } }))).toBe("only");
    expect(
      callbackKind(job({ data: { callback: true, items: [{ qty: "1", name: "Cola" }] } })),
    ).toBe("order");
    expect(callbackKind(job({ data: { needs_check: true } }))).toBeNull();
  });

  it("drink line: sorta din notiță apare după produs", () => {
    const items = [{ qty: "1", nr: "600", name: "Dose (0,33 l)", note: "Cola" }];
    expect(kitchenItems(job({ data: { items } }))).toEqual(["1 × 600 Dose (0,33 l) – Cola"]);
  });
});

describe("formatare", () => {
  it("ora în format 24 h", () => {
    const iso = new Date(2026, 10, 19, 18, 5).toISOString();
    expect(formatTime(iso, "de")).toBe("18:05");
    expect(formatTime(iso, "ro")).toBe("18:05");
    expect(formatTime("nu-e-data", "de")).toBe("");
  });

  it("suma în euro, cu virgulă", () => {
    expect(formatMoney(16, "de")).toMatch(/^16,00\s€$/);
    expect(formatMoney(12.9, "ro")).toMatch(/12,90/);
  });

  it("minute trecute, niciodată negative", () => {
    const now = Date.parse("2026-11-19T18:10:30Z");
    expect(minutesAgo("2026-11-19T18:00:00Z", now)).toBe(10);
    expect(minutesAgo("2026-11-19T18:20:00Z", now)).toBe(0);
    expect(minutesAgo("x", now)).toBe(0);
  });
});

describe("sunetul la comenzi noi", () => {
  it("doar comenzile telefonice încă neanunțate", () => {
    const list = [
      job({ id: "vechi", source: "telefon" }),
      job({ id: "nou", source: "telefon" }),
      job({ id: "online", source: "online" }),
      job({ id: "intern", source: "intern" }),
    ];
    expect(newPhoneOrders(list, new Set(["vechi"])).map((j) => j.id)).toEqual(["nou"]);
    expect(newPhoneOrders(list, new Set(["vechi", "nou"]))).toEqual([]);
  });
});

describe("starea Realtime", () => {
  it("SUBSCRIBED = live, erorile = căzut, restul = se conectează", () => {
    expect(liveState("SUBSCRIBED")).toBe("live");
    for (const s of ["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"]) expect(liveState(s)).toBe("down");
    expect(liveState("JOINING")).toBe("connecting");
  });
});
