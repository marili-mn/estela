import { readFile } from "node:fs/promises";
import path from "node:path";

import { type Destination, type FxRates, parseDestinations, parseFxRates, type SettingsDeployment } from "estela-off-chain";

import { networkName } from "./chain";

// The deployment is public chain data (a seed UTxO, a key hash and the route ids), written
// by `just -f off-chain/Justfile settings-init` to deployments/<network>.json and committed.

export type Deployment = {
  network: "preview" | "preprod" | "mainnet";
  settings: SettingsDeployment;
  routeIds: string[];
};

const root = () => path.join(process.cwd(), "..");

export async function loadDeployment(): Promise<Deployment> {
  const network = networkName();
  const file = path.join(root(), "deployments", `${network}.json`);
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch {
    throw new Error(`Estela is not deployed on ${network} yet (missing deployments/${network}.json)`);
  }
  const data = JSON.parse(raw) as Deployment;
  if (data.network !== network || !Array.isArray(data.routeIds) || !data.settings?.authKeyHash) {
    throw new Error(`deployments/${network}.json is not valid`);
  }
  return data;
}

/**
 * Destination records validated against the schema: only `ids` when given, otherwise all of
 * them (every destination can be planned; only the deployment's routes can issue a Pass).
 */
export async function loadDestinations(ids?: readonly string[]): Promise<Destination[]> {
  const raw = await readFile(path.join(root(), "data", "destinations.json"), "utf8");
  const all = parseDestinations(JSON.parse(raw));
  return ids === undefined ? all : all.filter((d) => ids.includes(d.id));
}

/** Reference exchange rates with their official sources (only for showing amounts in USD). */
export async function loadFxRates(): Promise<FxRates> {
  const raw = await readFile(path.join(root(), "data", "fx-rates.json"), "utf8");
  return parseFxRates(JSON.parse(raw));
}
