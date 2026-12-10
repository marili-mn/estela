import { checkSignature } from "estela-off-chain";
import { type NextRequest, NextResponse } from "next/server";

import { networkName } from "@/server/chain";
import {
  CHALLENGE_COOKIE,
  publicHost,
  challengeMessage,
  cookieOptions,
  seal,
  SESSION_COOKIE,
  SESSION_TTL_S,
  unseal,
} from "@/server/session";

// Step 2 of signing in: check that the wallet signed our exact challenge with the key behind the
// address it claims, then open a session for that address. The challenge is single use.

export const dynamic = "force-dynamic";

const HEX = /^[0-9a-f]+$/i;

function deny(message: string, status = 401) {
  const response = NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
  response.cookies.delete(CHALLENGE_COOKIE);
  return response;
}

export async function POST(request: NextRequest) {
  const challenge = unseal<{ nonce: string; issuedAt: string; host: string; exp: number }>(
    request.cookies.get(CHALLENGE_COOKIE)?.value,
  );
  if (challenge === null) return deny("The sign-in request expired. Try again.");
  if (challenge.host !== publicHost(request.headers, request.nextUrl.host)) return deny("Sign-in request from another site.");

  let body: { address?: unknown; key?: unknown; signature?: unknown };
  try {
    body = (await request.json()) as typeof body;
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
  let valid = false;
  try {
    valid = await checkSignature(message, { key, signature }, address);
  } catch {
    valid = false;
  }
  if (!valid) return deny("The signature does not match this wallet.");

  const response = NextResponse.json({ address }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.delete(CHALLENGE_COOKIE);
  response.cookies.set(
    SESSION_COOKIE,
    seal({ addr: address, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_S }),
    cookieOptions(SESSION_TTL_S),
  );
  return response;
}
