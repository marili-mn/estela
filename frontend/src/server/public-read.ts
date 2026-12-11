import { headers } from "next/headers";

import { RateLimiter } from "./allowlist";

// Guards for the public pages (/verify, /income). They need no sign-in, and one visit costs
// several provider calls (an income page reads up to 40 transactions), so without a limit a
// script could drain the provider quota and take the app down for everyone. Each visitor gets a
// small budget, and identical reads are served from a short cache.

/**
 * Who is asking. The left of X-Forwarded-For is whatever the client sent, so it can be forged;
 * each trusted proxy in front of the app appends the address it saw. TRUSTED_PROXY_HOPS says how
 * many there are (1 behind a CDN, 0 when the app is reached directly), and the entry that many
 * places from the right is the real client.
 */
export function clientKey(headerList: Headers): string {
  const hops = Number(process.env.TRUSTED_PROXY_HOPS ?? "1");
  if (!Number.isInteger(hops) || hops <= 0) return "direct";
  const chain = (headerList.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return chain[chain.length - hops] ?? "direct";
}

const pageLimiter = new RateLimiter(30, 60_000);

/** Short-lived memo of finished reads, so a reloaded or shared link costs nothing upstream. */
export class TtlCache<T> {
  private readonly entries = new Map<string, { value: T; expires: number }>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries = 500,
  ) {}

  get(key: string, now = Date.now()): T | undefined {
    const entry = this.entries.get(key);
    if (entry === undefined) return undefined;
    if (entry.expires <= now) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: T, now = Date.now()): void {
    if (this.entries.size >= this.maxEntries) {
      for (const [k, v] of this.entries) if (v.expires <= now) this.entries.delete(k);
      // Still full: drop the oldest entry (Map keeps insertion order).
      if (this.entries.size >= this.maxEntries) this.entries.delete(this.entries.keys().next().value!);
    }
    this.entries.set(key, { value, expires: now + this.ttlMs });
  }
}

/**
 * Serve `key` from `cache`, or spend one unit of the visitor's budget to read it. Returns null
 * when the visitor is over budget. Only results that `keep` approves are cached (never a
 * provider outage).
 */
export async function guardedRead<T>(cache: TtlCache<T>, key: string, read: () => Promise<T>, keep: (value: T) => boolean): Promise<T | null> {
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  if (!pageLimiter.allow(clientKey(await headers()))) return null;
  const value = await read();
  if (keep(value)) cache.set(key, value);
  return value;
}
