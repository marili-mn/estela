import type { Deposit, Route } from "./types.js";

// Pass eligibility. This mirrors, line for line, what the `pass` validator checks
// on-chain (on-chain/validators/pass.ak), so the UI can tell users what will happen
// before they sign. The chain remains the source of truth.

export type PassEligibility = {
  eligible: boolean;
  /** Seasoned amount that would be counted, in base units. */
  amount: bigint;
  /** Earliest lock start among the counted deposits. */
  oldestStart: bigint | null;
  counted: Deposit[];
  /** How much more seasoned money is needed, 0 when eligible. */
  missing: bigint;
};

/**
 * Most deposits one Pass transaction references. Each counted deposit is a reference input the
 * validator decodes, so a person paid in many small Fuel shares could otherwise build a
 * transaction over the size or execution limits and never get a Pass. The largest deposits are
 * taken first, so the Pass still shows the most that fits.
 */
export const MAX_PASS_DEPOSITS = 30;

/**
 * Deposits that count for a Pass issued by `owner` for `route` in a transaction whose
 * validity range is [lower, upper] (POSIX ms). A deposit counts only if it has been
 * locked long enough and is still locked while the Pass is being issued.
 */
export function countedDeposits(
  deposits: readonly Deposit[],
  route: Route,
  owner: string,
  lower: bigint,
  upper: bigint,
): Deposit[] {
  return deposits.filter(
    (d) =>
      d.owner === owner &&
      d.routeId === route.id &&
      lower - d.lockStart >= route.seasoningMs &&
      d.lockEnd >= upper,
  );
}

export function passEligibility(
  deposits: readonly Deposit[],
  route: Route,
  owner: string,
  lower: bigint,
  upper: bigint,
): PassEligibility {
  const counted = countedDeposits(deposits, route, owner, lower, upper)
    .sort((a, b) => (a.amount > b.amount ? -1 : a.amount < b.amount ? 1 : 0))
    .slice(0, MAX_PASS_DEPOSITS);
  const amount = counted.reduce((sum, d) => sum + d.amount, 0n);
  const oldestStart = counted.reduce<bigint | null>(
    (oldest, d) => (oldest === null || d.lockStart < oldest ? d.lockStart : oldest),
    null,
  );
  return {
    eligible: amount >= route.minAmount,
    amount,
    oldestStart,
    counted,
    missing: amount >= route.minAmount ? 0n : route.minAmount - amount,
  };
}

/**
 * The earliest time (POSIX ms) a Pass can be issued with the deposits that exist now, or
 * null if they can never be enough. `now` is returned when it can already be issued.
 *
 * A Pass issued at `t` needs the deposits to have aged by `t` and to still be locked until
 * `t + ttlMs` (the end of the transaction's validity window). A deposit can age into the
 * count and another can unlock out of it, so the amount is not monotone in time: the
 * answer is the first instant where the whole rule holds. The rule only changes when a
 * deposit finishes aging, so those instants (and `now`) are the only candidates.
 */
export function eligibleAt(
  deposits: readonly Deposit[],
  route: Route,
  owner: string,
  now: bigint,
  ttlMs: bigint = 0n,
): bigint | null {
  const mine = deposits.filter((d) => d.owner === owner && d.routeId === route.id);
  const candidates = [now, ...mine.map((d) => d.lockStart + route.seasoningMs)]
    .filter((t) => t >= now)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  for (const t of candidates) {
    if (passEligibility(mine, route, owner, t, t + ttlMs).eligible) return t;
  }
  return null;
}