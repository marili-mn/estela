"use client";

import { useEstela } from "@/lib/estela-context";
import { explorerTx } from "@/lib/format";
import { LOCAL_WALLET_ID } from "@/lib/local-wallet";
import { useI18n } from "@/lib/i18n";

import { CheckIcon, ExternalIcon, LockIcon } from "./Icons";
import { Sheet } from "./Sheet";

const STEPS = ["building", "signing", "submitting", "confirming"] as const;

/** One place that walks every transaction through review, approval and confirmation. */
export function TxSheet() {
  const { tx, confirmTx, closeTx, config, session } = useEstela();
  const { t, tr } = useI18n();
  if (tx.phase === "idle") return null;

  const current = STEPS.indexOf(tx.phase as (typeof STEPS)[number]);
  const busy = current >= 0;
  const [headline, ...details] = tx.plan.lines;

  return (
    <Sheet title={tx.plan.title} onClose={closeTx} locked={busy}>
      {tx.phase === "review" && (
        <>
          <p className="sheet-lead">{headline}</p>
          {details.length > 0 && (
            <ul className="facts">
              {details.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
          <dl className="cost">
            <dt>{t("tx.cost")}</dt>
            <dd>{tx.plan.cost}</dd>
            <dt>{t("tx.fee")}</dt>
            <dd>{t("tx.none")}</dd>
          </dl>
          <p className="hint secure">
            <LockIcon size={15} /> {session?.walletId === LOCAL_WALLET_ID ? t("tx.secureLocal") : t("tx.secure")}
          </p>
          <div className="actions">
            <button className="btn block" onClick={() => void confirmTx()}>
              {t("tx.confirm")}
            </button>
            <button className="btn text block" onClick={closeTx}>
              {t("tx.notNow")}
            </button>
          </div>
        </>
      )}

      {busy && (
        <>
          <ol className="steps" aria-label="Progress">
            {STEPS.map((step, i) => (
              <li key={step} className={i < current ? "done" : i === current ? "now" : ""}>
                <span className="step-dot">{i < current ? <CheckIcon size={14} /> : i + 1}</span>
                {t(`tx.step.${step}`)}
              </li>
            ))}
          </ol>
          <p className="sheet-lead" aria-live="polite">
            {t(`tx.wait.${STEPS[current]!}`)}
          </p>
          <p className="hint">{t("tx.keepOpen")}</p>
        </>
      )}

      {tx.phase === "done" && (
        <>
          <div className="done-mark" aria-hidden="true">
            <CheckIcon size={34} />
          </div>
          <p className="sheet-lead" style={{ textAlign: "center" }}>
            {t("tx.done")}
          </p>
          <a className="link-row" href={explorerTx(config?.network ?? "preprod", tx.txHash)} target="_blank" rel="noopener noreferrer">
            <span>{t("tx.receipt")}</span>
            <ExternalIcon size={16} />
          </a>
          <div className="actions">
            <button className="btn block" onClick={closeTx}>
              {t("common.close")}
            </button>
          </div>
        </>
      )}

      {tx.phase === "error" && (
        <>
          <p className="error">{tr(tx.message)}</p>
          <div className="actions">
            <button className="btn ghost block" onClick={closeTx}>
              {t("common.close")}
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}
