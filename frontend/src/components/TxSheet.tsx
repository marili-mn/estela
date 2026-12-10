"use client";

import { useEstela } from "@/lib/estela-context";
import { explorerTx } from "@/lib/format";

/** One place that walks a transaction through review, signing and confirmation. */
export function TxSheet() {
  const { tx, confirmTx, closeTx, config } = useEstela();
  if (tx.phase === "idle") return null;

  const busy = tx.phase === "building" || tx.phase === "signing" || tx.phase === "submitting" || tx.phase === "confirming";

  return (
    <div className="scrim" role="dialog" aria-modal="true" aria-labelledby="tx-title">
      <div className="sheet">
        <h2 id="tx-title">{tx.plan.title}</h2>

        {tx.phase === "building" && <p className="muted">Preparing the transaction…</p>}

        {tx.phase === "review" && (
          <>
            <p className="muted">This is what you are about to sign:</p>
            <ul className="lines">
              {tx.plan.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p className="notice">Your wallet will ask you to confirm. Estela never sees your keys.</p>
            <div className="stack" style={{ marginTop: 14 }}>
              <button className="btn block" onClick={() => void confirmTx()}>
                Confirm and sign
              </button>
              <button className="btn ghost block" onClick={closeTx}>
                Cancel
              </button>
            </div>
          </>
        )}

        {tx.phase === "signing" && <p>Approve the request in your wallet…</p>}
        {tx.phase === "submitting" && <p>Sending to the network…</p>}
        {tx.phase === "confirming" && <p>Waiting for the network to confirm (about 20 seconds)…</p>}

        {tx.phase === "done" && (
          <>
            <p style={{ color: "var(--cleared)", fontWeight: 700 }}>Done. The transaction is on chain.</p>
            <p className="mono copy">
              <a href={explorerTx(config?.network ?? "preprod", tx.txHash)} target="_blank" rel="noopener noreferrer">
                {tx.txHash}
              </a>
            </p>
            <button className="btn block" onClick={closeTx}>
              Close
            </button>
          </>
        )}

        {tx.phase === "error" && (
          <>
            <p className="error">{tx.message}</p>
            <button className="btn ghost block" onClick={closeTx}>
              Close
            </button>
          </>
        )}

        {busy && tx.phase !== "building" && <p className="muted">Please keep this window open.</p>}
      </div>
    </div>
  );
}
