"use client";

import { useState } from "react";

import { AppShell, type Tab } from "@/components/AppShell";
import { ConnectScreen } from "@/components/ConnectScreen";
import { PassScreen } from "@/components/PassScreen";
import { RouteScreen } from "@/components/RouteScreen";
import { WalletScreen } from "@/components/WalletScreen";
import { useEstela } from "@/lib/estela-context";

export default function Home() {
  const { session } = useEstela();
  const [tab, setTab] = useState<Tab>("route");

  if (session === null) {
    return (
      <AppShell>
        <ConnectScreen />
      </AppShell>
    );
  }

  return (
    <AppShell tab={tab} onTab={setTab}>
      {tab === "route" && <RouteScreen go={setTab} />}
      {tab === "wallet" && <WalletScreen />}
      {tab === "pass" && <PassScreen go={setTab} />}
    </AppShell>
  );
}
