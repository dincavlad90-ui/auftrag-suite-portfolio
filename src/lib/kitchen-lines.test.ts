import { describe, expect, it } from "vitest";
import { ageTone, kitchenCheck, kitchenLines, kitchenReasons, promisedTime } from "./kitchen";
import type { Job } from "./types";

const job = (data: Record<string, unknown>, address: string | null = null) =>
  ({ title: "Bestellung", data, address }) as Pick<Job, "title" | "data" | "address">;

describe("bonul nou din bucătărie", () => {
  it("nume scurt, fără „Pizza” și fără mărimea Normal", () => {
    const [l] = kitchenLines(
      job({ items: [{ qty: "1", nr: "29", name: "Pizza Salami", size: "Normal", price: 10 }] }),
    );
    expect(l).toMatchObject({ qty: "1", nr: "29", name: "Salami", size: "" });
  });

  it("produs din meniu: fără descrierea „mit …”", () => {
    const [l] = kitchenLines(
      job({ items: [{ qty: "1", nr: "27", name: "Margherita mit Tomatensoße und Käse" }] }),
    );
    expect(l.name).toBe("Margherita");
    const [n] = kitchenLines(job({ items: [{ qty: "1", name: "Nudeln mit Lachs" }] }));
    expect(n.name).toBe("Nudeln mit Lachs");
  });

  it("mărimea Groß rămâne", () => {
    const [l] = kitchenLines(
      job({ items: [{ qty: "1", nr: "27", name: "Pizza Margherita", size: "Groß" }] }),
    );
    expect(l.size).toBe("Groß");
  });

  it("extra-uri, ohne și notițe separate", () => {
    const [l] = kitchenLines(
      job({
        items: [
          {
            qty: "1",
            nr: "55",
            name: "Pizza Hawaii",
            size: "Groß",
            extras: ["Käserand", "Salami"],
            note: "ohne Zwiebeln, gut durch",
          },
        ],
      }),
    );
    expect(l.extras).toEqual(["Käserand", "Salami"]);
    expect(l.without).toEqual(["ohne Zwiebeln"]);
    expect(l.notes).toEqual(["gut durch"]);
  });

  it("băuturi: sorta devine numele", () => {
    const lines = kitchenLines(
      job({
        items: [
          { qty: "1", nr: "601", name: "Flasche (1 l)", note: "Cola" },
          { qty: "2", nr: "600", name: "Dose (0,33 l)", note: "Fanta" },
        ],
      }),
    );
    expect(lines[0]).toMatchObject({ nr: "601", name: "Cola", size: "1 l", notes: [] });
    expect(lines[1]).toMatchObject({ qty: "2", name: "Fanta", size: "Dose 0,33 l" });
  });

  it("comanda manuală: un rând pe linie", () => {
    expect(kitchenLines(job({ gerichte: "1x Tonno\n2x Cola" })).map((l) => l.name)).toEqual([
      "1x Tonno",
      "2x Cola",
    ]);
  });
});

describe("verificare la Abholung", () => {
  it("adresa lipsă nu mai cere verificare la Abholung", () => {
    expect(
      kitchenCheck(
        job({ needs_check: true, pickup: true, items: [{ name: "Salami", price: 10 }] }),
      ),
    ).toBe(false);
  });
  it("produs fără preț: tot de verificat", () => {
    expect(
      kitchenCheck(job({ needs_check: true, pickup: true, items: [{ name: "X", price: null }] })),
    ).toBe(true);
  });
  it("motive concrete: mărime lipsă + adresă lipsă", () => {
    expect(
      kitchenReasons(
        job({ needs_check: true, items: [{ name: "X", price: null, issue: "Größe fehlt" }] }),
      ),
    ).toEqual(["Größe fehlt", "Adresse fehlt"]);
  });
  it("adresa de verificat vine din address_check", () => {
    expect(
      kitchenReasons(
        job(
          {
            needs_check: true,
            items: [{ name: "X", price: 5 }],
            address_check: { note: "Adresse prüfen" },
          },
          "Musterstraße 7",
        ),
      ),
    ).toEqual(["Adresse prüfen"]);
  });
  it("robotul n-a înțeles nimic: ?", () => {
    expect(kitchenReasons(job({ needs_check: true, items: [] }))).toEqual(["?"]);
  });
  it("fără needs_check: nimic", () => {
    expect(kitchenReasons(job({ items: [{ name: "X", price: null }] }))).toEqual([]);
  });

  it("livrare: neschimbat", () => {
    expect(kitchenCheck(job({ needs_check: true, items: [{ name: "Salami", price: 10 }] }))).toBe(
      true,
    );
  });
});

describe("vârsta comenzii", () => {
  it("verde, galben, roșu", () => {
    expect(ageTone(5)).toBe("ok");
    expect(ageTone(15)).toBe("warn");
    expect(ageTone(25)).toBe("late");
  });
});

describe("ora promisă", () => {
  const at = "2026-11-27T17:47:00Z";
  const j = (address: string | null, data: Record<string, unknown> = {}) => ({
    data,
    address,
    created_at: at,
  });
  const plus = (m: number) => new Date(Date.parse(at) + m * 60_000);
  it("Hiltenfingen +30, Langerringen +35, Schwabmünchen +40", () => {
    expect(promisedTime(j("Musterstraße 1, 86856 Hiltenfingen"))).toEqual(plus(30));
    expect(promisedTime(j("Musterstraße 4, Langerringen"))).toEqual(plus(35));
    expect(promisedTime(j("Musterstraße 2, 86830 Schwabmünchen"))).toEqual(plus(40));
    expect(promisedTime(j("Musterstraße 3, Großaitingen"))).toEqual(plus(40));
  });
  it("Abholung +20", () => {
    expect(promisedTime(j(null, { pickup: true }))).toEqual(plus(20));
  });
  it("alt oraș sau fără adresă: null", () => {
    expect(promisedTime(j("Musterstraße 5, Bobingen"))).toBeNull();
    expect(promisedTime(j(null))).toBeNull();
  });
});
