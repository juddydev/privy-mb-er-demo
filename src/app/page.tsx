"use client";
import Link from "next/link";
import { useSignAndSendTransaction, useWallets, useStandardWallets } from "@privy-io/react-auth/solana";
import { usePrivy } from "@privy-io/react-auth";
import { useEffect, useMemo, useState } from "react";
import {
  address,
  pipe,
  createTransactionMessage,
  compileTransaction,
  getTransactionEncoder,
  type Address,
  type Instruction,
  type Base64EncodedWireTransaction,
  appendTransactionMessageInstructions,
  setTransactionMessageFeePayer,
  createSolanaRpc,
  setTransactionMessageLifetimeUsingBlockhash,
  getBase64Decoder,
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
  baseRpc,
  erRpc,
  isDelegated as isDelegatedFn,
} from "@/lib/er-counter";

export default function Home() {
  const { ready: privyReady, authenticated, login, logout } = usePrivy();
  const { wallets } = useWallets();
  useStandardWallets();
  useSignAndSendTransaction();
  const [count, setCount] = useState<number | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [isDelegated, setIsDelegated] = useState(false);
  const [counterPDA, setCounterPDA] = useState<Address | null>(null);

  const wallet = useMemo(() => {
    return wallets[0];
  }, [wallets]);

  const walletAddress = wallet ? address(wallet.address) : null;

  const log = (msg: string) =>
    setLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] ${msg}`]);

  // ─── Init ─────────────────────────────────────────────────────────────────
  useEffect(() => {
    getCounterPDA().then(setCounterPDA);
    isDelegatedFn().then(setIsDelegated);
    refresh();
  }, []);

  // ─── Build encoded tx WITH blockhash ──────────────────────────────────────
  const buildTx = async (instruction: Instruction, rpc: ReturnType<typeof createSolanaRpc>, _isDelegated: boolean = false) => {
    if (!walletAddress) throw new Error("No wallet");

    const { value: blockhash } = await rpc.getLatestBlockhash().send();

    console.log('blockhash', blockhash);

    return pipe(
      createTransactionMessage({ version: 0 }),
      (tx) => setTransactionMessageFeePayer(walletAddress, tx),
      (tx) => setTransactionMessageLifetimeUsingBlockhash(blockhash, tx),
      (tx) => appendTransactionMessageInstructions([instruction], tx),
      (tx) => compileTransaction(tx),
      (tx) => new Uint8Array(getTransactionEncoder().encode(tx)),
    );
  }

  // ─── Send to BASE layer (Privy signs + sends via its RPC) ────────────────
  const sendToBase = async (instruction: Instruction, label: string) => {
    if (!wallet) throw new Error("No wallet");
    const start = Date.now();

    const transaction = await buildTx(instruction, baseRpc);

    const { signedTransaction } = await wallet.signTransaction({
      transaction: transaction,
      options: {
        preflightCommitment: 'confirmed'
      }
    });

    const decoder = getBase64Decoder();
    const base64Tx = decoder.decode(signedTransaction) as Base64EncodedWireTransaction;
    const result = baseRpc.sendTransaction(base64Tx, { encoding: "base64", skipPreflight: true });

    console.log("result", await result.send());

    log(`${Date.now() - start}ms (Base) ${label}`);
    return result;
  }

  // ─── Send to ER (Privy signs only → raw fetch to ER) ──────────────────────
  const sendToER = async (instruction: Instruction, label: string) => {
    if (!wallet) throw new Error("No wallet");
    const start = Date.now();

    const transaction = await buildTx(instruction, erRpc);

    const { signedTransaction } = await wallet.signTransaction({
      transaction: transaction,
      options: {
        preflightCommitment: 'confirmed'
      }
    });

    const decoder = getBase64Decoder();
    const base64Tx = decoder.decode(signedTransaction) as Base64EncodedWireTransaction;
    const result = erRpc.sendTransaction(base64Tx, { encoding: "base64", skipPreflight: true });

    console.log("result", await result.send());

    log(`${Date.now() - start}ms (Er) ${label}`);
    return result;
  }

  // ─── Refresh count ────────────────────────────────────────────────────────
  const refresh = async () => {
    const rpc = isDelegated ? erRpc : baseRpc;
    const value = await fetchCounter(rpc);
    setCount(value);
  }

  // ─── Actions ──────────────────────────────────────────────────────────────


  const handleInitialize = async () => {
    if (!walletAddress) return;
    setLoading("init");
    try {
      await sendToBase(await createInitializeIx(walletAddress), "Initialize");
      await refresh();
    } catch (e: unknown) {
      console.error(e);
      log(`Error: ${e instanceof Error ? e.message : String(e)}`);
    }
    setLoading(null);
  };

  const handleDelegate = async () => {
    if (!walletAddress) return;
    setLoading("delegate");
    try {
      await sendToBase(await createDelegateIx(walletAddress), "Delegate");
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
      console.error(e);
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
        <div className="flex items-center gap-4">
          <Link
            href="/rps"
            className="text-zinc-400 hover:text-white text-sm"
          >
            RPS game →
          </Link>
          <div>
            <h1 className="text-xl font-bold text-white">Privy + ER Counter Demo</h1>
            <p className="text-xs text-zinc-500">@solana/kit + Privy + MagicBlock ER</p>
          </div>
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
        <div>Wallet: {walletAddress ? walletAddress : "not connected"}</div>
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
            className={`px-4 py-2 rounded-lg text-left disabled:opacity-50 ${isDelegated ? "bg-green-700 hover:bg-green-600" : "bg-zinc-700 hover:bg-zinc-600"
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
