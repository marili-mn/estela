import { formatUnits, TUSD_DECIMALS } from "estela-off-chain";

// Display helpers. Money is always bigint base units; it only becomes text here.

const group = (whole: string) => whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** "12,500.5" for 12_500_500_000n (tUSD has 6 decimals). */
export function fmtTusd(amount: bigint): string {
  const [whole = "0", fraction] = formatUnits(amount, TUSD_DECIMALS).split(".");
  return fraction ? `${group(whole)}.${fraction.slice(0, 2)}` : group(whole);
}

export function fmtAda(lovelace: bigint): string {
  const [whole = "0", fraction] = formatUnits(lovelace, 6).split(".");
  return fraction ? `${group(whole)}.${fraction.slice(0, 2)}` : group(whole);
}

/** "3 min", "2 h 10 min", "5 days". Input in ms. */
export function fmtDuration(ms: bigint | number): string {
  const total = Math.max(0, Math.round(Number(ms) / 1000));
  if (total < 60) return `${total} s`;
  const minutes = Math.round(total / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} min`;
  return `${Math.round(hours / 24)} days`;
}

/** Local time, e.g. "14:32", with the date when it is not today. */
export function fmtTime(ms: bigint | number): string {
  const date = new Date(Number(ms));
  const time = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return date.toDateString() === new Date().toDateString()
    ? time
    : `${date.toLocaleDateString([], { day: "numeric", month: "short" })} ${time}`;
}

export const shortKey = (value: string) => (value.length > 16 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value);

export const shortAddress = (value: string) => (value.length > 22 ? `${value.slice(0, 12)}…${value.slice(-8)}` : value);

/** A route id such as "au-work-holiday-462" becomes a readable label from its record. */
/** "Country · Visa" for a route; `countryName` is the country in the reader's language, when known. */
export function routeTitle(
  dest: { country: string; visa: { name: string } } | undefined,
  id: string,
  countryName?: string,
): string {
  return dest ? `${countryName ?? dest.country} · ${dest.visa.name}` : id;
}

const explorerHost = (network: string) => (network === "mainnet" ? "cardanoscan.io" : `${network}.cardanoscan.io`);

export function explorerTx(network: string, hash: string): string {
  return `https://${explorerHost(network)}/transaction/${hash}`;
}

export function explorerAddress(network: string, address: string): string {
  return `https://${explorerHost(network)}/address/${address}`;
}

export function explorerPolicy(network: string, policyId: string): string {
  return `https://${explorerHost(network)}/tokenPolicy/${policyId}`;
}
