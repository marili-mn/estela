// Pure domain types. No Cardano or Mesh imports: this layer runs unchanged in tests,
// on the server and in the browser.

/** A financial rule of one route (destination and visa type). Mirrors the on-chain `Route`. */
export type Route = {
  /** e.g. "au-working-holiday" */
  id: string;
  /** Minimum amount, in base units of the route asset. */
  minAmount: bigint;
  /** Minimum time a deposit must have been locked, in ms. */
  seasoningMs: bigint;
  assetPolicy: string;
  /** Hex asset name. */
  assetName: string;
};

/** Configuration stored in the Settings UTxO. */
export type EstelaConfig = {
  /** Emergency stop for new Passes. Withdrawals are never paused. */
  paused: boolean;
  routes: Route[];
};

export type OutRef = { txHash: string; outputIndex: number };

/** A deposit in the vault. Times are POSIX ms. */
export type Deposit = {
  /** Payment key hash of the owner. */
  owner: string;
  routeId: string;
  lockStart: bigint;
  lockEnd: bigint;
  /** Amount of the accepted asset, in base units. */
  amount: bigint;
  ref: OutRef;
};
