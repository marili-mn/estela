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
// Limits per server instance: two tries per address a day (one may fail on a busy network), a
// few per network address, and a daily ceiling so the funder can never be drained in one go.
// The balance check below makes a second grant to a funded account impossible anyway.
const perAddress = new RateLimiter(2, DAY);
const perClient = new RateLimiter(5, DAY);
const daily = new RateLimiter(150, DAY);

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

let funder: Promise<EstelaContract> | null = null;

async function funderContract(): Promise<EstelaContract> {
  funder ??= (async () => {
    const provider = serverProvider();
    const wallet = new MeshWallet({ networkId: 0, fetcher: provider, submitter: provider, key: { type: "mnemonic", words: funderWords()! } });
    await wallet.init();
    const deployment = await loadDeployment();
    return new EstelaContract({ provider, wallet, network: networkName(), settings: settingsRefFor(deployment.settings, 0) });
  })();
  return funder;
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
  if ((await adaHeld(address)) >= ENOUGH_ADA) return { status: "enough" };
  if (!perClient.allow(client) || !perAddress.allow(address) || !daily.allow("all")) return { status: "limited" };
  const run = queue.then(async () => {
    const built = await (await funderContract()).sendAdaSplit({ to: address, amounts: STARTER_ADA });
    await built.sign();
    await built.submit();
    return { status: "sent" as const, txHash: built.txHash };
  });
  queue = run.catch(() => undefined);
  return run;
}
