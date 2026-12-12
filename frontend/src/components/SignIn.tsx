"use client";

import { MIN_PASSWORD_CHARS, normalizeWords, RECOVERY_WORDS, unknownWords, validRecoveryWords } from "estela-off-chain";
import { type FormEvent, useEffect, useState } from "react";

import { useEstela } from "@/lib/estela-context";
import { downloadBackup, readBackup } from "@/lib/local-wallet";
import { shortAddress } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

import { Flag } from "./Flag";
import { LanguageSwitch } from "./LanguageSwitch";
import { Logo } from "./Logo";
import { TrustBar } from "./TrustBar";

type Mode = "unlock" | "create" | "words" | "restore" | "backup";

/**
 * Sign in. The usual way is an Estela account kept on this device and opened with a password;
 * a Cardano wallet extension works too. Either way the server only checks a signature.
 */
export function SignIn({ note }: { note?: string }) {
  const { config, configError, connectError, connecting, localAccount, unlock, createAccount, restoreAccount, restoreFromBackup } = useEstela();
  const { t, tr } = useI18n();
  const [mode, setMode] = useState<Mode>("create");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [wordsText, setWordsText] = useState("");
  const [words, setWords] = useState<string[] | null>(null);
  const [wroteDown, setWroteDown] = useState(false);
  const [copied, setCopied] = useState(false);
  const [backup, setBackup] = useState<ReturnType<typeof readBackup>>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // The stored account is read after the page loads: greet a returning person with the password.
  useEffect(() => {
    if (localAccount !== null) setMode((m) => (m === "create" ? "unlock" : m));
  }, [localAccount]);

  const go = (next: Mode) => {
    setMode(next);
    setPassword("");
    setConfirm("");
    setFormError(null);
  };

  const newPasswordOk = () => {
    const problem = [...password].length < MIN_PASSWORD_CHARS ? t("err.short") : password !== confirm ? t("err.mismatch") : null;
    setFormError(problem);
    return problem === null;
  };

  const onCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!newPasswordOk()) return;
    const made = await createAccount(password);
    if (made !== null) {
      setWords(made);
      setWroteDown(false);
      setCopied(false);
      setMode("words");
    }
  };

  const typedWords = normalizeWords(wordsText);
  const firstUnknown = unknownWords(typedWords)[0];

  const onRestore = async (event: FormEvent) => {
    event.preventDefault();
    const typed = typedWords;
    if (!validRecoveryWords(typed)) return setFormError(t("err.words"));
    if (!newPasswordOk()) return;
    await restoreAccount(typed, password);
  };

  const onBackupFile = async (file: File | undefined) => {
    setBackup(null);
    setFormError(null);
    if (file === undefined) return;
    const vault = file.size > 16_384 ? null : readBackup(await file.text());
    if (vault === null) setFormError(t("err.backup"));
    else setBackup(vault);
  };

  const onBackup = async (event: FormEvent) => {
    event.preventDefault();
    if (backup === null) return setFormError(t("err.backup"));
    await restoreFromBackup(backup, password);
  };

  const onUnlock = async (event: FormEvent) => {
    event.preventDefault();
    await unlock(password);
  };

  const error = formError ?? (connectError !== null ? tr(connectError) : null);
  const ready = config !== null;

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
        {note !== undefined && <p className="notice">{note}</p>}
        {configError !== null && <p className="error">{tr(configError)}</p>}
        {!ready && configError === null && <p className="muted">{t("common.loading")}</p>}

        {ready && mode === "unlock" && localAccount !== null && (
          <form className="stack" onSubmit={onUnlock}>
            <h2>{t("acct.unlockTitle")}</h2>
            <p className="muted">{t("acct.unlockBody", { address: shortAddress(localAccount) })}</p>
            {/* For password managers: the account this password belongs to. */}
            <input type="text" name="username" autoComplete="username" value={localAccount} readOnly hidden />
            <label className="field">
              <span className="label">{t("acct.password")}</span>
              <input
                className="input"
                type="password"
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoFocus
              />
            </label>
            {error !== null && <p className="error">{error}</p>}
            <button className="btn block" type="submit" disabled={connecting || password === ""}>
              {connecting ? t("common.loading") : t("acct.enter")}
            </button>
            <button className="btn text block" type="button" onClick={() => go("restore")}>
              {t("acct.forgot")}
            </button>
            <button className="btn text block" type="button" onClick={() => go("backup")}>
              {t("acct.haveBackup")}
            </button>
          </form>
        )}

        {ready && mode === "create" && (
          <form className="stack" onSubmit={onCreate}>
            <h2>{t("acct.createTitle")}</h2>
            <p className="muted">{t("acct.createBody")}</p>
            <PasswordFields password={password} confirm={confirm} setPassword={setPassword} setConfirm={setConfirm} />
            {error !== null && <p className="error">{error}</p>}
            <button className="btn block" type="submit" disabled={connecting}>
              {connecting ? t("acct.creating") : t("acct.create")}
            </button>
            <button className="btn text block" type="button" onClick={() => go("restore")}>
              {t("acct.haveWords")}
            </button>
            <button className="btn text block" type="button" onClick={() => go("backup")}>
              {t("acct.haveBackup")}
            </button>
          </form>
        )}

        {ready && mode === "words" && words !== null && (
          <div className="stack">
            <h2>{t("acct.wordsTitle")}</h2>
            <p className="notice">{t("acct.wordsBody")}</p>
            <ol className="recovery-words" translate="no">
              {words.map((word, i) => (
                <li key={`${i}-${word}`}>
                  <span className="muted">{i + 1}</span> <b className="mono">{word}</b>
                </li>
              ))}
            </ol>
            <button
              className="btn ghost block"
              type="button"
              onClick={() =>
                navigator.clipboard.writeText(words.join(" ")).then(
                  () => setCopied(true),
                  () => setCopied(false),
                )
              }
            >
              {t("acct.copyWords")}
            </button>
            {copied && (
              <p className="hint" role="status">
                {t("acct.wordsCopied")}
              </p>
            )}
            <button className="btn ghost block" type="button" onClick={() => downloadBackup()}>
              {t("acct.downloadBackup")}
            </button>
            <p className="hint">{t("acct.backupNote")}</p>
            <label className="check">
              <input type="checkbox" checked={wroteDown} onChange={(e) => setWroteDown(e.target.checked)} />
              <span>{t("acct.wordsSaved")}</span>
            </label>
            {error !== null && <p className="error">{error}</p>}
            <button
              className="btn block"
              disabled={!wroteDown || connecting}
              onClick={async () => {
                setWords(null);
                await unlock(password);
              }}
            >
              {connecting ? t("common.loading") : t("acct.continue")}
            </button>
          </div>
        )}

        {ready && mode === "restore" && (
          <form className="stack" onSubmit={onRestore}>
            <h2>{t("acct.restoreTitle")}</h2>
            <p className="muted">{t("acct.restoreBody")}</p>
            <label className="field">
              <span className="label">{t("acct.words")}</span>
              <textarea
                className="input mono address-input"
                rows={4}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                value={wordsText}
                onChange={(e) => setWordsText(e.target.value)}
              />
            </label>
            {wordsText.trim() !== "" && (
              <p className={firstUnknown ? "error" : "hint"} role="status">
                {firstUnknown
                  ? t("acct.unknownWord", { n: firstUnknown.position, word: firstUnknown.word })
                  : t("acct.wordCount", { n: typedWords.length, total: RECOVERY_WORDS })}
              </p>
            )}
            <PasswordFields password={password} confirm={confirm} setPassword={setPassword} setConfirm={setConfirm} />
            {localAccount !== null && <p className="hint">{t("acct.replaces")}</p>}
            {error !== null && <p className="error">{error}</p>}
            <button className="btn block" type="submit" disabled={connecting}>
              {connecting ? t("common.loading") : t("acct.restore")}
            </button>
            <button className="btn text block" type="button" onClick={() => go(localAccount !== null ? "unlock" : "create")}>
              {t("acct.back")}
            </button>
          </form>
        )}

        {ready && mode === "backup" && (
          <form className="stack" onSubmit={onBackup}>
            <h2>{t("acct.backupTitle")}</h2>
            <p className="muted">{t("acct.backupBody")}</p>
            <label className="field">
              <span className="label">{t("acct.backupFile")}</span>
              <input
                className="input"
                type="file"
                accept=".json,application/json"
                onChange={(e) => void onBackupFile(e.target.files?.[0])}
              />
            </label>
            {backup !== null && <p className="hint">{t("acct.backupFor", { address: shortAddress(backup.address) })}</p>}
            <label className="field">
              <span className="label">{t("acct.password")}</span>
              <input
                className="input"
                type="password"
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>
            {localAccount !== null && <p className="hint">{t("acct.replaces")}</p>}
            {error !== null && <p className="error">{error}</p>}
            <button className="btn block" type="submit" disabled={connecting || backup === null || password === ""}>
              {connecting ? t("common.loading") : t("acct.restore")}
            </button>
            <button className="btn text block" type="button" onClick={() => go(localAccount !== null ? "unlock" : "create")}>
              {t("acct.back")}
            </button>
          </form>
        )}

        {ready && mode !== "words" && <WalletOptions />}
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

function PasswordFields(props: {
  password: string;
  confirm: string;
  setPassword: (v: string) => void;
  setConfirm: (v: string) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <label className="field">
        <span className="label">{t("acct.password")}</span>
        <input
          className="input"
          type="password"
          name="new-password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_CHARS}
          value={props.password}
          onChange={(e) => props.setPassword(e.target.value)}
          required
        />
      </label>
      <label className="field">
        <span className="label">{t("acct.confirm")}</span>
        <input
          className="input"
          type="password"
          name="confirm-password"
          autoComplete="new-password"
          value={props.confirm}
          onChange={(e) => props.setConfirm(e.target.value)}
          required
        />
      </label>
      <p className="hint">{t("acct.passwordHint")}</p>
    </>
  );
}

/** The other way in: a Cardano wallet extension (CIP-30) such as Lace. */
function WalletOptions() {
  const { wallets, connect, connecting, signingIn } = useEstela();
  const { t } = useI18n();
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  return (
    <div className="stack wallet-options">
      <p className="divider-label">{t("acct.orWallet")}</p>
      {wallets.map((wallet) => (
        <button key={wallet.id} className="btn ghost block wallet-btn" disabled={connecting} onClick={() => void connect(wallet.id)}>
          {/* Wallet icons are data: URLs provided by the extension itself. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {wallet.icon.startsWith("data:image/") && <img src={wallet.icon} alt="" width={22} height={22} />}
          {signingIn ? t("signin.waiting") : t("signin.continue", { wallet: cap(wallet.name) })}
        </button>
      ))}
      {wallets.length === 0 && (
        <p className="hint">
          {t("acct.noWallet")}{" "}
          <a href="https://www.lace.io/" target="_blank" rel="noopener noreferrer">
            {t("signin.getLace")}
          </a>
        </p>
      )}
    </div>
  );
}
