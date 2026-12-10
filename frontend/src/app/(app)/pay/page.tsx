"use client";

import { DomainError, splitFuel } from "estela-off-chain";
import { useMemo } from "react";

import { AppShell } from "@/components/AppShell";
import { ConnectScreen } from "@/components/ConnectScreen";
import { useEstela } from "@/lib/estela-context";
import { fmtDuration, fmtTusd, routeTitle, shortAddress } from "@/lib/format";
import { parsePayParams } from "@/lib/pay-params";

/** A payment link: the payer reviews the terms, then pays with Fuel in one transaction. */
export default function PayPage() {
  const { session, config, chain, startTx } = useEstela();

  const parsed = useMemo(() => {
    if (config === null) return null;
    try {
      const params = new URLSearchParams(window.location.search);
      return { terms: parsePayParams(params, config.destinations.map((d) => d.id)), error: null };
    } catch (e) {
      return { terms: null, error: e instanceof DomainError ? e.message : "This payment link is not valid." };
    }
  }, [config]);

  if (session === null) {
    return (
      <AppShell>
        <ConnectScreen />
        <p className="notice" style={{ marginTop: 14 }}>
          You opened a payment link. Connect a wallet to see the terms and pay.
        </p>
      </AppShell>
    );
  }

  if (parsed === null || config === null || chain === null) {
    return (
      <AppShell>
        <p className="muted">Loading the payment…</p>
      </AppShell>
    );
  }

  if (parsed.terms === null) {
    return (
      <AppShell>
        <div className="card">
          <h2>This link cannot be used</h2>
          <p className="error">{parsed.error}</p>
        </div>
      </AppShell>
    );
  }

  const t = parsed.terms;
  const { toVault, toHolder } = splitFuel(t.total, t.fuelBps);
  const title = routeTitle(config.destinations.find((d) => d.id === t.routeId), t.routeId);
  const enough = chain.tusd >= t.total;

  return (
    <AppShell>
      <div className="stack">
        <div className="card accent">
          <span className="label">Payment request</span>
          <div className="big mono">{fmtTusd(t.total)} tUSD</div>
          <p className="muted mono">to {shortAddress(t.to)}</p>
        </div>
        <div className="card">
          <h2>What happens when you pay</h2>
          <ul className="lines">
            <li>
              {fmtTusd(toHolder)} tUSD goes to the receiver&apos;s wallet.
            </li>
            <li>
              {fmtTusd(toVault)} tUSD ({t.fuelBps / 100}%) goes into a locked vault deposit for {title}, for{" "}
              {fmtDuration(t.lockMinutes * 60_000)}. Only the receiver can take it out, after that.
            </li>
          </ul>
          {!enough && (
            <p className="error">You have {fmtTusd(chain.tusd)} tUSD. Get demo tUSD in your own app first (Wallet tab).</p>
          )}
          <button
            className="btn block"
            disabled={!enough}
            onClick={() =>
              void startTx({
                title: "Pay with Fuel",
                lines: [
                  `Pays ${fmtTusd(t.total)} tUSD to ${shortAddress(t.to)}.`,
                  `${fmtTusd(toVault)} tUSD is locked in their vault for ${fmtDuration(t.lockMinutes * 60_000)} (${title}); ${fmtTusd(toHolder)} tUSD goes to their wallet.`,
                ],
                build: async () =>
                  (
                    await session.contract.fuelPayment({
                      holder: { keyHash: t.holderKeyHash, address: t.to },
                      routeId: t.routeId,
                      total: t.total,
                      fuelBps: t.fuelBps,
                      lockForMs: t.lockMinutes * 60_000,
                    })
                  ).built,
              })
            }
          >
            Review and pay
          </button>
        </div>
      </div>
    </AppShell>
  );
}
