import type { IFetcher, ISubmitter, UTxO } from "@meshsdk/core";

import { bundledBlueprint } from "./blueprint.generated.js";

// The on-chain blueprint (CIP-57) is bundled at build time from
// ../blueprint/plutus.json (see scripts/bundle-blueprint.mjs), so the library always
// knows its validators. No Node-only dependencies: safe to import in a browser.

/** Plutus language version the on-chain validators are compiled to. */
export const LANGUAGE_VERSION = "V3" as const;

/**
 * Shape of the CIP-57 blueprint produced by the on-chain `aiken build`. Only the
 * fields this library reads are named.
 */
export type Blueprint = {
  validators: { title: string; compiledCode: string; [key: string]: unknown }[];
  [key: string]: unknown;
};

/** The compiled (unparameterised) validators Estela needs. */
export type EstelaValidators = {
  vault: string;
  pass: string;
  faucet: string;
};

// Aiken prefixes validator titles with their module, e.g. "vault.vault.mint". Match on
// the "<validator>.<purpose>" suffix so the lookup does not depend on the file name.
export function findValidator(blueprint: Blueprint, suffix: string): string {
  const found = blueprint.validators.find(
    (v) => v.title === suffix || v.title.endsWith(`.${suffix}`),
  );
  if (!found) {
    const known = blueprint.validators.map((v) => v.title).join(", ");
    throw new Error(`Validator "${suffix}" not found in blueprint. Available: ${known}`);
  }
  return found.compiledCode;
}

export function getEstelaValidators(blueprint: Blueprint): EstelaValidators {
  return {
    vault: findValidator(blueprint, "vault.mint"),
    pass: findValidator(blueprint, "pass.mint"),
    faucet: findValidator(blueprint, "faucet.mint"),
  };
}

export { bundledBlueprint };

export function hasBundledBlueprint(): boolean {
  return bundledBlueprint !== null;
}

/** The validators bundled at build time. Throws if none was bundled. */
export function getBundledValidators(): EstelaValidators {
  if (bundledBlueprint === null) {
    throw new Error(
      "No blueprint was bundled into this build. Build the on-chain component " +
        "(its `just build` writes ../blueprint/plutus.json), then run the off-chain `just build`.",
    );
  }
  return getEstelaValidators(bundledBlueprint);
}

/**
 * Where the contracts read the chain and send transactions. Every Mesh provider
 * (BlockfrostProvider, YaciProvider, ...) is both. Give a MeshWallet the same provider
 * object: its UTxO reads are cached for 10 s and a submit clears that cache.
 */
export type EstelaProvider = IFetcher & ISubmitter;

/**
 * The Settings instance: the settings NFT (policy id + hex token name) and the address
 * of the UTxO holding it. See `settingsRefFor` in ./settings.ts.
 */
export type SettingsRef = {
  policyId: string;
  tokenName: string;
  address: string;
};

/** The UTxO holding the settings NFT, or undefined if it is not on chain. */
export async function findSettingsUtxo(
  fetcher: IFetcher,
  settings: SettingsRef,
): Promise<UTxO | undefined> {
  const utxos = await fetcher.fetchAddressUTxOs(
    settings.address,
    settings.policyId + settings.tokenName,
  );
  return utxos.find((u) => u.output.plutusData !== undefined);
}
