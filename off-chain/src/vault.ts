// The in-app wallet: 24 recovery words kept on the person's own device, encrypted with a
// password they choose. The words never leave the device and the server never sees the
// password: Estela still holds nobody's money. Web Crypto only, so it runs in a browser and in
// Node alike.
//
// Key derivation: PBKDF2-HMAC-SHA256 with 600,000 iterations (the OWASP Password Storage Cheat
// Sheet figure for PBKDF2-SHA256) and a random 16-byte salt. Encryption: AES-256-GCM with a
// random 12-byte IV, bound to this format by its additional data. A wrong password or a changed
// byte fails the GCM tag check.

import { mnemonicToEntropy } from "@meshsdk/common";
import { MeshWallet } from "@meshsdk/core";
import { wordlists } from "bip39";
import { z } from "zod";

export const VAULT_ITERATIONS = 600_000;
export const MIN_PASSWORD_CHARS = 10;
export const RECOVERY_WORDS = 24;
const ADDITIONAL_DATA = new TextEncoder().encode("estela-vault-v1");

export class VaultError extends Error {
  constructor(readonly reason: "password" | "words" | "format") {
    super(`vault: ${reason}`);
    this.name = "VaultError";
  }
}

const b64 = z.string().regex(/^[A-Za-z0-9+/]+=*$/).max(4096);

export const sealedVaultSchema = z.object({
  v: z.literal(1),
  kdf: z.literal("PBKDF2-SHA256"),
  iterations: z.number().int().min(100_000).max(10_000_000),
  salt: b64,
  iv: b64,
  data: b64,
  /** The wallet's address, kept in clear to greet the person before they unlock: it is public. */
  address: z.string().regex(/^addr(_test)?1[a-z0-9]{50,120}$/),
});

export type SealedVault = z.infer<typeof sealedVaultSchema>;

/** A stored vault, or null when the stored text is not one. */
export function parseSealedVault(json: unknown): SealedVault | null {
  const result = sealedVaultSchema.safeParse(json);
  return result.success ? result.data : null;
}

/** 24 new recovery words (256 bits of entropy). */
export function newRecoveryWords(): string[] {
  return MeshWallet.brew(false, 256) as string[];
}

const ENGLISH = new Set(wordlists.english);

/**
 * Words as a person types or pastes them: any case, numbered or not ("1. inform 2. output"),
 * separated by spaces, commas or new lines. The BIP-39 English words are plain a-z, so anything
 * else is a separator.
 */
export function normalizeWords(text: string): string[] {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim()
    .split(" ")
    .filter((w) => w.length > 0);
}

/** Words that are not on the BIP-39 English list, with their position (1-based). */
export function unknownWords(words: readonly string[]): { position: number; word: string }[] {
  return words.flatMap((word, i) => (ENGLISH.has(word) ? [] : [{ position: i + 1, word }]));
}

/** Whether `words` are a valid 24-word BIP-39 phrase (word list and checksum). */
export function validRecoveryWords(words: readonly string[]): boolean {
  if (words.length !== RECOVERY_WORDS) return false;
  try {
    mnemonicToEntropy(words.join(" "));
    return true;
  } catch {
    return false;
  }
}

/** Why a new password is not accepted, or null when it is. */
export function passwordProblem(password: string): "short" | null {
  return [...password].length < MIN_PASSWORD_CHARS ? "short" : null;
}

const toB64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromB64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function keyFrom(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password.normalize("NFKC")),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Encrypt `words` with `password`. `address` is stored in clear (it is public). */
export async function sealWords(
  words: readonly string[],
  password: string,
  address: string,
  iterations = VAULT_ITERATIONS,
): Promise<SealedVault> {
  if (!validRecoveryWords(words)) throw new VaultError("words");
  if (passwordProblem(password) !== null) throw new VaultError("password");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFrom(password, salt, iterations);
  const plain = new TextEncoder().encode(words.join(" "));
  const data = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: ADDITIONAL_DATA }, key, plain),
  );
  plain.fill(0);
  const vault = { v: 1 as const, kdf: "PBKDF2-SHA256" as const, iterations, salt: toB64(salt), iv: toB64(iv), data: toB64(data), address };
  if (parseSealedVault(vault) === null) throw new VaultError("format");
  return vault;
}

/** The recovery words in `vault`. Throws VaultError("password") for a wrong password. */
export async function openVault(vault: SealedVault, password: string): Promise<string[]> {
  const key = await keyFrom(password, fromB64(vault.salt), vault.iterations);
  let plain: Uint8Array;
  try {
    plain = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: fromB64(vault.iv), additionalData: ADDITIONAL_DATA },
        key,
        fromB64(vault.data),
      ),
    );
  } catch {
    // The GCM tag check failed: a wrong password, or a vault that was changed.
    throw new VaultError("password");
  }
  const words = normalizeWords(new TextDecoder().decode(plain));
  plain.fill(0);
  if (!validRecoveryWords(words)) throw new VaultError("format");
  return words;
}
