"use client";

import { useWallets } from "@privy-io/react-auth/solana";
import { useSignAndSendTransaction, useSignMessage } from "@privy-io/react-auth/solana";
import { usePrivy } from "@privy-io/react-auth";
import { useEffect, useState } from "react";
import * as anchor from "@coral-xyz/anchor";
import {
  address
} from "@solana/kit";
import { baseConnection, ER_RPC_URL, getChecksOwnChoice, getCreateGameIx, getDelegateGameIx, getGamePermissionIx, getJoinGameIx, getMakeChoiceIx, getPlayerChoicePda, getRevealWinnerIx, getWinner } from "@/lib/er-rps-anchor";
import { Transaction } from "@solana/web3.js";
import { getAuthToken } from "@magicblock-labs/ephemeral-rollups-sdk";
import { Connection } from "@solana/web3.js";
import { useSearchParams } from "next/navigation";

export default function RpsPage() {
  const { ready: privyReady } = usePrivy();
  const { signMessage } = useSignMessage();
  const { wallets } = useWallets();
  const { signAndSendTransaction } = useSignAndSendTransaction();
  const [loading, setLoading] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [showGuide, setShowGuide] = useState(true);
  const [choice, setChoice] = useState<number | null>(null);
  const searchParams = useSearchParams();
  const gameId = searchParams.get("gameId") || "6";
  const [erConnection, setErConnection] = useState<Connection | null>(null);

  console.log("gameId", gameId);

  const player1 = new anchor.web3.PublicKey("9CmpkARHwLDspJVJX1Kw4xoUfevGbvAgR7Ep4EK7i8u3");
  const player2 = new anchor.web3.PublicKey("48rpkgw1WZwNUBESva1zSMfYJjr96Nq9D86Qku44mZT5");

  const wallet = wallets?.[0];
  const walletAddress = wallet ? address(wallet.address) : null;


  console.log("playerChoicePda", walletAddress && getPlayerChoicePda(new anchor.BN(gameId), new anchor.web3.PublicKey(walletAddress)).toBase58());

  console.log("walletAddress", walletAddress);

  const log = (msg: string) =>
    setLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] ${msg}`]);

  useEffect(() => {
    if (!walletAddress) return;
    getAuthenticateToken()
      .then((token) => {
        if (!token) return;
        setErConnection(new Connection(`${ER_RPC_URL}?token=${token}`, {
          wsEndpoint: `${ER_RPC_URL}?token=${token}`,
        }));
      })
      .catch((error) => {
        console.error("error", error);
      });
  }, [walletAddress]);

  const getAuthenticateToken = async () => {
    if (!walletAddress) return;
    const walletPublicKey = new anchor.web3.PublicKey(walletAddress);
    const auth = await getAuthToken(ER_RPC_URL, walletPublicKey, async (msg) => {
      const signed = await wallet.signMessage({
        message: msg,
      });
      return signed.signature;
    })
    console.log("auth", `https://solscan.io/?cluster=custom&customUrl=${ER_RPC_URL}?token=${auth.token}`);
    return auth.token;
  }

  const handleCreateGame = async () => {
    if (!walletAddress) return;

    console.log("handleCreateGame");

    const walletPublicKey = new anchor.web3.PublicKey(walletAddress);
    setLoading("create");

    const [createGameIx, createPlayerChoicePermissionIx, delegatePermissionPlayerChoice, delegatePlayerChoiceIx] = await getCreateGameIx(Number(gameId), walletPublicKey);

    const transaction = await sendTx([createGameIx, createPlayerChoicePermissionIx, delegatePermissionPlayerChoice, delegatePlayerChoiceIx]);
    log(`Transaction sent: ${transaction}`);
    setLoading(null);
  };

  const handleJoinGame = async () => {
    if (!walletAddress) return;
    console.log("handleJoinGame");
    const walletPublicKey = new anchor.web3.PublicKey(walletAddress);
    setLoading("join");
    const [joinGameIx, createPlayerChoicePermissionIx, delegatePermissionPlayerChoice, delegatePlayerChoiceIx] = await getJoinGameIx(Number(gameId), walletPublicKey);
    const transaction = await sendTx([joinGameIx, createPlayerChoicePermissionIx, delegatePermissionPlayerChoice, delegatePlayerChoiceIx]);
    log(`Transaction sent: ${transaction}`);
    setLoading(null);
  }

  const sendTx = async (ixs: anchor.web3.TransactionInstruction[], isEr: boolean = false) => {
    if (!walletAddress) return;
    const connection = isEr && erConnection ? erConnection : baseConnection;
    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash();

    const transaction = new Transaction().add(
      ...ixs,
    );

    transaction.recentBlockhash = blockhash;
    transaction.feePayer = new anchor.web3.PublicKey(walletAddress);

    const { signedTransaction } = await wallet.signTransaction({
      transaction: new Uint8Array(
        transaction.serialize({
          requireAllSignatures: false,
          verifySignatures: false
        })
      ),
      options: {
        preflightCommitment: 'confirmed'
      }
    });

    const result = await connection.sendRawTransaction(signedTransaction, { skipPreflight: false });

    const confirmation = await connection.confirmTransaction({
      signature: result,
      blockhash: blockhash,
      lastValidBlockHeight: lastValidBlockHeight,
    });

    console.log("confirmation", confirmation);
    return confirmation;
  }

  const handlePermissionAndDelegate = async () => {
    if (!walletAddress) return;
    console.log("handlePermissionAndDelegate");
    const walletPublicKey = new anchor.web3.PublicKey(walletAddress);
    setLoading("permission");
    const [createGamePermissionIx, delegatePermissionGame] = await getGamePermissionIx(Number(gameId), player1, player2, walletPublicKey);
    const [delegateGameIx] = await getDelegateGameIx(Number(gameId), walletPublicKey);
    const transaction = await sendTx([createGamePermissionIx, delegatePermissionGame, delegateGameIx]);
    log(`Transaction sent: ${transaction}`);
    setLoading(null);
  }

  const handleMakeChoice = async () => {
    if (!walletAddress || choice === null) return;
    const walletPublicKey = new anchor.web3.PublicKey(walletAddress);
    setLoading("make choice");
    const [makeChoiceIx] = await getMakeChoiceIx(Number(gameId), walletPublicKey, choice);
    const transaction = await sendTx([makeChoiceIx], true);
    log(`Transaction sent: ${transaction}`);
    setLoading(null);
  }

  const handleChecksOwnChoice = async () => {
    if (!walletAddress || !erConnection) return;
    console.log("handleChecksOwnChoice");
    const walletPublicKey = new anchor.web3.PublicKey(walletAddress);
    const choice = await getChecksOwnChoice(erConnection, Number(gameId), walletPublicKey);
    console.log("choice", choice);
  }

  const handleRevealWinner = async () => {
    if (!walletAddress || !erConnection) return;
    console.log("handleRevealWinner");
    const walletPublicKey = new anchor.web3.PublicKey(walletAddress);
    const [revealWinnerIx] = await getRevealWinnerIx(Number(gameId), player1, player2, walletPublicKey);
    const transaction = await sendTx([revealWinnerIx], true);
    log(`Transaction sent: ${transaction}`);
    setLoading(null);
  }

  useEffect(() => {
    handleChecksOwnChoice();
  }, [erConnection, gameId, walletAddress]);

  useEffect(() => {
    if (!erConnection) return;
    getWinner(erConnection, Number(gameId)).then((winner) => {
      console.log("winner", winner);
    });
  }, [erConnection, gameId]);

  if (!privyReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-950 text-zinc-300">
        Loading…
      </div>
    );
  }

  return (
    <div className="flex flex-col w-full min-h-screen p-4 gap-4 overflow-y-auto bg-zinc-950 text-zinc-100">
      <button onClick={getAuthenticateToken} className="bg-zinc-800 text-zinc-100 px-4 py-2 rounded-md cursor-pointer">Get Authenticate Token</button>
      <button onClick={handleCreateGame} className="bg-zinc-800 text-zinc-100 px-4 py-2 rounded-md cursor-pointer">Create Game</button>
      <button onClick={handleJoinGame} className="bg-zinc-800 text-zinc-100 px-4 py-2 rounded-md cursor-pointer">Join Game</button>
      <button onClick={handlePermissionAndDelegate} className="bg-zinc-800 text-zinc-100 px-4 py-2 rounded-md cursor-pointer">Permission and Delegate</button>
      <button onClick={() => setChoice(0)} className="bg-zinc-800 text-zinc-100 px-4 py-2 rounded-md cursor-pointer">Rock</button>
      <button onClick={() => setChoice(1)} className="bg-zinc-800 text-zinc-100 px-4 py-2 rounded-md cursor-pointer">Paper</button>
      <button onClick={() => setChoice(2)} className="bg-zinc-800 text-zinc-100 px-4 py-2 rounded-md cursor-pointer">Scissors</button>
      <button onClick={() => setChoice(null)} className="bg-zinc-800 text-zinc-100 px-4 py-2 rounded-md cursor-pointer">Clear Choice</button>
      <button onClick={handleMakeChoice} className="bg-zinc-800 text-zinc-100 px-4 py-2 rounded-md cursor-pointer">Make Choice</button>
      <button onClick={handleRevealWinner} className="bg-zinc-800 text-zinc-100 px-4 py-2 rounded-md cursor-pointer">Reveal Winner</button>
      <div className="mt-6 p-3 bg-[#0a0a0a] border border-[#222] text-[#0f0] text-[11px] h-48 overflow-auto rounded font-mono">
        {logs.length === 0 ? (
          <span className="text-zinc-700">logs...</span>
        ) : (
          logs.map((l, i) => <div key={i}>{l}</div>)
        )}
      </div>
    </div>
  );
}
