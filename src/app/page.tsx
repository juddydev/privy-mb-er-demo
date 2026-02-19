"use client";
import { useWallets } from "@privy-io/react-auth/solana";
import { useSignAndSendTransaction } from "@privy-io/react-auth/solana";
import { usePrivy } from "@privy-io/react-auth";
import { useCallback, useEffect, useState } from "react";
import {
  createSolanaRpc,
  address,
  pipe,
  createTransactionMessage,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  appendTransactionMessageInstruction,
  compileTransaction,
  getTransactionEncoder,
  type Address,
  type Instruction,
} from "@solana/kit";
import {
  PROGRAM_ID,
  getCounterPDA,
  fetchCounter,
  createInitializeIx,
  createIncrementIx,
  createDelegateIx,
  createCommitIx,
  createUndelegateIx,
  createIncrementAndCommitIx,
  isDelegated as isDelegatedFn,
} from "@/lib/er-counter";

const BASE_RPC_URL = "http://localhost:8899";
const ER_RPC_URL = "http://localhost:7799";

const baseRpc = createSolanaRpc(BASE_RPC_URL);
const erRpc = createSolanaRpc(ER_RPC_URL);

export default function Home() {
  const { ready: privyReady, authenticated, login, logout } = usePrivy();
  const { wallets } = useWallets();
  const { signAndSendTransaction } = useSignAndSendTransaction();

  const [count, setCount] = useState<number | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [isDelegated, setIsDelegated] = useState(false);
  const [ready, setReady] = useState(false);
  const [counterPDA, setCounterPDA] = useState<Address | null>(null);

  const wallet = wallets?.[0];
  const walletAddress = wallet ? address(wallet.address) : null;

  const log = (msg: string) =>
    setLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] ${msg}`]);

  // ─── Init ─────────────────────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      const pda = await getCounterPDA();
      setCounterPDA(pda);
      setReady(true);
      log("Ready");
    })();
  }, []);

  // ─── Check delegation + fetch count on load ──────────────────────────────
  useEffect(() => {
    if (!ready || !walletAddress) return;
    (async () => {
      const del = await isDelegatedFn(baseRpc);
      setIsDelegated(del);
      log(del ? "Account is delegated (ER)" : "Account on base layer");
      const rpc = del ? erRpc : baseRpc;
      const val = await fetchCounter(rpc);
      setCount(val);
    })();
  }, [ready, walletAddress]);

  // ─── Build encoded tx WITH blockhash ──────────────────────────────────────
  const buildTx = useCallback(
    async (instruction: Instruction, rpc: ReturnType<typeof createSolanaRpc>) => {
      if (!walletAddress) throw new Error("No wallet");

      const { value: latestBlockhash } = await rpc.getLatestBlockhash().send();

      return pipe(
        createTransactionMessage({ version: 0 }),
        (tx) => setTransactionMessageFeePayer(walletAddress, tx),
        (tx) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, tx),
        (tx) => appendTransactionMessageInstruction(instruction, tx),
      );
    },
    [walletAddress]
  );

  // ─── Send to BASE layer (Privy signs + sends via its RPC) ────────────────
  const sendToBase = useCallback(
    async (instruction: Instruction, label: string) => {
      if (!wallet) throw new Error("No wallet");
      const start = Date.now();

      const transaction = await buildTx(instruction, baseRpc);

      const compiledTransaction = compileTransaction(transaction);
      const encodedTransaction = new Uint8Array(getTransactionEncoder().encode(compiledTransaction));

      const result = await signAndSendTransaction({
        chain: "solana:devnet",
        transaction: encodedTransaction,
        wallet,
      });

      log(`${Date.now() - start}ms (Base) ${label}`);
      return result;
    },
    [wallet, buildTx, signAndSendTransaction]
  );

  // ─── Send to ER (Privy signs only → we send to ER RPC manually) ──────────
  const sendToER = useCallback(
    async (instruction: Instruction, label: string) => {
      if (!wallet) throw new Error("No wallet");
      const start = Date.now();

      const transaction = await buildTx(instruction, erRpc);

      const compiledTransaction = compileTransaction(transaction);
      const encodedTransaction = new Uint8Array(getTransactionEncoder().encode(compiledTransaction));

      const { signature } = await signAndSendTransaction({
        chain: "solana:testnet",
        transaction: encodedTransaction,
        wallet,
      });

      log(`${Date.now() - start}ms (ER) ${label}`);
      return signature;
    },
    [wallet, buildTx, signAndSendTransaction]
  );

  // ─── Refresh count ────────────────────────────────────────────────────────
  const refresh = useCallback(async () => {
    const rpc = isDelegated ? erRpc : baseRpc;
    const value = await fetchCounter(rpc);
    setCount(value);
  }, [isDelegated]);

  // ─── Actions ──────────────────────────────────────────────────────────────

  const handleInitialize = async () => {
    if (!walletAddress) return;
    setLoading("init");
    try {
      await sendToBase(await createInitializeIx(walletAddress), "Initialize");
      await refresh();
    } catch (e: unknown) {
      log(`Error: ${e instanceof Error ? e.message : String(e)}`);
    }
    setLoading(null);
  };

  const handleDelegate = async () => {
    if (!walletAddress) return;
    setLoading("delegate");
    try {
      await sendToBase(await createDelegateIx(walletAddress, true), "Delegate");
      setIsDelegated(true);
    } catch (e: unknown) {
      log(`Error: ${e instanceof Error ? e.message : String(e)}`);
    }
    setLoading(null);
  };

  const handleIncrement = async () => {
    if (!walletAddress) return;
    setLoading("increment");
    try {
      if (isDelegated) {
        await sendToER(await createIncrementIx(), "Increment");
      } else {
        await sendToBase(await createIncrementIx(), "Increment");
      }
      await refresh();
    } catch (e: unknown) {
      log(`Error: ${e instanceof Error ? e.message : String(e)}`);
    }
    setLoading(null);
  };

  const handleCommit = async () => {
    if (!walletAddress) return;
    setLoading("commit");
    try {
      await sendToER(await createCommitIx(walletAddress), "Commit");
    } catch (e: unknown) {
      log(`Error: ${e instanceof Error ? e.message : String(e)}`);
    }
    setLoading(null);
  };

  const handleUndelegate = async () => {
    if (!walletAddress) return;
    setLoading("undelegate");
    try {
      await sendToER(await createUndelegateIx(walletAddress), "Undelegate");
      setIsDelegated(false);
      await refresh();
    } catch (e: unknown) {
      log(`Error: ${e instanceof Error ? e.message : String(e)}`);
    }
    setLoading(null);
  };

  const handleIncrementAndCommit = async () => {
    if (!walletAddress) return;
    setLoading("incCommit");
    try {
      await sendToER(await createIncrementAndCommitIx(walletAddress), "Increment+Commit");
      await refresh();
    } catch (e: unknown) {
      log(`Error: ${e instanceof Error ? e.message : String(e)}`);
    }
    setLoading(null);
  };

  if (!privyReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-950 text-zinc-300">
        Loading…
      </div>
    );
  }

  return (
    <div className="flex flex-col w-full min-h-screen p-4 gap-4 overflow-y-auto bg-zinc-950 text-zinc-100">
      <header className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-xl font-bold text-white">Privy + ER Counter Demo</h1>
          <p className="text-xs text-zinc-500">@solana/kit + Privy + MagicBlock ER</p>
        </div>
        <div className="flex gap-2">
          {!authenticated ? (
            <button
              onClick={login}
              className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-medium"
            >
              Login with Privy
            </button>
          ) : (
            <button
              onClick={logout}
              className="px-4 py-2 rounded-lg border border-zinc-600 hover:bg-zinc-800 text-zinc-300"
            >
              Logout
            </button>
          )}
        </div>
      </header>

      <div className="text-xs text-zinc-500 mb-2">
        <div>Program: {PROGRAM_ID}</div>
        <div>PDA: {counterPDA ?? "..."}</div>
        <div>Wallet: {walletAddress ? `${walletAddress.slice(0, 8)}...` : "not connected"}</div>
        <div>
          Layer:{" "}
          <span className={isDelegated ? "text-green-400" : "text-zinc-400"}>
            {isDelegated ? "⚡ ER (localhost:7799)" : "🔗 Base (localhost:8899)"}
          </span>
        </div>
      </div>

      <div className={`text-6xl text-center my-2 ${isDelegated ? "text-green-500" : "text-white"}`}>
        {count !== null ? count : "—"}
      </div>

      {!walletAddress ? (
        <p className="text-center text-zinc-500">Connect your Privy wallet to start</p>
      ) : (
        <div className="flex flex-col gap-2">
          <button
            onClick={handleInitialize}
            disabled={!!loading}
            className="px-4 py-2 rounded-lg bg-zinc-700 hover:bg-zinc-600 disabled:opacity-50 text-left"
          >
            {loading === "init" ? "…" : "1. Initialize"}
          </button>
          <button
            onClick={handleDelegate}
            disabled={!!loading || isDelegated}
            className="px-4 py-2 rounded-lg bg-zinc-700 hover:bg-zinc-600 disabled:opacity-50 text-left"
          >
            {loading === "delegate" ? "…" : "2. Delegate → ER"}
          </button>
          <button
            onClick={handleIncrement}
            disabled={!!loading}
            className={`px-4 py-2 rounded-lg text-left disabled:opacity-50 ${
              isDelegated ? "bg-green-700 hover:bg-green-600" : "bg-zinc-700 hover:bg-zinc-600"
            }`}
          >
            {loading === "increment" ? "…" : `3. Increment ${isDelegated ? "⚡" : ""}`}
          </button>
          <button
            onClick={handleCommit}
            disabled={!!loading || !isDelegated}
            className="px-4 py-2 rounded-lg bg-zinc-700 hover:bg-zinc-600 disabled:opacity-50 text-left"
          >
            {loading === "commit" ? "…" : "4. Commit → Base"}
          </button>
          <button
            onClick={handleUndelegate}
            disabled={!!loading || !isDelegated}
            className="px-4 py-2 rounded-lg bg-zinc-700 hover:bg-zinc-600 disabled:opacity-50 text-left"
          >
            {loading === "undelegate" ? "…" : "5. Undelegate"}
          </button>
          <div className="border-t border-zinc-700 my-2" />
          <button
            onClick={handleIncrementAndCommit}
            disabled={!!loading || !isDelegated}
            className="px-4 py-2 rounded-lg bg-violet-700 hover:bg-violet-600 disabled:opacity-50 text-left"
          >
            {loading === "incCommit" ? "…" : "⚡ Increment + Commit"}
          </button>
          <button
            onClick={refresh}
            disabled={!!loading}
            className="px-4 py-2 rounded-lg border border-zinc-600 hover:bg-zinc-800"
          >
            🔄 Refresh
          </button>
        </div>
      )}

      <div className="mt-6 p-3 bg-[#0a0a0a] border border-[#222] text-[#0f0] text-[11px] h-96 overflow-auto rounded font-mono">
        {logs.length === 0 ? (
          <span className="text-zinc-700">logs...</span>
        ) : (
          logs.map((l, i) => <div key={i}>{l}</div>)
        )}
      </div>
    </div>
  );
}
