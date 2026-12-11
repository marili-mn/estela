"use client";

import { useEffect, useState } from "react";

import { explorerAddress, explorerTx, shortAddress } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { monthsInARow } from "@/lib/plan";

import { ExternalIcon } from "./Icons";
import { LanguageSwitch } from "./LanguageSwitch";
import { Logo } from "./Logo";

/** What the server read from the chain, as plain strings (bigints do not cross to the browser). */
export type IncomeData =
  | { status: "invalid" | "unavailable" }
  | {
      status: "found";
      address: string;
      months: { month: string; total: string; count: number }[];
      average: string;
      payments: { txHash: string; time: number; total: string; saved: string }[];
    };

const monthLabel = (month: string, locale: string) => {
  const text = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-15T00:00:00Z`));
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** Public income proof for one address, in the visitor's language and time zone. */
export function IncomeView({ network, data }: { network: string; data: IncomeData }) {
  const { t, f, lang } = useI18n();
  const locale = { en: "en-US", es: "es-AR", pt: "pt-BR" }[lang];
  // Times are shown in the visitor's own time zone, so only once the page runs in the browser.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <main className="app">
      <header className="top">
        <Logo />
        <LanguageSwitch compact />
      </header>

      {data.status === "found" ? (
        <div className="screen">
          <div className="card accent">
            <span className="label">{t("verify.label")}</span>
            <h1>{t("inc.pageTitle")}</h1>
            <p className="muted">{t("inc.pageLead")}</p>
            <a className="link-row" href={explorerAddress(network, data.address)} target="_blank" rel="noopener noreferrer">
              <span className="mono">{shortAddress(data.address)}</span>
              <ExternalIcon size={16} />
            </a>
            <button className="btn ghost block no-print" style={{ marginTop: 12 }} onClick={() => window.print()}>
              {t("inc.print")}
            </button>
          </div>
          <div className="grid">
            <div className="card">
              <span className="label">{t("inc.avg")}</span>
              <div className="big mono" style={{ margin: "6px 0 12px" }}>
                {f.money(BigInt(data.average))}
              </div>
              <p className="hint" style={{ marginTop: -4 }}>
                {t("inc.streak", { months: monthsInARow(data.months), total: data.months.length })}
              </p>
              <ul className="deposits">
                {data.months.map((m) => (
                  <li key={m.month}>
                    <div>
                      <b>{monthLabel(m.month, locale)}</b>
                      <span className="muted small-text">
                        {t("inc.payments")}: {m.count}
                      </span>
                    </div>
                    <b className="mono">{f.money(BigInt(m.total))}</b>
                  </li>
                ))}
              </ul>
            </div>
            <div className="card">
              <span className="label">{t("inc.payments")}</span>
              {data.payments.length === 0 ? (
                <p className="muted">{t("inc.none")}</p>
              ) : (
                <ul className="deposits">
                  {data.payments.map((p) => (
                    <li key={p.txHash}>
                      <div>
                        <b className="mono">{f.money(BigInt(p.total))}</b>
                        <span className="muted small-text">{mounted ? f.time(p.time) : "…"}</span>
                      </div>
                      <a className="icon-btn" href={explorerTx(network, p.txHash)} target="_blank" rel="noopener noreferrer" aria-label={t("verify.tx")}>
                        <ExternalIcon />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <p className="notice">{t("verify.note")}</p>
        </div>
      ) : (
        <div className="card">
          <h1>{data.status === "invalid" ? t("verify.invalid") : t("verify.down")}</h1>
          <p className="muted">{data.status === "invalid" ? t("inc.invalid") : t("verify.downBody")}</p>
        </div>
      )}
    </main>
  );
}
