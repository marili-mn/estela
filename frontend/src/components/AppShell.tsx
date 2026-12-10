"use client";

import { type ReactNode } from "react";

import { useEstela } from "@/lib/estela-context";
import { shortAddress } from "@/lib/format";

import { Logo } from "./Logo";
import { TxSheet } from "./TxSheet";

export type Tab = "route" | "wallet" | "pass";

const TABS: { id: Tab; label: string }[] = [
  { id: "route", label: "Route" },
  { id: "wallet", label: "Wallet" },
  { id: "pass", label: "Pass" },
];

/** Header, bottom dock and the transaction sheet around every screen. */
export function AppShell({ tab, onTab, children }: { tab?: Tab; onTab?: (tab: Tab) => void; children: ReactNode }) {
  const { config, session, disconnect, chainError } = useEstela();

  return (
    <main className="app">
      <header className="top">
        <Logo />
        <div className="row" style={{ gap: 8 }}>
          {config !== null && (
            <span className="chip">
              <span className="dot" />
              {config.network}
            </span>
          )}
          {session !== null && (
            <button className="chip" onClick={disconnect} title="Disconnect wallet" aria-label={`Disconnect ${session.walletName}`}>
              {shortAddress(session.address).slice(0, 14)}…
            </button>
          )}
        </div>
      </header>

      {chainError !== null && <p className="notice error" style={{ marginBottom: 14 }}>{chainError}</p>}
      {children}

      {session !== null && tab !== undefined && onTab !== undefined && (
        <nav className="dock" aria-label="Sections">
          {TABS.map((item) => (
            <button key={item.id} aria-current={tab === item.id ? "page" : undefined} onClick={() => onTab(item.id)}>
              {item.label}
            </button>
          ))}
        </nav>
      )}
      <TxSheet />
    </main>
  );
}
