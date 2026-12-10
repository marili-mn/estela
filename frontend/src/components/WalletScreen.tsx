"use client";

import { DomainError, parseUnits, splitFuel, TUSD_DECIMALS } from "estela-off-chain";
import QRCode from "qrcode";
import { useEffect, useState } from "react";

import { useEstela } from "@/lib/estela-context";
import { fmtAda, fmtDuration, fmtTime, fmtTusd, routeTitle, shortAddress } from "@/lib/format";
import { useChainNow } from "@/lib/use-now";

const FAUCET_AMOUNT = 1_000n * 10n ** BigInt(TUSD_DECIMALS);

export function WalletScreen() {
  const { config, chain, session, startTx } = useEstela();
  const now = useChainNow(chain);
  const [routeId, setRouteId] = useState<string | null>(null);
  const [amountText, setAmountText] = useState("500");
  const [fuelPercent, setFuelPercent] = useState(20);
  const [lockMinutes, setLockMinutes] = useState("30");
  const [link, setLink] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (link === null) return setQr(null);
    QRCode.toDataURL(link, { margin: 1, width: 336, errorCorrectionLevel: "M" }).then(setQr, () => setQr(null));
  }, [link]);

  if (chain === null || session === null || config === null) return <p className="muted">Loading your wallet…</p>;
  const routes = chain.config.routes;
  const selected = routes.find((r) => r.id === (routeId ?? routes[0]?.id));
  const titleOf = (id: string) => routeTitle(config.destinations.find((d) => d.id === id), id);

  const unlocked = chain.deposits.filter((d) => d.lockEnd <= now);

  const parse = () => {
    try {
      const total = parseUnits(amountText, TUSD_DECIMALS);
      const lock = Number(lockMinutes);
      if (selected === undefined) throw new DomainError("Choose a route first.");
      if (total <= 0n) throw new DomainError("Enter an amount above zero.");
      if (!Number.isInteger(lock) || lock < 1 || lock > 525_600) throw new DomainError("Lock time must be between 1 minute and 1 year.");
      setFormError(null);
      return { total, lock, route: selected };
    } catch (e) {
      setFormError(e instanceof DomainError ? e.message : "Check the numbers and try again.");
      return null;
    }
  };

  const makeLink = () => {
    const parsed = parse();
    if (parsed === null) return;
    const url = new URL("/pay", window.location.origin);
    url.searchParams.set("to", session.address);
    url.searchParams.set("route", parsed.route.id);
    url.searchParams.set("amt", amountText.trim());
    url.searchParams.set("fuel", String(fuelPercent * 100));
    url.searchParams.set("lock", String(parsed.lock));
    setLink(url.toString());
    setCopied(false);
  };

  const payMyself = () => {
    const parsed = parse();
    if (parsed === null) return;
    if (parsed.total > chain.tusd) return setFormError("You do not have that much tUSD. Get some below first.");
    const { toVault, toHolder } = splitFuel(parsed.total, fuelPercent * 100);
    void startTx({
      title: "Pay yourself with Fuel",
      lines: [
        `Sends ${fmtTusd(parsed.total)} tUSD to your own wallet as a demo payment.`,
        `${fmtTusd(toVault)} tUSD (${fuelPercent}%) goes into a new vault deposit for ${titleOf(parsed.route.id)}, locked for ${fmtDuration(parsed.lock * 60_000)}.`,
        `${fmtTusd(toHolder)} tUSD stays in your wallet.`,
      ],
      build: async () =>
        (
          await session.contract.fuelPayment({
            holder: { keyHash: session.keyHash, address: session.address },
            routeId: parsed.route.id,
            total: parsed.total,
            fuelBps: fuelPercent * 100,
            lockForMs: parsed.lock * 60_000,
          })
        ).built,
    });
  };

  return (
    <div className="stack">
      <div className="card accent">
        <span className="label">Wallet</span>
        <div className="row" style={{ alignItems: "flex-end" }}>
          <div>
            <div className="big mono">{fmtTusd(chain.tusd)}</div>
            <div className="muted">tUSD (demo stablecoin)</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div className="mono">{fmtAda(chain.lovelace)}</div>
            <div className="muted">tADA</div>
          </div>
        </div>
        <p className="muted mono" style={{ margin: "10px 0 12px" }}>{shortAddress(session.address)}</p>
        <button
          className="btn ghost block"
          onClick={() =>
            void startTx({
              title: "Get demo tUSD",
              lines: [`Mints ${fmtTusd(FAUCET_AMOUNT)} tUSD, a test asset with no value, to your wallet.`],
              build: () => session.contract.faucetMint(FAUCET_AMOUNT),
            })
          }
        >
          Get {fmtTusd(FAUCET_AMOUNT)} demo tUSD
        </button>
      </div>

      <div className="card">
        <h2>Fuel</h2>
        <p className="muted">
          When someone pays you, a share goes straight into a locked vault deposit for your route, so your savings and
          their holding period build themselves.
        </p>
        <div className="stack">
          <div className="chips" role="group" aria-label="Route for Fuel">
            {routes.map((item) => (
              <button key={item.id} className="pill" aria-pressed={item.id === selected?.id} onClick={() => setRouteId(item.id)}>
                {config.destinations.find((d) => d.id === item.id)?.country ?? item.id}
              </button>
            ))}
          </div>
          <label className="field">
            <span className="label">Payment amount (tUSD)</span>
            <input className="input mono" inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} />
          </label>
          <label className="field">
            <span className="label">Fuel share: {fuelPercent}% goes to your vault</span>
            <input type="range" min={0} max={100} step={5} value={fuelPercent} onChange={(e) => setFuelPercent(Number(e.target.value))} />
          </label>
          <label className="field">
            <span className="label">Lock the vault share for (minutes)</span>
            <input className="input mono" inputMode="numeric" value={lockMinutes} onChange={(e) => setLockMinutes(e.target.value)} />
          </label>
          {formError !== null && <p className="error">{formError}</p>}
          <button className="btn block" onClick={makeLink}>
            Create payment link
          </button>
          <button className="btn ghost block" onClick={payMyself}>
            Pay myself (demo)
          </button>
        </div>
        {link !== null && (
          <div style={{ marginTop: 14 }}>
            {qr !== null && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="qr-img" src={qr} alt="QR code of your payment link" />
            )}
            <p className="mono copy muted">{link}</p>
            <button
              className="btn small ghost"
              onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true), () => setCopied(false))}
            >
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
        )}
      </div>

      <div className="card">
        <div className="row">
          <h2 style={{ margin: 0 }}>Your vault</h2>
          {unlocked.length > 0 && (
            <button
              className="btn small"
              onClick={() =>
                void startTx({
                  title: "Withdraw unlocked deposits",
                  lines: [
                    `Takes ${fmtTusd(unlocked.reduce((sum, d) => sum + d.amount, 0n))} tUSD out of ${unlocked.length} deposit(s) whose lock has ended.`,
                    "Each deposit token is burned. Funds come back to your wallet.",
                  ],
                  build: () => session.contract.withdraw(unlocked),
                })
              }
            >
              Withdraw {unlocked.length}
            </button>
          )}
        </div>
        {chain.deposits.length === 0 ? (
          <p className="muted" style={{ marginTop: 10 }}>Nothing saved yet. Deposits show up here.</p>
        ) : (
          <ul className="lines" style={{ marginTop: 12 }}>
            {[...chain.deposits]
              .sort((a, b) => (a.lockEnd < b.lockEnd ? -1 : 1))
              .map((d) => (
                <li key={`${d.ref.txHash}#${d.ref.outputIndex}`}>
                  <div className="row">
                    <b className="mono">{fmtTusd(d.amount)} tUSD</b>
                    <span className="muted">{d.lockEnd <= now ? "Unlocked" : `Unlocks ${fmtTime(d.lockEnd)} (in ${fmtDuration(d.lockEnd - now)})`}</span>
                  </div>
                  <div className="muted" style={{ fontSize: "0.85rem" }}>{titleOf(d.routeId)}</div>
                </li>
              ))}
          </ul>
        )}
      </div>
    </div>
  );
}
