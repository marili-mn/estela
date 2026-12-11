import { existsSync } from "node:fs";

import { config as loadDotenv } from "dotenv";
import { type BuiltTx, MeshWallet, YaciProvider } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import { hasBundledBlueprint } from "./blueprint.js";
import { DEMO_FAUCET_CAP, EstelaContract, tusdPolicyId } from "./estela.js";
import { resolveNetwork, waitForTx, waitUntil } from "./node.js";
import { launchSettings, ProtocolSettings } from "./settings.js";
import type { Route } from "./domain/types.js";

// End-to-end test of the whole Estela flow against a real local devnet (Yaci DevKit):
// launch Settings with a route, mint tUSD, save through Fuel, be refused a Pass while
// the money is too young, get a Pass once it has aged, and withdraw only after the lock.
// It runs ONLY when a devnet is available and the on-chain blueprint has been built:
//
//   • INDEXER_URL: written to ../.env by `just -f devnet/Justfile dev`, or exported by the
//     devnet component's ephemeral `just test`.
//   • a bundled blueprint, produced by the on-chain `just build`.
//
// Otherwise it skips, so `just test` stays green with no devnet. Files ending in
// `.test.ts` are excluded from the library build.

for (const path of ["../.env", ".env.local", ".env"]) {
  if (existsSync(path)) loadDotenv({ path, override: false });
}

const indexerUrl = (process.env.INDEXER_URL ?? "").trim();
const adminUrl = (process.env.YACI_ADMIN_URL ?? "http://localhost:10000").trim();
const canRun = indexerUrl !== "" && hasBundledBlueprint();

// When set (by the devnet smoke test), a skip is a failure, but only once a devnet is live.
const requireDevnet = (process.env.CARDANO_INIT_REQUIRE_DEVNET ?? "").trim() !== "";

if (requireDevnet && indexerUrl !== "" && !hasBundledBlueprint()) {
  describe("Estela on a Yaci devnet", () => {
    it("must run under CARDANO_INIT_REQUIRE_DEVNET (devnet is live)", () => {
      throw new Error("Devnet is live but no bundled blueprint: build the on-chain component first.");
    });
  });
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function submit(built: BuiltTx): Promise<string> {
  await built.sign();
  await built.submit();
  return built.txHash;
}

async function poll<T>(fn: () => Promise<T>, ok: (v: T) => boolean, tries = 60, ms = 1000): Promise<T> {
  let last!: T;
  for (let i = 0; i < tries; i++) {
    last = await fn();
    if (ok(last)) return last;
    await wait(ms);
  }
  throw new Error("timed out waiting for the devnet to reach the expected state");
}

const SEASONING_MS = 12_000n;
const TTL_MS = 15_000;

(canRun ? describe : describe.skip)("Estela on a Yaci devnet", () => {
  it("lets a holder save, earn a Pass and withdraw, and refuses everything else", async () => {
    const provider = new YaciProvider(indexerUrl, adminUrl);

    // A fresh throwaway wallet funded by the devnet faucet. (Yaci's topup unit is ADA.)
    const brewed = MeshWallet.brew();
    const words = Array.isArray(brewed) ? brewed : String(brewed).split(" ");
    const wallet = new MeshWallet({
      networkId: 0,
      fetcher: provider,
      submitter: provider,
      key: { type: "mnemonic", words },
    });
    await wallet.init();
    const address = await wallet.getChangeAddress();
    await provider.addressTopup(address, "10"); // collateral
    await provider.addressTopup(address, "10000");
    await provider.addressTopup(address, "10000");
    await poll(
      () => provider.fetchAddressUTxOs(address),
      (utxos) => utxos.length >= 3,
    );

    const network = await resolveNetwork(
      { network: "preview", networkId: 0, provider: { kind: "yaci", url: indexerUrl, adminUrl }, mnemonic: words },
      provider,
    );
    const common = { provider, wallet, network };

    // One route: save at least 500 base units of tUSD and let them age 12 s.
    const route: Route = {
      id: "au-working-holiday",
      minAmount: 500n,
      seasoningMs: SEASONING_MS,
      assetPolicy: tusdPolicyId(),
      assetName: "74555344",
    };

    const launch = await launchSettings({ ...common, config: { paused: false, routes: [route] }, applyDelay: 0 });
    await waitForTx(provider, await submit(launch.built));
    const settings = new ProtocolSettings({ ...common, deployment: launch.deployment });
    expect((await settings.read()).config.routes).toEqual([route]);

    const estela = new EstelaContract({ ...common, settings: settings.ref, txTtlMs: TTL_MS });
    const keyHash = launch.deployment.authKeyHash;

    // The faucet is capped per transaction.
    await expect(estela.faucetMint(DEMO_FAUCET_CAP + 1n)).rejects.toThrow();
    await waitForTx(provider, await submit(await estela.faucetMint(5_000n)), address);

    // Everyday account: send tUSD and ADA to another wallet, and refuse what cannot be undone.
    const friendWallet = new MeshWallet({ networkId: 0, key: { type: "mnemonic", words: MeshWallet.brew() as string[] } });
    await friendWallet.init();
    const friend = await friendWallet.getChangeAddress();
    await expect(estela.send({ to: estela.scripts.vault.address, asset: "tusd", amount: 1n })).rejects.toThrow(/script/);
    await expect(estela.send({ to: friend, asset: "ada", amount: 999_999n })).rejects.toThrow(/at least 1 ADA/);
    await waitForTx(provider, await submit(await estela.send({ to: friend, asset: "tusd", amount: 700n })), friend);
    await waitForTx(provider, await submit(await estela.send({ to: ` ${friend} `, asset: "ada", amount: 2_000_000n })), friend);
    const received = (await provider.fetchAddressUTxOs(friend)).flatMap((u) => u.output.amount);
    const total = (unit: string) => received.filter((a) => a.unit === unit).reduce((s, a) => s + BigInt(a.quantity), 0n);
    expect(total(estela.scripts.tusdUnit)).toBe(700n);
    expect(total("lovelace") >= 4_000_000n).toBe(true);
    // Starter funds for a new account: separate ADA-only outputs in one transaction.
    await expect(estela.sendAdaSplit({ to: estela.scripts.vault.address, amounts: [2_000_000n] })).rejects.toThrow(/script/);
    await expect(estela.sendAdaSplit({ to: friend, amounts: [] })).rejects.toThrow(/between 1 and 5/);
    await waitForTx(provider, await submit(await estela.sendAdaSplit({ to: friend, amounts: [3_000_000n, 2_000_000n] })), friend);
    const adaOnly = (await provider.fetchAddressUTxOs(friend)).filter((u) => u.output.amount.length === 1);
    expect(adaOnly.map((u) => BigInt(u.output.amount[0]!.quantity)).sort()).toEqual(expect.arrayContaining([2_000_000n, 3_000_000n]));

    // Fuel: a payment of 2000 tUSD units, 25% of it saved into a long-lived deposit.
    const fuel = await estela.fuelPayment({
      holder: { keyHash, address },
      routeId: route.id,
      total: 2_000n,
      fuelBps: 2_500,
      lockForMs: 10 * 60_000,
    });
    await waitForTx(provider, await submit(fuel.built), address);
    expect((await estela.fetchDeposits(keyHash)).map((d) => d.amount)).toEqual([500n]);

    // A Pass is refused while the money is too young: first by the app, then by the chain.
    await expect(estela.mintPass(route.id)).rejects.toThrow(/Not eligible yet/);
    await expect(estela.mintPass(route.id, { assumeSeasoned: true })).rejects.toThrow();

    // A deposit cannot be withdrawn before its lock ends.
    await expect(estela.withdraw(await estela.fetchDeposits(keyHash))).rejects.toThrow();

    // Once it has aged, the Pass is issued and readable from the chain.
    await waitUntil(provider, Number(fuel.lockStart + SEASONING_MS) + 2_000);
    const pass = await estela.mintPass(route.id);
    await waitForTx(provider, await submit(pass.built), address);
    const stored = await poll(
      () => estela.readPass(pass.passId),
      (v) => v !== null,
    );
    expect(stored).toEqual(pass.facts);
    expect(stored).toMatchObject({ routeId: route.id, owner: keyHash, amount: 500n });

    // A short deposit can be withdrawn after its lock, and only then.
    const short = await estela.createDeposit({ owner: keyHash, routeId: route.id, amount: 300n, lockForMs: 5_000 });
    await waitForTx(provider, await submit(short.built), address);
    const shortDeposit = (await estela.fetchDeposits(keyHash)).find((d) => d.amount === 300n)!;
    await expect(estela.withdraw([shortDeposit])).rejects.toThrow();
    await waitUntil(provider, Number(short.lockEnd) + 2_000);
    await waitForTx(provider, await submit(await estela.withdraw([shortDeposit])), address);
    expect((await estela.fetchDeposits(keyHash)).map((d) => d.amount)).toEqual([500n]);

    // While paused no new Pass can be issued.
    const proposal = await settings.proposePaused(true);
    await waitForTx(provider, await submit(proposal.built));
    await waitUntil(provider, proposal.applyAfter);
    await waitForTx(provider, await submit(await settings.apply()));
    await expect(estela.mintPass(route.id)).rejects.toThrow(/paused/);
  }, 900_000);
});
