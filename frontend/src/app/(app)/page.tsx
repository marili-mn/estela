"use client";

import { useState } from "react";

import { AccountsScreen } from "@/components/AccountsScreen";
import { AppShell, type Tab } from "@/components/AppShell";
import { PassScreen } from "@/components/PassScreen";
import { SettingsScreen } from "@/components/SettingsScreen";
import { SignIn } from "@/components/SignIn";
import { Splash } from "@/components/Splash";
import { TripScreen } from "@/components/TripScreen";
import { useEstela } from "@/lib/estela-context";

export default function Home() {
  const { session } = useEstela();
  const [tab, setTab] = useState<Tab>("trip");

  return (
    <>
      <Splash />
      {session === null ? (
        <AppShell>
          <SignIn />
        </AppShell>
      ) : (
        <AppShell
          tab={tab}
          onTab={(next) => {
            setTab(next);
            window.scrollTo({ top: 0 });
          }}
        >
          {tab === "trip" && <TripScreen go={setTab} />}
          {tab === "accounts" && <AccountsScreen />}
          {tab === "pass" && <PassScreen go={setTab} />}
          {tab === "settings" && <SettingsScreen />}
        </AppShell>
      )}
    </>
  );
}
