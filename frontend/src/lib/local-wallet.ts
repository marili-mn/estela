"use client";

import {
  type BlockfrostProvider,
  MeshWallet,
  newRecoveryWords,
  openVault,
  parseSealedVault,
  type SealedVault,
  sealWords,
  validRecoveryWords,
  VaultError,
} from "estela-off-chain";

// The Estela account on this device: a wallet whose 24 recovery words are encrypted with the
// person's password (see off-chain/src/vault.ts) and kept in this browser's storage. The words
// and the password never leave the device; the server only ever sees signatures.

export const LOCAL_WALLET_ID = "estela-local";
const VAULT_KEY = "estela:vault";

/** The account stored on this device, or null. */
export function readVault(): SealedVault | null {
  try {
    const raw = localStorage.getItem(VAULT_KEY);
    return raw === null ? null : parseSealedVault(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeVault(vault: SealedVault) {
  try {
    localStorage.setItem(VAULT_KEY, JSON.stringify(vault));
  } catch {
    // Private mode or blocked storage: without it the account could not be opened again.
    throw new Error("err.storage");
  }
}

/** Remove the account from this device. Only the recovery words can bring it back. */
export function forgetVault() {
  try {
    localStorage.removeItem(VAULT_KEY);
  } catch {
    // nothing stored
  }
}

async function walletFromWords(words: string[], networkId: 0 | 1, provider?: BlockfrostProvider): Promise<MeshWallet> {
  const wallet = new MeshWallet({ networkId, fetcher: provider, submitter: provider, key: { type: "mnemonic", words } });
  await wallet.init();
  return wallet;
}

async function seal(words: string[], password: string, networkId: 0 | 1) {
  const wallet = await walletFromWords(words, networkId);
  writeVault(await sealWords(words, password, await wallet.getChangeAddress()));
}

/** A new account sealed with `password`. Returns its recovery words, to be shown once. */
export async function createVault(password: string, networkId: 0 | 1): Promise<string[]> {
  const words = newRecoveryWords();
  await seal(words, password, networkId);
  return words;
}

/** Bring back an account from its recovery words, with a new password. */
export async function restoreVault(words: string[], password: string, networkId: 0 | 1): Promise<void> {
  if (!validRecoveryWords(words)) throw new VaultError("words");
  await seal(words, password, networkId);
}

/** Open the account on this device. Throws VaultError("password") for a wrong password. */
export async function unlockVault(password: string, networkId: 0 | 1, provider: BlockfrostProvider): Promise<MeshWallet> {
  const vault = readVault();
  if (vault === null) throw new Error("err.noAccount");
  return walletFromWords(await openVault(vault, password), networkId, provider);
}
