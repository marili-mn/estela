import { deserializeAddress } from "@meshsdk/core";

import { decodeDepositDatum } from "./codec.js";
import type { EstelaScripts } from "./estela.js";

// Income history read from the chain: every payment someone else made to a person, in tUSD,
// including the share that went straight into their vault (Fuel). Money a person moves between
// their own addresses, or mints from the test faucet, is not income and is left out.

/** The few provider calls this needs (Blockfrost-shaped, e.g. Mesh's BlockfrostProvider.get). */
export type ChainReader = { get(path: string): Promise<unknown> };

export type Payment = {
  txHash: string;
  /** Block time, POSIX ms. */
  time: number;
  /** tUSD paid to the person's wallet. */
  direct: bigint;
  /** tUSD placed in a vault deposit owned by the person (Fuel). */
  saved: bigint;
  total: bigint;
};

export type MonthTotal = { month: string; total: bigint; count: number };

type AddressTx = { tx_hash: string; block_time: number };
type TxUtxos = {
  inputs: { address: string; amount: { unit: string; quantity: string }[] }[];
  outputs: { address: string; amount: { unit: string; quantity: string }[]; inline_datum: string | null }[];
};

function keyHashOf(address: string): string | null {
  try {
    return deserializeAddress(address).pubKeyHash || null;
  } catch {
    return null;
  }
}

const unitOf = (amount: { unit: string; quantity: string }[], unit: string) =>
  amount.filter((a) => a.unit === unit).reduce((sum, a) => sum + BigInt(a.quantity), 0n);

/**
 * Payments received by `address`, newest first, from its last `limit` transactions. A payment is
 * a transaction with no input from the person's own key that sends them tUSD directly or into
 * a vault deposit they own.
 */
export async function incomeHistory(
  reader: ChainReader,
  scripts: EstelaScripts,
  address: string,
  limit = 40,
): Promise<Payment[]> {
  const me = keyHashOf(address);
  if (me === null) return [];
  let txs: AddressTx[] = [];
  try {
    txs = (await reader.get(`addresses/${address}/transactions?order=desc&count=${limit}`)) as AddressTx[];
  } catch {
    return []; // an address that never received anything
  }
  const payments: Payment[] = [];
  for (const tx of txs) {
    const utxos = (await reader.get(`txs/${tx.tx_hash}/utxos`)) as TxUtxos;
    if (utxos.inputs.some((i) => keyHashOf(i.address) === me)) continue;
    // More tUSD leaves the transaction than entered it: tUSD was minted here (the test faucet).
    // Fresh test money is not a payment, even when someone else mints it straight to the person.
    const tusdIn = utxos.inputs.reduce((sum, i) => sum + unitOf(i.amount, scripts.tusdUnit), 0n);
    const tusdOut = utxos.outputs.reduce((sum, o) => sum + unitOf(o.amount, scripts.tusdUnit), 0n);
    if (tusdOut > tusdIn) continue;
    let direct = 0n;
    let saved = 0n;
    for (const out of utxos.outputs) {
      const tusd = unitOf(out.amount, scripts.tusdUnit);
      if (tusd === 0n) continue;
      if (keyHashOf(out.address) === me) direct += tusd;
      else if (out.address === scripts.vault.address && out.inline_datum && unitOf(out.amount, scripts.depositUnit) === 1n) {
        try {
          if (decodeDepositDatum(out.inline_datum).owner === me) saved += tusd;
        } catch {
          // not a deposit datum: not ours
        }
      }
    }
    if (direct + saved > 0n) {
      payments.push({ txHash: tx.tx_hash, time: tx.block_time * 1000, direct, saved, total: direct + saved });
    }
  }
  return payments;
}

/** Totals for each of the last `months` calendar months (UTC), oldest first, ending at `now`. */
export function monthlyIncome(payments: readonly Payment[], now: number, months = 3): MonthTotal[] {
  const result: MonthTotal[] = [];
  const end = new Date(now);
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const inMonth = payments.filter((p) => {
      const t = new Date(p.time);
      return t.getUTCFullYear() === d.getUTCFullYear() && t.getUTCMonth() === d.getUTCMonth();
    });
    result.push({ month: key, total: inMonth.reduce((s, p) => s + p.total, 0n), count: inMonth.length });
  }
  return result;
}

/** Average per month over the given months, in base units (rounded down). */
export function averageMonthly(months: readonly MonthTotal[]): bigint {
  if (months.length === 0) return 0n;
  return months.reduce((s, m) => s + m.total, 0n) / BigInt(months.length);
}
