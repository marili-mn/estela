"use client";

import { useEstela } from "@/lib/estela-context";
import { useI18n } from "@/lib/i18n";

import { Flag } from "./Flag";
import { LanguageSwitch } from "./LanguageSwitch";
import { Logo } from "./Logo";
import { TrustBar } from "./TrustBar";

/** Sign in with a wallet: the wallet signs a one-time message, the server checks it. */
export function SignIn({ note }: { note?: string }) {
  const { config, configError, wallets, connect, connecting, signingIn, connectError } = useEstela();
  const { t, tr } = useI18n();
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

  return (
    <div className="signin">
      <div className="signin-top">
        <Logo size={34} />
        <LanguageSwitch compact />
      </div>

      <section className="signin-hero">
        <h1>
          {t("signin.h1a")}
          <br />
          {t("signin.h1b")}
          <br />
          <span className="accent-text">{t("signin.h1c")}</span>
        </h1>
        <p className="lead">{t("signin.lead")}</p>
      </section>

      <section className="card signin-card">
        <h2>{t("signin.title")}</h2>
        {note !== undefined && <p className="notice">{note}</p>}
        {configError !== null && <p className="error">{tr(configError)}</p>}
        <p className="muted">{t("signin.body")}</p>
        {config === null && configError === null && <p className="muted">{t("common.loading")}</p>}
        {config !== null && (
          <div className="stack">
            {wallets.map((wallet) => (
              <button key={wallet.id} className="btn block wallet-btn" disabled={connecting} onClick={() => void connect(wallet.id)}>
                {/* Wallet icons are data: URLs provided by the extension itself. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {wallet.icon.startsWith("data:image/") && <img src={wallet.icon} alt="" width={22} height={22} />}
                {signingIn ? t("signin.waiting") : connecting ? t("common.loading") : t("signin.continue", { wallet: cap(wallet.name) })}
              </button>
            ))}
            {wallets.length === 0 && (
              <>
                <p className="notice">{t("signin.noWallet")}</p>
                <a className="btn ghost block" href="https://www.lace.io/" target="_blank" rel="noopener noreferrer">
                  {t("signin.getLace")}
                </a>
              </>
            )}
            {connectError !== null && <p className="error">{tr(connectError)}</p>}
          </div>
        )}
        <p className="hint">{t("signin.testNote")}</p>
      </section>

      <section className="signin-preview">
        <article className="pass preview" aria-label={t("signin.example")}>
          <div className="main">
            <div className="row">
              <span className="label">
                {t("pass.label")} · {t("signin.example")}
              </span>
              <span className="cleared-stamp">{t("pass.cleared")}</span>
            </div>
            <h2 className="pass-title">
              <Flag iso2="au" size={22} />
              <span>Australia · Work and Holiday</span>
            </h2>
            <div className="fields">
              <div>
                <div className="label">{t("pass.saved")}</div>
                <div className="mono">US$ 5,000</div>
              </div>
              <div>
                <div className="label">{t("pass.heldFor")}</div>
                <div className="mono">{t("dur.days", { n: 90 })}</div>
              </div>
            </div>
          </div>
        </article>
        <TrustBar />
      </section>

      <section className="signin-steps">
        {(
          [
            ["signin.step1", "signin.step1b"],
            ["signin.step2", "signin.step2b"],
            ["signin.step3", "signin.step3b"],
          ] as const
        ).map(([title, text], i) => (
          <div key={title} className="step-card">
            <span className="step-num">{i + 1}</span>
            <div>
              <b>{t(title)}</b>
              <p className="muted">{t(text)}</p>
            </div>
          </div>
        ))}
      </section>

      <p className="fineprint">{t("common.notAdvice")}</p>
    </div>
  );
}
