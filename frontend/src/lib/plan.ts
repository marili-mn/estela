import type { Destination } from "estela-off-chain";

// "When do you get there?": the savings a visa asks for, as one goal in its own currency, and
// how many months of saving it takes. Income rules are not a savings goal (they have their own
// card), and a per-day rule depends on the length of the stay, so neither gets a projection.

export type SavingsGoal = { amount: number; currency: string; months: number | null };

/** The amount to have saved, or null when the rule is not a savings amount. */
export function savingsGoal(dest: Destination): SavingsGoal | null {
  const r = dest.requirement;
  if (r.amount === null || r.currency === null) return null;
  if (r.type !== "savings" && r.type !== "blocked_account") return null;
  // A monthly amount means a year of funds (e.g. a blocked account paying out each month),
  // unless the source caps it (the UK asks for at most 9 months).
  if (r.period === "month") {
    const months = r.fundedMonths ?? 12;
    return { amount: r.amount * months, currency: r.currency, months };
  }
  if (r.period === "total" || r.period === "year") return { amount: r.amount, currency: r.currency, months: null };
  return null;
}

/** Whole months needed to save `remaining` at `perMonth`, or null when it can never be reached. */
export function monthsToGoal(remaining: number, perMonth: number): number | null {
  if (!Number.isFinite(remaining) || !Number.isFinite(perMonth)) return null;
  if (remaining <= 0) return 0;
  if (perMonth <= 0) return null;
  return Math.ceil(remaining / perMonth);
}

/** Months in a row, counting back from the current one, that had at least one payment. */
export function monthsInARow(months: readonly { count: number }[]): number {
  let streak = 0;
  for (let i = months.length - 1; i >= 0 && months[i]!.count > 0; i--) streak++;
  return streak;
}
