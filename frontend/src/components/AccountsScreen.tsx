"use client";

import { parseUnits, splitFuel, TUSD_DECIMALS } from "estela-off-chain";
import QRCode from "qrcode";
import { useEffect, useState } from "react";

import { useEstela } from "@/lib/estela-context";
import { useI18n } from "@/lib/i18n";
import { useChainNow } from "@/lib/use-now";

import { Flag } from "./Flag";
import { IncomeCard } from "./IncomeCard";
import { CopyIcon, LockIcon } from "./Icons";
import { LOCK_CHOICES } from "./SaveSheet";
import { Sheet } from "./Sheet";
import { ReceiveSheet, SendSheet } from "./TransferSheets";

// The faucet policy allows up to 10,000 tUSD per transaction; the demo routes ask for a few thousand.
const FAUCET_AMOUNT = 10_000n * 10n ** BigInt(TUSD_DECIMALS);
// Below this, a new account cannot pay network fees and collateral: point it to the test ADA faucet.
const LOW_ADA = 5_000_000n;
const TESTNET_FAUCET = "https://docs.cardano.org/cardano-testnets/tools/faucet";

/**
 * Two accounts: the everyday one is the wallet itself, free to use; the trip one is the vault,
 * where savings stay locked and build their history. Both are on chain; Estela holds neither.
 */
export function AccountsScreen() {
  const { config, chain, session, startTx, tripId, starter, requestStarter } = useEstela();
  const { t, f } = useI18n();
  const now = useChainNow(chain);
  const [requesting, setRequesting] = useState(false);
  const [transfer, setTransfer] = useState<"send" | "receive" | null>(null);

  if (chain === null || session === null || config === null) return <p className="muted">{t("common.loading")}</p>;
  const destOf = (id: string) => config.destinations.find((x) => x.id === id);
  const locked = chain.deposits.reduce((sum, d) => sum + d.amount, 0n);
  const unlocked = chain.deposits.filter((d) => d.lockEnd <= now);
  const sorted = [...chain.deposits].sort((a, b) => (a.lockEnd < b.lockEnd ? -1 : 1));

  return (
    <div className="screen">
      <div className="grid">
        <div className="card accent account">
          <div className="row">
            <span className="label">{t("acc.everyday")}</span>
            <span className="chip">
              <Flag iso2="ar" size={12} /> {t("acc.everydayNote")}
            </span>
          </div>
          <div className="balance">
            <span className="big mono">{f.money(chain.tusd)}</span>
          </div>
          <p className="muted small-text">{t("acc.ada", { amount: f.ada(chain.lovelace) })}</p>
          {chain.lovelace < LOW_ADA &&
            (starter === "sending" ? (
              <p className="notice" style={{ marginTop: 10 }} role="status">
                {t("acc.starterSending")}
              </p>
            ) : (
              <div className="notice" style={{ marginTop: 10 }}>
                <p style={{ margin: "0 0 8px" }}>{t("acc.needAda")}</p>
                <div className="actions pair" style={{ marginTop: 0 }}>
                  <button className="btn ghost small" onClick={() => void requestStarter()}>
                    {t("acc.starterRetry")}
                  </button>
                  <a className="btn ghost small link-btn" href={TESTNET_FAUCET} target="_blank" rel="noopener noreferrer">
                    {t("acc.faucet")}
                  </a>
                </div>
              </div>
            ))}
          <div className="actions pair">
            <button className="btn" onClick={() => setTransfer("send")}>
              {t("acc.send")}
            </button>
            <button className="btn" onClick={() => setTransfer("receive")}>
              {t("acc.receive")}
            </button>
          </div>
          <div className="actions two">
            <button className="btn ghost" onClick={() => setRequesting(true)}>
              {t("acc.request")}
            </button>
            <button
              className="btn ghost"
              disabled={chain.lovelace < LOW_ADA}
              title={chain.lovelace < LOW_ADA ? t("acc.needAdaShort") : undefined}
              onClick={() =>
                void startTx({
                  title: t("plan.faucet.title"),
                  lines: [t("plan.faucet.1", { amount: f.money(FAUCET_AMOUNT) }), t("plan.faucet.2")],
                  cost: t("tx.cost.small"),
                  build: () => session.contract.faucetMint(FAUCET_AMOUNT),
                })
              }
            >
              {t("acc.addTest")}
            </button>
          </div>
        </div>

        <div className="card account">
          <div className="row">
            <span className="label">{t("acc.trip")}</span>
            <span className="chip">
              <LockIcon size={14} /> {t("acc.tripNote")}
            </span>
          </div>
          <div className="balance">
            <span className="big mono">{f.money(locked)}</span>
          </div>
          {sorted.length === 0 ? (
            <p className="muted">{t("acc.empty")}</p>
          ) : (
            <ul className="deposits">
              {sorted.map((d) => {
                const dest = destOf(d.routeId);
                return (
                  <li key={`${d.ref.txHash}#${d.ref.outputIndex}`}>
                    {dest !== undefined && <Flag iso2={dest.iso2} size={16} />}
                    <div>
                      <b className="mono">{f.money(d.amount)}</b>
                      <span className="muted small-text">{dest !== undefined ? f.country(dest.iso2, dest.country) : d.routeId}</span>
                    </div>
                    <span className={d.lockEnd <= now ? "tag ok" : "tag"}>
                      {d.lockEnd <= now ? t("acc.availableNow") : t("acc.availableAt", { time: f.time(d.lockEnd) })}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {unlocked.length > 0 && (
            <button
              className="btn ghost block"
              onClick={() =>
                void startTx({
                  title: t("plan.withdraw.title"),
                  lines: [t("plan.withdraw.1", { amount: f.money(unlocked.reduce((s, d) => s + d.amount, 0n)) }), t("plan.withdraw.2")],
                  cost: t("tx.cost.small"),
                  build: () => session.contract.withdraw(unlocked),
                })
              }
            >
              {t("acc.moveBack")}
            </button>
          )}
        </div>

        <IncomeCard />

        <div className="card">
          <h2>{t("acc.bank")}</h2>
          <p className="muted">{t("acc.bankBody")}</p>
        </div>
      </div>

      {requesting && (
        <RequestSheet defaultRoute={tripId ?? config.routeIds[0] ?? config.destinations[0]!.id} onClose={() => setRequesting(false)} />
      )}
      {transfer === "send" && <SendSheet onClose={() => setTransfer(null)} />}
      {transfer === "receive" && <ReceiveSheet onClose={() => setTransfer(null)} />}
    </div>
  );
}

/** Ask a client to pay you: a share of the payment goes straight to your trip account. */
function RequestSheet({ defaultRoute, onClose }: { defaultRoute: string; onClose: () => void }) {
  const { config, chain, session, startTx } = useEstela();
  const { t, f } = useI18n();
  const [text, setText] = useState("500");
  const [pct, setPct] = useState(20);
  const [lock, setLock] = useState(30);
  const [link, setLink] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (link === null) return setQr(null);
    QRCode.toDataURL(link, { margin: 1, width: 320, errorCorrectionLevel: "M" }).then(setQr, () => setQr(null));
  }, [link]);

  if (config === null || chain === null || session === null) return null;
  const dest = config.destinations.find((d) => d.id === defaultRoute);
  const title = dest ? `${f.country(dest.iso2, dest.country)} · ${dest.visa.name}` : defaultRoute;

  let total = 0n;
  try {
    total = parseUnits(text.trim().replace(",", ".") || "0", TUSD_DECIMALS);
  } catch {
    total = 0n;
  }
  const split = splitFuel(total, pct * 100);
  const valid = () => {
    if (total <= 0n) {
      setError(t("save.errZero"));
      return false;
    }
    setError(null);
    return true;
  };

  return (
    <Sheet title={t("req.title")} onClose={onClose}>
      <p className="muted">{t("req.lead", { trip: title })}</p>
      <label className="field">
        <span className="label">{t("save.amount")} (USD)</span>
        <input className="input mono amount-input" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <label className="field" style={{ marginTop: 14 }}>
        <span className="label">{t("req.share", { pct })}</span>
        <input type="range" min={0} max={100} step={5} value={pct} onChange={(e) => setPct(Number(e.target.value))} />
      </label>
      <p className="hint">{t("req.split", { vault: f.money(split.toVault), holder: f.money(split.toHolder) })}</p>
      <div className="field" style={{ marginTop: 12 }}>
        <span className="label">{t("req.lockFor")}</span>
        <div className="chips wrap" role="group" aria-label={t("req.lockFor")}>
          {LOCK_CHOICES.map((c) => (
            <button key={c.minutes} className="pill" aria-pressed={lock === c.minutes} onClick={() => setLock(c.minutes)}>
              {t(c.label)}
            </button>
          ))}
        </div>
      </div>
      {error !== null && <p className="error">{error}</p>}

      {link !== null ? (
        <div className="share">
          {qr !== null && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="qr-img" src={qr} alt="QR" />
          )}
          <button className="btn ghost block" onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true), () => setCopied(false))}>
            <CopyIcon /> {copied ? t("req.linkCopied") : t("req.copyLink")}
          </button>
        </div>
      ) : (
        <div className="actions">
          <button
            className="btn block"
            onClick={() => {
              if (!valid()) return;
              const url = new URL("/pay", window.location.origin);
              url.searchParams.set("to", session.address);
              url.searchParams.set("route", defaultRoute);
              url.searchParams.set("amt", String(Number(total) / 1_000_000));
              url.searchParams.set("fuel", String(pct * 100));
              url.searchParams.set("lock", String(lock));
              setLink(url.toString());
              setCopied(false);
            }}
          >
            {t("req.create")}
          </button>
          <button
            className="btn text block"
            onClick={() => {
              if (!valid()) return;
              if (total > chain.tusd) return setError(t("save.errBalance"));
              onClose();
              void startTx({
                title: t("plan.fuel.title"),
                lines: [
                  t("plan.fuel.1", { amount: f.money(total) }),
                  t("plan.fuel.2", { vault: f.money(split.toVault), trip: title, duration: f.duration(lock * 60_000) }),
                  t("plan.fuel.3", { holder: f.money(split.toHolder) }),
                ],
                cost: t("tx.cost.fuel"),
                build: async () =>
                  (
                    await session.contract.fuelPayment({
                      holder: { keyHash: session.keyHash, address: session.address },
                      routeId: defaultRoute,
                      total,
                      fuelBps: pct * 100,
                      lockForMs: lock * 60_000,
                    })
                  ).built,
              });
            }}
          >
            {t("req.try")}
          </button>
        </div>
      )}
    </Sheet>
  );
}
