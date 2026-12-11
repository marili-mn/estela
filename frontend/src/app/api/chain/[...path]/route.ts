import { type NextRequest, NextResponse } from "next/server";

import { decide, MAX_SUBMIT_BYTES, RateLimiter } from "@/server/allowlist";
import { upstream as providerUpstream } from "@/server/chain";
import { clientKey } from "@/server/public-read";
import { readSession, SESSION_COOKIE, securityLog } from "@/server/session";

// Provider proxy. The browser's Cardano library talks to /api/chain/*, which forwards only
// allow-listed read endpoints and transaction submit to the provider, holding the key
// server-side.

export const dynamic = "force-dynamic";

const limiter = new RateLimiter(600, 60_000);
// A wider net per network address, so one machine cannot open many sessions to get around it.
const ipLimiter = new RateLimiter(1_800, 60_000);
const UPSTREAM_TIMEOUT_MS = 20_000;

/** An address that never received anything is a 404 for the provider: for us it is empty. */
const EMPTY_LIST_ON_404 = /^addresses\/[^/]+\/(utxos(\/[0-9a-f]+)?|transactions)$/;

function refuse(status: number, message: string): NextResponse {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

async function handle(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  // Only signed-in wallets may use the provider: it protects the provider quota, and the
  // limit below then applies per wallet instead of per (spoofable) network address.
  const session = readSession(request.cookies.get(SESSION_COOKIE)?.value);
  if (session === null) return refuse(401, "sign in first");
  const { path } = await context.params;
  const decision = decide(request.method, path, request.nextUrl.searchParams);
  if (!decision.ok) {
    securityLog("proxy_refused", decision.reason);
    return refuse(404, decision.reason);
  }
  if (!limiter.allow(session.addr) || !ipLimiter.allow(clientKey(request.headers))) {
    securityLog("proxy_refused", "rate limit");
    return refuse(429, "too many requests");
  }

  const init: RequestInit = {
    method: request.method,
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    cache: "no-store",
  };

  if (request.method === "POST") {
    if (!(request.headers.get("content-type") ?? "").startsWith("application/cbor")) {
      return refuse(415, "transactions must be application/cbor");
    }
    const body = new Uint8Array(await request.arrayBuffer());
    if (body.byteLength === 0 || body.byteLength > MAX_SUBMIT_BYTES) return refuse(413, "bad transaction size");
    init.body = body;
    init.headers = { "Content-Type": "application/cbor", Accept: "application/json" };
  }

  try {
    const target = providerUpstream();
    // The provider's own headers (a blockfrost.io project id) go last, so nothing overrides them.
    init.headers = { ...(init.headers as Record<string, string>), ...target.headers };
    const upstream = await fetch(`${target.baseUrl}/${decision.upstreamPath}${decision.query}`, init);
    if (upstream.status === 404 && request.method === "GET" && EMPTY_LIST_ON_404.test(decision.upstreamPath)) {
      return NextResponse.json([], { headers: { "Cache-Control": "no-store" } });
    }
    const text = await upstream.text();
    return new NextResponse(text, {
      status: upstream.status,
      headers: {
        // Always JSON: whatever the provider sends must never render as a page on this origin.
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    // Never echo the error: the provider URL or headers carry the API key.
    console.error("chain proxy:", error instanceof Error ? error.name : "error");
    return refuse(502, "the chain provider did not answer");
  }
}

export { handle as GET, handle as POST };
