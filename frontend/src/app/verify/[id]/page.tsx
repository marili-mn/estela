import { deriveScripts, type PassFacts, readPassFacts, settingsRefFor } from "estela-off-chain";

import { BoardingPass } from "@/components/BoardingPass";
import { Logo } from "@/components/Logo";
import { explorerTx, fmtDuration, fmtTusd, routeTitle } from "@/lib/format";
import { networkName, serverProvider } from "@/server/chain";
import { loadDeployment, loadDestinations } from "@/server/deployment";

// Public verification of an Estela Pass. Nothing here comes from the visitor except the id in
// the URL: the Pass is read from the chain on the server and every figure shown is recomputed
// from what the chain holds, so the page cannot be made to say something the chain does not.

export const dynamic = "force-dynamic";
export const metadata = { title: "Verify an Estela Pass", robots: { index: false } };

type Result =
  | { status: "invalid" }
  | { status: "unavailable"; message: string }
  | { status: "missing" }
  | { status: "verified"; data: { facts: PassFacts; txHash: string }; title: string; amountLine: string };

async function verify(id: string): Promise<Result> {
  if (!/^[0-9a-f]{56}$/.test(id)) return { status: "invalid" };
  try {
    const deployment = await loadDeployment();
    const networkId = deployment.network === "mainnet" ? 1 : 0;
    const scripts = deriveScripts(settingsRefFor(deployment.settings, networkId), networkId);
    const found = await readPassFacts(serverProvider(), scripts, id);
    if (found === null) return { status: "missing" };
    const destinations = await loadDestinations([found.facts.routeId]);
    const title = routeTitle(destinations[0], found.facts.routeId);
    return { status: "verified", data: found, title, amountLine: `${fmtTusd(found.facts.amount)} tUSD` };
  } catch (error) {
    return { status: "unavailable", message: error instanceof Error ? error.message : "The chain could not be read." };
  }
}

export default async function VerifyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await verify(id);
  const network = networkName();

  return (
    <main className="app">
      <header className="top">
        <Logo />
        <span className="chip">
          <span className="dot" />
          {network}
        </span>
      </header>

      {result.status === "verified" && (
        <div className="stack">
          <div className="card accent">
            <span className="label">Public verification</span>
            <h1 style={{ color: "var(--cleared)" }}>Verified on chain</h1>
            <p className="muted" style={{ marginBottom: 0 }}>
              This Estela Pass exists on Cardano {network}. It was issued only after the vault held {result.amountLine} for{" "}
              {fmtDuration(result.data.facts.issuedAt - result.data.facts.oldestStart)}, as required by the route rule at that time.
            </p>
          </div>
          <BoardingPass id={id} facts={result.data.facts} title={result.title} />
          <p className="notice">
            Transaction:{" "}
            <a className="mono" href={explorerTx(network, result.data.txHash)} target="_blank" rel="noopener noreferrer">
              {result.data.txHash.slice(0, 16)}…
            </a>
            . Estela shows public requirements with their official sources and is not immigration advice. A Pass supports
            your paperwork; it does not replace a bank statement or the decision of the authority.
          </p>
        </div>
      )}

      {result.status === "missing" && (
        <div className="card">
          <h1>Not found</h1>
          <p className="muted">No Estela Pass with this id exists on {network}. It may be mistyped, or from another network.</p>
        </div>
      )}

      {result.status === "invalid" && (
        <div className="card">
          <h1>Invalid link</h1>
          <p className="muted">A Pass id is 56 lowercase hexadecimal characters.</p>
        </div>
      )}

      {result.status === "unavailable" && (
        <div className="card">
          <h1>Cannot verify right now</h1>
          <p className="error">{result.message}</p>
        </div>
      )}
    </main>
  );
}
