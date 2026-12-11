import { stringToHex } from "@meshsdk/core";

import { TUSD_NAME_HEX, tusdPolicyId } from "./estela.js";
import type { Route } from "./domain/types.js";

// Demo routes for devnet and preprod. Amounts are in tUSD base units (6 decimals) and are
// simplified stand-ins for the real requirements in `data/` (which carry their official
// sources and original currencies). The holding periods are minutes instead of days so a
// reviewer can complete the whole flow in one sitting.

const TUSD = 1_000_000n;
const MINUTE = 60_000n;

export function demoRoutes(): Route[] {
  const asset = { assetPolicy: tusdPolicyId(), assetName: TUSD_NAME_HEX };
  return [
    // Australia Working Holiday: about AUD 5,000 plus a flight. Demo: 5,000 tUSD for 2 min.
    { id: "au-work-holiday-462", minAmount: 5_000n * TUSD, seasoningMs: 2n * MINUTE, ...asset },
    // UK Student: funds held for 28 consecutive days. Demo: 3 min.
    { id: "gb-student", minAmount: 8_000n * TUSD, seasoningMs: 3n * MINUTE, ...asset },
    // Portugal D8 digital nomad: income for 3 months. Demo: 4 min.
    { id: "pt-digital-nomad", minAmount: 4_000n * TUSD, seasoningMs: 4n * MINUTE, ...asset },
    // Germany Opportunity Card: a blocked account of EUR 1,091 a month, a year of it
    // (EUR 13,092). Demo: the same figure in tUSD, held 3 min.
    { id: "de-opportunity-card", minAmount: 13_092n * TUSD, seasoningMs: 3n * MINUTE, ...asset },
    // South Korea Working Holiday: USD 3,000 in savings, so tUSD matches it one to one. Demo: 2 min.
    { id: "kr-working-holiday", minAmount: 3_000n * TUSD, seasoningMs: 2n * MINUTE, ...asset },
  ];
}

/** Hex of a route id, as it is stored on-chain. */
export const routeIdHex = (id: string) => stringToHex(id);
