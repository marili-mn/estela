"use client";

import { DomainError, parseUnits, TUSD_DECIMALS } from "estela-off-chain";
import { useState } from "react";

import { type MessageKey, useI18n } from "@/lib/i18n";

import { Sheet } from "./Sheet";

export const LOCK_CHOICES: { minutes: number; label: MessageKey }[] = [
  { minutes: 10, label: "lock.10m" },
  { minutes: 30, label: "lock.30m" },
  { minutes: 24 * 60, label: "lock.1d" },
  { minutes: 30 * 24 * 60, label: "lock.30d" },
  { minutes: 90 * 24 * 60, label: "lock.90d" },
];

/** Plain number text for an amount input (no grouping, up to 2 decimals). */
export const amountText = (units: bigint) => String(Number(units) / 1_000_000);

/** Move money from the everyday account into the trip account (a locked vault deposit). */
export function SaveSheet({
  tripTitle,
  suggested,
  balance,
  onClose,
  onSubmit,
}: {
  tripTitle: string;
  suggested: bigint;
  balance: bigint;
  onClose: () => void;
  onSubmit: (amount: bigint, minutes: number) => void;
}) {
  const { t, f } = useI18n();
  const start = suggested > 0n && suggested <= balance ? suggested : balance;
  const [text, setText] = useState(start > 0n ? amountText(start) : "");
  const [minutes, setMinutes] = useState(10);
  const [error, setError] = useState<MessageKey | null>(null);

  const submit = () => {
    try {
      const amount = parseUnits(text.trim().replace(",", ".") || "0", TUSD_DECIMALS);
      if (amount <= 0n) return setError("save.errZero");
      if (amount > balance) return setError("save.errBalance");
      onSubmit(amount, minutes);
    } catch (e) {
      setError(e instanceof DomainError ? "save.errNumber" : "save.errNumber");
    }
  };

  return (
    <Sheet title={t("save.title")} onClose={onClose}>
      <p className="muted">{t("save.for", { trip: tripTitle, balance: f.money(balance) })}</p>
      <label className="field">
        <span className="label">{t("save.amount")} (USD)</span>
        <input
          className="input mono amount-input"
          inputMode="decimal"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
        />
      </label>
      {suggested > 0n && (
        <button className="pill" style={{ marginTop: 8 }} onClick={() => setText(amountText(suggested))}>
          {t("save.missing", { amount: f.money(suggested) })}
        </button>
      )}
      <div className="field" style={{ marginTop: 16 }}>
        <span className="label">{t("save.lock")}</span>
        <div className="chips wrap" role="group" aria-label={t("save.lock")}>
          {LOCK_CHOICES.map((c) => (
            <button key={c.minutes} className="pill" aria-pressed={minutes === c.minutes} onClick={() => setMinutes(c.minutes)}>
              {t(c.label)}
            </button>
          ))}
        </div>
        <span className="hint">{t("save.lockNote")}</span>
      </div>
      {error !== null && <p className="error">{t(error)}</p>}
      <div className="actions">
        <button className="btn block" onClick={submit}>
          {t("save.review")}
        </button>
        <button className="btn text block" onClick={onClose}>
          {t("common.cancel")}
        </button>
      </div>
    </Sheet>
  );
}
