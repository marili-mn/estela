"use client";

import { formatUnits, MIN_ADA_SEND, parseUnits, recipientProblem, TUSD_DECIMALS } from "estela-off-chain";
import QRCode from "qrcode";
import { useEffect, useState } from "react";

import { useEstela } from "@/lib/estela-context";
import { useI18n } from "@/lib/i18n";

import { CopyIcon } from "./Icons";
import { Sheet } from "./Sheet";

const NETWORK_ID = { preview: 0, preprod: 0, mainnet: 1 } as const;
const ADA_DECIMALS = 6;
// Left in the wallet when sending ADA: the network fee, plus the ADA that must ride along with
// the tUSD the wallet keeps.
const ADA_RESERVE = 3_000_000n;

/** Your wallet address, to receive from any Cardano wallet or exchange. */
export function ReceiveSheet({ onClose }: { onClose: () => void }) {
  const { session } = useEstela();
  const { t } = useI18n();
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const address = session?.address ?? null;

  useEffect(() => {
    if (address === null) return;
    QRCode.toDataURL(address, { margin: 1, width: 320, errorCorrectionLevel: "M" }).then(setQr, () => setQr(null));
  }, [address]);

  if (address === null) return null;
  return (
    <Sheet title={t("recv.title")} onClose={onClose}>
      <p className="muted">{t("recv.lead")}</p>
      <div className="share">
        {qr !== null && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="qr-img" src={qr} alt={t("recv.qrAlt")} />
        )}
        <p className="mono address-full">{address}</p>
        <button
          className="btn ghost block"
          onClick={() => navigator.clipboard.writeText(address).then(() => setCopied(true), () => setCopied(false))}
        >
          <CopyIcon /> {copied ? t("recv.copied") : t("recv.copy")}
        </button>
      </div>
      <p className="hint">{t("recv.network")}</p>
      <p className="hint">{t("recv.tip")}</p>
    </Sheet>
  );
}

type Asset = "tusd" | "ada";

/** Send tUSD or ADA from the everyday account to another wallet. */
export function SendSheet({ onClose }: { onClose: () => void }) {
  const { config, chain, session, startTx } = useEstela();
  const { t, f } = useI18n();
  const [asset, setAsset] = useState<Asset>("tusd");
  const [to, setTo] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (config === null || chain === null || session === null) return null;
  const networkId = NETWORK_ID[config.network];
  const decimals = asset === "tusd" ? TUSD_DECIMALS : ADA_DECIMALS;
  const balance = asset === "tusd" ? chain.tusd : chain.lovelace;
  const sendable = asset === "tusd" ? balance : balance > ADA_RESERVE ? balance - ADA_RESERVE : 0n;
  const show = (units: bigint, which: Asset = asset) => (which === "tusd" ? f.money(units) : f.ada(units));

  let amount = 0n;
  try {
    amount = parseUnits(text.trim().replace(",", ".") || "0", decimals);
  } catch {
    amount = -1n;
  }

  const review = () => {
    const problem = recipientProblem(to, networkId);
    if (problem !== null) return setError(t(`send.err.${problem}`));
    if (amount < 0n) return setError(t("send.err.amount"));
    if (amount === 0n) return setError(t("save.errZero"));
    if (asset === "ada" && amount < MIN_ADA_SEND) return setError(t("send.err.minAda"));
    if (amount > sendable) return setError(asset === "ada" ? t("send.err.reserve") : t("send.err.balance"));
    if (chain.lovelace < ADA_RESERVE) return setError(t("send.err.fee"));
    setError(null);
    const recipient = to.trim();
    onClose();
    void startTx({
      title: t("plan.send.title"),
      lines: [
        t("plan.send.1", { amount: show(amount) }),
        t("plan.send.2", { address: recipient }),
        t("plan.send.3"),
      ],
      cost: t("tx.cost.small"),
      build: () => session.contract.send({ to: recipient, asset, amount }),
    });
  };

  return (
    <Sheet title={t("send.title")} onClose={onClose}>
      <div className="field">
        <span className="label">{t("send.asset")}</span>
        <div className="chips" role="group" aria-label={t("send.asset")}>
          {(["tusd", "ada"] as const).map((a) => (
            <button
              key={a}
              className="pill"
              aria-pressed={asset === a}
              onClick={() => {
                setAsset(a);
                setText("");
                setError(null);
              }}
            >
              {a === "tusd" ? "tUSD" : t("send.ada")}
            </button>
          ))}
        </div>
        <p className="hint">{t("send.available", { amount: show(sendable) })}</p>
      </div>

      <label className="field" style={{ marginTop: 12 }}>
        <span className="label">{t("send.to")}</span>
        <textarea
          className="input mono address-input"
          rows={3}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          placeholder={networkId === 0 ? "addr_test1…" : "addr1…"}
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
      </label>

      <div className="field" style={{ marginTop: 12 }}>
        <label className="label" htmlFor="send-amount">
          {t("save.amount")} ({asset === "tusd" ? "USD" : "ADA"})
        </label>
        <div className="row">
          <input
            id="send-amount"
            className="input mono amount-input"
            inputMode="decimal"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button
            className="btn text"
            onClick={() => setText(formatUnits(sendable, decimals))}
            disabled={sendable === 0n}
          >
            {t("send.max")}
          </button>
        </div>
      </div>

      {error !== null && <p className="error">{error}</p>}
      <p className="hint">{t("send.final")}</p>
      <div className="actions">
        <button className="btn block" onClick={review}>
          {t("send.review")}
        </button>
      </div>
    </Sheet>
  );
}
