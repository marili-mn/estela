import { type NextRequest, NextResponse } from "next/server";

import { CHALLENGE_COOKIE, CHALLENGE_TTL_S, challengeMessage, cookieOptions, newNonce, publicHost, seal } from "@/server/session";

// Step 1 of signing in: a fresh one-time message for the wallet to sign. The nonce travels back
// in a signed, httpOnly cookie, so the server keeps no state.

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const host = publicHost(request.headers, request.nextUrl.host);
  const nonce = newNonce();
  const issuedAt = new Date().toISOString();
  const message = challengeMessage(host, nonce, issuedAt);
  const response = NextResponse.json({ message }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(
    CHALLENGE_COOKIE,
    seal({ nonce, issuedAt, host, exp: Math.floor(Date.now() / 1000) + CHALLENGE_TTL_S }),
    cookieOptions(CHALLENGE_TTL_S),
  );
  return response;
}
