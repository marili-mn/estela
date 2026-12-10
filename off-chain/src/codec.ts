import { type Data, deserializeDatum, mConStr0, mConStr1, stringToHex } from "@meshsdk/core";

import type { EstelaConfig, Route } from "./domain/types.js";

// Plutus data encoding of the on-chain types (on-chain/lib/estela/types.ak). Strings given
// to Mesh as `Data` are hex bytes, so text is converted with `stringToHex` first.

/** CIP-68 labels: 100 for the reference token, 222 for the user token. */
export const LABEL_REFERENCE = "000643b0";
export const LABEL_USER = "000de140";

/** Name of the token that marks a deposit as authentic (hex of "deposit"). */
export const DEPOSIT_TOKEN_HEX = stringToHex("deposit");

type PlutusJson = {
  constructor?: number | bigint;
  fields?: PlutusJson[];
  int?: number | bigint | string;
  bytes?: string;
  list?: PlutusJson[];
  map?: { k: PlutusJson; v: PlutusJson }[];
};

// ---- small decoders (every JS object inherits `constructor`, so check its type) ----

function constrIndex(value: PlutusJson | undefined): number | null {
  const index = value?.constructor;
  return typeof index === "number" || typeof index === "bigint" ? Number(index) : null;
}

function field(value: PlutusJson | undefined, index: number, what: string): PlutusJson {
  const found = value?.fields?.[index];
  if (found === undefined) throw new Error(`Malformed ${what}: missing field ${index}`);
  return found;
}

function bytesOf(value: PlutusJson | undefined, what: string): string {
  if (typeof value?.bytes !== "string") throw new Error(`Malformed ${what}: expected bytes`);
  return value.bytes;
}

function intOf(value: PlutusJson | undefined, what: string): bigint {
  if (value?.int === undefined) throw new Error(`Malformed ${what}: expected an integer`);
  return BigInt(value.int);
}

function hexToText(hex: string): string {
  return new TextDecoder().decode(Buffer.from(hex, "hex"));
}

// ---- Route and settings ----

export function encodeRoute(route: Route): Data {
  return mConStr0([
    stringToHex(route.id),
    route.minAmount,
    route.seasoningMs,
    route.assetPolicy,
    route.assetName,
  ]);
}

export function decodeRoute(value: PlutusJson): Route {
  return {
    id: hexToText(bytesOf(field(value, 0, "route"), "route id")),
    minAmount: intOf(field(value, 1, "route"), "route min amount"),
    seasoningMs: intOf(field(value, 2, "route"), "route seasoning"),
    assetPolicy: bytesOf(field(value, 3, "route"), "route asset policy"),
    assetName: bytesOf(field(value, 4, "route"), "route asset name"),
  };
}

/**
 * `EstelaSettings { config: EstelaConfig { pause, routes } }` as Plutus data:
 * `Constr 0 [Constr 0 [Bool, List<Route>]]`, where False is `Constr 0 []` and True is
 * `Constr 1 []`. The single-field outer record is what `settings_typed` requires.
 */
export function encodeSettings(config: EstelaConfig): Data {
  return mConStr0([
    mConStr0([config.paused ? mConStr1([]) : mConStr0([]), config.routes.map(encodeRoute)]),
  ]);
}

export function decodeSettings(value: PlutusJson | undefined): EstelaConfig {
  if (constrIndex(value) !== 0) throw new Error("Settings value is not an EstelaSettings record");
  const config = field(value, 0, "settings");
  const flag = constrIndex(field(config, 0, "config"));
  if (flag !== 0 && flag !== 1) throw new Error("Settings pause flag is not a Bool");
  const routes = field(config, 1, "config").list ?? [];
  return { paused: flag === 1, routes: routes.map(decodeRoute) };
}

// ---- Deposits ----

export type DepositDatum = {
  owner: string;
  routeId: string;
  lockStart: bigint;
  lockEnd: bigint;
};

export function encodeDepositDatum(datum: DepositDatum): Data {
  return mConStr0([datum.owner, stringToHex(datum.routeId), datum.lockStart, datum.lockEnd]);
}

export function decodeDepositDatum(cbor: string): DepositDatum {
  const json = deserializeDatum<PlutusJson>(cbor);
  return {
    owner: bytesOf(field(json, 0, "deposit"), "deposit owner"),
    routeId: hexToText(bytesOf(field(json, 1, "deposit"), "deposit route")),
    lockStart: intOf(field(json, 2, "deposit"), "deposit lock start"),
    lockEnd: intOf(field(json, 3, "deposit"), "deposit lock end"),
  };
}

/** Redeemers of the `vault` mint handler: `Create` and `Burn`. */
export const vaultCreateRedeemer = (): Data => mConStr0([]);
export const vaultBurnRedeemer = (): Data => mConStr1([]);
/** The vault spend handler ignores its redeemer. */
export const vaultSpendRedeemer = (): Data => mConStr0([]);

// ---- Pass ----

/** The seed UTxO that names a Pass, as the on-chain `OutputReference`. */
export type Seed = { txHash: string; outputIndex: number };

export function passIssueRedeemer(input: { owner: string; routeId: string; seed: Seed }): Data {
  return mConStr0([
    input.owner,
    stringToHex(input.routeId),
    mConStr0([input.seed.txHash, input.seed.outputIndex]),
  ]);
}

export const passRevokeRedeemer = (): Data => mConStr1([]);

/**
 * The names of the two Pass tokens. Both end with 28 bytes taken from the seed UTxO:
 * 27 bytes of its transaction id plus its index as one byte (the same derivation as
 * `pass.ak`). Names are hex, label included.
 */
export function passNames(seed: Seed): { id: string; reference: string; user: string } {
  if (!Number.isInteger(seed.outputIndex) || seed.outputIndex < 0 || seed.outputIndex > 255) {
    throw new Error("The seed UTxO index must fit in one byte");
  }
  const id = seed.txHash.slice(0, 54) + seed.outputIndex.toString(16).padStart(2, "0");
  return { id, reference: LABEL_REFERENCE + id, user: LABEL_USER + id };
}

export type PassFacts = {
  routeId: string;
  owner: string;
  amount: bigint;
  oldestStart: bigint;
  issuedAt: bigint;
};

/** The CIP-68 datum of the Pass reference output. Must equal what the policy computes. */
export function encodePassDatum(facts: PassFacts): Data {
  return mConStr0([
    new Map<Data, Data>([[stringToHex("name"), stringToHex("Estela Pass")]]),
    1,
    mConStr0([
      stringToHex(facts.routeId),
      facts.owner,
      facts.amount,
      facts.oldestStart,
      facts.issuedAt,
    ]),
  ]);
}

export function decodePassDatum(cbor: string): PassFacts {
  const json = deserializeDatum<PlutusJson>(cbor);
  const extra = field(json, 2, "pass");
  return {
    routeId: hexToText(bytesOf(field(extra, 0, "pass extra"), "pass route")),
    owner: bytesOf(field(extra, 1, "pass extra"), "pass owner"),
    amount: intOf(field(extra, 2, "pass extra"), "pass amount"),
    oldestStart: intOf(field(extra, 3, "pass extra"), "pass oldest start"),
    issuedAt: intOf(field(extra, 4, "pass extra"), "pass issued at"),
  };
}
