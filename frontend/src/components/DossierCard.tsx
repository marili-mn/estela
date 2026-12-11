"use client";

import { useI18n } from "@/lib/i18n";

type State = "done" | "partial" | "todo";

/**
 * "Your visa file": what Estela proves from the chain, next to what the person still brings on
 * paper. The chain backs the file; it does not replace a contract, invoices or a bank statement.
 */
export function DossierCard({ savings, income }: { savings: State; income: State }) {
  const { t } = useI18n();
  const proves: [string, State][] = [
    [t("dos.savings"), savings],
    [t("dos.income"), income],
  ];
  const bring = [t("dos.contract"), t("dos.tax"), t("dos.bank"), t("dos.more")];

  return (
    <div className="card">
      <span className="label">{t("dos.title")}</span>
      <p className="muted" style={{ margin: "6px 0 12px" }}>
        {t("dos.lead")}
      </p>
      <span className="label">{t("dos.proves")}</span>
      <ul className="checklist">
        {proves.map(([text, state]) => (
          <li key={text} className={state}>
            <span className="mark" aria-hidden="true">
              {state === "done" ? "✓" : state === "partial" ? "◐" : "○"}
            </span>
            <span>
              {text}
              <span className="visually-hidden"> ({t(`dos.state.${state}`)})</span>
            </span>
          </li>
        ))}
      </ul>
      <span className="label" style={{ display: "block", marginTop: 14 }}>
        {t("dos.bring")}
      </span>
      <ul className="checklist">
        {bring.map((text) => (
          <li key={text} className="todo">
            <span className="mark" aria-hidden="true">
              ○
            </span>
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
