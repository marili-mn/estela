import type { Destination } from "estela-off-chain";
import { describe, expect, it } from "vitest";

import { monthsInARow, monthsToGoal, savingsGoal } from "./plan";

const dest = (requirement: Partial<Destination["requirement"]>) =>
  ({ requirement: { type: "savings", amount: 5000, currency: "AUD", period: "total", ...requirement } }) as Destination;

describe("savingsGoal", () => {
  it("takes a total or yearly savings amount as it is", () => {
    expect(savingsGoal(dest({}))).toEqual({ amount: 5000, currency: "AUD", months: null });
    expect(savingsGoal(dest({ period: "year" }))?.amount).toBe(5000);
  });

  it("turns a monthly blocked account into a year of funds", () => {
    // Germany's Opportunity Card: 1,091 EUR a month.
    expect(savingsGoal(dest({ type: "blocked_account", amount: 1091, currency: "EUR", period: "month" }))).toEqual({
      amount: 13092,
      currency: "EUR",
      months: 12,
    });
  });

  it("counts only the months the source asks for when it caps them", () => {
    // UK Student: GBP 1,203 a month for up to 9 months (GBP 10,827), not a year.
    expect(savingsGoal(dest({ amount: 1203, currency: "GBP", period: "month", fundedMonths: 9 }))).toEqual({
      amount: 10827,
      currency: "GBP",
      months: 9,
    });
  });

  it("has no goal for income rules, per-day rules or rules without an amount", () => {
    expect(savingsGoal(dest({ type: "monthly_income", period: "month" }))).toBeNull();
    expect(savingsGoal(dest({ period: "day" }))).toBeNull();
    expect(savingsGoal(dest({ amount: null }))).toBeNull();
  });
});

describe("monthsToGoal", () => {
  it("rounds up to whole months", () => {
    expect(monthsToGoal(13092, 850)).toBe(16);
  });

  it("is zero when the goal is met and null when it cannot be reached", () => {
    expect(monthsToGoal(0, 100)).toBe(0);
    expect(monthsToGoal(100, 0)).toBeNull();
    expect(monthsToGoal(Number.NaN, 100)).toBeNull();
  });
});

describe("monthsInARow", () => {
  it("counts back from the current month and stops at the first empty one", () => {
    expect(monthsInARow([{ count: 2 }, { count: 0 }, { count: 2 }, { count: 1 }])).toBe(2);
    expect(monthsInARow([{ count: 0 }])).toBe(0);
  });
});
