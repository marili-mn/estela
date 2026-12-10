import { DomainError, deserializeAddress, parseUnits, TUSD_DECIMALS } from "estela-off-chain";

// Payment links carry their terms in the URL, so every value is untrusted input: it is
// validated here before anything is built, and the payer sees the terms before signing.

export type PayTerms = {
  to: string;
  holderKeyHash: string;
  routeId: string;
  total: bigint;
  fuelBps: number;
  lockMinutes: number;
};

const BECH32_TEST = /^addr_test1[a-z0-9]{50,120}$/;

export function parsePayParams(params: URLSearchParams, knownRoutes: readonly string[]): PayTerms {
  const to = params.get("to") ?? "";
  if (!BECH32_TEST.test(to)) throw new DomainError("This payment link has no valid test-network address.");
  let holderKeyHash: string | undefined;
  try {
    holderKeyHash = deserializeAddress(to).pubKeyHash;
  } catch {
    throw new DomainError("This payment link has an address that cannot be read.");
  }
  if (!holderKeyHash) throw new DomainError("The receiving address has no payment key.");

  const routeId = params.get("route") ?? "";
  if (!knownRoutes.includes(routeId)) throw new DomainError("This payment link points to a route that does not exist.");

  const total = parseUnits(params.get("amt") ?? "", TUSD_DECIMALS);
  if (total <= 0n) throw new DomainError("The payment amount must be above zero.");

  const fuel = Number(params.get("fuel") ?? "");
  if (!Number.isInteger(fuel) || fuel < 0 || fuel > 10_000) throw new DomainError("The Fuel share in this link is not valid.");

  const lockMinutes = Number(params.get("lock") ?? "");
  if (!Number.isInteger(lockMinutes) || lockMinutes < 1 || lockMinutes > 525_600) {
    throw new DomainError("The lock time in this link is not valid.");
  }
  return { to, holderKeyHash, routeId, total, fuelBps: fuel, lockMinutes };
}
