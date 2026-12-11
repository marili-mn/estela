import { type NextRequest, NextResponse } from "next/server";

import { RateLimiter } from "@/server/allowlist";
import { clientKey } from "@/server/public-read";
import { CHALLENGE_COOKIE, CHALLENGE_TTL_S, challengeMessage, cookieOptions, newNonce, publicHost, seal, securityLog } from "@/server/session";

// Step 1 of signing in: a fresh one-time message for the wallet to sign. The nonce travels back
// in a signed, httpOnly cookie, so the server keeps no state.

export const dynamic = "force-dynamic";

// A person needs one or two challenges per sign-in; this only stops a script from hammering it.
const limiter = new RateLimiter(20, 60_000);

export async function POST(request: NextRequest) {
  if (!limiter.allow(clientKey(request.headers))) {
    securityLog("challenge_refused", "rate limit");
    return NextResponse.json({ error: "Too many sign-in attempts. Wait a minute." }, { status: 429, headers: { "Cache-Control": "no-store" } });
  }
  const host = publicHost(request.headers, request.nextUrl.host);
  const nonce = newNonce();
  const issuedAt = new Date().toISOString();
  const message = challengeMessage(host, nonce, issuedAt);
  const response = NextResponse.json({ message }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(
    CHALLENGE_COOKIE,
    seal("challenge", { nonce, issuedAt, host, exp: Math.floor(Date.now() / 1000) + CHALLENGE_TTL_S }),
    cookieOptions(CHALLENGE_TTL_S),
  );
  return response;
}
