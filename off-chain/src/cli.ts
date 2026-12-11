import { mkdirSync, writeFileSync } from "node:fs";

import { type BuiltTx, deserializeAddress } from "@meshsdk/core";

import { demoRoutes } from "./demo.js";
import { formatUnits, parseUnits } from "./domain/money.js";
import { readiness } from "./domain/readiness.js";
import type { Route } from "./domain/types.js";
import { EstelaContract, TUSD_DECIMALS } from "./estela.js";
import {
  createWalletFromEnv,
  type EstelaEnv,
  loadDeployment,
  loadEnv,
  resolveNetwork,
  saveDeployment,
  waitForTx,
  waitUntil,
} from "./node.js";
import { chainTime, launchSettings, ProtocolSettings } from "./settings.js";

// Developer CLI. Run through `just` in this folder (see the Justfile). It connects to a
// local devnet when INDEXER_URL is set in ../.env, otherwise to a hosted Blockfrost API
// (DEMETER_API_KEY or BLOCKFROST_PROJECT_ID).

const fmt = (amount: bigint) => `${formatUnits(amount, TUSD_DECIMALS)} tUSD`;

/**
 * Public chain data only (a seed UTxO, a key hash, the route ids). It is committed so the
 * frontend and anyone reviewing can find this deployment.
 */
function writePublicDeployment(network: string, settings: unknown, routeIds: string[]): string {
  const publicFile = `../deployments/${network}.json`;
  mkdirSync("../deployments", { recursive: true });
  writeFileSync(publicFile, `${JSON.stringify({ network, settings, routeIds }, null, 2)}\n`);
  return publicFile;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function requireEnv(): EstelaEnv {
  const result = loadEnv();
  if (!result.ok) {
    fail(
      `Missing configuration: ${result.missing.join(", ")}.\n` +
        "See .env.example (secrets go in .env.local, never in the committed .env).",
    );
  }
  return result.env;
}

async function submit(provider: Parameters<typeof waitForTx>[0], built: BuiltTx, address?: string) {
  await built.sign();
  await built.submit();
  await waitForTx(provider, built.txHash, address);
  console.log(`  tx ${built.txHash}`);
}

async function connect() {
  const env = requireEnv();
  const { wallet, provider } = await createWalletFromEnv(env);
  const network = await resolveNetwork(env, provider);
  const address = await wallet.getChangeAddress();
  return { env, wallet, provider, network, address };
}

async function settingsAndContract() {
  const ctx = await connect();
  const deployment = loadDeployment();
  if (deployment === null) fail("No settings.json yet. Run `just settings-init` first.");
  const settings = new ProtocolSettings({ ...ctx, deployment });
  const estela = new EstelaContract({ ...ctx, settings: settings.ref });
  return { ...ctx, deployment, settings, estela };
}

const commands: Record<string, (args: string[]) => Promise<void>> = {
  async status() {
    const { settings, estela, wallet, address, provider } = await settingsAndContract();
    const state = await settings.read();
    const keyHash = deserializeAddress(address).pubKeyHash;
    console.log(`Wallet     ${address}`);
    console.log(`Paused     ${state.config.paused}`);
    console.log(`Routes     ${state.config.routes.map((r) => r.id).join(", ") || "none"}`);
    console.log(`Vault      ${estela.scripts.vault.address}`);
    console.log(`Pass       ${estela.scripts.pass.address}`);
    console.log(`tUSD       ${estela.scripts.tusdUnit}`);
    const balance = (await wallet.getBalance()).find((a) => a.unit === estela.scripts.tusdUnit);
    console.log(`Balance    ${fmt(BigInt(balance?.quantity ?? "0"))}`);
    const now = BigInt(await chainTime(provider));
    const deposits = await estela.fetchDeposits(keyHash);
    for (const route of state.config.routes) {
      const r = readiness(deposits, route, keyHash, now);
      console.log(
        `  ${route.id.padEnd(20)} ${r.stage.padEnd(10)} saved ${fmt(r.saved)} / ${fmt(r.required)} (${r.progressBps / 100}%)`,
      );
    }
  },

  async "settings-init"() {
    const { env, wallet, provider, network, address } = await connect();
    const routes = demoRoutes();
    console.log(`Launching Settings with ${routes.length} demo routes ...`);
    const { built, deployment } = await launchSettings({
      provider,
      wallet,
      network,
      config: { paused: false, routes },
      applyDelay: 0,
    });
    await submit(provider, built, address);
    saveDeployment(deployment);
    const publicFile = writePublicDeployment(env.network, deployment, routes.map((r) => r.id));
    console.log(`Saved settings.json and ${publicFile} (${env.network}).`);
  },

  // Bring the live Settings routes in line with demoRoutes(): a route whose rule changed is
  // updated, a missing one is added, and a live route that is not a demo route is kept as it
  // is. Proposes the change, waits for the apply delay, then applies it.
  async "routes-sync"() {
    const { env, settings, provider, address, deployment } = await settingsAndContract();
    const state = await settings.read();
    const wanted = new Map(demoRoutes().map((r) => [r.id, r]));
    const same = (a: Route, b: Route) =>
      a.minAmount === b.minAmount &&
      a.seasoningMs === b.seasoningMs &&
      a.assetPolicy === b.assetPolicy &&
      a.assetName === b.assetName;
    const changed = state.config.routes.filter((r) => wanted.has(r.id) && !same(r, wanted.get(r.id)!));
    const live = new Set(state.config.routes.map((r) => r.id));
    const added = [...wanted.values()].filter((r) => !live.has(r.id));
    if (changed.length === 0 && added.length === 0) {
      console.log("Settings already matches the demo routes.");
      return;
    }
    const routes = [...state.config.routes.map((r) => wanted.get(r.id) ?? r), ...added];
    for (const r of changed) {
      console.log(`Updating ${r.id}: ${fmt(r.minAmount)} → ${fmt(wanted.get(r.id)!.minAmount)}`);
    }
    if (added.length > 0) console.log(`Adding ${added.map((r) => r.id).join(", ")} ...`);
    const proposal = await settings.propose({ ...state.config, routes });
    await submit(provider, proposal.built, address);
    await waitUntil(provider, proposal.applyAfter);
    await submit(provider, await settings.apply(), address);
    const now = (await settings.read()).config.routes.map((r) => r.id);
    const publicFile = writePublicDeployment(env.network, deployment, now);
    console.log(`Routes now: ${now.join(", ")}. Updated ${publicFile}.`);
  },

  async pause() {
    const { settings, provider, address } = await settingsAndContract();
    const proposal = await settings.proposePaused(true);
    await submit(provider, proposal.built, address);
    await waitUntil(provider, proposal.applyAfter);
    await submit(provider, await settings.apply(), address);
    console.log("Protocol paused: no new Passes can be issued.");
  },

  async unpause() {
    const { settings, provider, address } = await settingsAndContract();
    const proposal = await settings.proposePaused(false);
    await submit(provider, proposal.built, address);
    await waitUntil(provider, proposal.applyAfter);
    await submit(provider, await settings.apply(), address);
    console.log("Protocol live again.");
  },

  async faucet([amount]) {
    if (!amount) fail("Usage: faucet <tUSD amount>, e.g. faucet 1000");
    const { estela, provider, address } = await settingsAndContract();
    await submit(provider, await estela.faucetMint(parseUnits(amount, TUSD_DECIMALS)), address);
    console.log(`Minted ${amount} tUSD.`);
  },

  async deposit([routeId, amount, minutes]) {
    if (!routeId || !amount || !minutes) fail("Usage: deposit <route> <tUSD amount> <lock minutes>");
    const { estela, provider, address } = await settingsAndContract();
    const owner = deserializeAddress(address).pubKeyHash;
    const { built } = await estela.createDeposit({
      owner,
      routeId,
      amount: parseUnits(amount, TUSD_DECIMALS),
      lockForMs: Number(minutes) * 60_000,
    });
    await submit(provider, built, address);
  },

  async pass([routeId]) {
    if (!routeId) fail("Usage: pass <route>");
    const { estela, provider, address } = await settingsAndContract();
    const { built, passId, facts } = await estela.mintPass(routeId);
    await submit(provider, built, address);
    console.log(`Estela Pass issued: ${passId}`);
    console.log(`  route ${facts.routeId}, counted ${fmt(facts.amount)}`);
  },

  /** Pay someone with Fuel, as a client would: `pay <address> <routeId> <amount> [fuel%] [minutes]`. */
  async pay([to, routeId, amount, fuelPercent = "20", minutes = "60"]) {
    if (!to || !routeId || !amount) fail("Usage: pay <address> <routeId> <amount tUSD> [fuel %] [lock minutes]");
    const { estela, provider, address } = await settingsAndContract();
    const holderKeyHash = deserializeAddress(to).pubKeyHash;
    if (!holderKeyHash) fail("That address has no payment key.");
    const { built } = await estela.fuelPayment({
      holder: { keyHash: holderKeyHash, address: to },
      routeId,
      total: parseUnits(amount, TUSD_DECIMALS),
      fuelBps: Math.round(Number(fuelPercent) * 100),
      lockForMs: Number(minutes) * 60_000,
    });
    await submit(provider, built, address);
    console.log(`Paid ${amount} tUSD to ${to.slice(0, 20)}… (${fuelPercent}% to the vault)`);
  },

  async withdraw() {
    const { estela, provider, address } = await settingsAndContract();
    const owner = deserializeAddress(address).pubKeyHash;
    const now = BigInt(await chainTime(provider));
    const unlocked = (await estela.fetchDeposits(owner)).filter((d) => d.lockEnd <= now);
    if (unlocked.length === 0) fail("No deposits are unlocked yet.");
    await submit(provider, await estela.withdraw(unlocked), address);
    console.log(`Withdrew ${unlocked.length} deposit(s).`);
  },
};

const [command, ...args] = process.argv.slice(2);
const run = command ? commands[command] : undefined;
if (!run) fail(`Usage: cli <${Object.keys(commands).join("|")}>`);
run(args).catch((error) => fail(error instanceof Error ? error.message : String(error)));
