"use client";

import { useEstela } from "@/lib/estela-context";

import { PlaneIcon } from "./Logo";

export function ConnectScreen() {
  const { config, configError, wallets, connect, connecting, connectError } = useEstela();

  return (
    <div className="stack">
      <div className="card accent">
        <div style={{ color: "var(--accent)" }}>
          <PlaneIcon size={44} />
        </div>
        <h1 style={{ marginTop: 10 }}>Every coin leaves a trail.</h1>
        <p className="muted">
          Save toward a visa, let your funds age the way consulates and banks expect, and prove it on Cardano with an
          Estela Pass anyone can verify.
        </p>
      </div>

      {configError !== null && <p className="notice error">{configError}</p>}

      {config !== null && (
        <div className="card">
          <h2>Connect your wallet</h2>
          <p className="muted">
            Estela runs on the Cardano <b>{config.network}</b> test network. Use a CIP-30 wallet such as Lace, switched
            to {config.network}.
          </p>
          <div className="stack">
            {wallets.map((wallet) => (
              <button key={wallet.id} className="btn block" disabled={connecting} onClick={() => void connect(wallet.id)}>
                {connecting ? "Connecting…" : `Connect ${wallet.name}`}
              </button>
            ))}
            {wallets.length === 0 && (
              <p className="notice">
                No wallet found in this browser. Install{" "}
                <a href="https://www.lace.io/" target="_blank" rel="noopener noreferrer">
                  Lace
                </a>
                , switch it to {config.network}, and reload.
              </p>
            )}
            {connectError !== null && <p className="error">{connectError}</p>}
          </div>
        </div>
      )}

      <p className="notice">
        Estela shows public requirements with their official sources. It is not immigration advice, and it never holds
        your funds.
      </p>
    </div>
  );
}
