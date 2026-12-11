// Starter funds for the demo: a new account has no test ADA, so it cannot pay a network fee
// or offer collateral, and the public testnet faucet asks for a captcha on another site. This
// sends a little test ADA from a dedicated funder wallet, on the test network only.
//
// The funder is NOT the Settings admin key: it can only spend its own test ADA. Its words
// come from the DEMO_FUNDER_MNEMONIC secret and never leave the server.

import { EstelaContract, MeshWallet, settingsRefFor, validRecoveryWords } from "estela-off-chain";

import { RateLimiter } from "./allowlist";
import { networkName, serverProvider } from "./chain";
import { loadDeployment } from "./deployment";

/** Two ADA-only outputs: one to spend, one the account can offer as collateral. */
export const STARTER_ADA = [20_000_000n, 5_000_000n] as const;
/** An account with at least this much test ADA does not need starter funds. */
export const ENOUGH_ADA = 5_000_000n;

const DAY = 24 * 60 * 60_000;
/**
 * Grants in any 24 hours, counted on chain from the funder's own transactions. Every server
 * instance reads the same chain, so this ceiling holds however many instances run; the limits
 * below live in one instance's memory only.
 */
export const DAILY_GRANTS = 60;

// Asking costs a chain read, so asks are limited before that read, per account and per network
// address, like the chain proxy.
const asksPerAddress = new RateLimiter(10, 60 * 60_000);
const asksPerClient = new RateLimiter(120, 60 * 60_000);
// Grants per server instance: two tries per address a day (one may fail on a busy network) and a
// few per network address. The balance check makes a second grant to a funded account impossible.
const perAddress = new RateLimiter(2, DAY);
const perClient = new RateLimiter(5, DAY);

export type StarterResult =
  | { status: "sent"; txHash: string }
  | { status: "enough" }
  | { status: "limited" }
  | { status: "unavailable" };

function funderWords(): string[] | null {
  const words = (process.env.DEMO_FUNDER_MNEMONIC ?? "").trim().split(/\s+/);
  return validRecoveryWords(words) ? words : null;
}

/** Whether this server can send starter funds at all. */
export function starterEnabled(): boolean {
  return networkName() !== "mainnet" && funderWords() !== null;
}

type Funder = { contract: EstelaContract; address: string };
let funder: Promise<Funder> | null = null;

async function funderWallet(): Promise<Funder> {
  funder ??= (async () => {
    const provider = serverProvider();
    const wallet = new MeshWallet({ networkId: 0, fetcher: provider, submitter: provider, key: { type: "mnemonic", words: funderWords()! } });
    await wallet.init();
    const deployment = await loadDeployment();
    const contract = new EstelaContract({ provider, wallet, network: networkName(), settings: settingsRefFor(deployment.settings, 0) });
    return { contract, address: await wallet.getChangeAddress() };
  })();
  // A failed start (provider down) must not be remembered: the next ask tries again.
  funder.catch(() => {
    funder = null;
  });
  return funder;
}

/** How many of `txs` (newest first, as the provider lists them) are from the last 24 hours. */
export function grantsInLastDay(txs: readonly { block_time?: number }[], now = Date.now()): number {
  const since = (now - DAY) / 1000;
  return txs.filter((t) => typeof t.block_time === "number" && t.block_time >= since).length;
}

async function grantsToday(address: string): Promise<number> {
  const txs = (await serverProvider().get(`addresses/${address}/transactions?order=desc&count=100`)) as { block_time?: number }[];
  return grantsInLastDay(Array.isArray(txs) ? txs : []);
}

// One grant at a time per instance: two transactions built at once would spend the same outputs.
let queue: Promise<unknown> = Promise.resolve();

async function adaHeld(address: string): Promise<bigint> {
  const utxos = await serverProvider().fetchAddressUTxOs(address);
  return utxos.reduce((sum, u) => sum + BigInt(u.output.amount.find((a) => a.unit === "lovelace")?.quantity ?? "0"), 0n);
}

/** Send starter test ADA to `address` (the signed-in account) when it has almost none. */
export async function grantStarter(address: string, client: string): Promise<StarterResult> {
  if (!starterEnabled()) return { status: "unavailable" };
  if (!asksPerAddress.allow(address) || !asksPerClient.allow(client)) return { status: "limited" };
  if ((await adaHeld(address)) >= ENOUGH_ADA) return { status: "enough" };
  if (!perClient.allow(client) || !perAddress.allow(address)) return { status: "limited" };
  const run = queue.then(async (): Promise<StarterResult> => {
    const { contract, address: from } = await funderWallet();
    if ((await grantsToday(from)) >= DAILY_GRANTS) return { status: "limited" };
    const built = await contract.sendAdaSplit({ to: address, amounts: STARTER_ADA });
    await built.sign();
    await built.submit();
    return { status: "sent" as const, txHash: built.txHash };
  });
  queue = run.catch(() => undefined);
  return run;
}
