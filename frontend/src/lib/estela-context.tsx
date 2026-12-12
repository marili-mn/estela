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
  type FxRates,
  incomeHistory,
  type MeshWallet,
  type Payment,
  LABEL_USER,
  type PassFacts,
  type SealedVault,
  type SettingsDeployment,
  settingsRefFor,
  type UTxO,
  VaultError,
} from "estela-off-chain";
import { createVault, forgetVault, LOCAL_WALLET_ID, readVault, restoreBackup, restoreVault, unlockVault } from "./local-wallet";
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
  /** Every destination with official data, for planning a trip. */
  destinations: Destination[];
  /** The destinations whose rule lives on chain, so a Pass can be issued for them. */
  routeIds: string[];
  /** Reference exchange rates, only to show requirements in US dollars. */
  fx: FxRates;
};

/** A browser extension (CIP-30), or the Estela account kept encrypted on this device. */
export type SessionWallet = BrowserWallet | MeshWallet;

export type Session = {
  walletId: string;
  wallet: SessionWallet;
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
  /** What it costs in test ADA, said before signing. Estela itself charges nothing. */
  cost: string;
  build: () => Promise<BuiltTx>;
  /** Called with the transaction hash once it is on chain. */
  onDone?: (txHash: string) => void;
};

// The transaction is built only after the person confirms the review: a transaction is valid
// for a short window, and building it before a person reads, decides and types a password
// let it expire before it reached the network.
export type TxState =
  | { phase: "idle" }
  | { phase: "review"; plan: TxPlan }
  | { phase: "building"; plan: TxPlan }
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
  /** Payments received from other people, newest first; null while loading. */
  income: Payment[] | null;
  connectError: string | null;
  connecting: boolean;
  /** The wallet is showing the sign-in message to sign. */
  signingIn: boolean;
  connect: (walletId: string, resume?: boolean) => Promise<void>;
  /** The address of the Estela account stored on this device, or null when there is none. */
  localAccount: string | null;
  /** Create an Estela account on this device; returns its recovery words, to show once. */
  createAccount: (password: string) => Promise<string[] | null>;
  /** Open the Estela account on this device with its password. */
  unlock: (password: string) => Promise<void>;
  /** Bring back an Estela account from its recovery words, with a new password. */
  restoreAccount: (words: string[], password: string) => Promise<void>;
  /** Open a backup file's account with the password it was saved with. */
  restoreFromBackup: (vault: SealedVault, password: string) => Promise<void>;
  /** Remove the Estela account from this device (sign out first). */
  forgetAccount: () => void;
  /** Starter test ADA for an account that has none: on its way, refused, or nothing to do. */
  starter: "sending" | "failed" | null;
  /** Ask again for starter test ADA. */
  requestStarter: () => Promise<void>;
  disconnect: () => void;
  refresh: () => Promise<void>;
  tx: TxState;
  startTx: (plan: TxPlan) => Promise<void>;
  confirmTx: () => Promise<void>;
  closeTx: () => void;
  /** The destination of the trip being planned (a destination id). */
  tripId: string | null;
  setTripId: (id: string) => void;
};

const EstelaCtx = createContext<Context | null>(null);

export function useEstela(): Context {
  const value = useContext(EstelaCtx);
  if (value === null) throw new Error("useEstela must be used inside <EstelaProvider>");
  return value;
}

const NETWORK_ID = { preview: 0, preprod: 0, mainnet: 1 } as const;
/** Below this much test ADA an account cannot pay fees or offer collateral. */
export const STARTER_NEEDED = 5_000_000n;

/** Only the wallet's id is remembered, never an address, key or balance. */
const REMEMBERED_WALLET = "estela:wallet";
/** The destination being planned: a public id, a convenience for this browser only. */
const REMEMBERED_TRIP = "estela:trip";

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // storage may be unavailable (private mode); the app works without it
  }
}

/**
 * A message key the interface translates (see lib/i18n.tsx), or the raw text when the error is
 * not one we know. Raw provider errors are cut short so they never flood the screen.
 */
function friendly(error: unknown): string {
  if (error instanceof VaultError) return error.reason === "password" ? "err.password" : error.reason === "format" ? "err.backup" : "err.words";
  const text = error instanceof Error ? error.message : typeof error === "string" ? error : JSON.stringify(error);
  if (text.startsWith("err.")) return text;
  if (/No Cardano wallet available|create or restore a wallet/i.test(text)) return "err.noAccount";
  // Only a real "the person said no" counts as a cancellation. A network that refuses a
  // transaction also says "rejected", and that must not be reported as the user's choice.
  if (/user (declined|rejected|cancel)|declined|cancelled by (the )?user|"code":\s*-?[23]\b/i.test(text)) return "err.cancelled";
  if (/Not eligible yet/.test(text)) return "err.notEligible";
  if (/insufficient|not enough|balance/i.test(text)) return "err.funds";
  if (/could not display|confirmation prompt|popup/i.test(text)) return "err.walletPrompt";
  // Anything else is shown as a plain sentence in the person's language; the raw text (which can
  // name internals) only goes to the browser console, for whoever is debugging.
  console.warn("estela:", text.slice(0, 500));
  return "err.unknown";
}

/** Sign in for real: the wallet signs a one-time challenge and the server checks it. */
async function signIn(wallet: SessionWallet, address: string) {
  const challenge = await fetch("/api/auth/challenge", { method: "POST", cache: "no-store" });
  if (!challenge.ok) throw new Error("err.signin");
  const { message } = (await challenge.json()) as { message: string };
  const signature = await wallet.signData(message, address);
  const verify = await fetch("/api/auth/verify", {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address, key: signature.key, signature: signature.signature }),
  });
  if (!verify.ok) throw new Error("err.signin");
}

async function signedInAs(): Promise<string | null> {
  try {
    const response = await fetch("/api/auth/session", { cache: "no-store" });
    if (!response.ok) return null;
    return ((await response.json()) as { address?: string }).address ?? null;
  } catch {
    return null;
  }
}

async function waitForTx(provider: BlockfrostProvider, txHash: string, timeoutMs = 300_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if ((await provider.fetchUTxOs(txHash)).length > 0) return;
    } catch {
      // not indexed yet
    }
    await new Promise((r) => setTimeout(r, 1_500));
  }
  throw new Error("err.expired");
}

/**
 * A wallet that has not caught up still offers outputs the chain already spent. Building a
 * transaction from them makes the network refuse it. Before building, check that every output
 * the wallet offers is still unspent on the chain, and wait a little if it is not.
 */
async function waitForFreshWallet(session: Session, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const [chainUtxos, offered] = await Promise.all([session.provider.fetchAddressUTxOs(session.address), session.wallet.getUtxos()]);
      const onChain = new Set(chainUtxos.map((u) => `${u.input.txHash}#${u.input.outputIndex}`));
      if (offered.every((u) => onChain.has(`${u.input.txHash}#${u.input.outputIndex}`))) return;
    } catch {
      return; // do not block the person if the check itself cannot run
    }
    await new Promise((r) => setTimeout(r, 1_500));
  }
}

async function loadChain(session: Session): Promise<ChainState> {
  const { contract, provider, keyHash } = session;
  // Balances come from the chain itself, not from the wallet's own (slower) sync.
  const [config, deposits, utxos, block] = await Promise.all([
    contract.readConfig(),
    contract.fetchDeposits(keyHash),
    provider.fetchAddressUTxOs(session.address),
    provider.get("blocks/latest"),
  ]);
  const totals = new Map<string, bigint>();
  for (const utxo of utxos) {
    for (const asset of utxo.output.amount) {
      totals.set(asset.unit, (totals.get(asset.unit) ?? 0n) + BigInt(asset.quantity));
    }
  }
  const unit = (u: string) => (totals.get(u) ?? 0n).toString();
  const balance = [...totals].map(([u, quantity]) => ({ unit: u, quantity: quantity.toString() }));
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
  const [signingIn, setSigningIn] = useState(false);
  const [tx, setTx] = useState<TxState>({ phase: "idle" });
  const sessionRef = useRef<Session | null>(null);
  sessionRef.current = session;

  useEffect(() => {
    fetch("/api/config", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error("err.config");
        setConfig(body as PublicConfig);
      })
      .catch(() => setConfigError("err.config"));
  }, []);

  useEffect(() => {
    // Wallet extensions inject themselves a moment after the page loads.
    const look = () => setWallets(BrowserWallet.getInstalledWallets().map((w) => ({ id: w.id, name: w.name, icon: w.icon })));
    look();
    const timer = setTimeout(look, 800);
    return () => clearTimeout(timer);
  }, []);

  const [income, setIncome] = useState<Payment[] | null>(null);
  /** Income is read once after sign-in and after each transaction, not on every tick: it costs
   *  one request per transaction of the address. */
  const loadIncome = useCallback(async () => {
    const current = sessionRef.current;
    if (current === null) return;
    try {
      setIncome(await incomeHistory(current.provider, current.contract.scripts, current.address, 25));
    } catch {
      setIncome((previous) => previous ?? []);
    }
  }, []);

  const lastChain = useRef<ChainState | null>(null);
  const refresh = useCallback(async () => {
    const current = sessionRef.current;
    if (current === null) return;
    try {
      const next = await loadChain(current);
      const before = lastChain.current;
      lastChain.current = next;
      setChain(next);
      setChainError(null);
      // Money arrived that may not come from this app (a client paying): read the income again.
      if (before !== null && (next.tusd > before.tusd || next.deposits.length > before.deposits.length)) void loadIncome();
    } catch (error) {
      setChainError(friendly(error));
    }
  }, [loadIncome]);

  const [localAccount, setLocalAccount] = useState<string | null>(null);
  useEffect(() => setLocalAccount(readVault()?.address ?? null), []);

  /**
   * Start a session with an unlocked wallet: sign in unless the server already holds a session
   * for this address. With `resume` (the quiet reconnect after a reload) it never asks to sign.
   */
  const begin = useCallback(
    async (wallet: SessionWallet, walletId: string, walletName: string, provider: BlockfrostProvider, resume: boolean) => {
      if (config === null) return;
      const expected = NETWORK_ID[config.network];
      const address = await wallet.getChangeAddress();
      const keyHash = deserializeAddress(address).pubKeyHash;
      if (!keyHash) throw new Error("err.noAccount");
      if ((await signedInAs()) !== address) {
        if (resume) return;
        setSigningIn(true);
        await signIn(wallet, address);
      }
      const contract = new EstelaContract({
        provider,
        network: config.network,
        wallet,
        settings: settingsRefFor(config.settings, expected),
        // Room for the wallet's password prompt. The chain's "now" is the latest block, which
        // can trail the clock by a block or two, so 60 s was not always enough.
        txTtlMs: 3 * 60_000,
      });
      const next: Session = { walletId, wallet, walletName, address, keyHash, contract, provider };
      sessionRef.current = next;
      setSession(next);
      writeStored(REMEMBERED_WALLET, walletId);
      await refresh();
      void loadIncome();
    },
    [config, refresh, loadIncome],
  );

  /** Run a sign-in attempt with the shared busy and error state. */
  const attempt = useCallback(async (run: () => Promise<void>, quiet = false) => {
    setConnecting(true);
    setConnectError(null);
    try {
      await run();
    } catch (error) {
      if (!quiet) setConnectError(friendly(error));
    } finally {
      setConnecting(false);
      setSigningIn(false);
    }
  }, []);

  const chainProvider = () => new BlockfrostProvider(`${window.location.origin}/api/chain`);

  /** Sign in with a browser wallet extension (CIP-30). */
  const connect = useCallback(
    (walletId: string, resume = false) =>
      attempt(async () => {
        if (config === null) return;
        const wallet = (await BrowserWallet.enable(walletId)) as BrowserWallet;
        if ((await wallet.getNetworkId()) !== NETWORK_ID[config.network]) throw new Error("err.wrongNetwork");
        const info = BrowserWallet.getInstalledWallets().find((w) => w.id === walletId);
        await begin(wallet, walletId, info?.name ?? walletId, chainProvider(), resume);
      }, resume),
    [config, attempt, begin],
  );

  /** Open the Estela account on this device with its password. */
  const unlock = useCallback(
    (password: string) =>
      attempt(async () => {
        if (config === null) return;
        const provider = chainProvider();
        const wallet = await unlockVault(password, NETWORK_ID[config.network], provider);
        await begin(wallet, LOCAL_WALLET_ID, "Estela", provider, false);
      }),
    [config, attempt, begin],
  );

  const createAccount = useCallback(
    async (password: string) => {
      if (config === null) return null;
      let words: string[] | null = null;
      await attempt(async () => {
        words = await createVault(password, NETWORK_ID[config.network]);
        setLocalAccount(readVault()?.address ?? null);
      });
      return words;
    },
    [config, attempt],
  );

  const restoreAccount = useCallback(
    async (words: string[], password: string) => {
      if (config === null) return;
      let restored = false;
      await attempt(async () => {
        await restoreVault(words, password, NETWORK_ID[config.network]);
        setLocalAccount(readVault()?.address ?? null);
        restored = true;
      });
      if (restored) await unlock(password);
    },
    [config, attempt, unlock],
  );

  const restoreFromBackup = useCallback(
    (vault: SealedVault, password: string) =>
      attempt(async () => {
        if (config === null) return;
        const provider = chainProvider();
        const wallet = await restoreBackup(vault, password, NETWORK_ID[config.network], provider);
        setLocalAccount(vault.address);
        await begin(wallet, LOCAL_WALLET_ID, "Estela", provider, false);
      }),
    [config, attempt, begin],
  );

  const disconnect = useCallback(() => {
    sessionRef.current = null;
    setSession(null);
    setChain(null);
    lastChain.current = null;
    setIncome(null);
    writeStored(REMEMBERED_WALLET, null);
    void fetch("/api/auth/session", { method: "DELETE", cache: "no-store" });
  }, []);

  const forgetAccount = useCallback(() => {
    disconnect();
    forgetVault();
    setLocalAccount(null);
  }, [disconnect]);

  const [tripId, setTripState] = useState<string | null>(null);
  useEffect(() => {
    if (config === null || tripId !== null) return;
    const saved = readStored(REMEMBERED_TRIP);
    const known = (id: string | null) => id !== null && config.destinations.some((d) => d.id === id);
    setTripState(known(saved) ? saved : (config.routeIds[0] ?? config.destinations[0]?.id ?? null));
  }, [config, tripId]);
  const setTripId = useCallback((id: string) => {
    setTripState(id);
    writeStored(REMEMBERED_TRIP, id);
  }, []);

  // Reconnect on its own to the wallet the visitor already authorized, so a reload does not
  // lose the session. A wallet that was authorized before does not ask again.
  const triedAutoConnect = useRef(false);
  useEffect(() => {
    if (triedAutoConnect.current || config === null || wallets.length === 0 || session !== null) return;
    triedAutoConnect.current = true;
    const saved = readStored(REMEMBERED_WALLET);
    if (saved !== null && wallets.some((w) => w.id === saved)) void connect(saved, true);
  }, [config, wallets, session, connect]);

  // A new account has no test ADA, so it cannot pay a fee: ask the server for starter funds
  // once per session and address. The server decides, from the chain, whether to send any.
  const [starter, setStarter] = useState<"sending" | "failed" | null>(null);
  const starterAsked = useRef<string | null>(null);
  const requestStarter = useCallback(async () => {
    const current = sessionRef.current;
    if (current === null) return;
    starterAsked.current = current.address;
    setStarter("sending");
    try {
      const response = await fetch("/api/demo/starter", { method: "POST", cache: "no-store" });
      const body = (await response.json().catch(() => ({}))) as { status?: string };
      setStarter(body.status === "sent" ? "sending" : body.status === "enough" ? null : "failed");
    } catch {
      setStarter("failed");
    }
  }, []);
  useEffect(() => {
    if (session === null || chain === null) return;
    if (chain.lovelace >= STARTER_NEEDED) {
      if (starter !== null) setStarter(null);
      return;
    }
    if (starterAsked.current !== session.address) void requestStarter();
  }, [session, chain, starter, requestStarter]);

  // Keep the screen in step with the chain.
  useEffect(() => {
    if (session === null) return;
    const timer = setInterval(() => void refresh(), 20_000);
    return () => clearInterval(timer);
  }, [session, refresh]);

  const startTx = useCallback(async (plan: TxPlan) => {
    setTx({ phase: "review", plan });
  }, []);

  const confirmTx = useCallback(async () => {
    const state = tx;
    const current = sessionRef.current;
    if (state.phase !== "review" || current === null) return;
    const { plan } = state;
    let step: "building" | "signing" | "submitting" | "confirming" = "building";
    try {
      setTx({ phase: "building", plan });
      await waitForFreshWallet(current);
      const built = await plan.build();
      step = "signing";
      setTx({ phase: "signing", plan, built });
      await built.sign();
      step = "submitting";
      setTx({ phase: "submitting", plan, built });
      await built.submit();
      step = "confirming";
      setTx({ phase: "confirming", plan, built });
      await waitForTx(current.provider, built.txHash);
      // No need to wait for the wallet here: the next transaction checks that the wallet caught up
      // (waitForFreshWallet) before it is built.
      // Tell the person right away; the balances catch up in the background.
      setTx({ phase: "done", plan, txHash: built.txHash });
      void refresh();
      void loadIncome();
      plan.onDone?.(built.txHash);
    } catch (error) {
      const base = friendly(error);
      const message = step === "submitting" && base !== "err.cancelled" ? "err.rejected" : base;
      if (message === "err.rejected") console.warn("submit refused:", base);
      setTx({ phase: "error", plan, message });
    }
  }, [tx, refresh, loadIncome]);

  const closeTx = useCallback(() => setTx({ phase: "idle" }), []);

  const value = useMemo<Context>(
    () => ({
      config,
      configError,
      wallets,
      session,
      chain,
      chainError,
      income,
      connectError,
      connecting,
      signingIn,
      connect,
      localAccount,
      createAccount,
      unlock,
      restoreAccount,
      restoreFromBackup,
      forgetAccount,
      starter,
      requestStarter,
      disconnect,
      refresh,
      tx,
      startTx,
      confirmTx,
      closeTx,
      tripId,
      setTripId,
    }),
    [config, configError, wallets, session, chain, chainError, income, connectError, connecting, signingIn, connect, localAccount, createAccount, unlock, restoreAccount, restoreFromBackup, forgetAccount, starter, requestStarter, disconnect, refresh, tx, startTx, confirmTx, closeTx, tripId, setTripId],
  );

  return <EstelaCtx.Provider value={value}>{children}</EstelaCtx.Provider>;
}
