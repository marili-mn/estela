import { stringToHex } from "@meshsdk/core";

import { TUSD_NAME_HEX, tusdPolicyId } from "./estela.js";
import type { Route } from "./domain/types.js";

// Demo routes for devnet and preprod. Amounts are in tUSD base units (6 decimals): the official
// requirement in `data/destinations.json`, converted to US dollars at the reference rate in
// `data/fx-rates.json` (ECB, 11 Dec 2026) and rounded up to the next hundred. The holding
// periods are minutes instead of days so a reviewer can complete the whole flow in one sitting.

const TUSD = 1_000_000n;
const MINUTE = 60_000n;

export function demoRoutes(): Route[] {
  const asset = { assetPolicy: tusdPolicyId(), assetName: TUSD_NAME_HEX };
  return [
    // Australia Working Holiday: AUD 5,000 ≈ USD 3,267. Held 2 min.
    { id: "au-work-holiday-462", minAmount: 3_300n * TUSD, seasoningMs: 2n * MINUTE, ...asset },
    // UK Student: GBP 1,203 a month for up to 9 months, GBP 10,827 ≈ USD 14,029, held 28 days
    // in real life. Held 3 min.
    { id: "gb-student", minAmount: 14_100n * TUSD, seasoningMs: 3n * MINUTE, ...asset },
    // Portugal D8 digital nomad: an income of EUR 3,680 a month ≈ USD 3,982; the demo asks for
    // one month of it saved. Held 4 min.
    { id: "pt-digital-nomad", minAmount: 4_000n * TUSD, seasoningMs: 4n * MINUTE, ...asset },
    // Germany Opportunity Card: a year of EUR 1,091 a month, EUR 13,092 ≈ USD 14,166. Held 3 min.
    { id: "de-opportunity-card", minAmount: 14_200n * TUSD, seasoningMs: 3n * MINUTE, ...asset },
    // South Korea Working Holiday: USD 3,000, so tUSD matches it one to one. Held 2 min.
    { id: "kr-working-holiday", minAmount: 3_000n * TUSD, seasoningMs: 2n * MINUTE, ...asset },
  ];
}

/** Hex of a route id, as it is stored on-chain. */
export const routeIdHex = (id: string) => stringToHex(id);
