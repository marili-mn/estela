"use client";

import { DomainError, splitFuel } from "estela-off-chain";
import { useMemo } from "react";

import { AppShell } from "@/components/AppShell";
import { SignIn } from "@/components/SignIn";
import { useEstela } from "@/lib/estela-context";
import { routeTitle, shortAddress } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { parsePayParams } from "@/lib/pay-params";

/** A payment link: the payer reviews the terms, then pays with Fuel in one transaction. */
export default function PayPage() {
  const { session, config, chain, startTx } = useEstela();
  const { t, f } = useI18n();

  const parsed = useMemo(() => {
    if (config === null) return null;
    try {
      const params = new URLSearchParams(window.location.search);
      return { terms: parsePayParams(params, config.destinations.map((d) => d.id)), error: null };
    } catch (e) {
      return { terms: null, error: e instanceof DomainError ? e.message : "" };
    }
  }, [config]);

  if (session === null) {
    return (
      <AppShell>
        <SignIn note={t("pay.signin")} />
      </AppShell>
    );
  }

  if (parsed === null || config === null || chain === null) {
    return (
      <AppShell>
        <p className="muted">{t("common.loading")}</p>
      </AppShell>
    );
  }

  if (parsed.terms === null) {
    return (
      <AppShell>
        <div className="card">
          <h2>{t("pay.invalid")}</h2>
          {parsed.error && <p className="error">{parsed.error}</p>}
        </div>
      </AppShell>
    );
  }

  const terms = parsed.terms;
  const { toVault, toHolder } = splitFuel(terms.total, terms.fuelBps);
  const payDest = config.destinations.find((d) => d.id === terms.routeId);
  const title = routeTitle(payDest, terms.routeId, payDest ? f.country(payDest.iso2, payDest.country) : undefined);
  const enough = chain.tusd >= terms.total;
  const duration = f.duration(terms.lockMinutes * 60_000);

  return (
    <AppShell>
      <div className="screen">
        <div className="card accent">
          <span className="label">{t("pay.request")}</span>
          <div className="big mono">{f.money(terms.total)}</div>
          {/* The whole address: a look-alike that shares only its start and end must not pass. */}
          <p className="muted mono" style={{ overflowWrap: "anywhere" }}>
            {t("pay.to", { to: terms.to })}
          </p>
        </div>
        <div className="card">
          <h2>{t("pay.what")}</h2>
          <ul className="facts">
            <li>{t("pay.holder", { amount: f.money(toHolder) })}</li>
            <li>{t("pay.vault", { amount: f.money(toVault), trip: title, duration })}</li>
          </ul>
          {!enough && <p className="error">{t("pay.notEnough", { amount: f.money(chain.tusd) })}</p>}
          <div className="actions">
            <button
              className="btn block"
              disabled={!enough}
              onClick={() =>
                void startTx({
                  title: t("plan.pay.title"),
                  lines: [
                    t("plan.pay.1", { amount: f.money(terms.total), to: shortAddress(terms.to) }),
                    t("plan.pay.2", { vault: f.money(toVault), trip: title, duration, holder: f.money(toHolder) }),
                  ],
                  cost: t("tx.cost.fuel"),
                  build: async () =>
                    (
                      await session.contract.fuelPayment({
                        holder: { keyHash: terms.holderKeyHash, address: terms.to },
                        routeId: terms.routeId,
                        total: terms.total,
                        fuelBps: terms.fuelBps,
                        lockForMs: terms.lockMinutes * 60_000,
                      })
                    ).built,
                })
              }
            >
              {t("pay.button")}
            </button>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
