import { signedByPaymentKey } from "estela-off-chain";
import { type NextRequest, NextResponse } from "next/server";

import { RateLimiter } from "@/server/allowlist";
import { networkName } from "@/server/chain";
import { clientKey } from "@/server/public-read";
import {
  CHALLENGE_COOKIE,
  publicHost,
  challengeMessage,
  cookieOptions,
  seal,
  SESSION_COOKIE,
  SESSION_TTL_S,
  securityLog,
  unseal,
} from "@/server/session";

// Step 2 of signing in: check that the wallet signed our exact challenge with the key behind the
// address it claims, then open a session for that address. The challenge is single use.

export const dynamic = "force-dynamic";

const HEX = /^[0-9a-f]+$/i;
/** The body is an address, a key and a signature: a few KB at most. */
const MAX_BODY_BYTES = 8 * 1024;
// Checking a signature costs CPU; a person needs one attempt, a script must not get thousands.
const limiter = new RateLimiter(10, 60_000);

function deny(message: string, status = 401) {
  securityLog("sign_in_denied", message);
  const response = NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
  response.cookies.delete(CHALLENGE_COOKIE);
  return response;
}

export async function POST(request: NextRequest) {
  if (!limiter.allow(clientKey(request.headers))) return deny("Too many sign-in attempts. Wait a minute.", 429);
  const challenge = unseal<{ nonce: string; issuedAt: string; host: string; exp: number }>(
    "challenge",
    request.cookies.get(CHALLENGE_COOKIE)?.value,
  );
  if (challenge === null) return deny("The sign-in request expired. Try again.");
  if (challenge.host !== publicHost(request.headers, request.nextUrl.host)) return deny("Sign-in request from another site.");

  let body: { address?: unknown; key?: unknown; signature?: unknown };
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return deny("Bad request", 413);
    body = JSON.parse(text) as typeof body;
  } catch {
    return deny("Bad request", 400);
  }
  const { address, key, signature } = body;
  const testnet = networkName() !== "mainnet";
  const addressOk =
    typeof address === "string" && (testnet ? /^addr_test1[a-z0-9]{50,120}$/ : /^addr1[a-z0-9]{50,120}$/).test(address);
  const keyOk = typeof key === "string" && key.length <= 400 && HEX.test(key);
  const sigOk = typeof signature === "string" && signature.length <= 4000 && HEX.test(signature);
  if (!addressOk || !keyOk || !sigOk) return deny("Bad request", 400);

  const message = challengeMessage(challenge.host, challenge.nonce, challenge.issuedAt);
  // Signed with the address's own payment key (a stake key alone does not own an address).
  const valid = await signedByPaymentKey(message, { key, signature }, address);
  if (!valid) return deny("The signature does not match this wallet.");

  const response = NextResponse.json({ address }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.delete(CHALLENGE_COOKIE);
  response.cookies.set(
    SESSION_COOKIE,
    seal("session", { addr: address, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_S }),
    cookieOptions(SESSION_TTL_S),
  );
  return response;
}
