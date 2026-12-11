import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { BPS_DENOMINATOR, DomainError, formatUnits, parseUnits, splitFuel } from "./money.js";
import { countedDeposits, eligibleAt, MAX_PASS_DEPOSITS, passEligibility } from "./pass.js";
import { readiness } from "./readiness.js";
import type { Deposit, Route } from "./types.js";

const route: Route = {
  id: "au-working-holiday",
  minAmount: 1000n,
  seasoningMs: 100n,
  assetPolicy: "e5".repeat(28),
  assetName: "74555344",
};
const owner = "a1".repeat(28);
const stranger = "b2".repeat(28);

const deposit = (over: Partial<Deposit> = {}): Deposit => ({
  owner,
  routeId: route.id,
  lockStart: 1000n,
  lockEnd: 5000n,
  amount: 1500n,
  ref: { txHash: "00".repeat(32), outputIndex: 0 },
  ...over,
});

describe("Fuel split", () => {
  it("never loses or invents money", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 1n, max: 10n ** 18n }),
        fc.integer({ min: 0, max: 10_000 }),
        (amount, bps) => {
          const { toVault, toHolder } = splitFuel(amount, bps);
          expect(toVault + toHolder).toBe(amount);
          expect(toVault >= 0n && toHolder >= 0n).toBe(true);
          expect(toVault <= (amount * BigInt(bps)) / BPS_DENOMINATOR).toBe(true);
        },
      ),
    );
  });

  it("splits a round amount exactly", () => {
    expect(splitFuel(1_000_000n, 2_000)).toEqual({ toVault: 200_000n, toHolder: 800_000n });
  });

  it("rejects bad inputs", () => {
    expect(() => splitFuel(0n, 100)).toThrow(DomainError);
    expect(() => splitFuel(100n, -1)).toThrow(DomainError);
    expect(() => splitFuel(100n, 10_001)).toThrow(DomainError);
    expect(() => splitFuel(100n, 12.5)).toThrow(DomainError);
  });
});

describe("amount formatting", () => {
  it("round-trips decimal strings", () => {
    fc.assert(
      fc.property(fc.bigInt({ min: 0n, max: 10n ** 15n }), (amount) => {
        expect(parseUnits(formatUnits(amount, 6), 6)).toBe(amount);
      }),
    );
  });

  it("formats and parses examples", () => {
    expect(formatUnits(1_500_000n, 6)).toBe("1.5");
    expect(formatUnits(5n, 6)).toBe("0.000005");
    expect(parseUnits("12.5", 6)).toBe(12_500_000n);
  });

  it("rejects text that is not an amount", () => {
    expect(() => parseUnits("-1", 6)).toThrow(DomainError);
    expect(() => parseUnits("1.1234567", 6)).toThrow(DomainError);
    expect(() => parseUnits("abc", 6)).toThrow(DomainError);
    expect(() => parseUnits("1".repeat(41), 6)).toThrow(DomainError);
  });
});

describe("Pass eligibility (mirrors the on-chain policy)", () => {
  it("references at most MAX_PASS_DEPOSITS deposits, the largest first", () => {
    // Many small Fuel shares plus one large deposit: the transaction must stay within limits.
    const small = Array.from({ length: MAX_PASS_DEPOSITS + 20 }, (_, i) =>
      deposit({ amount: 10n, ref: { txHash: i.toString(16).padStart(64, "0"), outputIndex: 0 } }),
    );
    const big = deposit({ amount: 900n, ref: { txHash: "ff".repeat(32), outputIndex: 0 } });
    const result = passEligibility([...small, big], route, owner, 1200n, 1300n);
    expect(result.counted).toHaveLength(MAX_PASS_DEPOSITS);
    expect(result.counted[0]).toBe(big);
    expect(result.amount).toBe(900n + 10n * BigInt(MAX_PASS_DEPOSITS - 1));
  });

  it("counts a seasoned, still-locked deposit", () => {
    const result = passEligibility([deposit()], route, owner, 1200n, 1300n);
    expect(result).toMatchObject({ eligible: true, amount: 1500n, oldestStart: 1000n, missing: 0n });
  });

  it("does not count a deposit that has not aged enough", () => {
    const result = passEligibility([deposit()], route, owner, 1050n, 1060n);
    expect(result).toMatchObject({ eligible: false, amount: 0n, missing: 1000n });
  });

  it("does not count a deposit that unlocks before the Pass is issued", () => {
    const result = passEligibility([deposit({ lockEnd: 1250n })], route, owner, 1200n, 1300n);
    expect(result.eligible).toBe(false);
  });

  it("ignores other people's deposits and other routes", () => {
    const result = passEligibility(
      [deposit({ owner: stranger }), deposit({ routeId: "gb-student" })],
      route,
      owner,
      1200n,
      1300n,
    );
    expect(result.counted).toHaveLength(0);
  });

  it("fresh money never inherits an older holding period", () => {
    const seasoned = deposit({ amount: 600n });
    const fresh = deposit({ amount: 600n, lockStart: 1250n });
    const result = passEligibility([seasoned, fresh], route, owner, 1200n, 1300n);
    expect(result.amount).toBe(600n);
    expect(result.eligible).toBe(false);
    expect(result.missing).toBe(400n);
  });

  it("sums several seasoned deposits and reports the oldest start", () => {
    const a = deposit({ amount: 600n, lockStart: 1000n });
    const b = deposit({ amount: 600n, lockStart: 1050n });
    const result = passEligibility([b, a], route, owner, 1200n, 1300n);
    expect(result).toMatchObject({ eligible: true, amount: 1200n, oldestStart: 1000n });
  });

  it("only gets more eligible as time passes", () => {
    const deposits = fc.array(
      fc.record({
        lockStart: fc.bigInt({ min: 0n, max: 5_000n }),
        lockEnd: fc.bigInt({ min: 6_000n, max: 20_000n }),
        amount: fc.bigInt({ min: 1n, max: 2_000n }),
      }),
      { maxLength: 6 },
    );
    fc.assert(
      fc.property(
        deposits,
        fc.bigInt({ min: 0n, max: 5_000n }),
        fc.bigInt({ min: 0n, max: 5_000n }),
        (list, lower, extra) => {
          const all = list.map((d) => deposit(d));
          const upper = 6_000n;
          const before = passEligibility(all, route, owner, lower, upper).amount;
          const after = passEligibility(all, route, owner, lower + extra, upper).amount;
          expect(after >= before).toBe(true);
        },
      ),
    );
  });

  it("countedDeposits is a subset of the deposits", () => {
    const all = [deposit(), deposit({ owner: stranger })];
    expect(countedDeposits(all, route, owner, 1200n, 1300n)).toHaveLength(1);
  });
});

describe("eligibleAt", () => {
  it("is now when a Pass can already be issued", () => {
    expect(eligibleAt([deposit()], route, owner, 1200n)).toBe(1200n);
  });

  it("is when the last needed deposit has aged enough", () => {
    expect(eligibleAt([deposit({ lockStart: 2000n })], route, owner, 1200n)).toBe(2100n);
  });

  it("does not count a deposit that unlocks before another one has aged (found by fast-check)", () => {
    const a = deposit({ lockStart: 2902n, lockEnd: 3003n, amount: 580n });
    const b = deposit({ lockStart: 0n, lockEnd: 3001n, amount: 420n });
    expect(eligibleAt([a, b], route, owner, 0n)).toBeNull();
  });

  it("needs the deposits to stay locked for the whole transaction window", () => {
    expect(eligibleAt([deposit({ lockEnd: 1250n })], route, owner, 1200n, 100n)).toBeNull();
    expect(eligibleAt([deposit({ lockEnd: 1250n })], route, owner, 1200n, 50n)).toBe(1200n);
  });

  it("is null when the money is not enough or unlocks first", () => {
    expect(eligibleAt([deposit({ amount: 10n })], route, owner, 1200n)).toBeNull();
    expect(eligibleAt([deposit({ lockEnd: 1050n })], route, owner, 1000n)).toBeNull();
  });

  it("returns an instant where the whole rule holds, even with a transaction window", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            lockStart: fc.bigInt({ min: 0n, max: 3_000n }),
            lockEnd: fc.bigInt({ min: 3_001n, max: 20_000n }),
            amount: fc.bigInt({ min: 1n, max: 1_200n }),
          }),
          { maxLength: 5 },
        ),
        (list) => {
          const all = list.map((d) => deposit(d));
          for (const ttl of [0n, 50n]) {
            const at = eligibleAt(all, route, owner, 0n, ttl);
            if (at !== null) {
              expect(passEligibility(all, route, owner, at, at + ttl).eligible).toBe(true);
            }
          }
        },
      ),
    );
  });
});

describe("readiness", () => {
  it("starts empty", () => {
    const r = readiness([], route, owner, 1200n);
    expect(r.stage).toBe("empty");
    expect(r.progressBps).toBe(0);
    expect(r.waypoints[0]).toEqual({ kind: "save", missing: 1000n });
  });

  it("is saving while there is not enough money", () => {
    const r = readiness([deposit({ amount: 500n, lockStart: 1100n })], route, owner, 1150n);
    expect(r.stage).toBe("saving");
    expect(r.saved).toBe(500n);
  });

  it("is seasoning when the money is there but not old enough", () => {
    const r = readiness([deposit({ lockStart: 1100n })], route, owner, 1150n);
    expect(r.stage).toBe("seasoning");
    expect(r.clearedAt).toBe(1200n);
    expect(r.progressBps).toBe(5_000);
    expect(r.waypoints).toContainEqual({ kind: "season", at: 1200n });
  });

  it("is cleared when a Pass can be issued", () => {
    const r = readiness([deposit()], route, owner, 1200n);
    expect(r.stage).toBe("cleared");
    expect(r.progressBps).toBe(10_000);
  });

  it("never exceeds 100%", () => {
    const r = readiness([deposit({ amount: 10n ** 12n })], route, owner, 1200n);
    expect(r.progressBps).toBeLessThanOrEqual(10_000);
  });
});
