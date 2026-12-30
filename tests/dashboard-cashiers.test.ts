import { describe, expect, it } from "vitest";
import { aggregateOrdersAndLines, toDashboardPayload } from "@/lib/dashboard-aggregate";
import { normalizePaymentMethod } from "@/lib/pos-mapping";
import { posPeriodRange } from "@/lib/pos-time";

describe("POS payment method normalisation", () => {
  it("maps canonical methods and POS aliases", () => {
    expect(normalizePaymentMethod("cash")).toBe("cash");
    expect(normalizePaymentMethod(" CASH ")).toBe("cash");
    expect(normalizePaymentMethod("transfer")).toBe("transfer");
    expect(normalizePaymentMethod("Bank Transfer")).toBe("transfer");
    expect(normalizePaymentMethod("bank-transfer")).toBe("transfer");
    expect(normalizePaymentMethod("card")).toBe("card");
    expect(normalizePaymentMethod("POS")).toBe("card");
  });

  it("keeps unrecognised methods in other instead of dropping revenue", () => {
    expect(normalizePaymentMethod("mobile money")).toBe("other");
    expect(normalizePaymentMethod(null)).toBe("other");
  });
});

describe("cashier revenue by payment method", () => {
  const orders = [
    { total_kobo: 10_000, payment_method: "cash", user_id: "u1", cashier: { name: "Ada" } },
    { total_kobo: 5_000, payment_method: "Bank Transfer", user_id: "u1", cashier: { name: "Ada" } },
    { total_kobo: 2_500, payment_method: "card", user_id: "u1", cashier: { name: "Ada" } },
    { total_kobo: 3_000, payment_method: "CASH", user_id: "u2", cashier: { name: "Bola" } },
    { total_kobo: 4_000, payment_method: "pos", user_id: "u2", cashier: { name: "Bola" } },
    { total_kobo: 1_000, payment_method: "mobile money", user_id: "u2", cashier: { name: "Bola" } },
  ];

  it("splits each cashier's revenue into cash, transfer, card and other", () => {
    const raw = aggregateOrdersAndLines(orders, [], "2026-12-30 12:00:00");
    expect(raw.version).toBe(2);
    expect(raw.total_kobo).toBe(25_500);
    expect(raw.paid_orders).toBe(6);
    expect(raw.payments).toEqual(
      expect.arrayContaining([
        { method: "cash", total_kobo: 13_000 },
        { method: "transfer", total_kobo: 5_000 },
        { method: "card", total_kobo: 6_500 },
        { method: "other", total_kobo: 1_000 },
      ]),
    );
    expect(raw.cashiers).toEqual([
      {
        name: "Ada",
        total_kobo: 17_500,
        cash_kobo: 10_000,
        transfer_kobo: 5_000,
        card_kobo: 2_500,
        other_kobo: 0,
      },
      {
        name: "Bola",
        total_kobo: 8_000,
        cash_kobo: 3_000,
        transfer_kobo: 0,
        card_kobo: 4_000,
        other_kobo: 1_000,
      },
    ]);
    for (const cashier of raw.cashiers ?? []) {
      expect(
        Number(cashier.cash_kobo) +
          Number(cashier.transfer_kobo) +
          Number(cashier.card_kobo) +
          Number(cashier.other_kobo),
      ).toBe(Number(cashier.total_kobo));
    }
  });

  it("converts every cashier method total to naira in the API payload", () => {
    const raw = aggregateOrdersAndLines(orders, [], null);
    const payload = toDashboardPayload(raw, "owner", posPeriodRange("today"));
    expect(payload.sales.total).toBe(255);
    expect(payload.cashiers).toEqual([
      { name: "Ada", total: 175, cash: 100, transfer: 50, card: 25, other: 0 },
      { name: "Bola", total: 80, cash: 30, transfer: 0, card: 40, other: 10 },
    ]);
  });
});
