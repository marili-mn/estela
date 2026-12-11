import { MeshWallet } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import type { EstelaScripts } from "./estela.js";
import { averageMonthly, type ChainReader, incomeHistory, monthlyIncome, type Payment } from "./income.js";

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

describe("incomeHistory", () => {
  const TUSD = "aa".repeat(28) + "74555344";
  const scripts = { tusdUnit: TUSD, depositUnit: "bb".repeat(28) + "6465706f736974", vault: { address: "addr_test1vault" } } as unknown as EstelaScripts;
  const amount = (q: bigint) => [{ unit: "lovelace", quantity: "2000000" }, ...(q > 0n ? [{ unit: TUSD, quantity: q.toString() }] : [])];

  async function address() {
    const w = new MeshWallet({ networkId: 0, key: { type: "mnemonic", words: MeshWallet.brew() as string[] } });
    await w.init();
    return w.getChangeAddress();
  }

  /** A fake provider holding the given transactions of `me`, newest first. */
  function reader(me: string, txs: { hash: string; inputs: [string, bigint][]; outputs: [string, bigint][] }[]): ChainReader {
    return {
      async get(path: string) {
        if (path.startsWith(`addresses/${me}/transactions`)) return txs.map((t, i) => ({ tx_hash: t.hash, block_time: 1_765_000_000 - i }));
        const tx = txs.find((t) => path === `txs/${t.hash}/utxos`);
        if (tx === undefined) throw new Error(`unexpected ${path}`);
        return {
          inputs: tx.inputs.map(([a, q]) => ({ address: a, amount: amount(q) })),
          outputs: tx.outputs.map(([a, q]) => ({ address: a, amount: amount(q), inline_datum: null })),
        };
      },
    };
  }

  it("counts a payment from another address and leaves out the person's own transfers", async () => {
    const [me, client] = await Promise.all([address(), address()]);
    const payments = await incomeHistory(
      reader(me, [
        { hash: "paid", inputs: [[client, 900n]], outputs: [[me, 500n], [client, 400n]] },
        { hash: "self", inputs: [[me, 100n]], outputs: [[me, 100n]] },
      ]),
      scripts,
      me,
    );
    expect(payments.map((p) => [p.txHash, p.total])).toEqual([["paid", 500n]]);
  });

  it("does not count test money minted straight to the person", async () => {
    const [me, minter] = await Promise.all([address(), address()]);
    // No tUSD comes in, 10,000 goes out: it was minted by the faucet in this transaction.
    const payments = await incomeHistory(reader(me, [{ hash: "faucet", inputs: [[minter, 0n]], outputs: [[me, 10_000n]] }]), scripts, me);
    expect(payments).toEqual([]);
  });
});
