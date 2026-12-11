import { describe, expect, it } from "vitest";

import { averageMonthly, monthlyIncome, type Payment } from "./income.js";

const pay = (iso: string, total: bigint): Payment => ({ txHash: iso, time: Date.parse(iso), direct: total, saved: 0n, total });

describe("monthlyIncome", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");

  it("groups payments by calendar month and keeps empty months", () => {
    const months = monthlyIncome([pay("2026-12-02T00:00:00Z", 100n), pay("2026-12-09T00:00:00Z", 50n), pay("2026-10-31T23:00:00Z", 30n)], now, 3);
    expect(months).toEqual([
      { month: "2026-10", total: 30n, count: 1 },
      { month: "2026-11", total: 0n, count: 0 },
      { month: "2026-12", total: 150n, count: 2 },
    ]);
  });

  it("ignores payments older than the window", () => {
    const months = monthlyIncome([pay("2026-08-15T00:00:00Z", 999n)], now, 3);
    expect(months.every((m) => m.total === 0n)).toBe(true);
  });

  it("crosses the year boundary", () => {
    const months = monthlyIncome([pay("2025-12-20T00:00:00Z", 10n)], Date.parse("2026-01-05T00:00:00Z"), 2);
    expect(months.map((m) => m.month)).toEqual(["2025-12", "2026-01"]);
    expect(months[0]!.total).toBe(10n);
  });
});

describe("averageMonthly", () => {
  it("divides by the number of months, empty ones included", () => {
    expect(averageMonthly([{ month: "a", total: 300n, count: 1 }, { month: "b", total: 0n, count: 0 }, { month: "c", total: 0n, count: 0 }])).toBe(100n);
  });

  it("is zero with no months", () => {
    expect(averageMonthly([])).toBe(0n);
  });
});
