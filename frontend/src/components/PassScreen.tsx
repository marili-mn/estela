"use client";

import { useState } from "react";

import { useEstela } from "@/lib/estela-context";
import { routeTitle } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

import type { Tab } from "./AppShell";
import { BoardingPass } from "./BoardingPass";
import { Flag } from "./Flag";
import { CopyIcon, ExternalIcon } from "./Icons";

export function PassScreen({ go }: { go: (tab: Tab) => void }) {
  const { chain, config } = useEstela();
  const { t, f } = useI18n();
  const [copied, setCopied] = useState<string | null>(null);
  if (chain === null || config === null) return <p className="muted">{t("common.loading")}</p>;

  if (chain.passes.length === 0) {
    return (
      <div className="screen">
        <div className="card empty">
          <h2>{t("pass.noneTitle")}</h2>
          <p className="muted">{t("pass.noneBody")}</p>
          <button className="btn" onClick={() => go("trip")}>
            {t("pass.goTrip")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="screen">
      <div className="grid">
        {chain.passes.map(({ id, facts }) => {
          const verifyUrl = `${window.location.origin}/verify/${id}`;
          const dest = config.destinations.find((d) => d.id === facts.routeId);
          return (
            <div key={id} className="stack">
              <BoardingPass
                id={id}
                facts={facts}
                title={routeTitle(dest, facts.routeId, dest ? f.country(dest.iso2, dest.country) : undefined)}
                verifyUrl={verifyUrl}
                flag={dest ? <Flag iso2={dest.iso2} size={26} label={f.country(dest.iso2, dest.country)} /> : undefined}
              />
              <div className="actions two" style={{ marginTop: 0 }}>
                <a className="btn ghost link-btn" href={verifyUrl} target="_blank" rel="noopener noreferrer">
                  {t("pass.open")} <ExternalIcon />
                </a>
                <button
                  className="btn ghost"
                  onClick={() => navigator.clipboard.writeText(verifyUrl).then(() => setCopied(id), () => setCopied(null))}
                >
                  <CopyIcon /> {copied === id ? t("common.copied") : t("pass.copyLink")}
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <p className="notice">{t("pass.note")}</p>
    </div>
  );
}
