"use client";

import {
  averageMonthly,
  type Destination,
  fxAgeDays,
  type FxRates,
  MAX_FX_AGE_DAYS,
  monthlyIncome,
  readiness,
  type Route,
  toUsd,
} from "estela-off-chain";
import { useState } from "react";

import { useEstela } from "@/lib/estela-context";
import { useI18n, type Vars } from "@/lib/i18n";
import { useChainNow } from "@/lib/use-now";

import type { Tab } from "./AppShell";
import { DestinationPicker } from "./DestinationPicker";
import { DossierCard } from "./DossierCard";
import { Flag } from "./Flag";
import { GoalCard } from "./GoalCard";
import { ExternalIcon } from "./Icons";
import { Runway } from "./Runway";
import { SaveSheet } from "./SaveSheet";

type Tr = (key: string, vars?: Vars) => string;

/** The official requirement in one headline and at most two short lines, plus its value in US dollars. */
function requirement(dest: Destination, tr: Tr, official: (a: number, c: string) => string, fx: FxRates, date: string) {
  const r = dest.requirement;
  const details: string[] = [];
  if (r.seasoningDays !== null) details.push(tr("req.held", { days: r.seasoningDays }));
  else if (r.statementMonths !== null) details.push(tr("req.statements", { months: r.statementMonths }));
  if (r.cryptoPosition === "excluded") details.push(tr("req.noCrypto"));
  else if (r.cryptoPosition === "not_mentioned") details.push(tr("req.cryptoUnknown"));
  if (dest.unverified) details.push(tr("req.unverified"));
  if (r.type === "none") return { headline: tr("req.none"), details, approx: null };
  if (r.type === "case_by_case") return { headline: tr("req.caseByCase"), details, approx: null };
  if (r.amount === null || r.currency === null) return { headline: tr("req.tbc"), details, approx: null };
  const period = `req.${r.period ?? "total"}`;
  const money = official(r.amount, r.currency);
  const usd = r.currency === "USD" ? null : toUsd(r.amount, r.currency, fx);
  const approx = usd === null ? null : tr("req.approx", { amount: tr(period, { money: official(Math.round(usd), "USD") }), date });
  return { headline: tr(period, { money }), details: details.slice(0, 2), approx };
}

export function TripScreen({ go }: { go: (tab: Tab) => void }) {
  const { config, chain, session, startTx, tripId, setTripId, income } = useEstela();
  const { t, tr, f } = useI18n();
  const now = useChainNow(chain);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);

  if (chain === null || session === null || config === null || tripId === null) {
    return <p className="muted">{t("common.loading")}</p>;
  }
  const dest = config.destinations.find((d) => d.id === tripId);
  if (dest === undefined) return <p className="notice">{t("common.loading")}</p>;

  const tourist = config.destinations.find((d) => d.iso2 === dest.iso2 && d.visa.category === "visitor");
  const route: Route | undefined = chain.config.routes.find((r) => r.id === dest.id);
  const countryName = f.country(dest.iso2, dest.country);
  const title = `${countryName} · ${dest.visa.name}`;
  const fxDays = fxAgeDays(config.fx, Number(chain.chainNow));
  // Only an old rate adds a line: a fresh one needs no warning.
  const fxStale = fxDays > MAX_FX_AGE_DAYS ? t("fx.stale", { days: fxDays }) : "";
  const need = requirement(dest, tr, f.official, config.fx, f.date(config.fx.date));
  const savedHere = chain.deposits.filter((d) => d.routeId === dest.id && d.lockEnd > now).reduce((s, d) => s + d.amount, 0n);
  const r = route === undefined ? null : readiness(chain.deposits, route, session.keyHash, now);
  const cleared = r?.stage === "cleared";
  const incomeAvg = income === null ? null : averageMonthly(monthlyIncome(income, Number(chain.chainNow), 3));
  const savingsState = cleared ? "done" : savedHere > 0n ? "partial" : "todo";
  const incomeState = income !== null && income.length > 0 ? "done" : "todo";

  let status = "";
  if (r !== null) {
    if (r.stage === "empty") status = t("trip.status.empty");
    else if (r.stage === "saving") status = t("trip.status.saving", { missing: f.money(r.required - r.saved) });
    else if (r.stage === "seasoning") status = t("trip.status.seasoning", { time: r.clearedAt === null ? "…" : f.time(r.clearedAt) });
    else status = t("trip.status.cleared");
  }

  const issuePass = () => {
    if (route === undefined || r === null) return;
    void startTx({
      title: t("plan.pass.title"),
      lines: [t("plan.pass.1", { trip: title }), t("plan.pass.2", { amount: f.money(r.seasoned) }), t("plan.pass.3")],
      cost: t("tx.cost.pass"),
      build: async () => (await session.contract.mintPass(route.id)).built,
      onDone: () => go("pass"),
    });
  };

  return (
    <div className="screen">
      <div
        className="card trip-hero"
        style={{ ["--flag" as string]: /^[A-Z]{2}$/.test(dest.iso2) ? `url(/flags/${dest.iso2.toLowerCase()}.svg)` : "none" }}
      >
        <div className="trip-head">
          <Flag iso2={dest.iso2} size={42} label={countryName} />
          <div>
            <span className="label">{t("trip.your")}</span>
            <h1>{countryName}</h1>
            <p className="muted">{dest.visa.name}</p>
          </div>
        </div>
        <button className="btn ghost small" onClick={() => setPicking(true)}>
          {t("trip.change")}
        </button>
      </div>

      <div className="grid">
        <div className="card accent">
          <span className="label">{t("trip.savings")}</span>
          {r !== null ? (
            <>
              <div className="balance">
                <span className="big mono">{f.money(r.saved)}</span>
                <span className="muted">{t("trip.of", { needed: f.money(r.required) })}</span>
              </div>
              <Runway progressBps={r.progressBps} cleared={cleared} />
              <p className={cleared ? "status ok" : "status"}>{status}</p>
            </>
          ) : (
            <>
              <div className="balance">
                <span className="big mono">{f.money(savedHere)}</span>
              </div>
              <p className="status">{t("trip.soon")}</p>
            </>
          )}
          <div className="actions">
            {cleared ? (
              <>
                <button className="btn cleared block" onClick={issuePass}>
                  {t("trip.getPass")}
                </button>
                <button className="btn text block" onClick={() => setSaving(true)}>
                  {t("trip.addMore")}
                </button>
              </>
            ) : (
              <button className="btn block" onClick={() => setSaving(true)}>
                {t("trip.add")}
              </button>
            )}
          </div>
        </div>

        <div className="card">
          <span className="label">{t("trip.visaAsks")}</span>
          <h2 className="req-headline">{need.headline}</h2>
          {need.approx !== null && (
            <p className="hint" style={{ marginTop: 0 }}>
              {need.approx}
              {fxStale}
            </p>
          )}
          {need.details.map((line) => (
            <p key={line} className="muted" style={{ marginBottom: 6 }}>
              {line}
            </p>
          ))}
          {dest.eligibility !== undefined && dest.eligibility.length > 0 && (
            <>
              <span className="label" style={{ display: "block", marginTop: 12 }}>
                {t("trip.alsoAsks")}
              </span>
              <ul className="facts" style={{ marginTop: 8 }}>
                {dest.eligibility.map((line) => (
                  <li key={line} lang="en">
                    {line}
                  </li>
                ))}
              </ul>
              <p className="hint">{t("trip.asPublished")}</p>
            </>
          )}
          {dest.sources[0] !== undefined && (
            <a className="link-row" href={dest.sources[0].url} target="_blank" rel="noopener noreferrer" title={dest.sources[0].title}>
              <span>
                {t("trip.source")} · {dest.sources[0].publisher}
              </span>
              <ExternalIcon size={16} />
            </a>
          )}
          <p className="hint">
            {t("trip.verified", { date: f.date(dest.verifiedAt) })} {t("common.notAdvice")}
          </p>
          {route !== undefined && (
            <details className="more">
              <summary>{t("trip.how")}</summary>
              <p className="muted">
                {t("trip.howBody", { amount: f.money(route.minAmount), duration: f.duration(route.seasoningMs) })}
              </p>
            </details>
          )}
        </div>

        <GoalCard dest={dest} savedUsd={savedHere} incomeAvgUsd={incomeAvg} fx={config.fx} fxStale={fxStale} />

        {(dest.requirement.type === "monthly_income" || dest.requirement.type === "annual_income") && dest.requirement.amount !== null && (
          <div className="card">
            <span className="label">{t("inc.compare")}</span>
            {income === null ? (
              <p className="muted">{t("inc.loading")}</p>
            ) : (
              <>
                <p className="sheet-lead" style={{ margin: "6px 0 8px" }}>
                  {t("inc.compareBody", {
                    need: need.headline,
                    avg: f.money(incomeAvg ?? 0n),
                  })}
                </p>
                {dest.requirement.currency !== "USD" && <p className="hint">{need.approx ?? t("inc.currencyNote")}</p>}
                <a className="link-row" href={`/income/${session.address}`} target="_blank" rel="noopener noreferrer">
                  <span>{t("inc.share")}</span>
                  <ExternalIcon size={16} />
                </a>
              </>
            )}
          </div>
        )}

        <DossierCard savings={savingsState} income={incomeState} />

        <div className="card tourist">
          <h2>{t("tour.title")}</h2>
          {tourist === undefined ? (
            <p className="muted">{t("tour.none")}</p>
          ) : (
            <>
              <p className="muted">{t("tour.lead", { country: countryName })}</p>
              <p className="sheet-lead" style={{ margin: "4px 0" }}>
                {tourist.visa.name}: {requirement(tourist, tr, f.official, config.fx, f.date(config.fx.date)).headline}
              </p>
              {tourist.sources[0] !== undefined && (
                <a className="link-row" href={tourist.sources[0].url} target="_blank" rel="noopener noreferrer">
                  <span>
                    {t("trip.source")} · {tourist.sources[0].publisher}
                  </span>
                  <ExternalIcon size={16} />
                </a>
              )}
            </>
          )}
        </div>
      </div>

      {picking && (
        <DestinationPicker
          destinations={config.destinations.filter((d) => d.visa.category !== "visitor")}
          passReady={config.routeIds}
          current={tripId}
          onPick={setTripId}
          onClose={() => setPicking(false)}
        />
      )}

      {saving && (
        <SaveSheet
          tripTitle={title}
          suggested={r !== null && r.required > r.saved ? r.required - r.saved : 0n}
          balance={chain.tusd}
          onClose={() => setSaving(false)}
          onSubmit={(amount, minutes) => {
            setSaving(false);
            void startTx({
              title: t("plan.save.title"),
              lines: [
                t("plan.save.1", { amount: f.money(amount), trip: title }),
                t("plan.save.2", { duration: f.duration(minutes * 60_000) }),
                t("plan.save.3"),
              ],
              cost: t("tx.cost.deposit"),
              build: async () =>
                (await session.contract.createDeposit({ owner: session.keyHash, routeId: dest.id, amount, lockForMs: minutes * 60_000 })).built,
            });
          }}
        />
      )}
    </div>
  );
}
