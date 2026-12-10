import { type NextRequest, NextResponse } from "next/server";

import { decide, MAX_SUBMIT_BYTES, RateLimiter } from "@/server/allowlist";
import { upstreamBase } from "@/server/chain";

// Provider proxy. The browser's Cardano library talks to /api/chain/*, which forwards only
// allow-listed read endpoints and transaction submit to the provider, holding the key
// server-side.

export const dynamic = "force-dynamic";

const limiter = new RateLimiter(600, 60_000);
const UPSTREAM_TIMEOUT_MS = 20_000;

function clientKey(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || "local";
}

function refuse(status: number, message: string): NextResponse {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

async function handle(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const decision = decide(request.method, path, request.nextUrl.searchParams);
  if (!decision.ok) return refuse(404, decision.reason);
  if (!limiter.allow(clientKey(request))) return refuse(429, "too many requests");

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
    const upstream = await fetch(`${upstreamBase()}/${decision.upstreamPath}${decision.query}`, init);
    const text = await upstream.text();
    return new NextResponse(text, {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("content-type") ?? "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return refuse(502, "the chain provider did not answer");
  }
}

export { handle as GET, handle as POST };
