// Portate din primul-proiect-ai/tests/test_demo.py. Fără rețea, fără Gemini/Vapi.
import { describe, expect, it } from "vitest";
import { buildReceipt, findProduct, transcriptFromCall, type ExtractedOrder } from "./receipt";
import { closeMatches, similarity } from "./similarity";

function order(fields: Partial<ExtractedOrder> = {}): ExtractedOrder {
  return {
    adresa: "Musterstraße 6",
    oras: "Hiltenfingen",
    telefon: "+49000000002",
    produse: [{ nume: "Pizza Margherita", cantitate: 1, marime: null }],
    ...fields,
  };
}
const bon = (o: ExtractedOrder, phone?: string | null) => buildReceipt(o, phone).text;

describe("bon în germană", () => {
  it("are textele bonului în germană", () => {
    const b = bon(order());
    expect(b).toContain("PIZZA SERVICE HILTENFINGEN");
    expect(b).toContain("Adresse: Musterstraße 6, Hiltenfingen");
    expect(b).toContain("Telefon: +49000000002");
    expect(b).toContain("1 x Pizza Margherita - 8.00 EUR");
    expect(b).toContain("GESAMT: 8.00 EUR");
    expect(b).not.toContain("ACHTUNG");
  });

  it("începe și se termină cu = și nu are rânduri goale", () => {
    const lines = bon(order()).split("\n");
    expect(lines[0].startsWith("=")).toBe(true);
    expect(lines.at(-1)!.startsWith("=")).toBe(true);
    expect(lines).not.toContain("");
  });

  it("cantitatea înmulțește prețul", () => {
    const r = buildReceipt(order({ produse: [{ nume: "Pizza Salami", cantitate: 3 }] }));
    expect(r.text).toContain("3 x Pizza Salami - 30.00 EUR");
    expect(r.text).toContain("GESAMT: 30.00 EUR");
    expect(r.total).toBe(30);
  });

  it("marchează produsul necunoscut", () => {
    const b = bon(order({ produse: [{ nume: "Sushi", cantitate: 1 }] }));
    expect(b).toContain("! 1 x Sushi (nicht im Menü)");
    expect(b).toContain("! ACHTUNG: Artikel prüfen, Summe unvollständig");
  });
});

describe("oraș lipsă", () => {
  it("oraș null", () => {
    expect(bon(order({ oras: null }))).toContain("Adresse: Musterstraße 6, Ort fehlt");
  });
  it("oraș și stradă lipsă", () => {
    const b = bon(order({ adresa: null, oras: null }));
    expect(b).toContain("Adresse: Straße fehlt, Ort fehlt");
    expect(b).toContain("! ACHTUNG: Adresse oder Telefon fehlt");
  });
  it("doar orașul lipsă nu dă avertisment de adresă", () => {
    expect(bon(order({ oras: null }))).not.toContain("Adresse oder Telefon fehlt");
  });
});

describe("mărimea pizzei", () => {
  it.each(["klein", "Klein", "small", "mică", ""])("mărimea mică „%s” are preț", (marime) => {
    const b = bon(order({ produse: [{ nume: "Pizza Margherita", cantitate: 1, marime }] }));
    expect(b).toContain("GESAMT: 8.00 EUR");
    expect(b).not.toContain("Preis prüfen");
  });
  it.each(["normal", "Normal", "normale", "standard"])(
    "mărimea „%s” are prețul din meniu",
    (marime) => {
      const r = buildReceipt(
        order({ produse: [{ nume: "Pizza Margherita", cantitate: 1, marime }] }),
      );
      expect(r.text).toContain(`1 x Pizza Margherita (${marime}) - 8.00 EUR`);
      expect(r.total).toBe(8);
      expect(r.needsCheck).toBe(false);
    },
  );
  it("mărimea mare rămâne fără preț", () => {
    const r = buildReceipt(
      order({ produse: [{ nume: "Pizza Margherita", cantitate: 1, marime: "groß" }] }),
    );
    expect(r.total).toBe(0);
    expect(r.needsCheck).toBe(true);
  });
  it("mărimea apare pe bon", () => {
    const b = bon(
      order({ produse: [{ nume: "Pizza Margherita", cantitate: 1, marime: "klein" }] }),
    );
    expect(b).toContain("1 x Pizza Margherita (klein) - 8.00 EUR");
  });
  it("mărimea numerică nu strică bonul", () => {
    const b = bon(order({ produse: [{ nume: "Pizza Margherita", cantitate: 1, marime: 32 }] }));
    expect(b).toContain("1 x Pizza Margherita (32)");
    expect(b).toContain("Preis prüfen");
  });
});

describe("Preis prüfen", () => {
  it("mărimea mare nu primește preț", () => {
    const b = bon(order({ produse: [{ nume: "Pizza Margherita", cantitate: 2, marime: "groß" }] }));
    expect(b).toContain("2 x Pizza Margherita (groß)");
    expect(b).toContain("! Preis prüfen: Größe nicht im Menü hinterlegt");
    expect(b).not.toContain("16.00");
    expect(b).toContain("GESAMT: 0.00 EUR");
    expect(b).toContain("! ACHTUNG: Artikel prüfen, Summe unvollständig");
  });
  it("doar pizza mare iese din total", () => {
    const b = bon(
      order({
        produse: [
          { nume: "Pizza Margherita", cantitate: 1, marime: "Familie" },
          { nume: "Pizza Salami", cantitate: 1, marime: null },
        ],
      }),
    );
    expect(b).toContain("GESAMT: 10.00 EUR");
    expect(b.split("Preis prüfen").length - 1).toBe(1);
  });
});

describe("cantitate ca text", () => {
  it("text cu cifră", () => {
    const b = bon(order({ produse: [{ nume: "Pizza Salami", cantitate: "2" }] }));
    expect(b).toContain("2 x Pizza Salami - 20.00 EUR");
    expect(b).toContain("GESAMT: 20.00 EUR");
  });
  it("cantitate neclară", () => {
    const b = bon(order({ produse: [{ nume: "Pizza Salami", cantitate: "zwei" }] }));
    expect(b).toContain("! zwei x Pizza Salami (Menge unklar)");
    expect(b).toContain("GESAMT: 0.00 EUR");
    expect(b).toContain("! ACHTUNG: Artikel prüfen, Summe unvollständig");
  });
});

describe("telefonul din apel", () => {
  it("are prioritate", () => {
    const b = bon(order({ telefon: "+49000000002" }), "+49000000001");
    expect(b).toContain("Telefon: +49000000001");
    expect(b).not.toContain("+49000000002");
  });
  it("fără apel se folosește telefonul spus", () => {
    expect(bon(order({ telefon: "+49000000002" }), null)).toContain("Telefon: +49000000002");
  });
  it("telefonul din apel când clientul nu l-a spus", () => {
    const b = bon(order({ telefon: null }), "+49000000001");
    expect(b).toContain("Telefon: +49000000001");
    expect(b).not.toContain("Adresse oder Telefon fehlt");
  });
  it("niciun telefon", () => {
    const b = bon(order({ telefon: null }));
    expect(b).toContain("Telefon: fehlt");
    expect(b).toContain("! ACHTUNG: Adresse oder Telefon fehlt");
  });
});

describe("găsește produsul", () => {
  it("nume exact, fără majuscule", () => {
    expect(findProduct("pizza margherita")).toEqual(["Pizza Margherita", null]);
  });
  it("fără cuvântul pizza", () => {
    expect(findProduct("Salami")).toEqual(["Pizza Salami", null]);
  });
  it("greșeală de scriere", () => {
    expect(findProduct("Pizza Margarita")).toEqual(["Pizza Margherita", null]);
  });
  it("nume gol", () => {
    expect(findProduct(null)).toEqual([null, "kein Name"]);
  });
});

describe("transcrierea apelului", () => {
  it("din artifact", () => {
    expect(transcriptFromCall({ artifact: { transcript: "Hallo" } })).toBe("Hallo");
  });
  it("din mesaje", () => {
    const call = {
      messages: [
        { role: "system", message: "instrucțiuni" },
        { role: "bot", message: "Guten Tag" },
        { role: "user", message: "Eine Pizza" },
      ],
    };
    expect(transcriptFromCall(call)).toBe("Robot: Guten Tag\nClient: Eine Pizza");
  });
  it("apel gol", () => {
    expect(transcriptFromCall({})).toBe("");
  });
});

describe("similaritate (ca difflib)", () => {
  // Valori de referință calculate cu Python: SequenceMatcher(None, a, b).ratio()
  it("valori identice cu difflib", () => {
    expect(similarity("abcd", "bcde")).toBeCloseTo(0.75, 10);
    expect(similarity("pizza margarita", "pizza margherita")).toBeCloseTo(0.9032258064516129, 10);
    expect(similarity("", "")).toBe(1);
  });
  it("closeMatches respectă pragul", () => {
    expect(closeMatches("salamy", ["salami", "tonno"], 1, 0.75)).toEqual(["salami"]);
    expect(closeMatches("sushi", ["salami", "tonno"], 1, 0.75)).toEqual([]);
  });
});
