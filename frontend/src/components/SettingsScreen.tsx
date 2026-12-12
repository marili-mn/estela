"use client";

import { settingsRefFor } from "estela-off-chain";
import { useState } from "react";

import { useEstela } from "@/lib/estela-context";
import { explorerAddress, explorerPolicy, shortKey } from "@/lib/format";
import { downloadBackup, LOCAL_WALLET_ID } from "@/lib/local-wallet";
import { useI18n } from "@/lib/i18n";
import { type ThemeChoice, useTheme } from "@/lib/theme";

import { CheckIcon, CopyIcon, ExternalIcon } from "./Icons";
import { LanguageSwitch } from "./LanguageSwitch";

function CopyRow({ label, value, href }: { label: string; value: string; href?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <li className="kv">
      <span className="label">{label}</span>
      <span className="kv-value mono" title={value}>
        {shortKey(value)}
      </span>
      <span className="kv-actions">
        <button
          className="icon-btn"
          aria-label={label}
          onClick={() =>
            navigator.clipboard.writeText(value).then(
              () => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1_500);
              },
              () => setCopied(false),
            )
          }
        >
          {copied ? <CheckIcon /> : <CopyIcon />}
        </button>
        {href !== undefined && (
          <a className="icon-btn" href={href} target="_blank" rel="noopener noreferrer" aria-label={label}>
            <ExternalIcon />
          </a>
        )}
      </span>
    </li>
  );
}

/** Preferences first, the account next, and every chain detail folded under Advanced. */
export function SettingsScreen() {
  const { config, session, chain, disconnect, forgetAccount } = useEstela();
  const { t, f } = useI18n();
  const { theme, setTheme } = useTheme();
  if (config === null || session === null) return null;
  const network = config.network;
  const scripts = session.contract.scripts;
  const settings = settingsRefFor(config.settings, network === "mainnet" ? 1 : 0);
  const themes: { id: ThemeChoice; label: "set.system" | "set.light" | "set.dark" }[] = [
    { id: "system", label: "set.system" },
    { id: "light", label: "set.light" },
    { id: "dark", label: "set.dark" },
  ];

  return (
    <div className="screen">
      <div className="grid">
        <div className="card">
          <h2>{t("set.language")}</h2>
          <LanguageSwitch />
          <h2 style={{ marginTop: 20 }}>{t("set.appearance")}</h2>
          <div className="segmented" role="group" aria-label={t("set.appearance")}>
            {themes.map((m) => (
              <button key={m.id} aria-pressed={theme === m.id} onClick={() => setTheme(m.id)}>
                {t(m.label)}
              </button>
            ))}
          </div>
        </div>

        <div className="card">
          <h2>{t("set.account")}</h2>
          <ul className="kvs">
            <li className="kv">
              <span className="label">{t("set.wallet")}</span>
              <span className="kv-value" style={{ textTransform: "capitalize" }}>
                {session.walletName}
              </span>
            </li>
            <CopyRow label={t("set.address")} value={session.address} href={explorerAddress(network, session.address)} />
          </ul>
          <button className="btn ghost block" onClick={disconnect} style={{ marginTop: 12 }}>
            {t("set.signOut")}
          </button>
          {session.walletId === LOCAL_WALLET_ID && (
            <>
              <button className="btn ghost block" onClick={() => downloadBackup()} style={{ marginTop: 8 }}>
                {t("acct.downloadBackup")}
              </button>
              <p className="hint">{t("acct.backupNote")}</p>
            </>
          )}
          {session.walletId === LOCAL_WALLET_ID && (
            <button
              className="btn text block danger-text"
              onClick={() => {
                if (window.confirm(t("set.forgetConfirm"))) forgetAccount();
              }}
            >
              {t("set.forget")}
            </button>
          )}
        </div>

        <details className="card more">
          <summary>{t("set.advanced")}</summary>
          <p className="hint">{t("set.advancedNote")}</p>
          <ul className="kvs">
            <li className="kv">
              <span className="label">{t("set.network")}</span>
              <span className="kv-value">
                <span className="chip ok">
                  <span className="dot" />
                  Cardano {network}
                </span>
              </span>
            </li>
            <li className="kv">
              <span className="label">{t("set.fees")}</span>
              <span className="kv-value mono">{chain ? `${f.number(Number(chain.lovelace) / 1_000_000)} tADA` : "…"}</span>
            </li>
            <CopyRow label={t("set.keyHash")} value={session.keyHash} />
            <CopyRow label={t("set.vault")} value={scripts.vault.address} href={explorerAddress(network, scripts.vault.address)} />
            <CopyRow label={t("set.passPolicy")} value={scripts.pass.policyId} href={explorerPolicy(network, scripts.pass.policyId)} />
            <CopyRow label={t("set.money")} value={scripts.faucet.policyId} href={explorerPolicy(network, scripts.faucet.policyId)} />
            <CopyRow label={t("set.rules")} value={settings.policyId} href={explorerPolicy(network, settings.policyId)} />
          </ul>
        </details>

        <div className="card">
          <h2>{t("set.about")}</h2>
          <p className="muted">{t("set.aboutBody")}</p>
          <button
            className="btn text block"
            onClick={() => {
              try {
                sessionStorage.removeItem("estela:intro");
              } catch {
                // nothing to reset
              }
              window.location.reload();
            }}
          >
            {t("set.replay")}
          </button>
        </div>
      </div>
    </div>
  );
}
