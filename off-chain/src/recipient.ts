// Checks for an address a person types or pastes to send money to. A transfer on chain cannot
// be undone, so anything doubtful is refused before a transaction is built.

import { deserializeAddress } from "@meshsdk/core";

/** Why an address cannot receive a transfer, or null when it can. */
export type RecipientProblem =
  /** Not a Cardano payment address (garbage, a typo that breaks the checksum, a stake address). */
  | "format"
  /** A valid address for the other network (mainnet vs test network). */
  | "network"
  /** A smart contract address: money sent there without its datum can be locked for good. */
  | "script";

/** Longest text accepted as an address; the input is untrusted. */
const MAX_ADDRESS_CHARS = 200;

/** Smallest ADA transfer: an output below about 1 ADA is refused by the ledger. */
export const MIN_ADA_SEND = 1_000_000n;

/** The address with surrounding spaces removed: what `recipientProblem` checks. */
export function cleanAddress(text: string): string {
  return text.trim();
}

/**
 * Whether `text` is a wallet address on `networkId` (0 test network, 1 mainnet) that can
 * receive a plain transfer.
 */
export function recipientProblem(text: string, networkId: 0 | 1): RecipientProblem | null {
  const address = cleanAddress(text);
  if (address.length === 0 || address.length > MAX_ADDRESS_CHARS) return "format";

  const isTest = address.startsWith("addr_test1");
  const isMain = !isTest && address.startsWith("addr1");
  if (!isTest && !isMain) return "format";

  let parts: ReturnType<typeof deserializeAddress>;
  try {
    // Decodes the bech32 text, checksum included.
    parts = deserializeAddress(address);
  } catch {
    return "format";
  }

  if ((isTest ? 0 : 1) !== networkId) return "network";
  if (!parts.pubKeyHash) return parts.scriptHash ? "script" : "format";
  return null;
}
