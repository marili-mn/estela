"use client";

import type { Destination } from "estela-off-chain";
import { useState } from "react";

import { useI18n } from "@/lib/i18n";
import { monthsToGoal, savingsGoal } from "@/lib/plan";

/**
 * "When do you get there?": the savings the visa asks for, and how many months it takes at the
 * amount the person can put aside each month. Nothing here touches the chain; it only plans.
 */
export function GoalCard({ dest, savedUsd, incomeAvgUsd }: { dest: Destination; savedUsd: bigint; incomeAvgUsd: bigint | null }) {
  const { t, f, lang } = useI18n();
  const goal = savingsGoal(dest);
  // A first guess, only when it is in the same currency: a fifth of the average income.
  const guess = goal?.currency === "USD" && incomeAvgUsd !== null && incomeAvgUsd > 0n ? String(Math.round(Number(incomeAvgUsd) / 5_000_000)) : "";
  const [text, setText] = useState(guess);
  if (goal === null) return null;

  const perMonth = Number(text.trim().replace(",", "."));
  // Trip savings are in test dollars: they only count toward a goal in dollars.
  const already = goal.currency === "USD" ? Number(savedUsd) / 1_000_000 : 0;
  const months = text.trim() === "" ? null : monthsToGoal(goal.amount - already, perMonth);
  const target = new Date();
  if (months !== null) target.setMonth(target.getMonth() + months);
  const when = new Intl.DateTimeFormat({ en: "en-US", es: "es-AR", pt: "pt-BR" }[lang], { month: "long", year: "numeric" }).format(target);

  return (
    <div className="card">
      <span className="label">{t("goal.title")}</span>
      <p className="sheet-lead" style={{ margin: "6px 0 4px" }}>
        {t("goal.lead", { goal: f.official(goal.amount, goal.currency) })}
      </p>
      {goal.months !== null && <p className="hint">{t("goal.yearNote", { months: goal.months })}</p>}
      <label className="field" style={{ marginTop: 12 }}>
        <span className="label">{t("goal.perMonth", { currency: goal.currency })}</span>
        <input className="input mono" inputMode="decimal" placeholder="500" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <p className={months === 0 ? "status ok" : "status"} style={{ marginTop: 10 }}>
        {months === null
          ? t("goal.enter")
          : months === 0
            ? t("goal.done")
            : t("goal.result", { months, when })}
      </p>
      {already > 0 && months !== null && months > 0 && <p className="hint">{t("goal.counted", { saved: f.money(savedUsd) })}</p>}
    </div>
  );
}
