"use client";

import type { PassFacts } from "estela-off-chain";
import QRCode from "qrcode";
import { type ReactNode, useEffect, useState } from "react";

import { shortKey } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

/**
 * The Estela Pass drawn as a boarding pass: what was saved and for how long, and a QR on the
 * perforated stub. Times show in the viewer's own time zone, after the page has loaded, so the
 * server (UTC) and the browser never disagree.
 */
export function BoardingPass({
  id,
  facts,
  title,
  verifyUrl,
  flag,
}: {
  id: string;
  facts: PassFacts;
  title: string;
  /** The destination's flag, shown next to the title. */
  flag?: ReactNode;
  /** When given, the stub carries a QR code that opens the public verification page. */
  verifyUrl?: string;
}) {
  const { t, f } = useI18n();
  const [qr, setQr] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (verifyUrl === undefined) return;
    QRCode.toDataURL(verifyUrl, { margin: 1, width: 192, errorCorrectionLevel: "M" }).then(setQr, () => setQr(null));
  }, [verifyUrl]);

  return (
    <article className="pass" aria-label={`${t("pass.label")}, ${title}`}>
      <div className="main">
        <div className="row">
          <span className="label">{t("pass.label")}</span>
          <span className="cleared-stamp">{t("pass.cleared")}</span>
        </div>
        <h2 className="pass-title">
          {flag}
          <span>{title}</span>
        </h2>
        <div className="fields">
          <div>
            <div className="label">{t("pass.saved")}</div>
            <div className="mono strong">{f.money(facts.amount)}</div>
          </div>
          <div>
            <div className="label">{t("pass.heldFor")}</div>
            <div className="mono strong">{f.duration(facts.issuedAt - facts.oldestStart)}</div>
          </div>
          <div>
            <div className="label">{t("pass.since")}</div>
            <div className="mono">{mounted ? f.time(facts.oldestStart) : "…"}</div>
          </div>
          <div>
            <div className="label">{t("pass.issued")}</div>
            <div className="mono">{mounted ? f.time(facts.issuedAt) : "…"}</div>
          </div>
        </div>
        <p className="pass-id mono">
          {t("pass.id")} {shortKey(id)}
        </p>
      </div>
      {verifyUrl !== undefined && (
        <div className="stub">
          <div>
            <div className="label">{t("pass.scan")}</div>
            <div style={{ fontSize: "0.9rem" }}>{t("pass.scanB")}</div>
          </div>
          {qr !== null && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="qr" src={qr} alt="QR" />
          )}
        </div>
      )}
    </article>
  );
}
