"use client";

import { type ReactNode } from "react";

import { useEstela } from "@/lib/estela-context";
import { type MessageKey, useI18n } from "@/lib/i18n";

import { AccountsIcon, PassIcon, SettingsIcon, TripIcon } from "./Icons";
import { Logo } from "./Logo";
import { TxSheet } from "./TxSheet";

export type Tab = "trip" | "accounts" | "pass" | "settings";

const TABS: { id: Tab; label: MessageKey; Icon: (p: { size?: number }) => ReactNode }[] = [
  { id: "trip", label: "nav.trip", Icon: TripIcon },
  { id: "accounts", label: "nav.accounts", Icon: AccountsIcon },
  { id: "pass", label: "nav.pass", Icon: PassIcon },
  { id: "settings", label: "nav.settings", Icon: SettingsIcon },
];

/**
 * The frame around every screen. Phones get a bottom dock; from desktop width up the same
 * navigation becomes a side rail and the content gets room for two columns.
 */
export function AppShell({ tab, onTab, children }: { tab?: Tab; onTab?: (tab: Tab) => void; children: ReactNode }) {
  const { session, chainError } = useEstela();
  const { t, tr } = useI18n();
  const withNav = session !== null && tab !== undefined && onTab !== undefined;

  return (
    <div className={withNav ? "shell with-nav" : "shell"}>
      {withNav && (
        <nav className="nav" aria-label="Sections">
          <span className="nav-brand">
            <Logo />
          </span>
          {TABS.map(({ id, label, Icon }) => (
            <button key={id} aria-current={tab === id ? "page" : undefined} onClick={() => onTab(id)}>
              <Icon />
              <span>{t(label)}</span>
            </button>
          ))}
          <p className="nav-foot">{t("brand.line")}</p>
        </nav>
      )}
      <main className="app">
        {session !== null && (
          <header className="top">
            <Logo />
            <span className="chip test-chip">{t("common.testMode")}</span>
          </header>
        )}
        {chainError !== null && <p className="notice error-notice">{tr(chainError)}</p>}
        {children}
      </main>
      <TxSheet />
    </div>
  );
}
