"use client";

import { MAX_FX_AGE_DAYS, type PassFacts } from "estela-off-chain";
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
      /** The route rule the chain checked when the Pass was issued, read from the issuing transaction. */
      rule: { minAmount: string; seasoningMs: string } | null;
      /** The official requirement behind the route, with the reference rate used to show it in dollars. */
      official: {
        amount: number;
        currency: string;
        period: string | null;
        usd: number | null;
        rate: string | null;
        source: string | null;
        date: string;
        ageDays: number;
      } | null;
    };

/** The public check of a Pass, in the visitor's language and time zone. */
export function VerifyView({ id, network, data }: { id: string; network: string; data: VerifyData }) {
  const { t, tr, f } = useI18n();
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
              <details className="card more">
                <summary>{t("verify.checked")}</summary>
                <ul className="facts" style={{ marginTop: 12 }}>
                  {data.rule !== null && (
                    <li>{t("verify.check.rule", { amount: f.money(BigInt(data.rule.minAmount)), duration: f.duration(BigInt(data.rule.seasoningMs)) })}</li>
                  )}
                  <li>
                    {t("verify.check.counted", {
                      amount: f.money(facts.amount),
                      since: mounted ? f.time(facts.oldestStart) : "…",
                      issued: mounted ? f.time(facts.issuedAt) : "…",
                    })}
                  </li>
                  {data.official !== null &&
                    (() => {
                      const o = data.official;
                      const requirement = tr(`req.${o.period ?? "total"}`, { money: f.official(o.amount, o.currency) });
                      const stale = o.ageDays > MAX_FX_AGE_DAYS ? t("fx.stale", { days: o.ageDays }) : "";
                      return o.currency === "USD" || o.usd === null ? (
                        <li>{t("verify.check.officialUsd", { requirement })}</li>
                      ) : (
                        <li>
                          {t("verify.check.official", {
                            requirement,
                            usd: f.official(Math.round(o.usd), "USD"),
                            source: o.source ?? "",
                            date: f.date(o.date),
                            rate: o.rate ?? "",
                          })}
                          {stale}
                        </li>
                      );
                    })()}
                  <li>{t("verify.check.live")}</li>
                </ul>
              </details>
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
