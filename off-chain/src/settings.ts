import {
  type BuiltTx,
  deserializeAddress,
  deserializeDatum,
  type IFetcher,
  networkConfig,
  type NetworkInput,
  resolveScriptHash,
  toMeshUtxo,
  TxBuilder,
  type TxWallet,
  type UTxO,
} from "@meshsdk/core";
import {
  applyParts,
  launchParts,
  proposalTiming,
  proposeParts,
  SETTINGS_TOKEN_NAME,
  type SettingsDatum,
  type SettingsParams,
  settingsScriptAddress,
  settingsTypedScript,
} from "@contracts-library/meshjs";

import { findSettingsUtxo, type EstelaProvider, type SettingsRef } from "./blueprint.js";
import { decodeSettings as decodeConfig, encodeSettings } from "./codec.js";
import type { EstelaConfig } from "./domain/types.js";

// The protocol's Settings instance, driven through @contracts-library/meshjs (beta). It
// holds one value, the EstelaConfig (pause flag and the list of routes) that the `pass`
// validator reads. Changing it takes two transactions: `propose` writes the new value as
// pending, and `apply` makes it current once `applyDelay` ms have passed. This module has
// no Node-only dependencies, so a frontend can import it too.

// Version note: @contracts-library/meshjs ships the Settings validator that the on-chain
// code reads through contracts-library-aiken (../on-chain/aiken.toml). Bump them together.

/** ADA locked with the Settings datum (about a dozen routes of room). */
export const SETTINGS_LOVELACE = 8_000_000n;

/** How long a propose transaction stays valid. It must outlast block production. */
export const PROPOSE_TTL_MS = 180_000;

/**
 * The chain's "now": the latest block's time (POSIX ms). Validity ranges built from it
 * never start ahead of the slot the node checks them against.
 */
export async function chainTime(fetcher: IFetcher): Promise<number> {
  const block = await fetcher.get("blocks/latest");
  return Number(block.time) * 1000;
}

/**
 * Everything needed to re-derive the Settings instance: its one-shot seed UTxO, the key
 * allowed to propose and apply changes, and the apply delay. Persist it
 * (see `saveDeployment` in ./node.ts).
 */
export type SettingsDeployment = {
  seedUtxo: { txHash: string; outputIndex: number };
  /** Payment key hash allowed to propose and apply changes. */
  authKeyHash: string;
  /** Minimum ms between a proposal's validity window and its apply. */
  applyDelay: number;
};

/** The current config and any pending proposal. */
export type SettingsState = {
  config: EstelaConfig;
  pending: { config: EstelaConfig; applyAfter: number } | null;
};

export function settingsParams(deployment: SettingsDeployment): SettingsParams {
  const auth = { kind: "key", hash: deployment.authKeyHash } as const;
  return {
    seedUtxo: deployment.seedUtxo,
    proposeAuth: auth,
    applyAuth: auth,
    applyDelay: deployment.applyDelay,
    settingsTokenName: SETTINGS_TOKEN_NAME,
  };
}

/** The parameterised settings script. The typed variant only accepts `Constr(0, [_])`. */
export function settingsScriptFor(deployment: SettingsDeployment) {
  return settingsTypedScript(settingsParams(deployment));
}

/** The settings NFT and address the `pass` validator reads. */
export function settingsRefFor(deployment: SettingsDeployment, networkId: number): SettingsRef {
  const script = settingsScriptFor(deployment);
  return {
    policyId: resolveScriptHash(script.code, script.version),
    tokenName: SETTINGS_TOKEN_NAME,
    address: settingsScriptAddress(script, networkId),
  };
}

type PlutusJson = {
  constructor?: number | bigint;
  fields?: PlutusJson[];
  int?: number | bigint;
};

function constrIndex(value: PlutusJson | undefined): number | null {
  const index = value?.constructor;
  return typeof index === "number" || typeof index === "bigint" ? Number(index) : null;
}

/** Plutus `Option`: `Constr 0 [x]` is Some(x), `Constr 1 []` is None. */
function decodeOption(value: PlutusJson | undefined): PlutusJson | null {
  return constrIndex(value) === 0 ? (value?.fields?.[0] ?? null) : null;
}

/** Decode the Settings UTxO's inline datum. */
export function decodeSettingsDatum(datumCbor: string): {
  state: SettingsState;
  datum: SettingsDatum;
} {
  const json = deserializeDatum<PlutusJson>(datumCbor);
  const [current, next, nextApply] = json.fields ?? [];
  const config = decodeConfig(current);
  const nextValue = decodeOption(next);
  const nextApplyValue = decodeOption(nextApply);
  const pending =
    nextValue && nextApplyValue?.int !== undefined
      ? { config: decodeConfig(nextValue), applyAfter: Number(nextApplyValue.int) }
      : null;
  return {
    state: { config, pending },
    datum: {
      current: encodeSettings(config),
      next: pending ? encodeSettings(pending.config) : null,
      nextApply: pending ? pending.applyAfter : null,
    },
  };
}

function paymentKeyHash(address: string): string {
  const { pubKeyHash } = deserializeAddress(address);
  if (!pubKeyHash) throw new Error("The wallet's change address has no payment key");
  return pubKeyHash;
}

export type SettingsInput = {
  /** Reads chain state and submits. Give the wallet the same provider object. */
  provider: EstelaProvider;
  /** The wallet that pays, signs, and holds the key that may change Settings. */
  wallet: TxWallet;
  /** "preview", "preprod", "mainnet", or a devnet's `customNetwork(...)`. */
  network: NetworkInput;
};

/**
 * Build the transaction that launches the Settings instance owned by the wallet's key:
 * it spends a wallet UTxO as the one-shot seed, mints the settings NFT and locks it with
 * `config`. Returns the built, UNSIGNED transaction and the deployment to persist.
 */
export async function launchSettings(
  input: SettingsInput & { config: EstelaConfig; applyDelay?: number },
): Promise<{ built: BuiltTx; deployment: SettingsDeployment }> {
  const builder = new TxBuilder({ network: input.network, provider: input.provider });
  const { utxos, changeAddress } = await builder.readPayer(input.wallet);
  const seed = utxos[0];
  if (seed === undefined) throw new Error("No UTxOs found in wallet");

  const authKeyHash = paymentKeyHash(changeAddress);
  const deployment: SettingsDeployment = {
    seedUtxo: { txHash: seed.txHash, outputIndex: seed.outputIndex },
    authKeyHash,
    applyDelay: input.applyDelay ?? 0,
  };

  const parts = launchParts({
    script: settingsScriptFor(deployment),
    seedUtxo: toMeshUtxo(seed),
    datum: { current: encodeSettings(input.config), next: null, nextApply: null },
    applyAuth: { kind: "key", hash: authKeyHash },
    networkId: networkConfig(input.network).networkId === 1 ? 1 : 0,
    // The datum holds the whole route list, so it needs more than the library's default
    // 1.5 ADA. The value stays fixed on propose/apply, so leave room for more routes.
    minUtxoLovelace: SETTINGS_LOVELACE,
  });
  const built = await builder.build(parts, { payer: input.wallet });
  return { built, deployment };
}

/** A launched Settings instance: read it, propose a change, apply it. */
export class ProtocolSettings {
  readonly ref: SettingsRef;
  private readonly input: SettingsInput;
  private readonly deployment: SettingsDeployment;
  private readonly builder: TxBuilder;

  constructor(input: SettingsInput & { deployment: SettingsDeployment }) {
    this.input = input;
    this.deployment = input.deployment;
    this.ref = settingsRefFor(input.deployment, networkConfig(input.network).networkId);
    this.builder = new TxBuilder({ network: input.network, provider: input.provider });
  }

  /** The Settings UTxO and its decoded datum. */
  async fetch(): Promise<{ utxo: UTxO; state: SettingsState; datum: SettingsDatum }> {
    const utxo = await findSettingsUtxo(this.input.provider, this.ref);
    if (utxo === undefined) {
      throw new Error(
        `Settings UTxO not found at ${this.ref.address}. Launch it first (\`just settings-init\`).`,
      );
    }
    return { utxo, ...decodeSettingsDatum(utxo.output.plutusData!) };
  }

  /** The current config and any pending proposal. */
  async read(): Promise<SettingsState> {
    return (await this.fetch()).state;
  }

  /**
   * Build the transaction that proposes `config`, valid from `now` (default: the chain's).
   * Returns the built, UNSIGNED transaction and the earliest time it can be applied.
   */
  async propose(
    config: EstelaConfig,
    now?: number,
  ): Promise<{ built: BuiltTx; applyAfter: number }> {
    const validFrom = now ?? (await chainTime(this.input.provider));
    const { utxo, datum } = await this.fetch();
    const timing = {
      validFrom,
      applyDelay: this.deployment.applyDelay,
      ttlMs: PROPOSE_TTL_MS,
    };
    const parts = proposeParts({
      ...timing,
      script: settingsScriptFor(this.deployment),
      settingsUtxo: utxo,
      datum,
      newValue: encodeSettings(config),
      proposeAuth: { kind: "key", hash: this.deployment.authKeyHash },
    });
    const built = await this.builder.build(parts, { payer: this.input.wallet });
    return { built, applyAfter: proposalTiming(timing).nextApply };
  }

  /** Propose the same config with the pause flag set. */
  async proposePaused(paused: boolean, now?: number) {
    const { state } = await this.fetch();
    return this.propose({ ...state.config, paused }, now);
  }

  /**
   * Build the transaction that makes the pending proposal current, valid from `now`
   * (default: the chain's). Fails if there is none or it is too early.
   */
  async apply(now?: number): Promise<BuiltTx> {
    const validFrom = now ?? (await chainTime(this.input.provider));
    const { utxo, datum } = await this.fetch();
    const parts = applyParts({
      script: settingsScriptFor(this.deployment),
      settingsUtxo: utxo,
      datum,
      validFrom,
      applyAuth: { kind: "key", hash: this.deployment.authKeyHash },
    });
    return this.builder.build(parts, { payer: this.input.wallet });
  }
}
