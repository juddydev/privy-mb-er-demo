// src/lib/er-counter.ts
// @solana/kit + @magicblock-labs/ephemeral-rollups-kit client
// Based on MagicBlock's official rust-counter test pattern (cloned from sol-bet-frontend)

import {
  address,
  getProgramDerivedAddress,
  createTransactionMessage,
  setTransactionMessageFeePayer,
  appendTransactionMessageInstructions,
  compileTransaction,
  getTransactionEncoder,
  pipe,
  type Address,
  type Instruction,
} from "@solana/kit";
import { SYSTEM_PROGRAM_ADDRESS } from "@solana-program/system";
import {
  Connection,
  DELEGATION_PROGRAM_ID,
  MAGIC_CONTEXT_ID,
  MAGIC_PROGRAM_ID,
  delegationRecordPdaFromDelegatedAccount,
  delegationMetadataPdaFromDelegatedAccount,
  delegateBufferPdaFromDelegatedAccountAndOwnerProgram,
} from "@magicblock-labs/ephemeral-rollups-kit";

// ─── Account Roles ──────────────────────────────────────────────────────────
const READONLY = 0 as const;
const WRITABLE = 1 as const;
const READONLY_SIGNER = 2 as const;
const WRITABLE_SIGNER = 3 as const;

// ─── Program ────────────────────────────────────────────────────────────────
export const PROGRAM_ID = address(
  "GnYoN5vp13FE243n1aoSBAipbWtefQk2uzhQyfLTVDL5"
);
export const COUNTER_SEED = "counter";

// ─── Anchor discriminators ──────────────────────────────────────────────────
const DISC = {
  initialize: new Uint8Array([175, 175, 109, 31, 13, 152, 155, 237]),
  increment: new Uint8Array([11, 18, 104, 9, 104, 174, 59, 33]),
  delegate: new Uint8Array([90, 147, 75, 178, 85, 88, 4, 137]),
  commit: new Uint8Array([223, 140, 142, 165, 229, 208, 156, 74]),
  undelegate: new Uint8Array([131, 148, 180, 198, 91, 104, 42, 238]),
  increment_and_commit: new Uint8Array([1, 27, 135, 183, 234, 124, 35, 207]),
  increment_and_undelegate: new Uint8Array([221, 12, 62, 164, 172, 218, 159, 199]),
};

export async function getErConnection(): Promise<Connection> {
  return await Connection.create('http://localhost:7799', 'ws://localhost:7800');
}

export async function getCounterPDA(): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: PROGRAM_ID,
    seeds: [COUNTER_SEED],
  });
  return pda;
}

// ─── Build encoded transaction for Privy ────────────────────────────────────
export async function buildEncodedTransaction(
  instructions: Instruction[],
  feePayer: Address,
  rpc: { getLatestBlockhash(): { send(): Promise<{ value: { blockhash: unknown; lastValidBlockHeight: unknown } }> } }
): Promise<Uint8Array> {
  const { value: latestBlockhash } = await rpc.getLatestBlockhash().send();

  return pipe(
    createTransactionMessage({ version: 0 }),
    (tx) => setTransactionMessageFeePayer(feePayer, tx),
    (tx) => {
      const { blockhash, lastValidBlockHeight } = latestBlockhash;
      return {
        ...tx,
        lifetimeConstraint: { blockhash, lastValidBlockHeight },
      } as typeof tx;
    },
    (tx) => appendTransactionMessageInstructions(instructions, tx),
    (tx) => compileTransaction(tx),
    (tx) => new Uint8Array(getTransactionEncoder().encode(tx))
  );
}

export async function createInitializeIx(payer: Address): Promise<Instruction> {
  const counterPda = await getCounterPDA();
  return {
    programAddress: PROGRAM_ID,
    accounts: [
      { address: counterPda, role: WRITABLE },
      { address: payer, role: WRITABLE_SIGNER },
      { address: SYSTEM_PROGRAM_ADDRESS, role: READONLY },
    ],
    data: DISC.initialize,
  };
}

export async function createIncrementIx(): Promise<Instruction> {
  const counterPda = await getCounterPDA();
  return {
    programAddress: PROGRAM_ID,
    accounts: [{ address: counterPda, role: WRITABLE }],
    data: DISC.increment,
  };
}

export async function createDelegateIx(
  payer: Address,
  isLocalnet = false
): Promise<Instruction> {
  const counterPda = await getCounterPDA();
  const bufferPda = await delegateBufferPdaFromDelegatedAccountAndOwnerProgram(
    counterPda,
    PROGRAM_ID
  );
  const delegationRecordPda = await delegationRecordPdaFromDelegatedAccount(
    counterPda
  );
  const delegationMetadataPda = await delegationMetadataPdaFromDelegatedAccount(
    counterPda
  );

  const accounts: Instruction["accounts"] = [
    { address: payer, role: READONLY_SIGNER },
    { address: bufferPda, role: WRITABLE },
    { address: delegationRecordPda, role: WRITABLE },
    { address: delegationMetadataPda, role: WRITABLE },
    { address: counterPda, role: WRITABLE },
    { address: PROGRAM_ID, role: READONLY },
    { address: DELEGATION_PROGRAM_ID, role: READONLY },
    { address: SYSTEM_PROGRAM_ADDRESS, role: READONLY },
    ...(isLocalnet
      ? [
          {
            address: address("mAGicPQYBMvcYveUZA5F5UNNwyHvfYh5xkLS2Fr1mev"),
            role: READONLY,
          },
        ]
      : []),
  ];

  return {
    programAddress: PROGRAM_ID,
    accounts,
    data: DISC.delegate,
  };
}

export async function createCommitIx(payer: Address): Promise<Instruction> {
  const counterPda = await getCounterPDA();
  return {
    programAddress: PROGRAM_ID,
    accounts: [
      { address: payer, role: WRITABLE_SIGNER },
      { address: counterPda, role: WRITABLE },
      { address: address(MAGIC_PROGRAM_ID.toString()), role: READONLY },
      { address: address(MAGIC_CONTEXT_ID.toString()), role: WRITABLE },
    ],
    data: DISC.commit,
  };
}

export async function createUndelegateIx(payer: Address): Promise<Instruction> {
  const counterPda = await getCounterPDA();
  return {
    programAddress: PROGRAM_ID,
    accounts: [
      { address: payer, role: WRITABLE_SIGNER },
      { address: counterPda, role: WRITABLE },
      { address: address(MAGIC_PROGRAM_ID.toString()), role: READONLY },
      { address: address(MAGIC_CONTEXT_ID.toString()), role: WRITABLE },
    ],
    data: DISC.undelegate,
  };
}

export async function createIncrementAndCommitIx(
  payer: Address
): Promise<Instruction> {
  const counterPda = await getCounterPDA();
  return {
    programAddress: PROGRAM_ID,
    accounts: [
      { address: payer, role: WRITABLE_SIGNER },
      { address: counterPda, role: WRITABLE },
      { address: address(MAGIC_PROGRAM_ID.toString()), role: READONLY },
      { address: address(MAGIC_CONTEXT_ID.toString()), role: WRITABLE },
    ],
    data: DISC.increment_and_commit,
  };
}

export async function createIncrementAndUndelegateIx(
  payer: Address
): Promise<Instruction> {
  const counterPda = await getCounterPDA();
  return {
    programAddress: PROGRAM_ID,
    accounts: [
      { address: payer, role: WRITABLE_SIGNER },
      { address: counterPda, role: WRITABLE },
      { address: address(MAGIC_PROGRAM_ID.toString()), role: READONLY },
      { address: address(MAGIC_CONTEXT_ID.toString()), role: WRITABLE },
    ],
    data: DISC.increment_and_undelegate,
  };
}

export async function isDelegated(rpc: { getAccountInfo(...args: unknown[]): { send(): Promise<{ value: unknown }> } }): Promise<boolean> {
  const counterPda = await getCounterPDA();
  const delegationRecordPda = await delegationRecordPdaFromDelegatedAccount(
    counterPda
  );
  const account = await rpc
    .getAccountInfo(delegationRecordPda, { encoding: "base64" })
    .send();
  return account.value !== null;
}

export async function fetchCounter(rpc: { getAccountInfo(...args: unknown[]): { send(): Promise<{ value: { data: string[] } | null }> } }): Promise<number | null> {
  const counterPda = await getCounterPDA();
  const account = await rpc
    .getAccountInfo(counterPda, { encoding: "base64" })
    .send();
  if (!account.value) return null;
  const data = Buffer.from(account.value.data[0], "base64");
  const count = data.readBigUInt64LE(8);
  return Number(count);
}
