// Server-side access to the chain provider. The provider key stays here: it is read from the
// environment (see next.config.mjs) and never sent to the browser.

import { BlockfrostProvider } from "estela-off-chain";

export type NetworkName = "preview" | "preprod" | "mainnet";

export function networkName(): NetworkName {
  const value = (process.env.CARDANO_NETWORK ?? "preprod").trim();
  if (value === "preview" || value === "preprod" || value === "mainnet") return value;
  throw new Error(`CARDANO_NETWORK must be preview, preprod or mainnet (got "${value}")`);
}

/** Base URL of the provider's Blockfrost-compatible API. Never expose this value. */
export function upstreamBase(): string {
  const key = (process.env.DEMETER_API_KEY ?? "").trim();
  if (key !== "") {
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(key)) throw new Error("DEMETER_API_KEY has an unexpected format");
    return `https://${key}.cardano-${networkName()}.blockfrost-m1.dmtr.host/api/v0`;
  }
  const indexer = (process.env.INDEXER_URL ?? "").trim().replace(/\/$/, "");
  if (indexer !== "") return indexer;
  throw new Error("No chain provider configured: set DEMETER_API_KEY in .env (see .env.example)");
}

/** A provider for server-rendered pages (e.g. Pass verification). */
export function serverProvider(): BlockfrostProvider {
  return new BlockfrostProvider(upstreamBase());
}
