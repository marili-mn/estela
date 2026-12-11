// Server-side access to the chain provider. The provider key stays here: it is read from the
// environment (see next.config.mjs) and never sent to the browser.

import { BlockfrostProvider, hostedProvider } from "estela-off-chain";

export type NetworkName = "preview" | "preprod" | "mainnet";

export function networkName(): NetworkName {
  const value = (process.env.CARDANO_NETWORK ?? "preprod").trim();
  if (value === "preview" || value === "preprod" || value === "mainnet") return value;
  throw new Error(`CARDANO_NETWORK must be preview, preprod or mainnet (got "${value}")`);
}

/** Where provider requests go. Never expose or log either field: they carry the key. */
export type Upstream = { baseUrl: string; headers: Record<string, string>; projectId?: string };

/**
 * The provider's Blockfrost-compatible API: Demeter (DEMETER_API_KEY), blockfrost.io
 * (BLOCKFROST_PROJECT_ID) or, for local work, a devnet indexer (INDEXER_URL).
 */
export function upstream(): Upstream {
  const hosted = hostedProvider(networkName(), {
    demeterApiKey: process.env.DEMETER_API_KEY,
    blockfrostProjectId: process.env.BLOCKFROST_PROJECT_ID,
  });
  if (hosted !== null) {
    return hosted.kind === "blockfrost"
      ? { baseUrl: hosted.baseUrl, headers: hosted.headers, projectId: hosted.projectId }
      : { baseUrl: hosted.baseUrl, headers: hosted.headers };
  }
  const indexer = (process.env.INDEXER_URL ?? "").trim().replace(/\/$/, "");
  if (indexer !== "") return { baseUrl: indexer, headers: {} };
  throw new Error(
    "No chain provider configured: set DEMETER_API_KEY or BLOCKFROST_PROJECT_ID in .env (see .env.example)",
  );
}

/** A provider for server-rendered pages (e.g. Pass verification). */
export function serverProvider(): BlockfrostProvider {
  const target = upstream();
  // A project id goes to Mesh as is, so Mesh sends it as a header; a URL is used as the endpoint.
  return new BlockfrostProvider(target.projectId ?? target.baseUrl);
}
