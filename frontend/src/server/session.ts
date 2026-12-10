import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Sign-in with a wallet (CIP-30 signData). The server hands out a one-time challenge, the wallet
// signs it, the server checks the signature against the address and then issues a session
// cookie. Both cookies are HMAC-signed, httpOnly and SameSite=Strict; nothing is stored on the
// server, so the app stays stateless.

export const CHALLENGE_COOKIE = "estela_challenge";
export const SESSION_COOKIE = "estela_session";
export const CHALLENGE_TTL_S = 5 * 60;
export const SESSION_TTL_S = 12 * 60 * 60;

let devSecret: Buffer | null = null;

function secret(): Buffer {
  const configured = (process.env.SESSION_SECRET ?? "").trim();
  if (configured.length >= 32) return Buffer.from(configured, "utf8");
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET must be set (32+ characters) in production");
  }
  // Development only: a random secret per process. Restarting the server signs everyone out.
  devSecret ??= randomBytes(32);
  return devSecret;
}

const b64 = (data: Buffer | string) => Buffer.from(data).toString("base64url");

function mac(body: string): string {
  return createHmac("sha256", secret()).update(body).digest("base64url");
}

/** `body.mac`, where body is base64url JSON. */
export function seal(payload: Record<string, unknown>): string {
  const body = b64(JSON.stringify(payload));
  return `${body}.${mac(body)}`;
}

/** The payload of a sealed token, or null if it was tampered with or has expired. */
export function unseal<T extends { exp: number }>(token: string | undefined): T | null {
  if (token === undefined) return null;
  const [body, tag] = token.split(".");
  if (!body || !tag) return null;
  const expected = Buffer.from(mac(body));
  const given = Buffer.from(tag);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T;
    return typeof payload.exp === "number" && payload.exp > Date.now() / 1000 ? payload : null;
  } catch {
    return null;
  }
}

/** The exact text the wallet signs. It names the site, so a signature cannot be replayed elsewhere. */
export function challengeMessage(host: string, nonce: string, issuedAt: string): string {
  return [
    `Sign in to Estela (${host})`,
    "",
    "Signing proves this wallet is yours. It costs nothing and moves no money.",
    "",
    `Nonce: ${nonce}`,
    `Issued: ${issuedAt}`,
  ].join("\n");
}

export function newNonce(): string {
  return randomBytes(16).toString("hex");
}

export type SessionPayload = { addr: string; exp: number };

export function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

/**
 * The host the person sees in the address bar. Behind a proxy (Docker port mapping, a CDN) the
 * URL Next.js sees is the internal one, so prefer the forwarded or Host header. It only labels
 * the message; the check itself relies on the signed challenge cookie.
 */
export function publicHost(headers: Headers, fallback: string): string {
  const raw = (headers.get("x-forwarded-host") ?? headers.get("host") ?? fallback).split(",")[0]!.trim();
  return /^[a-z0-9.-]+(:\d{1,5})?$/i.test(raw) ? raw : fallback;
}
