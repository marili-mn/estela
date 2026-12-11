import {
  applyParamsToScript,
  type BuiltTx,
  deserializeAddress,
  guard,
  type IFetcher,
  mint,
  networkConfig,
  type NetworkInput,
  output,
  referenceInput,
  resolveScriptHash,
  serializePlutusScript,
  spend,
  stringToHex,
  TxBuilder,
  type TxWallet,
  type UTxO,
  validity,
} from "@meshsdk/core";

import {
  type EstelaProvider,
  findSettingsUtxo,
  getBundledValidators,
  LANGUAGE_VERSION,
  type SettingsRef,
} from "./blueprint.js";
import {
  DEPOSIT_TOKEN_HEX,
  decodeDepositDatum,
  decodePassDatum,
  encodeDepositDatum,
  encodePassDatum,
  LABEL_REFERENCE,
  LABEL_USER,
  passIssueRedeemer,
  passNames,
  type PassFacts,
  passRevokeRedeemer,
  vaultBurnRedeemer,
  vaultCreateRedeemer,
  vaultSpendRedeemer,
} from "./codec.js";
import { DomainError, splitFuel } from "./domain/money.js";
import { passEligibility } from "./domain/pass.js";
import type { Deposit, EstelaConfig, Route } from "./domain/types.js";
import { cleanAddress, MIN_ADA_SEND, recipientProblem } from "./recipient.js";
import { decodeSettingsDatum } from "./settings.js";

// Transaction builders for Estela: the tUSD faucet, deposits (also used by Fuel),
// withdrawals and Estela Passes. No Node-only dependencies, so a frontend can import
// it. Every method returns a built, UNSIGNED transaction: `await built.sign()` then
// `await built.submit()` (the wallet signs).

/** tUSD has 6 decimals; the faucet mints at most this per transaction (10,000 tUSD). */
export const TUSD_DECIMALS = 6;
export const DEMO_FAUCET_CAP = 10_000_000_000n;
export const TUSD_NAME_HEX = stringToHex("tUSD");

/** How long a deposit or Pass transaction stays valid. It must outlast block production. */
export const TX_TTL_MS = 60_000;

const SCRIPT_OUTPUT_LOVELACE = 3_000_000n;
const TOKEN_OUTPUT_LOVELACE = 2_000_000n;

/** Slots are 1 s on every supported network, so whole seconds are valid bounds as they are. */
const alignDown = (ms: number) => ms - (ms % 1000);

export type EstelaContractInput = {
  provider: EstelaProvider;
  /** "preview", "preprod", "mainnet", or a devnet's `customNetwork(...)`. */
  network: NetworkInput;
  /** The wallet that pays, gets the change, and signs. */
  wallet: TxWallet;
  settings: SettingsRef;
  /** Per-transaction cap of the tUSD faucet (a script parameter). */
  faucetCap?: bigint;
  /** How long a deposit or Pass transaction stays valid. Default `TX_TTL_MS`. */
  txTtlMs?: number;
};

/** The tUSD policy id, known before anything is deployed (it only depends on the cap). */
export function tusdPolicyId(faucetCap: bigint = DEMO_FAUCET_CAP): string {
  const code = applyParamsToScript(getBundledValidators().faucet, [faucetCap]);
  return resolveScriptHash(code, LANGUAGE_VERSION);
}

/** The parameterised scripts and the identifiers derived from them. */
export type EstelaScripts = {
  faucet: { code: string; policyId: string };
  /** One script is both the deposit policy and the vault address. */
  vault: { code: string; policyId: string; address: string };
  pass: { code: string; policyId: string; address: string };
  tusdUnit: string;
  depositUnit: string;
};

/**
 * The scripts and identifiers of one deployment, derived from the Settings instance it is
 * bound to. Pure: needs no wallet and no network access, so a server can use it to verify a
 * Pass and a frontend can show addresses.
 */
export function deriveScripts(
  settings: SettingsRef,
  networkId: 0 | 1,
  faucetCap: bigint = DEMO_FAUCET_CAP,
): EstelaScripts {
  const compiled = getBundledValidators();
  const faucetCode = applyParamsToScript(compiled.faucet, [faucetCap]);
  const faucetPolicy = resolveScriptHash(faucetCode, LANGUAGE_VERSION);
  const vaultCode = applyParamsToScript(compiled.vault, [faucetPolicy, TUSD_NAME_HEX]);
  const vaultPolicy = resolveScriptHash(vaultCode, LANGUAGE_VERSION);
  const passCode = applyParamsToScript(compiled.pass, [
    vaultPolicy,
    settings.policyId,
    settings.tokenName,
  ]);
  const passPolicy = resolveScriptHash(passCode, LANGUAGE_VERSION);
  const addressOf = (code: string) =>
    serializePlutusScript({ code, version: LANGUAGE_VERSION }, undefined, networkId).address;

  return {
    faucet: { code: faucetCode, policyId: faucetPolicy },
    vault: { code: vaultCode, policyId: vaultPolicy, address: addressOf(vaultCode) },
    pass: { code: passCode, policyId: passPolicy, address: addressOf(passCode) },
    tusdUnit: faucetPolicy + TUSD_NAME_HEX,
    depositUnit: vaultPolicy + DEPOSIT_TOKEN_HEX,
  };
}

/**
 * Read an Estela Pass from the chain by its id (28 bytes, hex): the data recorded when it
 * was issued and the transaction that holds it. Null if no such Pass exists. Only the
 * authentic reference token of this deployment's `pass` policy counts.
 */
export async function readPassFacts(
  fetcher: IFetcher,
  scripts: EstelaScripts,
  passId: string,
): Promise<{ facts: PassFacts; txHash: string } | null> {
  if (!/^[0-9a-f]{56}$/.test(passId)) return null;
  const unit = scripts.pass.policyId + LABEL_REFERENCE + passId;
  const utxos = await fetcher.fetchAddressUTxOs(scripts.pass.address, unit);
  const holder = utxos.find((u) => u.output.plutusData !== undefined);
  if (holder === undefined) return null;
  return { facts: decodePassDatum(holder.output.plutusData!), txHash: holder.input.txHash };
}

/**
 * The deposits held in the vault, optionally only those of `owner`. Only outputs carrying the
 * authentic deposit token count. Pure read: a server can use it to show a Pass's live status.
 */
export async function fetchVaultDeposits(
  fetcher: IFetcher,
  scripts: EstelaScripts,
  owner?: string,
): Promise<(Deposit & { utxo: UTxO })[]> {
  const utxos = await fetcher.fetchAddressUTxOs(scripts.vault.address, scripts.depositUnit);
  const deposits: (Deposit & { utxo: UTxO })[] = [];
  for (const utxo of utxos) {
    if (utxo.output.plutusData === undefined) continue;
    const datum = decodeDepositDatum(utxo.output.plutusData);
    if (owner !== undefined && datum.owner !== owner) continue;
    const tusd = utxo.output.amount.find((a) => a.unit === scripts.tusdUnit);
    deposits.push({
      ...datum,
      amount: BigInt(tusd?.quantity ?? "0"),
      ref: { txHash: utxo.input.txHash, outputIndex: utxo.input.outputIndex },
      utxo,
    });
  }
  return deposits;
}

/**
 * Whether the holder's token of a Pass still exists. Burning it (Revoke) withdraws the Pass;
 * the reference token, which holds the data, can never move, so it alone proves nothing.
 */
export async function passIsActive(
  fetcher: { get(url: string): Promise<unknown> },
  scripts: EstelaScripts,
  passId: string,
): Promise<boolean> {
  if (!/^[0-9a-f]{56}$/.test(passId)) return false;
  try {
    const asset = (await fetcher.get(`assets/${scripts.pass.policyId}${LABEL_USER}${passId}`)) as {
      quantity?: string;
    };
    return BigInt(asset.quantity ?? "0") > 0n;
  } catch (error) {
    // Never minted: the provider answers 404. Any other failure is not an answer about the
    // Pass, so it must not be reported as "withdrawn".
    if (/404|not found/i.test(error instanceof Error ? error.message : JSON.stringify(error))) return false;
    throw error;
  }
}

/**
 * The route rule the chain checked when a Pass was issued: the Settings datum that the issuing
 * transaction read as a reference input. Rules can change later, so this is the one that counts
 * for that Pass. Null when the transaction or the rule cannot be found.
 */
export async function readRuleAtIssue(
  provider: EstelaProvider,
  settings: SettingsRef,
  txHash: string,
  routeId: string,
): Promise<Route | null> {
  if (!/^[0-9a-f]{64}$/.test(txHash)) return null;
  const tx = (await provider.get(`txs/${txHash}/utxos`)) as {
    inputs?: { reference?: boolean; inline_datum?: string | null; amount?: { unit: string }[] }[];
  };
  const unit = settings.policyId + settings.tokenName;
  const input = tx.inputs?.find((i) => i.reference === true && i.amount?.some((a) => a.unit === unit));
  if (!input?.inline_datum) return null;
  return decodeSettingsDatum(input.inline_datum).state.config.routes.find((r) => r.id === routeId) ?? null;
}

export class EstelaContract {
  private readonly provider: EstelaProvider;
  private readonly wallet: TxWallet;
  private readonly settings: SettingsRef;
  private readonly builder: TxBuilder;
  private readonly ttlMs: number;
  private readonly networkId: 0 | 1;
  readonly scripts: EstelaScripts;

  constructor(input: EstelaContractInput) {
    this.provider = input.provider;
    this.wallet = input.wallet;
    this.settings = input.settings;
    this.ttlMs = input.txTtlMs ?? TX_TTL_MS;
    this.builder = new TxBuilder({ network: input.network, provider: input.provider });
    this.networkId = networkConfig(input.network).networkId === 1 ? 1 : 0;
    this.scripts = deriveScripts(input.settings, this.networkId, input.faucetCap);
  }

  /** The payment key hash and address of the connected wallet. */
  private async identity(): Promise<{ keyHash: string; address: string }> {
    const { changeAddress } = await this.builder.readPayer(this.wallet);
    const { pubKeyHash } = deserializeAddress(changeAddress);
    if (!pubKeyHash) throw new Error("The wallet's change address has no payment key");
    return { keyHash: pubKeyHash, address: changeAddress };
  }

  /** The chain's "now" in whole seconds (POSIX ms): never ahead of the node's tip. */
  private async now(): Promise<number> {
    const block = await this.provider.get("blocks/latest");
    return alignDown(Number(block.time) * 1000);
  }

  // ---- tUSD faucet (devnet and preprod demo only) ----

  /** Mint `amount` base units of tUSD to the wallet. */
  async faucetMint(amount: bigint): Promise<BuiltTx> {
    return this.builder.build(
      [
        mint.plutus({
          script: { code: this.scripts.faucet.code, version: LANGUAGE_VERSION },
          redeemer: { data: vaultCreateRedeemer() },
          assets: { [TUSD_NAME_HEX]: amount },
        }),
      ],
      { payer: this.wallet },
    );
  }

  // ---- Everyday account ----

  /**
   * Send tUSD or ADA from the wallet to another wallet. The recipient must be a wallet
   * address on this network: a smart contract address is refused, because money sent there
   * without its datum can be locked for good. A transfer on chain cannot be undone.
   */
  async send(input: { to: string; asset: "tusd" | "ada"; amount: bigint }): Promise<BuiltTx> {
    const problem = recipientProblem(input.to, this.networkId);
    if (problem !== null) throw new DomainError(`The recipient cannot receive a transfer (${problem})`);
    if (input.amount <= 0n) throw new DomainError("The amount must be positive");
    if (input.asset === "ada" && input.amount < MIN_ADA_SEND) {
      throw new DomainError("Send at least 1 ADA: smaller outputs are refused by the ledger");
    }
    const value =
      input.asset === "ada"
        ? { lovelace: input.amount }
        : { lovelace: TOKEN_OUTPUT_LOVELACE, [this.scripts.tusdUnit]: input.amount };
    return this.builder.build([output({ address: cleanAddress(input.to), value, label: "transfer" })], {
      payer: this.wallet,
    });
  }

  /**
   * Send ADA to one wallet in a few separate outputs, in one transaction: a new account needs
   * an ADA-only output it can offer as collateral, apart from the one it spends.
   */
  async sendAdaSplit(input: { to: string; amounts: readonly bigint[] }): Promise<BuiltTx> {
    const problem = recipientProblem(input.to, this.networkId);
    if (problem !== null) throw new DomainError(`The recipient cannot receive a transfer (${problem})`);
    if (input.amounts.length === 0 || input.amounts.length > 5) throw new DomainError("Send between 1 and 5 outputs");
    if (input.amounts.some((a) => a < MIN_ADA_SEND)) {
      throw new DomainError("Send at least 1 ADA: smaller outputs are refused by the ledger");
    }
    const address = cleanAddress(input.to);
    return this.builder.build(
      input.amounts.map((lovelace) => output({ address, value: { lovelace }, label: "transfer" })),
      { payer: this.wallet },
    );
  }

  // ---- Deposits and Fuel ----

  /**
   * Create a deposit for `owner`: a new vault UTxO holding `amount` tUSD, locked for
   * `lockForMs` starting when the transaction can no longer be included earlier. Any wallet
   * can create a deposit for any owner (that is how a payer funds Fuel).
   *
   * With `payHolder`, the same transaction also pays tUSD to the holder: this is Fuel.
   */
  async createDeposit(input: {
    owner: string;
    routeId: string;
    amount: bigint;
    lockForMs: number;
    payHolder?: { address: string; amount: bigint };
  }): Promise<{ built: BuiltTx; lockStart: bigint; lockEnd: bigint }> {
    const from = await this.now();
    const until = from + this.ttlMs;
    // The deposit clock starts at the latest moment this transaction can be included, so
    // it can never be backdated (the validator requires lock_start >= validity upper bound).
    const lockStart = BigInt(until);
    const lockEnd = lockStart + BigInt(input.lockForMs);

    const parts = [
      mint.plutus({
        script: { code: this.scripts.vault.code, version: LANGUAGE_VERSION },
        redeemer: { data: vaultCreateRedeemer() },
        assets: { [DEPOSIT_TOKEN_HEX]: 1n },
      }),
      output({
        address: this.scripts.vault.address,
        value: {
          lovelace: SCRIPT_OUTPUT_LOVELACE,
          [this.scripts.depositUnit]: 1n,
          [this.scripts.tusdUnit]: input.amount,
        },
        datum: {
          type: "inline",
          data: encodeDepositDatum({
            owner: input.owner,
            routeId: input.routeId,
            lockStart,
            lockEnd,
          }),
        },
        label: "deposit",
      }),
      ...(input.payHolder && input.payHolder.amount > 0n
        ? [
            output({
              address: input.payHolder.address,
              value: {
                lovelace: TOKEN_OUTPUT_LOVELACE,
                [this.scripts.tusdUnit]: input.payHolder.amount,
              },
            }),
          ]
        : []),
      validity({ from, until }),
    ];

    const built = await this.builder.build(parts, { payer: this.wallet });
    return { built, lockStart, lockEnd };
  }

  /**
   * Fuel: pay `total` tUSD to a holder, sending `fuelBps` of it (basis points) into a new
   * deposit for the route and the rest to the holder's wallet, in one transaction.
   */
  async fuelPayment(input: {
    holder: { keyHash: string; address: string };
    routeId: string;
    total: bigint;
    fuelBps: number;
    lockForMs: number;
  }) {
    const { toVault, toHolder } = splitFuel(input.total, input.fuelBps);
    return this.createDeposit({
      owner: input.holder.keyHash,
      routeId: input.routeId,
      amount: toVault,
      lockForMs: input.lockForMs,
      payHolder: { address: input.holder.address, amount: toHolder },
    });
  }

  /** The deposits in the vault, optionally only those of `owner`. */
  async fetchDeposits(owner?: string): Promise<(Deposit & { utxo: UTxO })[]> {
    return fetchVaultDeposits(this.provider, this.scripts, owner);
  }

  /** Withdraw deposits whose lock has ended. Burns their deposit tokens. */
  async withdraw(deposits: readonly (Deposit & { utxo: UTxO })[]): Promise<BuiltTx> {
    if (deposits.length === 0) throw new Error("Nothing to withdraw");
    const { keyHash } = await this.identity();
    const from = await this.now();
    const parts = [
      ...deposits.map((d) =>
        spend.plutus({
          utxo: d.utxo,
          script: { code: this.scripts.vault.code, version: LANGUAGE_VERSION },
          redeemer: { data: vaultSpendRedeemer() },
        }),
      ),
      mint.plutus({
        script: { code: this.scripts.vault.code, version: LANGUAGE_VERSION },
        redeemer: { data: vaultBurnRedeemer() },
        assets: { [DEPOSIT_TOKEN_HEX]: -BigInt(deposits.length) },
      }),
      guard.pubKey({ keyHash }),
      validity({ from }),
    ];
    return this.builder.build(parts, { payer: this.wallet });
  }

  // ---- Settings ----

  /** The configuration currently stored in the Settings UTxO. */
  async readConfig(): Promise<EstelaConfig> {
    const utxo = await findSettingsUtxo(this.provider, this.settings);
    if (utxo === undefined) throw new Error("Settings UTxO not found on chain");
    return decodeSettingsDatum(utxo.output.plutusData!).state.config;
  }

  // ---- Estela Pass ----

  /**
   * Build the transaction that issues an Estela Pass for `routeId`, using the wallet's
   * seasoned deposits. Fails with a clear message when the wallet is not eligible yet;
   * the validator would reject it anyway.
   */
  async mintPass(
    routeId: string,
    options: { assumeSeasoned?: boolean } = {},
  ): Promise<{
    built: BuiltTx;
    passId: string;
    facts: PassFacts;
    route: Route;
  }> {
    const { keyHash, address } = await this.identity();
    const settingsUtxo = await findSettingsUtxo(this.provider, this.settings);
    if (settingsUtxo === undefined) throw new Error("Settings UTxO not found on chain");
    const config = decodeSettingsDatum(settingsUtxo.output.plutusData!).state.config;
    if (config.paused) throw new Error("The protocol is paused: no new Passes can be issued");
    const route = config.routes.find((r) => r.id === routeId);
    if (route === undefined) throw new Error(`Unknown route "${routeId}"`);

    const from = await this.now();
    const until = from + this.ttlMs;
    const deposits = await this.fetchDeposits(keyHash);
    // `assumeSeasoned` is for tests of the on-chain rules: it counts every deposit as if it
    // had aged enough, so the validator is what rejects the transaction.
    const lower = options.assumeSeasoned ? BigInt(until) * 2n : BigInt(from);
    const eligibility = passEligibility(deposits, route, keyHash, lower, BigInt(until));
    if (!eligibility.eligible || eligibility.oldestStart === null) {
      throw new Error(
        `Not eligible yet: ${eligibility.missing} more base units must be saved and aged`,
      );
    }
    const counted = eligibility.counted as (Deposit & { utxo: UTxO })[];

    // The seed UTxO names the Pass and makes it unique: it is spent by this transaction.
    const { utxos } = await this.builder.readPayer(this.wallet);
    const seed = utxos[0];
    if (seed === undefined) throw new Error("No UTxOs found in the wallet");
    const names = passNames({ txHash: seed.txHash, outputIndex: seed.outputIndex });

    const facts: PassFacts = {
      routeId,
      owner: keyHash,
      amount: eligibility.amount,
      oldestStart: eligibility.oldestStart,
      issuedAt: BigInt(from),
    };

    const parts = [
      spend.pubKey({ utxo: seed, label: "seed" }),
      referenceInput({ utxo: settingsUtxo, label: "settings" }),
      ...counted.map((d, i) => referenceInput({ utxo: d.utxo, label: `deposit${i}` })),
      mint.plutus({
        script: { code: this.scripts.pass.code, version: LANGUAGE_VERSION },
        redeemer: {
          data: passIssueRedeemer({
            owner: keyHash,
            routeId,
            seed: { txHash: seed.txHash, outputIndex: seed.outputIndex },
          }),
        },
        assets: { [names.reference]: 1n, [names.user]: 1n },
      }),
      // The reference token and its CIP-68 datum sit at the pass script, which can never be spent.
      output({
        address: this.scripts.pass.address,
        value: {
          lovelace: TOKEN_OUTPUT_LOVELACE,
          [this.scripts.pass.policyId + names.reference]: 1n,
        },
        datum: { type: "inline", data: encodePassDatum(facts) },
        label: "passReference",
      }),
      output({
        address,
        value: {
          lovelace: TOKEN_OUTPUT_LOVELACE,
          [this.scripts.pass.policyId + names.user]: 1n,
        },
      }),
      guard.pubKey({ keyHash }),
      validity({ from, until }),
    ];

    const built = await this.builder.build(parts, { payer: this.wallet });
    return { built, passId: names.id, facts, route };
  }

  /** Read a Pass from the chain by its id (28 bytes, hex). Null if it does not exist. */
  async readPass(passId: string): Promise<PassFacts | null> {
    return (await readPassFacts(this.provider, this.scripts, passId))?.facts ?? null;
  }

  /** Burn a Pass the wallet holds (revoke). The reference token stays, locked forever. */
  async revokePass(passId: string): Promise<BuiltTx> {
    return this.builder.build(
      [
        mint.plutus({
          script: { code: this.scripts.pass.code, version: LANGUAGE_VERSION },
          redeemer: { data: passRevokeRedeemer() },
          assets: { [LABEL_USER + passId]: -1n },
        }),
      ],
      { payer: this.wallet },
    );
  }
}
