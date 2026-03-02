/**
 * RPS (Rock Paper Scissors) program client for privy-er-demo.
 * Program: rps (Ephemeral Rollups); same Base/ER pattern as er-counter.
 */
import {
  address,
  getProgramDerivedAddress,
  type Address,
  type Instruction,
  AccountRole,
  getBase58Codec,
} from "@solana/kit";
import { SYSTEM_PROGRAM_ADDRESS } from "@solana-program/system";
import {
  DELEGATION_PROGRAM_ID,
  MAGIC_CONTEXT_ID,
  MAGIC_PROGRAM_ID,
  PERMISSION_PROGRAM_ID,
  delegationRecordPdaFromDelegatedAccount,
  delegationMetadataPdaFromDelegatedAccount,
  delegateBufferPdaFromDelegatedAccountAndOwnerProgram,
  permissionPdaFromAccount,
} from "@magicblock-labs/ephemeral-rollups-kit";

export const RPS_PROGRAM_ID = address(
  "4vuJCqfsJi796yM83RaaECJvMB2uuEfXHABoo9beryHC"
);
const GAME_SEED = "game";
const PLAYER_CHOICE_SEED = "player_choice";

const bs58 = getBase58Codec();

// Anchor instruction discriminators (from IDL)
const DISC = {
  create_game: new Uint8Array([124, 69, 75, 66, 184, 220, 72, 206]),
  join_game: new Uint8Array([107, 112, 18, 38, 56, 173, 60, 128]),
  make_choice: new Uint8Array([207, 18, 251, 32, 135, 122, 160, 77]),
  reveal_winner: new Uint8Array([234, 209, 237, 109, 16, 196, 64, 254]),
  delegate_pda: new Uint8Array([248, 217, 193, 46, 124, 191, 64, 135]),
  create_permission: new Uint8Array([190, 182, 26, 164, 156, 221, 8, 0]),
};

export type Choice = "Rock" | "Paper" | "Scissors";
const CHOICE_INDEX: Record<Choice, number> = { Rock: 0, Paper: 1, Scissors: 2 };

function encodeU64(n: number): Uint8Array {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setBigUint64(0, BigInt(n), true);
  return new Uint8Array(buf);
}

export async function getGamePda(gameId: number): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: RPS_PROGRAM_ID,
    seeds: [GAME_SEED, encodeU64(gameId)],
  });
  return pda;
}

function addressToBytes(a: Address): Uint8Array {
  // Decode base58-encoded address string into raw 32-byte pubkey
  return new Uint8Array(bs58.encode(String(a)));
}

export async function getPlayerChoicePda(
  gameId: number,
  player: Address
): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: RPS_PROGRAM_ID,
    seeds: [PLAYER_CHOICE_SEED, encodeU64(gameId), addressToBytes(player)],
  });
  return pda;
}

export async function createCreateGameIx(
  gameId: number,
  player1: Address
): Promise<Instruction> {
  const [gamePda] = await getProgramDerivedAddress({
    programAddress: RPS_PROGRAM_ID,
    seeds: [GAME_SEED, encodeU64(gameId)],
  });
  const [playerChoicePda] = await getProgramDerivedAddress({
    programAddress: RPS_PROGRAM_ID,
    seeds: [PLAYER_CHOICE_SEED, encodeU64(gameId), addressToBytes(player1)],
  });
  const data = new Uint8Array(8 + 8);
  data.set(DISC.create_game, 0);
  data.set(encodeU64(gameId), 8);
  return {
    programAddress: RPS_PROGRAM_ID,
    accounts: [
      { address: gamePda, role: AccountRole.WRITABLE },
      { address: playerChoicePda, role: AccountRole.WRITABLE },
      { address: player1, role: AccountRole.WRITABLE_SIGNER },
      { address: SYSTEM_PROGRAM_ADDRESS, role: AccountRole.READONLY },
    ],
    data,
  };
}

export async function createJoinGameIx(
  gameId: number,
  player: Address
): Promise<Instruction> {
  const [gamePda] = await getProgramDerivedAddress({
    programAddress: RPS_PROGRAM_ID,
    seeds: [GAME_SEED, encodeU64(gameId)],
  });
  const [playerChoicePda] = await getProgramDerivedAddress({
    programAddress: RPS_PROGRAM_ID,
    seeds: [PLAYER_CHOICE_SEED, encodeU64(gameId), addressToBytes(player)],
  });
  const data = new Uint8Array(8 + 8);
  data.set(DISC.join_game, 0);
  data.set(encodeU64(gameId), 8);
  return {
    programAddress: RPS_PROGRAM_ID,
    accounts: [
      { address: gamePda, role: AccountRole.WRITABLE },
      { address: playerChoicePda, role: AccountRole.WRITABLE },
      { address: player, role: AccountRole.WRITABLE_SIGNER },
      { address: SYSTEM_PROGRAM_ADDRESS, role: AccountRole.READONLY },
    ],
    data,
  };
}

export async function createMakeChoiceIx(
  gameId: number,
  player: Address,
  choice: Choice
): Promise<Instruction> {
  const [playerChoicePda] = await getProgramDerivedAddress({
    programAddress: RPS_PROGRAM_ID,
    seeds: [PLAYER_CHOICE_SEED, encodeU64(gameId), player],
  });
  const data = new Uint8Array(8 + 8 + 1);
  data.set(DISC.make_choice, 0);
  data.set(encodeU64(gameId), 8);
  data[16] = CHOICE_INDEX[choice]; // enum discriminant
  return {
    programAddress: RPS_PROGRAM_ID,
    accounts: [
      { address: playerChoicePda, role: AccountRole.WRITABLE },
      { address: player, role: AccountRole.WRITABLE_SIGNER },
    ],
    data,
  };
}

export async function createRevealWinnerIx(
  gameId: number,
  player1: Address,
  player2: Address,
  payer: Address
): Promise<Instruction> {
  const gamePda = await getGamePda(gameId);
  const player1ChoicePda = await getPlayerChoicePda(gameId, player1);
  const player2ChoicePda = await getPlayerChoicePda(gameId, player2);
  const permissionGame = await permissionPdaFromAccount(gamePda);
  const permission1 = await permissionPdaFromAccount(player1ChoicePda);
  const permission2 = await permissionPdaFromAccount(player2ChoicePda);

  return {
    programAddress: RPS_PROGRAM_ID,
    accounts: [
      { address: gamePda, role: AccountRole.WRITABLE },
      { address: player1ChoicePda, role: AccountRole.WRITABLE },
      { address: player2ChoicePda, role: AccountRole.WRITABLE },
      { address: permissionGame, role: AccountRole.WRITABLE },
      { address: permission1, role: AccountRole.WRITABLE },
      { address: permission2, role: AccountRole.WRITABLE },
      { address: payer, role: AccountRole.WRITABLE_SIGNER },
      { address: PERMISSION_PROGRAM_ID, role: AccountRole.READONLY },
      { address: MAGIC_PROGRAM_ID, role: AccountRole.READONLY },
      { address: MAGIC_CONTEXT_ID, role: AccountRole.WRITABLE },
    ],
    data: DISC.reveal_winner,
  };
}

// AccountType: Game { game_id } = 0, PlayerChoice { game_id, player } = 1
export async function createDelegatePdaIx(
  accountType: "game" | "player_choice",
  gameId: number,
  player: Address | null,
  payer: Address
): Promise<Instruction> {
  const pda =
    accountType === "game"
      ? await getGamePda(gameId)
      : await getPlayerChoicePda(gameId, player!);
  const bufferPda = await delegateBufferPdaFromDelegatedAccountAndOwnerProgram(
    pda,
    RPS_PROGRAM_ID
  );
  const delegationRecordPda = await delegationRecordPdaFromDelegatedAccount(pda);
  const delegationMetadataPda =
    await delegationMetadataPdaFromDelegatedAccount(pda);

  const data = new Uint8Array(8 + 1 + (accountType === "game" ? 8 : 8 + 32));
  data.set(DISC.delegate_pda, 0);
  data[8] = accountType === "game" ? 0 : 1;
  if (accountType === "game") {
    data.set(encodeU64(gameId), 9);
  } else {
    data.set(encodeU64(gameId), 9);
    data.set(addressToBytes(player!), 17);
  }

  return {
    programAddress: RPS_PROGRAM_ID,
    accounts: [
      { address: bufferPda, role: AccountRole.WRITABLE },
      { address: delegationRecordPda, role: AccountRole.WRITABLE },
      { address: delegationMetadataPda, role: AccountRole.WRITABLE },
      { address: pda, role: AccountRole.WRITABLE },
      { address: payer, role: AccountRole.READONLY_SIGNER },
      { address: RPS_PROGRAM_ID, role: AccountRole.READONLY },
      { address: DELEGATION_PROGRAM_ID, role: AccountRole.READONLY },
      { address: SYSTEM_PROGRAM_ADDRESS, role: AccountRole.READONLY },
    ],
    data,
  };
}


export async function createCreatePermissionIx(
  accountType: "game" | "player_choice",
  gameId: number,
  player: Address | null,
  payer: Address
): Promise<Instruction> {
  const permissionedAccount =
    accountType === "game"
      ? await getGamePda(gameId)
      : await getPlayerChoicePda(gameId, player!);
  const permission = await permissionPdaFromAccount(permissionedAccount);

  const len = 8 + 1 + 8 + (accountType === "player_choice" ? 32 : 0) + 1; // +1 for members: None
  const data = new Uint8Array(len);
  data.set(DISC.create_permission, 0);
  data[8] = accountType === "game" ? 0 : 1;
  data.set(encodeU64(gameId), 9);
  if (accountType === "player_choice") {
    data.set(addressToBytes(player!), 17);
  }
  data[len - 1] = 0; // members: None (option tag)

  return {
    programAddress: RPS_PROGRAM_ID,
    accounts: [
      { address: permissionedAccount, role: AccountRole.READONLY },
      { address: permission, role: AccountRole.WRITABLE },
      { address: payer, role: AccountRole.WRITABLE_SIGNER },
      { address: PERMISSION_PROGRAM_ID, role: AccountRole.READONLY },
      { address: SYSTEM_PROGRAM_ADDRESS, role: AccountRole.READONLY },
    ],
    data,
  };
}

// Game account layout: discriminator(8) + game_id(8) + player1(33) + player2(33) + player1_choice(2) + player2_choice(2) + result(1+32)
export interface GameState {
  gameId: number;
  player1: Address | null;
  player2: Address | null;
  player1Choice: Choice | null;
  player2Choice: Choice | null;
  result: "None" | "Tie" | { winner: Address };
}

export async function fetchGame(
  rpc: {
    getAccountInfo(...args: unknown[]): {
      send(): Promise<{ value: { data: string[] } | null }>;
    };
  },
  gameId: number
): Promise<GameState | null> {
  const gamePda = await getGamePda(gameId);
  const account = await rpc
    .getAccountInfo(gamePda as Address, { encoding: "base64" })
    .send();
  if (!account.value) return null;
  const data = Buffer.from(account.value.data[0], "base64");
  if (data.length < 8 + 8 + 33 + 33) return null;
  let o = 8; // skip discriminator
  const gameIdRead = data.readBigUInt64LE(o);
  o += 8;
  const p1Opt = data[o++];
  const player1 = p1Opt ? data.slice(o, o + 32) : null;
  o += 32;
  const p2Opt = data[o++];
  const player2 = p2Opt ? data.slice(o, o + 32) : null;
  o += 32;
  const c1Opt = data[o++];
  const choice1 = c1Opt ? (data[o++] as 0 | 1 | 2) : null;
  o += 1;
  const c2Opt = data[o++];
  const choice2 = c2Opt ? (data[o++] as 0 | 1 | 2) : null;
  o += 1;
  const resultTag = data[o++];
  const resultAddr = resultTag === 1 ? data.slice(o, o + 32) : null;
  const choiceNames: Choice[] = ["Rock", "Paper", "Scissors"];
  const bytesToAddress = (b: Buffer): Address =>
    address(bs58.decode(new Uint8Array(b)));
  return {
    gameId: Number(gameIdRead),
    player1: player1 ? bytesToAddress(player1) : null,
    player2: player2 ? bytesToAddress(player2) : null,
    player1Choice: choice1 !== null ? choiceNames[choice1] : null,
    player2Choice: choice2 !== null ? choiceNames[choice2] : null,
    result:
      resultTag === 0
        ? "None"
        : resultTag === 1 && resultAddr
          ? { winner: bytesToAddress(resultAddr) }
          : "Tie",
  };
}


export async function fetchPlayerChoice(
  rpc: {
    getAccountInfo(...args: unknown[]): {
      send(): Promise<{ value: { data: string[] } | null }>;
    };
  },
  gameId: number,
  player: Address
): Promise<Choice | null> {
  const pda = await getPlayerChoicePda(gameId, player);
  const account = await rpc
    .getAccountInfo(pda as Address, { encoding: "base64" })
    .send();
  if (!account.value) return null;
  const data = Buffer.from(account.value.data[0], "base64");
  if (data.length < 8 + 8 + 32 + 2) return null;
  const opt = data[8 + 8 + 32];
  if (!opt) return null;
  const choice = data[8 + 8 + 32 + 1] as 0 | 1 | 2;
  const choiceNames: Choice[] = ["Rock", "Paper", "Scissors"];
  return choiceNames[choice];
}

/** Get blockhash for building RPS transactions (pass game PDA so blockhash is valid for that account). */
export async function getBlockhashForRps(
  rpc: { getBlockhashForAccounts(...args: unknown[]): { send(): Promise<{ value: unknown }> } },
  gameId: number
): Promise<{ value: unknown }> {
  const gamePda = await getGamePda(gameId);
  const value = await rpc.getBlockhashForAccounts([gamePda]).send();
  return { value };
}
