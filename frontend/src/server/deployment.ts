import { type Destination, type FxRates, parseDestinations, parseFxRates, type SettingsDeployment } from "estela-off-chain";

// Repository data, imported so the bundler puts it inside the build: a hosted server has no
// files outside the app, so nothing here is read from disk at run time.
import destinationsFile from "../../../data/destinations.json";
import fxFile from "../../../data/fx-rates.json";
import preprodFile from "../../../deployments/preprod.json";

import { networkName } from "./chain";

// The deployment is public chain data (a seed UTxO, a key hash and the route ids), written
// by `just -f off-chain/Justfile settings-init` to deployments/<network>.json and committed.

export type Deployment = {
  network: "preview" | "preprod" | "mainnet";
  settings: SettingsDeployment;
  routeIds: string[];
};

const DEPLOYMENTS: Partial<Record<Deployment["network"], unknown>> = { preprod: preprodFile };

export async function loadDeployment(): Promise<Deployment> {
  const network = networkName();
  const data = DEPLOYMENTS[network] as Deployment | undefined;
  if (data === undefined) {
    throw new Error(`Estela is not deployed on ${network} yet (missing deployments/${network}.json)`);
  }
  if (data.network !== network || !Array.isArray(data.routeIds) || !data.settings?.authKeyHash) {
    throw new Error(`deployments/${network}.json is not valid`);
  }
  return data;
}

// Validated once, on first use: a broken data file must fail loudly, never show a wrong rule.
let destinations: Destination[] | null = null;
let fx: FxRates | null = null;

/**
 * Destination records validated against the schema: only `ids` when given, otherwise all of
 * them (every destination can be planned; only the deployment's routes can issue a Pass).
 */
export async function loadDestinations(ids?: readonly string[]): Promise<Destination[]> {
  destinations ??= parseDestinations(destinationsFile);
  return ids === undefined ? destinations : destinations.filter((d) => ids.includes(d.id));
}

/** Reference exchange rates with their official sources (only for showing amounts in USD). */
export async function loadFxRates(): Promise<FxRates> {
  fx ??= parseFxRates(fxFile);
  return fx;
}
