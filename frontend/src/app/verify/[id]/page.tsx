import {
  deriveScripts,
  fetchVaultDeposits,
  fxAgeDays,
  fxRateText,
  fxSourceFor,
  passIsActive,
  readPassFacts,
  readRuleAtIssue,
  settingsRefFor,
  toUsd,
} from "estela-off-chain";

import { type VerifyData, VerifyView } from "@/components/VerifyView";
import { routeTitle } from "@/lib/format";
import { networkName, serverProvider } from "@/server/chain";
import { loadDeployment, loadDestinations, loadFxRates } from "@/server/deployment";
import { guardedRead, TtlCache } from "@/server/public-read";

// Public verification of an Estela Pass. Nothing here comes from the visitor except the id in
// the URL: the Pass is read from the chain on the server and every figure shown is recomputed
// from what the chain holds, so the page cannot be made to say something the chain does not.
//
// A Pass is a snapshot of the day it was issued. The page also shows what the vault holds for
// the same person and route right now, because that is what a reader really wants to know.

export const dynamic = "force-dynamic";
export const metadata = { title: "Verify an Estela Pass", robots: { index: false } };

const cache = new TtlCache<VerifyData>(60_000);

async function verify(id: string): Promise<VerifyData> {
  if (!/^[0-9a-f]{56}$/.test(id)) return { status: "invalid" };
  try {
    const deployment = await loadDeployment();
    const networkId = deployment.network === "mainnet" ? 1 : 0;
    const settings = settingsRefFor(deployment.settings, networkId);
    const scripts = deriveScripts(settings, networkId);
    const provider = serverProvider();
    const found = await readPassFacts(provider, scripts, id);
    if (found === null) return { status: "missing" };
    const { facts, txHash } = found;

    const [active, deposits, block, destinations, rule, fx] = await Promise.all([
      passIsActive(provider, scripts, id),
      fetchVaultDeposits(provider, scripts, facts.owner),
      provider.get("blocks/latest") as Promise<{ time: number }>,
      loadDestinations([facts.routeId]),
      // The rule checked at issue; a provider hiccup here only hides that one line.
      readRuleAtIssue(provider, settings, txHash, facts.routeId).catch(() => null),
      loadFxRates(),
    ]);
    const now = BigInt(block.time) * 1000n;
    const stillLocked = deposits.filter((d) => d.routeId === facts.routeId && d.lockEnd > now);
    const locked = stillLocked.reduce((sum, d) => sum + d.amount, 0n);
    const until = stillLocked.length === 0 ? null : stillLocked.reduce((max, d) => (d.lockEnd > max ? d.lockEnd : max), 0n);
    const dest = destinations[0];
    const req = dest?.requirement;
    const official =
      req !== undefined && req.amount !== null && req.currency !== null
        ? {
            amount: req.amount,
            currency: req.currency,
            period: req.period,
            usd: toUsd(req.amount, req.currency, fx),
            rate: fxRateText(req.currency, fx),
            source: fxSourceFor(req.currency, fx)?.publisher.split(",")[0] ?? null,
            date: fx.date,
            ageDays: fxAgeDays(fx, Number(now)),
          }
        : null;
    return {
      status: "found",
      active,
      facts: {
        routeId: facts.routeId,
        owner: facts.owner,
        amount: facts.amount.toString(),
        oldestStart: facts.oldestStart.toString(),
        issuedAt: facts.issuedAt.toString(),
      },
      txHash,
      title: routeTitle(dest, facts.routeId),
      iso2: dest?.iso2 ?? null,
      live: { locked: locked.toString(), until: until === null ? null : until.toString() },
      rule: rule === null ? null : { minAmount: rule.minAmount.toString(), seasoningMs: rule.seasoningMs.toString() },
      official,
    };
  } catch (error) {
    // The detail stays in the server log: provider errors can carry the provider URL.
    console.error("verify:", error instanceof Error ? error.name : "error");
    return { status: "unavailable" };
  }
}

export default async function VerifyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await guardedRead(cache, id, () => verify(id), (d) => d.status !== "unavailable");
  return <VerifyView id={id} network={networkName()} data={data ?? { status: "unavailable" }} />;
}
