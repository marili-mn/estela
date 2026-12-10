"use client";

import { DomainError, type Destination, parseUnits, readiness, TUSD_DECIMALS, type Waypoint } from "estela-off-chain";
import { useState } from "react";

import { useEstela } from "@/lib/estela-context";
import { fmtDuration, fmtTime, fmtTusd, routeTitle } from "@/lib/format";
import { useChainNow } from "@/lib/use-now";

import { Runway } from "./Runway";
import type { Tab } from "./AppShell";

function describeRequirement(dest: Destination): { headline: string; details: string[] } {
  const r = dest.requirement;
  const money = r.amount === null ? null : `${r.amount.toLocaleString("en-US")} ${r.currency}`;
  const period = r.period === "month" ? " per month" : r.period === "year" ? " per year" : r.period === "day" ? " per day" : r.period === "total" ? " in total" : "";
  const details: string[] = [];
  if (r.seasoningDays !== null) details.push(`Funds must have been held for ${r.seasoningDays} consecutive days.`);
  if (r.statementMonths !== null) details.push(`${r.statementMonths} months of statements are requested.`);
  if (r.cryptoPosition === "excluded") details.push("Official guidance does not accept cryptocurrency as evidence.");
  else if (r.cryptoPosition === "not_mentioned") details.push("Official sources do not mention crypto: the bank deposit is still what is asked for.");
  if (dest.unverified) details.push("This figure could not be verified against an official page yet.");

  if (r.type === "none") return { headline: "No proof of funds required for an Argentine passport", details };
  if (r.type === "case_by_case") return { headline: "No fixed amount: decided case by case", details };
  return { headline: money === null ? "Amount to be confirmed" : `${money}${period}`, details };
}

function waypointText(w: Waypoint): string {
  switch (w.kind) {
    case "save":
      return `Save ${fmtTusd(w.missing)} tUSD more into your vault.`;
    case "season":
      return `Your funds finish aging at ${fmtTime(w.at)}.`;
    case "pass":
      return "Issue your Estela Pass.";
  }
}

export function RouteScreen({ go }: { go: (tab: Tab) => void }) {
  const { config, chain, session, startTx } = useEstela();
  const now = useChainNow(chain);
  const routes = chain?.config.routes ?? [];
  const [routeId, setRouteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (chain === null || session === null || config === null) return <p className="muted">Loading your route…</p>;
  const route = routes.find((r) => r.id === (routeId ?? routes[0]?.id));
  if (route === undefined) return <p className="notice">No routes are configured yet.</p>;

  const dest = config.destinations.find((d) => d.id === route.id);
  const title = routeTitle(dest, route.id);
  const r = readiness(chain.deposits, route, session.keyHash, now);
  const need = dest === undefined ? { headline: "Official record not available", details: [] as string[] } : describeRequirement(dest);
  const cleared = r.stage === "cleared";
  const stageText = { empty: "Not started", saving: "Saving", seasoning: "Aging", cleared: "Cleared for takeoff" }[r.stage];

  const issuePass = () =>
    void startTx({
      title: "Issue your Estela Pass",
      lines: [
        `Mints your Estela Pass for ${title}.`,
        `Counts ${fmtTusd(r.seasoned)} tUSD from deposits that have aged enough.`,
        "Your deposits stay in the vault; the Pass only reads them.",
      ],
      build: async () => (await session.contract.mintPass(route.id)).built,
      onDone: () => go("pass"),
    });

  return (
    <div className="stack">
      <div className="chips" role="group" aria-label="Choose a route">
        {routes.map((item) => (
          <button key={item.id} className="pill" aria-pressed={item.id === route.id} onClick={() => setRouteId(item.id)}>
            {config.destinations.find((d) => d.id === item.id)?.country ?? item.id}
          </button>
        ))}
      </div>

      <div className="card accent">
        <span className="label">Route</span>
        <h1 style={{ fontSize: "1.45rem" }}>{title}</h1>
        <Runway progressBps={r.progressBps} cleared={cleared} />
        <div className="row">
          <span className="big mono">{(r.progressBps / 100).toFixed(0)}%</span>
          <span className="chip" style={cleared ? { color: "var(--cleared)", borderColor: "var(--cleared)" } : undefined}>
            {stageText}
          </span>
        </div>
        <p className="muted mono" style={{ marginTop: 8 }}>
          {fmtTusd(r.saved)} saved · {fmtTusd(r.seasoned)} aged · {fmtTusd(r.required)} needed
        </p>
        <div className="stack" style={{ marginTop: 6 }}>
          {cleared ? (
            <button className="btn cleared block" onClick={issuePass}>
              Issue my Estela Pass
            </button>
          ) : (
            <button className="btn block" onClick={() => setSaving(true)}>
              Save into the vault
            </button>
          )}
          {cleared && (
            <button className="btn ghost block" onClick={() => setSaving(true)}>
              Save more
            </button>
          )}
        </div>
      </div>

      <div className="card">
        <h2>Next waypoints</h2>
        <ol className="waypoints">
          {r.waypoints.map((w, i) => (
            <li key={`${w.kind}-${i}`} className={cleared && w.kind !== "pass" ? "done" : ""}>
              <span className="pin" />
              <span>{waypointText(w)}</span>
            </li>
          ))}
        </ol>
      </div>

      <div className="card">
        <span className="label">Official requirement</span>
        <h2 style={{ margin: "4px 0 6px" }}>{need.headline}</h2>
        {need.details.map((line) => (
          <p key={line} className="muted" style={{ marginBottom: 6 }}>
            {line}
          </p>
        ))}
        <p className="notice">
          In this demo the rule is {fmtTusd(route.minAmount)} tUSD held for {fmtDuration(route.seasoningMs)}, so you can
          finish the whole flow in one sitting.
        </p>
        {dest !== undefined && (
          <p style={{ marginTop: 10, marginBottom: 0, fontSize: "0.85rem" }}>
            Source:{" "}
            {dest.sources.map((s, i) => (
              <span key={s.url}>
                {i > 0 && " · "}
                <a href={s.url} target="_blank" rel="noopener noreferrer">
                  {s.publisher}
                </a>
              </span>
            ))}
            <span className="muted"> · verified {dest.verifiedAt}. Information only, not immigration advice.</span>
          </p>
        )}
      </div>

      {saving && (
        <SaveSheet
          routeTitle={title}
          suggested={r.required > r.saved ? r.required - r.saved : 0n}
          onClose={() => setSaving(false)}
          onSubmit={(amount, minutes) => {
            setSaving(false);
            void startTx({
              title: "Save into your vault",
              lines: [
                `Locks ${fmtTusd(amount)} tUSD in your vault for ${title}.`,
                `It stays locked for about ${fmtDuration(minutes * 60_000)}; only you can take it out, and only after that.`,
                "The aging clock for this deposit starts when the transaction is confirmed.",
              ],
              build: async () =>
                (await session.contract.createDeposit({ owner: session.keyHash, routeId: route.id, amount, lockForMs: minutes * 60_000 })).built,
            });
          }}
          balance={chain.tusd}
        />
      )}
    </div>
  );
}

function SaveSheet({
  routeTitle: title,
  suggested,
  balance,
  onClose,
  onSubmit,
}: {
  routeTitle: string;
  suggested: bigint;
  balance: bigint;
  onClose: () => void;
  onSubmit: (amount: bigint, minutes: number) => void;
}) {
  const [amountText, setAmountText] = useState(suggested > 0n ? fmtTusd(suggested).replace(/,/g, "") : "100");
  const [minutes, setMinutes] = useState("30");
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    try {
      const amount = parseUnits(amountText, TUSD_DECIMALS);
      const lock = Number(minutes);
      if (amount <= 0n) throw new DomainError("Enter an amount above zero.");
      if (amount > balance) throw new DomainError("You do not have that much tUSD. Get some in the Wallet tab.");
      if (!Number.isInteger(lock) || lock < 1 || lock > 525_600) throw new DomainError("Lock time must be between 1 minute and 1 year.");
      onSubmit(amount, lock);
    } catch (e) {
      setError(e instanceof DomainError ? e.message : "Check the numbers and try again.");
    }
  };

  return (
    <div className="scrim" role="dialog" aria-modal="true" aria-labelledby="save-title">
      <div className="sheet">
        <h2 id="save-title">Save into your vault</h2>
        <p className="muted">For {title}. You have {fmtTusd(balance)} tUSD.</p>
        <div className="stack">
          <label className="field">
            <span className="label">Amount (tUSD)</span>
            <input className="input mono" inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} />
          </label>
          <label className="field">
            <span className="label">Lock for (minutes)</span>
            <input className="input mono" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </label>
          {error !== null && <p className="error">{error}</p>}
          <button className="btn block" onClick={submit}>
            Review
          </button>
          <button className="btn ghost block" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
