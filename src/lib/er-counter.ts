// src/lib/er-counter.ts
// @solana/kit + @magicblock-labs/ephemeral-rollups-kit client
// Based on MagicBlock's official rust-counter test pattern (cloned from sol-bet-frontend)

import {
  address,
  getProgramDerivedAddress,
  type Address,
  type Instruction,
  createSolanaRpc,
  AccountRole,
} from "@solana/kit";
import { SYSTEM_PROGRAM_ADDRESS } from "@solana-program/system";
import {
  DELEGATION_PROGRAM_ID,
  MAGIC_CONTEXT_ID,
  MAGIC_PROGRAM_ID,
  delegationRecordPdaFromDelegatedAccount,
  delegationMetadataPdaFromDelegatedAccount,
  delegateBufferPdaFromDelegatedAccountAndOwnerProgram,
} from "@magicblock-labs/ephemeral-rollups-kit";

const BASE_RPC_URL = "https://devnet.helius-rpc.com/?api-key=47e79418-59b2-4350-b661-0faa53535814";
const ER_RPC_URL = "https://devnet-eu.magicblock.app";



export interface ErRpcApi {
  getDelegationStatus(delegationRecordPda: Address): Promise<{ isDelegated: boolean }>;
}

export const baseRpc = createSolanaRpc(BASE_RPC_URL);
export const erRpc = createSolanaRpc(ER_RPC_URL);

// ─── Program ────────────────────────────────────────────────────────────────
export const PROGRAM_ID = address(
  "6xWBYwdZ8juUebkz8dkh57vG22g3LHtvLge573neVCws"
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

export async function getCounterPDA(): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: PROGRAM_ID,
    seeds: [COUNTER_SEED],
  });
  return pda;
}

export async function createInitializeIx(payer: Address): Promise<Instruction> {
  const counterPda = await getCounterPDA();
  return {
    programAddress: PROGRAM_ID,
    accounts: [
      { address: counterPda, role: AccountRole.WRITABLE },
      { address: payer, role: AccountRole.WRITABLE_SIGNER },
      { address: SYSTEM_PROGRAM_ADDRESS, role: AccountRole.READONLY },
    ],
    data: DISC.initialize,
  };
}

export async function createIncrementIx(): Promise<Instruction> {
  const counterPda = await getCounterPDA();
  return {
    programAddress: PROGRAM_ID,
    accounts: [{ address: counterPda, role: AccountRole.WRITABLE }],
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
    { address: payer, role: AccountRole.READONLY_SIGNER },
    { address: bufferPda, role: AccountRole.WRITABLE },
    { address: delegationRecordPda, role: AccountRole.WRITABLE },
    { address: delegationMetadataPda, role: AccountRole.WRITABLE },
    { address: counterPda, role: AccountRole.WRITABLE },
    { address: PROGRAM_ID, role: AccountRole.READONLY },
    { address: DELEGATION_PROGRAM_ID, role: AccountRole.READONLY },
    { address: SYSTEM_PROGRAM_ADDRESS, role: AccountRole.READONLY },
    ...(isLocalnet
      ? [{ address: address("mAGicPQYBMvcYveUZA5F5UNNwyHvfYh5xkLS2Fr1mev"), role: AccountRole.READONLY }]
      : [{ address: address("MEUGGrYPxKk17hCr7wpT6s8dtNokZj5U2L57vjYMS8e"), role: AccountRole.READONLY }]),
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
      { address: payer, role: AccountRole.WRITABLE_SIGNER },
      { address: counterPda, role: AccountRole.WRITABLE },
      { address: MAGIC_PROGRAM_ID, role: AccountRole.READONLY },
      { address: MAGIC_CONTEXT_ID, role: AccountRole.WRITABLE },
    ],
    data: DISC.commit,
  };
}

export async function createUndelegateIx(payer: Address): Promise<Instruction> {
  const counterPda = await getCounterPDA();
  return {
    programAddress: PROGRAM_ID,
    accounts: [
      { address: payer, role: AccountRole.WRITABLE_SIGNER },
      { address: counterPda, role: AccountRole.WRITABLE },
      { address: MAGIC_PROGRAM_ID, role: AccountRole.READONLY },
      { address: MAGIC_CONTEXT_ID, role: AccountRole.WRITABLE },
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
      { address: payer, role: AccountRole.WRITABLE_SIGNER },
      { address: counterPda, role: AccountRole.WRITABLE },
      { address: MAGIC_PROGRAM_ID, role: AccountRole.READONLY },
      { address: MAGIC_CONTEXT_ID, role: AccountRole.WRITABLE },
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
      { address: payer, role: AccountRole.WRITABLE_SIGNER },
      { address: counterPda, role: AccountRole.WRITABLE },
      { address: MAGIC_PROGRAM_ID, role: AccountRole.READONLY },
      { address: MAGIC_CONTEXT_ID, role: AccountRole.WRITABLE },
    ],
    data: DISC.increment_and_undelegate,
  };
}

export async function isDelegated(): Promise<boolean> {
  const counterPda = await getCounterPDA();
  const account = await erRpc
    // @ts-ignore
    .getDelegationStatus(counterPda)
    .send();

  return account?.isDelegated;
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

export async function getBlockhashForAccounts(rpc: { getBlockhashForAccounts(...args: unknown[]): { send(): Promise<any> } }): Promise<any> {
  const counterPda = await getCounterPDA();
  const { value } = await rpc.getBlockhashForAccounts([counterPda]).send();
  return {
    value
  };
}
