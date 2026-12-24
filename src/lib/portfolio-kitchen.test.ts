import { describe, it, expect, vi } from "vitest";
import {
  projectPortfolioOrders,
  parsePublicContacts,
  toPublicKitchenJob,
  handlePortfolioKitchen,
} from "./portfolio-kitchen";
import { kitchenLines, kitchenReasons, kitchenTotal } from "./kitchen";
import type { RealMenu } from "./robot/real-menu";

const menu: RealMenu = {
  items: [
    { nr: "12", name: "Pizza Salami", kategorie: "Pizza", preise: { Normal: 8, Groß: 11 } },
    { nr: "601", name: "Flasche (1 l): Cola, Fanta", kategorie: "Getränke", preise: { Preis: 3 } },
  ],
  rules: {},
};
const row = {
  created_at: "2026-11-19T13:40:48.555Z",
  status: "neu",
  address: "Private Address 77, 86856 Hiltenfingen",
  customer_phone: "0123-SECRET",
  customer_name: "CONTACT SECRET",
  notes: "PRIVATE TRANSCRIPT",
  data: {
    call_id: "SECRET-CALL",
    customer_name: "CONTACT SECRET",
    total: 14,
    needs_check: false,
    items: [
      {
        nr: "12",
        name: "RAW PRIVATE NAME",
        qty: "1",
        size: "Groß",
        price: 11,
        extras: ["Käserand"],
        note: "ohne Zwiebeln, gut durch",
      },
      { nr: "601", name: "unsafe", qty: "1", size: "", price: 3, note: "Cola" },
    ],
  },
};
describe("portfolio projection", () => {
  it("uses the actual receipt quantities, canonical menu items and total", () => {
    const [order] = projectPortfolioOrders([row], menu);
    expect(order.createdAt).toBe("2026-11-19T13:40:00.000Z");
    expect(order.city).toBe("Hiltenfingen");
    expect(order.items[0]).toMatchObject({
      qty: "1",
      nr: "12",
      name: "Pizza Salami",
      size: "Groß",
      price: 11,
      extras: ["Käserand"],
      note: "ohne Zwiebeln, gut durch",
    });
    expect(order.total).toBe(14);
    expect(kitchenTotal(toPublicKitchenJob(order))).toBe(14);
    expect(kitchenLines(toPublicKitchenJob(order))[0].without).toEqual(["ohne Zwiebeln"]);
  });
  it("never passes through private names, phone, street, call ID or transcript", () => {
    const response = JSON.stringify(projectPortfolioOrders([row], menu));
    for (const secret of [
      "Private Address",
      "77,",
      "0123-SECRET",
      "CONTACT SECRET",
      "PRIVATE TRANSCRIPT",
      "SECRET-CALL",
      "RAW PRIVATE NAME",
    ])
      expect(response).not.toContain(secret);
    const job = toPublicKitchenJob(projectPortfolioOrders([row], menu)[0]);
    expect(job.customer_name).toBeNull();
    expect(job.customer_phone).toBeNull();
    expect(job.notes).toBeNull();
  });
  it("redacts unrecognized menu, quantities, size, note, extra and issue text", () => {
    const [order] = projectPortfolioOrders(
      [
        {
          ...row,
          address: "PERSONAL STREET, SECRET CITY",
          data: {
            needs_check: true,
            address_check: { note: "PRIVATE ADDRESS CHECK" },
            items: [
              {
                nr: "123-SECRET",
                qty: "SECRET PHONE",
                name: "SECRET NAME",
                size: "SECRET STREET",
                note: "ohne Zwiebeln, SECRET NOTE",
                extras: ["extra Salami", "SECRET EXTRA"],
                issue: "SECRET ISSUE",
                price: null,
              },
            ],
          },
        },
      ],
      menu,
    );
    expect(order.items[0]).toMatchObject({
      nr: "",
      name: "Produkt nicht eindeutig",
      qty: "",
      size: "",
      price: null,
      extras: ["extra Salami", "Weitere Zutat"],
      note: "ohne Zwiebeln, Weitere Anmerkung (anonymisiert)",
    });
    expect(JSON.stringify(order)).not.toMatch(/SECRET|PRIVATE|PERSONAL/);
    expect(order.city).toBeNull();
    expect(kitchenReasons(toPublicKitchenJob(order))).toContain("Adresse prüfen");
  });
  it("keeps pickup and callback flags but no address for pickup", () => {
    const [order] = projectPortfolioOrders(
      [{ ...row, data: { pickup: true, callback: true, items: [] } }],
      menu,
    );
    expect(order).toMatchObject({
      pickup: true,
      city: null,
      callback: true,
      items: [],
      total: null,
    });
    expect(toPublicKitchenJob(order).address).toBeNull();
  });
  it("has a bounded output size and rejects invalid timestamps/status", () => {
    expect(projectPortfolioOrders(Array(20).fill(row), menu)).toHaveLength(12);
    expect(
      projectPortfolioOrders(
        [
          { ...row, status: "private" },
          { ...row, created_at: "invalid" },
        ],
        menu,
      ),
    ).toEqual([]);
  });
  it("never includes arbitrary unknown city strings or raw contact details", () => {
    const [order] = projectPortfolioOrders(
      [{ ...row, address: "Hiltenfingen, address of private person" }],
      menu,
    );
    expect(order.city).toBeNull();
  });
  it("keeps delivery city only for a known supported locality", () => {
    expect(
      projectPortfolioOrders([{ ...row, address: "Musterstraße 4, 86830 Schwabmünchen" }], menu)[0]
        .city,
    ).toBe("Schwabmünchen");
  });
});

describe("approved public contacts", () => {
  const approvedPhone = "+49000000001";
  const approvedAddress = "Musterstraße 1, 86856 Hiltenfingen";
  const approvedRow = { ...row, customer_phone: "+49 000 000 001", address: approvedAddress };
  const contacts = parsePublicContacts(
    JSON.stringify({
      phones: [approvedPhone],
      addresses: [approvedAddress],
    }),
  );

  it("only exposes explicitly approved phone and address and preserves privacy of other fields", () => {
    const [order] = projectPortfolioOrders([approvedRow], menu, contacts);
    expect(order.publicPhone).toBe(approvedPhone);
    expect(order.publicAddress).toBe(approvedAddress);
    const job = toPublicKitchenJob(order);
    expect(job.customer_phone).toBe(approvedPhone);
    expect(job.address).toBe(approvedAddress);
    expect(job.data).toMatchObject({
      portfolio_public_phone: true,
      portfolio_public_address: true,
    });
    expect(JSON.stringify(order)).not.toMatch(/SECRET|PRIVATE/);
  });

  it("keeps an approved address private for an unapproved caller", () => {
    const [order] = projectPortfolioOrders(
      [{ ...approvedRow, customer_phone: "+49000000002" }],
      menu,
      contacts,
    );
    expect(order.publicPhone).toBeUndefined();
    expect(order.publicAddress).toBeUndefined();
    expect(toPublicKitchenJob(order).address).toBe("Hiltenfingen");
  });

  it("does not release new or only partially matching addresses for an approved caller", () => {
    for (const address of ["Musterstraße 12, 86856 Hiltenfingen", approvedAddress + " Wohnung 3"]) {
      const [order] = projectPortfolioOrders([{ ...approvedRow, address }], menu, contacts);
      expect(order.publicPhone).toBe(approvedPhone);
      expect(order.publicAddress).toBeUndefined();
    }
  });

  it("only matches normalized complete values and never exposes a delivery address on pickup", () => {
    const [delivery, pickup] = projectPortfolioOrders(
      [
        {
          ...approvedRow,
          customer_phone: "0049 000 000 001",
          address: approvedAddress.replace("Hiltenfingen", "HILTENFINGEN"),
        },
        { ...approvedRow, data: { ...row.data, pickup: true } },
      ],
      menu,
      contacts,
    );
    expect(delivery.publicAddress).toBe(approvedAddress);
    expect(pickup.publicPhone).toBe(approvedPhone);
    expect(pickup.publicAddress).toBeUndefined();
    expect(toPublicKitchenJob(pickup).address).toBeNull();
  });

  it("fails closed when the secret is missing, malformed or contains an unsafe telephone URI", () => {
    for (const raw of [
      undefined,
      "{",
      JSON.stringify({ phones: [approvedPhone], addresses: null }),
      JSON.stringify({ phones: [approvedPhone + ";ext=1"], addresses: [approvedAddress] }),
    ]) {
      const [order] = projectPortfolioOrders([approvedRow], menu, parsePublicContacts(raw));
      expect(order.publicPhone).toBeUndefined();
      expect(order.publicAddress).toBeUndefined();
    }
  });
});

describe("public endpoint", () => {
  it("is disabled by default before limit or database access", async () => {
    const allow = vi.fn(async () => true);
    const read = vi.fn(async () => []);
    const response = await handlePortfolioKitchen({ enabled: false, allow, read });
    expect(response.status).toBe(404);
    expect(allow).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });
  it("rate limits before reading the database", async () => {
    const read = vi.fn(async () => []);
    const response = await handlePortfolioKitchen({
      enabled: true,
      allow: async () => false,
      read,
    });
    expect(response.status).toBe(429);
    expect(read).not.toHaveBeenCalled();
  });
  it("fails closed if the rate limit service fails", async () => {
    const read = vi.fn(async () => []);
    const response = await handlePortfolioKitchen({
      enabled: true,
      allow: async () => {
        throw Error("secret");
      },
      read,
    });
    expect(response.status).toBe(503);
    expect(read).not.toHaveBeenCalled();
    expect(await response.text()).not.toContain("secret");
  });
  it("returns only sanitized orders and no-store", async () => {
    const orders = projectPortfolioOrders([row], menu);
    const response = await handlePortfolioKitchen({
      enabled: true,
      allow: async () => true,
      read: async () => orders,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ orders });
  });
  it("does not expose server or database error details", async () => {
    const response = await handlePortfolioKitchen({
      enabled: true,
      allow: async () => true,
      read: async () => {
        throw new Error("SUPABASE_KEY_SECRET");
      },
    });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "unavailable" });
  });
});
