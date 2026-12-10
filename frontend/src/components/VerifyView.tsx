"use client";

import type { PassFacts } from "estela-off-chain";
import { useEffect, useState } from "react";

import { explorerTx } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

import { BoardingPass } from "./BoardingPass";
import { Flag } from "./Flag";
import { ExternalIcon } from "./Icons";
import { LanguageSwitch } from "./LanguageSwitch";
import { Logo } from "./Logo";

/** What the server read from the chain, as plain strings (bigints do not cross to the browser). */
export type VerifyData =
  | { status: "invalid" | "unavailable" | "missing" }
  | {
      status: "found";
      active: boolean;
      facts: { routeId: string; owner: string; amount: string; oldestStart: string; issuedAt: string };
      txHash: string;
      title: string;
      iso2: string | null;
      live: { locked: string; until: string | null };
    };

/** The public check of a Pass, in the visitor's language and time zone. */
export function VerifyView({ id, network, data }: { id: string; network: string; data: VerifyData }) {
  const { t, f } = useI18n();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <main className="app">
      <header className="top">
        <Logo />
        <LanguageSwitch compact />
      </header>

      {data.status === "found" &&
        (() => {
          const facts: PassFacts = {
            routeId: data.facts.routeId,
            owner: data.facts.owner,
            amount: BigInt(data.facts.amount),
            oldestStart: BigInt(data.facts.oldestStart),
            issuedAt: BigInt(data.facts.issuedAt),
          };
          const locked = BigInt(data.live.locked);
          return (
            <div className="screen">
              <div className="grid">
                <div className="stack">
                  <div className="card accent">
                    <span className="label">{t("verify.label")}</span>
                    <h1 className={data.active ? "verdict ok" : "verdict warn"}>{data.active ? t("verify.ok") : t("verify.withdrawn")}</h1>
                    <p className="muted" style={{ marginBottom: 0 }}>
                      {data.active
                        ? t("verify.okBody", { amount: f.money(facts.amount), duration: f.duration(facts.issuedAt - facts.oldestStart) })
                        : t("verify.withdrawnBody")}
                    </p>
                  </div>
                  <div className="card">
                    <span className="label">{t("verify.now")}</span>
                    <p className="sheet-lead" style={{ margin: "6px 0 0" }}>
                      {locked > 0n
                        ? t("verify.stillSaved", { amount: f.money(locked), time: mounted && data.live.until ? f.time(BigInt(data.live.until)) : "…" })
                        : t("verify.nothing")}
                    </p>
                  </div>
                </div>
                <div className="stack">
                  <BoardingPass id={id} facts={facts} title={data.title} flag={data.iso2 ? <Flag iso2={data.iso2} size={28} /> : undefined} />
                  <a className="link-row" href={explorerTx(network, data.txHash)} target="_blank" rel="noopener noreferrer">
                    <span>{t("verify.tx")}</span>
                    <ExternalIcon size={16} />
                  </a>
                </div>
              </div>
              <p className="notice">{t("verify.note")}</p>
            </div>
          );
        })()}

      {data.status !== "found" && (
        <div className="card">
          <h1>{t(data.status === "missing" ? "verify.missing" : data.status === "invalid" ? "verify.invalid" : "verify.down")}</h1>
          <p className="muted">
            {t(data.status === "missing" ? "verify.missingBody" : data.status === "invalid" ? "verify.invalidBody" : "verify.downBody")}
          </p>
        </div>
      )}
    </main>
  );
}
