"use client";

import type { PassFacts } from "estela-off-chain";
import QRCode from "qrcode";
import { useEffect, useState } from "react";

import { fmtDuration, fmtTime, fmtTusd, shortKey } from "@/lib/format";

/** The Estela Pass drawn as a boarding pass: details on the left, QR on the perforated stub. */
export function BoardingPass({
  id,
  facts,
  title,
  verifyUrl,
}: {
  id: string;
  facts: PassFacts;
  title: string;
  /** When given, the stub carries a QR code that opens the public verification page. */
  verifyUrl?: string;
}) {
  const [qr, setQr] = useState<string | null>(null);

  useEffect(() => {
    if (verifyUrl === undefined) return;
    QRCode.toDataURL(verifyUrl, { margin: 1, width: 192, errorCorrectionLevel: "M" }).then(setQr, () => setQr(null));
  }, [verifyUrl]);

  return (
    <article className="pass" aria-label={`Estela Pass, ${title}`}>
      <div className="main">
        <div className="row">
          <span className="label">Estela Pass</span>
          <span className="cleared-stamp">CLEARED</span>
        </div>
        <h2 style={{ margin: "10px 0 0", fontSize: "1.4rem" }}>{title}</h2>
        <div className="fields">
          <div>
            <div className="label">Funds counted</div>
            <div className="mono">{fmtTusd(facts.amount)} tUSD</div>
          </div>
          <div>
            <div className="label">Held for</div>
            <div className="mono">{fmtDuration(facts.issuedAt - facts.oldestStart)}</div>
          </div>
          <div>
            <div className="label">Held since</div>
            <div className="mono">{fmtTime(facts.oldestStart)}</div>
          </div>
          <div>
            <div className="label">Issued</div>
            <div className="mono">{fmtTime(facts.issuedAt)}</div>
          </div>
          <div>
            <div className="label">Holder</div>
            <div className="mono">{shortKey(facts.owner)}</div>
          </div>
          <div>
            <div className="label">Pass ID</div>
            <div className="mono">{shortKey(id)}</div>
          </div>
        </div>
      </div>
      {verifyUrl !== undefined && (
        <div className="stub">
          <div>
            <div className="label">Scan to verify</div>
            <div style={{ fontSize: "0.8rem" }}>Anyone can check this Pass against the chain.</div>
          </div>
          {qr !== null && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="qr" src={qr} alt="QR code that opens the public verification page" />
          )}
        </div>
      )}
    </article>
  );
}
