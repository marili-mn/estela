"use client";

import { averageMonthly, monthlyIncome } from "estela-off-chain";

import { useEstela } from "@/lib/estela-context";
import { useI18n } from "@/lib/i18n";
import { monthsInARow } from "@/lib/plan";

import { ExternalIcon } from "./Icons";

/** Income received from other people, month by month, with a link to the public proof. */
export function IncomeCard() {
  const { income, chain, session } = useEstela();
  const { t, f } = useI18n();
  if (session === null) return null;

  const now = chain ? Number(chain.chainNow) : Date.now();
  const months = income ? monthlyIncome(income, now, 3) : [];
  const avg = averageMonthly(months);
  const thisMonth = months[months.length - 1]?.total ?? 0n;

  return (
    <div className="card">
      <h2>{t("inc.title")}</h2>
      <p className="muted">{t("inc.lead")}</p>
      {income === null ? (
        <p className="muted">{t("inc.loading")}</p>
      ) : income.length === 0 ? (
        <p className="notice">{t("inc.none")}</p>
      ) : (
        <>
          <div className="stats two-col">
            <div>
              <span className="mono big-num">{f.money(thisMonth)}</span>
              <span className="label">{t("inc.thisMonth")}</span>
            </div>
            <div>
              <span className="mono big-num">{f.money(avg)}</span>
              <span className="label">{t("inc.avg")}</span>
            </div>
          </div>
          <p className="hint">{t("inc.streak", { months: monthsInARow(months), total: months.length })}</p>
          <ul className="deposits">
            {income.slice(0, 5).map((p) => (
              <li key={p.txHash}>
                <div>
                  <b className="mono">{f.money(p.total)}</b>
                  {p.saved > 0n && <span className="muted small-text">{t("inc.toTrip", { amount: f.money(p.saved) })}</span>}
                </div>
                <span className="tag">{f.time(p.time)}</span>
              </li>
            ))}
          </ul>
          <a className="link-row" href={`/income/${session.address}`} target="_blank" rel="noopener noreferrer">
            <span>{t("inc.share")}</span>
            <ExternalIcon size={16} />
          </a>
        </>
      )}
    </div>
  );
}
