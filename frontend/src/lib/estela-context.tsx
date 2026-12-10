"use client";

import {
  BlockfrostProvider,
  BrowserWallet,
  type BuiltTx,
  type Deposit,
  deserializeAddress,
  type Destination,
  type EstelaConfig,
  EstelaContract,
  LABEL_USER,
  type PassFacts,
  type SettingsDeployment,
  settingsRefFor,
  type UTxO,
} from "estela-off-chain";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

// Everything the screens share: the loaded config, the connected wallet and contract, the
// chain state of the holder, and one place that runs transactions. Before anything is signed
// the app shows a plain-language summary of what the transaction does.

export type PublicConfig = {
  network: "preview" | "preprod" | "mainnet";
  settings: SettingsDeployment;
  destinations: Destination[];
};

export type Session = {
  walletId: string;
  walletName: string;
  address: string;
  keyHash: string;
  contract: EstelaContract;
  provider: BlockfrostProvider;
};

export type HeldDeposit = Deposit & { utxo: UTxO };

export type ChainState = {
  config: EstelaConfig;
  deposits: HeldDeposit[];
  tusd: bigint;
  lovelace: bigint;
  passes: { id: string; facts: PassFacts }[];
  /** The chain's latest block time, POSIX ms. */
  chainNow: bigint;
  /** Local time (ms) when `chainNow` was read, to keep the clock ticking in between. */
  loadedAt: number;
};

export type InstalledWallet = { id: string; name: string; icon: string };

export type TxPlan = {
  title: string;
  /** Plain-language lines shown before the wallet is asked to sign. */
  lines: string[];
  build: () => Promise<BuiltTx>;
  /** Called with the transaction hash once it is on chain. */
  onDone?: (txHash: string) => void;
};

export type TxState =
  | { phase: "idle" }
  | { phase: "building"; plan: TxPlan }
  | { phase: "review"; plan: TxPlan; built: BuiltTx }
  | { phase: "signing" | "submitting" | "confirming"; plan: TxPlan; built: BuiltTx }
  | { phase: "done"; plan: TxPlan; txHash: string }
  | { phase: "error"; plan: TxPlan; message: string };

type Context = {
  config: PublicConfig | null;
  configError: string | null;
  wallets: InstalledWallet[];
  session: Session | null;
  chain: ChainState | null;
  chainError: string | null;
  connectError: string | null;
  connecting: boolean;
  connect: (walletId: string) => Promise<void>;
  disconnect: () => void;
  refresh: () => Promise<void>;
  tx: TxState;
  startTx: (plan: TxPlan) => Promise<void>;
  confirmTx: () => Promise<void>;
  closeTx: () => void;
};

const EstelaCtx = createContext<Context | null>(null);

export function useEstela(): Context {
  const value = useContext(EstelaCtx);
  if (value === null) throw new Error("useEstela must be used inside <EstelaProvider>");
  return value;
}

const NETWORK_ID = { preview: 0, preprod: 0, mainnet: 1 } as const;

function friendly(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  if (/No Cardano wallet available|create or restore a wallet/i.test(text)) {
    return "Your wallet has no account yet. Open it, create or restore a test wallet, switch it to preprod, then try again.";
  }
  if (/declin|reject|cancel|refus/i.test(text)) return "You cancelled the request in your wallet.";
  if (/Not eligible yet/.test(text)) return text;
  if (/insufficient|not enough|balance/i.test(text)) return "Not enough funds in your wallet for this transaction (it also needs a little ADA for fees).";
  return text.length > 280 ? `${text.slice(0, 280)}…` : text;
}

async function waitForTx(provider: BlockfrostProvider, txHash: string, timeoutMs = 180_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if ((await provider.fetchUTxOs(txHash)).length > 0) return;
    } catch {
      // not indexed yet
    }
    await new Promise((r) => setTimeout(r, 3_000));
  }
  throw new Error("The transaction was submitted but has not been confirmed yet. Check the explorer in a minute.");
}

async function loadChain(session: Session): Promise<ChainState> {
  const { contract, provider, keyHash } = session;
  const wallet = (await BrowserWallet.enable(session.walletId)) as BrowserWallet;
  const [config, deposits, balance, block] = await Promise.all([
    contract.readConfig(),
    contract.fetchDeposits(keyHash),
    wallet.getBalance(),
    provider.get("blocks/latest"),
  ]);
  const unit = (u: string) => balance.find((a) => a.unit === u)?.quantity ?? "0";
  const passUnitPrefix = contract.scripts.pass.policyId + LABEL_USER;
  const ids = balance.filter((a) => a.unit.startsWith(passUnitPrefix)).map((a) => a.unit.slice(passUnitPrefix.length));
  const passes: ChainState["passes"] = [];
  for (const id of ids) {
    const facts = await contract.readPass(id);
    if (facts !== null) passes.push({ id, facts });
  }
  return {
    config,
    deposits,
    tusd: BigInt(unit(contract.scripts.tusdUnit)),
    lovelace: BigInt(unit("lovelace")),
    passes,
    chainNow: BigInt(Number(block.time) * 1000),
    loadedAt: Date.now(),
  };
}

export function EstelaProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [wallets, setWallets] = useState<InstalledWallet[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [chain, setChain] = useState<ChainState | null>(null);
  const [chainError, setChainError] = useState<string | null>(null);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [tx, setTx] = useState<TxState>({ phase: "idle" });
  const sessionRef = useRef<Session | null>(null);
  sessionRef.current = session;

  useEffect(() => {
    fetch("/api/config", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "The app is not configured yet");
        setConfig(body as PublicConfig);
      })
      .catch((error: unknown) => setConfigError(error instanceof Error ? error.message : String(error)));
  }, []);

  useEffect(() => {
    // Wallet extensions inject themselves a moment after the page loads.
    const look = () => setWallets(BrowserWallet.getInstalledWallets().map((w) => ({ id: w.id, name: w.name, icon: w.icon })));
    look();
    const timer = setTimeout(look, 800);
    return () => clearTimeout(timer);
  }, []);

  const refresh = useCallback(async () => {
    const current = sessionRef.current;
    if (current === null) return;
    try {
      setChain(await loadChain(current));
      setChainError(null);
    } catch (error) {
      setChainError(friendly(error));
    }
  }, []);

  const connect = useCallback(
    async (walletId: string) => {
      if (config === null) return;
      setConnecting(true);
      setConnectError(null);
      try {
        const wallet = (await BrowserWallet.enable(walletId)) as BrowserWallet;
        const expected = NETWORK_ID[config.network];
        if ((await wallet.getNetworkId()) !== expected) {
          throw new Error(`Your wallet is on the wrong network. Switch it to ${config.network} and connect again.`);
        }
        const address = await wallet.getChangeAddress();
        const keyHash = deserializeAddress(address).pubKeyHash;
        if (!keyHash) throw new Error("This wallet address has no payment key.");
        const provider = new BlockfrostProvider(`${window.location.origin}/api/chain`);
        const contract = new EstelaContract({
          provider,
          network: config.network,
          wallet,
          settings: settingsRefFor(config.settings, expected),
        });
        const info = BrowserWallet.getInstalledWallets().find((w) => w.id === walletId);
        const next: Session = { walletId, walletName: info?.name ?? walletId, address, keyHash, contract, provider };
        sessionRef.current = next;
        setSession(next);
        await refresh();
      } catch (error) {
        setConnectError(friendly(error));
      } finally {
        setConnecting(false);
      }
    },
    [config, refresh],
  );

  const disconnect = useCallback(() => {
    sessionRef.current = null;
    setSession(null);
    setChain(null);
  }, []);

  // Keep the screen in step with the chain.
  useEffect(() => {
    if (session === null) return;
    const timer = setInterval(() => void refresh(), 20_000);
    return () => clearInterval(timer);
  }, [session, refresh]);

  const startTx = useCallback(async (plan: TxPlan) => {
    setTx({ phase: "building", plan });
    try {
      const built = await plan.build();
      setTx({ phase: "review", plan, built });
    } catch (error) {
      setTx({ phase: "error", plan, message: friendly(error) });
    }
  }, []);

  const confirmTx = useCallback(async () => {
    const state = tx;
    const current = sessionRef.current;
    if (state.phase !== "review" || current === null) return;
    const { plan, built } = state;
    try {
      setTx({ phase: "signing", plan, built });
      await built.sign();
      setTx({ phase: "submitting", plan, built });
      await built.submit();
      setTx({ phase: "confirming", plan, built });
      await waitForTx(current.provider, built.txHash);
      await refresh();
      setTx({ phase: "done", plan, txHash: built.txHash });
      plan.onDone?.(built.txHash);
    } catch (error) {
      setTx({ phase: "error", plan, message: friendly(error) });
    }
  }, [tx, refresh]);

  const closeTx = useCallback(() => setTx({ phase: "idle" }), []);

  const value = useMemo<Context>(
    () => ({
      config,
      configError,
      wallets,
      session,
      chain,
      chainError,
      connectError,
      connecting,
      connect,
      disconnect,
      refresh,
      tx,
      startTx,
      confirmTx,
      closeTx,
    }),
    [config, configError, wallets, session, chain, chainError, connectError, connecting, connect, disconnect, refresh, tx, startTx, confirmTx, closeTx],
  );

  return <EstelaCtx.Provider value={value}>{children}</EstelaCtx.Provider>;
}
