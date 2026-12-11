"use client";

import { useEffect, useState } from "react";

import type { ChainState } from "./estela-context";

/**
 * The chain's current time (POSIX ms), ticking every second between refreshes. It starts from
 * the latest block time the app read and adds the local time elapsed since, so it is not
 * thrown off by a wrong clock on the phone.
 */
export function useChainNow(chain: ChainState | null): bigint {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), 1_000);
    return () => clearInterval(timer);
  }, []);
  void tick;
  if (chain === null) return BigInt(Date.now());
  return chain.chainNow + BigInt(Date.now() - chain.loadedAt);
}
