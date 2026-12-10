"use client";

import { type Destination, readiness, type Route } from "estela-off-chain";
import { useEffect, useState } from "react";

import { useEstela } from "@/lib/estela-context";
import { useI18n, type Vars } from "@/lib/i18n";
import { useChainNow } from "@/lib/use-now";

import type { Tab } from "./AppShell";
import { DestinationPicker } from "./DestinationPicker";
import { Flag } from "./Flag";
import { ExternalIcon } from "./Icons";
import { Runway } from "./Runway";
import { SaveSheet } from "./SaveSheet";

type Tr = (key: string, vars?: Vars) => string;

/** The official requirement in one headline and at most two short lines. */
function requirement(dest: Destination, tr: Tr, official: (a: number, c: string) => string) {
  const r = dest.requirement;
  const details: string[] = [];
  if (r.seasoningDays !== null) details.push(tr("req.held", { days: r.seasoningDays }));
  else if (r.statementMonths !== null) details.push(tr("req.statements", { months: r.statementMonths }));
  if (r.cryptoPosition === "excluded") details.push(tr("req.noCrypto"));
  else if (r.cryptoPosition === "not_mentioned") details.push(tr("req.cryptoUnknown"));
  if (dest.unverified) details.push(tr("req.unverified"));
  if (r.type === "none") return { headline: tr("req.none"), details };
  if (r.type === "case_by_case") return { headline: tr("req.caseByCase"), details };
  if (r.amount === null || r.currency === null) return { headline: tr("req.tbc"), details };
  const money = official(r.amount, r.currency);
  return { headline: tr(`req.${r.period ?? "total"}`, { money }), details: details.slice(0, 2) };
}

/** A rough trip budget, kept in this browser only. */
type Budget = { flights: string; nights: string; stay: string; daily: string };
const EMPTY: Budget = { flights: "", nights: "", stay: "", daily: "" };
const num = (s: string) => {
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

function useBudget(id: string | null): [Budget, (b: Budget) => void] {
  const [budget, setBudget] = useState<Budget>(EMPTY);
  useEffect(() => {
    if (id === null) return;
    try {
      const raw = localStorage.getItem(`estela:budget:${id}`);
      setBudget(raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<Budget>) } : EMPTY);
    } catch {
      setBudget(EMPTY);
    }
  }, [id]);
  const save = (b: Budget) => {
    setBudget(b);
    try {
      if (id !== null) localStorage.setItem(`estela:budget:${id}`, JSON.stringify(b));
    } catch {
      // not remembering is fine
    }
  };
  return [budget, save];
}

export function TripScreen({ go }: { go: (tab: Tab) => void }) {
  const { config, chain, session, startTx, tripId, setTripId } = useEstela();
  const { t, tr, f } = useI18n();
  const now = useChainNow(chain);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [budget, setBudget] = useBudget(tripId);

  if (chain === null || session === null || config === null || tripId === null) {
    return <p className="muted">{t("common.loading")}</p>;
  }
  const dest = config.destinations.find((d) => d.id === tripId);
  if (dest === undefined) return <p className="notice">{t("common.loading")}</p>;

  const route: Route | undefined = chain.config.routes.find((r) => r.id === dest.id);
  const title = `${dest.country} · ${dest.visa.name}`;
  const need = requirement(dest, tr, f.official);
  const savedHere = chain.deposits.filter((d) => d.routeId === dest.id && d.lockEnd > now).reduce((s, d) => s + d.amount, 0n);
  const r = route === undefined ? null : readiness(chain.deposits, route, session.keyHash, now);
  const cleared = r?.stage === "cleared";

  let status = "";
  if (r !== null) {
    if (r.stage === "empty") status = t("trip.status.empty");
    else if (r.stage === "saving") status = t("trip.status.saving", { missing: f.money(r.required - r.saved) });
    else if (r.stage === "seasoning") status = t("trip.status.seasoning", { time: r.clearedAt === null ? "…" : f.time(r.clearedAt) });
    else status = t("trip.status.cleared");
  }

  const budgetTotal = Math.round(num(budget.flights) + num(budget.nights) * (num(budget.stay) + num(budget.daily)));
  const budgetUnits = BigInt(budgetTotal) * 1_000_000n;
  const budgetPct = budgetUnits === 0n ? 0 : Math.min(100, Number((savedHere * 100n) / budgetUnits));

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
          <Flag iso2={dest.iso2} size={42} label={dest.country} />
          <div>
            <span className="label">{t("trip.your")}</span>
            <h1>{dest.country}</h1>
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
          {need.details.map((line) => (
            <p key={line} className="muted" style={{ marginBottom: 6 }}>
              {line}
            </p>
          ))}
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

        <details className="card more budget-card">
          <summary>
            <span>{t("trip.budget")}</span>
            {budgetTotal > 0 && <b className="mono">{f.money(budgetUnits)}</b>}
          </summary>
          <div className="budget">
            {(
              [
                ["flights", "trip.flights"],
                ["nights", "trip.nights"],
                ["stay", "trip.stay"],
                ["daily", "trip.daily"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="field">
                <span className="label">{t(label)}</span>
                <input
                  className="input mono"
                  inputMode="decimal"
                  value={budget[key]}
                  placeholder="0"
                  onChange={(e) => setBudget({ ...budget, [key]: e.target.value })}
                />
              </label>
            ))}
          </div>
          {budgetTotal > 0 && (
            <>
              <div className="row" style={{ marginTop: 14 }}>
                <span>{t("trip.total")}</span>
                <b className="mono">{f.money(budgetUnits)}</b>
              </div>
              <div className="meter" role="progressbar" aria-valuenow={budgetPct} aria-valuemin={0} aria-valuemax={100}>
                <span style={{ width: `${budgetPct}%` }} />
              </div>
              <p className="hint">{t("trip.budgetSaved", { pct: budgetPct })}</p>
            </>
          )}
          <p className="hint">{t("trip.budgetNote")}</p>
        </details>
      </div>

      {picking && (
        <DestinationPicker
          destinations={config.destinations}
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
