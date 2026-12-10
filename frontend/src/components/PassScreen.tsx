"use client";

import { useEstela } from "@/lib/estela-context";
import { routeTitle } from "@/lib/format";

import type { Tab } from "./AppShell";
import { BoardingPass } from "./BoardingPass";

export function PassScreen({ go }: { go: (tab: Tab) => void }) {
  const { chain, config } = useEstela();
  if (chain === null || config === null) return <p className="muted">Loading your passes…</p>;

  if (chain.passes.length === 0) {
    return (
      <div className="card empty">
        <h2>No Estela Pass yet</h2>
        <p className="muted">Save into your vault, let the funds age, and the Pass appears here.</p>
        <button className="btn" onClick={() => go("route")}>
          Go to my route
        </button>
      </div>
    );
  }

  return (
    <div className="stack">
      {chain.passes.map(({ id, facts }) => {
        const verifyUrl = `${window.location.origin}/verify/${id}`;
        return (
          <div key={id} className="stack">
            <BoardingPass
              id={id}
              facts={facts}
              title={routeTitle(config.destinations.find((d) => d.id === facts.routeId), facts.routeId)}
              verifyUrl={verifyUrl}
            />
            <a className="btn ghost block" style={{ display: "grid", placeItems: "center", textDecoration: "none" }} href={verifyUrl} target="_blank" rel="noopener noreferrer">
              Open the public verification page
            </a>
          </div>
        );
      })}
      <p className="notice">
        A Pass proves how much was held and for how long, on chain. It supports your paperwork; it does not replace the
        bank statement or the decision of the authority.
      </p>
    </div>
  );
}
