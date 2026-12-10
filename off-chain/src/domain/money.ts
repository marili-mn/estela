// Amounts are always bigint base units. Never floating point.

export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DomainError";
  }
}

export const BPS_DENOMINATOR = 10_000n;

/**
 * Split an incoming payment between a vault deposit (Fuel) and the holder's wallet.
 * `fuelBps` is in basis points (100 = 1%). The vault share rounds down, so the holder
 * never receives less than their share and the two parts always add up to `amount`.
 */
export function splitFuel(
  amount: bigint,
  fuelBps: number,
): { toVault: bigint; toHolder: bigint } {
  if (amount <= 0n) throw new DomainError("The amount must be positive");
  if (!Number.isInteger(fuelBps) || fuelBps < 0 || BigInt(fuelBps) > BPS_DENOMINATOR) {
    throw new DomainError("Fuel must be a whole number of basis points between 0 and 10000");
  }
  const toVault = (amount * BigInt(fuelBps)) / BPS_DENOMINATOR;
  return { toVault, toHolder: amount - toVault };
}

/** Parse a decimal string ("12.5") into base units. Rejects more decimals than allowed. */
export function parseUnits(text: string, decimals: number): bigint {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text.trim());
  if (!match) throw new DomainError(`"${text}" is not a valid amount`);
  const whole = match[1] ?? "0";
  const fraction = match[2] ?? "";
  if (fraction.length > decimals) {
    throw new DomainError(`At most ${decimals} decimals are allowed`);
  }
  return BigInt(whole + fraction.padEnd(decimals, "0"));
}

/** Format base units as a decimal string with trailing zeros trimmed. */
export function formatUnits(amount: bigint, decimals: number): string {
  const negative = amount < 0n;
  const digits = (negative ? -amount : amount).toString().padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = digits.slice(digits.length - decimals).replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}
