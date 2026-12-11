// What the provider proxy lets through. The browser never holds the provider key: it talks
// to /api/chain/*, and only these read endpoints (plus transaction submit) reach the provider.
// Anything else is refused, so the proxy cannot be used as an open relay.

const HEX = "[0-9a-f]";
const ADDR = "(addr|addr_test)1[a-z0-9]{20,200}";

const GET_PATTERNS: RegExp[] = [
  /^blocks\/latest$/,
  /^genesis$/,
  /^epochs\/latest\/parameters$/,
  new RegExp(`^addresses/${ADDR}/utxos(/${HEX}{56,120})?$`),
  new RegExp(`^addresses/${ADDR}/transactions$`),
  new RegExp(`^txs/${HEX}{64}(/utxos)?$`),
  new RegExp(`^assets/${HEX}{56,120}$`),
  new RegExp(`^scripts/${HEX}{56}(/cbor|/json)?$`),
];

const POST_PATTERNS: RegExp[] = [/^tx\/submit$/];

/** Largest transaction the ledger accepts is 16 KiB; leave some headroom. */
export const MAX_SUBMIT_BYTES = 32 * 1024;

export type Decision = { ok: true; upstreamPath: string; query: string } | { ok: false; reason: string };

/** Only paging parameters are forwarded, and only with plain values. */
export function cleanQuery(search: URLSearchParams): string {
  const out = new URLSearchParams();
  const page = search.get("page");
  const count = search.get("count");
  const order = search.get("order");
  if (page !== null && /^\d{1,5}$/.test(page)) out.set("page", page);
  if (count !== null && /^\d{1,3}$/.test(count)) out.set("count", count);
  if (order === "asc" || order === "desc") out.set("order", order);
  const text = out.toString();
  return text ? `?${text}` : "";
}

export function decide(method: string, segments: readonly string[], search: URLSearchParams): Decision {
  if (segments.length === 0 || segments.length > 6) return { ok: false, reason: "bad path" };
  // Reject anything that could escape the path or smuggle a second request.
  if (segments.some((s) => s === "" || s === "." || s === ".." || /[^A-Za-z0-9_]/.test(s))) {
    return { ok: false, reason: "bad path segment" };
  }
  const path = segments.join("/");
  const patterns = method === "GET" ? GET_PATTERNS : method === "POST" ? POST_PATTERNS : [];
  if (!patterns.some((p) => p.test(path))) return { ok: false, reason: "endpoint not allowed" };
  return { ok: true, upstreamPath: path, query: cleanQuery(search) };
}

/** A tiny in-memory fixed-window limiter, enough to blunt abuse of the proxy. */
export class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  allow(key: string, now = Date.now()): boolean {
    const entry = this.hits.get(key);
    if (entry === undefined || entry.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
      // Keep the map from growing without bound.
      if (this.hits.size > 5_000) {
        for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
      }
      return true;
    }
    entry.count += 1;
    return entry.count <= this.limit;
  }
}
