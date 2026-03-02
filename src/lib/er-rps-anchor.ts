import { Program } from '@coral-xyz/anchor';
import * as anchor from "@coral-xyz/anchor";
import { Connection } from '@solana/web3.js';
import Rps from '../../../rps/target/idl/rps.json';
import { Rps as RpsType } from '../../../rps/target/types/rps';
import { AUTHORITY_FLAG, TX_LOGS_FLAG, Member, permissionPdaFromAccount, PERMISSION_PROGRAM_ID, createDelegatePermissionInstruction, delegateBufferPdaFromDelegatedAccountAndOwnerProgram, DELEGATION_PROGRAM_ID, delegationMetadataPdaFromDelegatedAccount, delegationRecordPdaFromDelegatedAccount, MAGIC_PROGRAM_ID, MAGIC_CONTEXT_ID } from '@magicblock-labs/ephemeral-rollups-sdk';

const GAME_SEED = Buffer.from("game");
const PLAYER_CHOICE_SEED = Buffer.from("player_choice");

export const BASE_RPC_URL = "https://devnet.helius-rpc.com/?api-key=47e79418-59b2-4350-b661-0faa53535814";
export const ER_RPC_URL = "https://tee.magicblock.app";

export const ER_VALIDATOR = new anchor.web3.PublicKey("FnE6VJT5QNZdedZPnCoLsARgBwoE6DeJNjBs2H1gySXA");

export class SimpleProvider implements anchor.Provider {
  connection: Connection;

  constructor(connection: Connection) {
    this.connection = connection;
  }
}

export const baseConnection = new Connection(BASE_RPC_URL);
export const erConnection = new Connection(ER_RPC_URL);

export const baseProvider = new SimpleProvider(baseConnection);
export const erProvider = new SimpleProvider(erConnection);

export const erRpsProgram = new Program<RpsType>(Rps, baseProvider);

export const PROGRAM_ADDRESS = erRpsProgram.programId;

export const getGamePda = (gameId: anchor.BN) => {
  const [gamePda] = anchor.web3.PublicKey.findProgramAddressSync(
    [GAME_SEED, gameId.toArrayLike(Buffer, "le", 8)],
    erRpsProgram.programId
  );
  return gamePda;
};

export const getPlayerChoicePda = (gameId: anchor.BN, player: anchor.web3.PublicKey) => {
  const [playerChoicePda] = anchor.web3.PublicKey.findProgramAddressSync(
    [PLAYER_CHOICE_SEED, gameId.toArrayLike(Buffer, "le", 8), player.toBuffer()],
    erRpsProgram.programId
  );
  return playerChoicePda;
};

export const getCreateGameIx = async (gameId: number, player: anchor.web3.PublicKey) => {
  const id = new anchor.BN(gameId);
  const gamePda = getGamePda(id);
  const playerChoicePda = getPlayerChoicePda(id, player);

  const createGameIx = await erRpsProgram.methods
    .createGame(id)
    .accountsStrict({
      game: gamePda,
      player1: player,
      playerChoice: playerChoicePda,
      systemProgram: anchor.web3.SystemProgram.programId,
    })
    .instruction();

  let members: Member[] | null = [
    {
      flags: AUTHORITY_FLAG | TX_LOGS_FLAG,
      pubkey: player,
    }
  ]

  const permissionForPlayerChoice = permissionPdaFromAccount(playerChoicePda);

  const createPlayerChoicePermissionIx = await erRpsProgram.methods
    .createPermission(
      { playerChoice: { gameId: id, player: player } },
      members,
    )
    .accountsStrict({
      payer: player,
      permissionedAccount: playerChoicePda,
      permission: permissionForPlayerChoice,
      systemProgram: anchor.web3.SystemProgram.programId,
      permissionProgram: PERMISSION_PROGRAM_ID,
    })
    .instruction();

  const delegatePermissionPlayerChoice = createDelegatePermissionInstruction({
    payer: player,
    validator: ER_VALIDATOR,
    permissionedAccount: [playerChoicePda, false],
    authority: [player, true],
  })

  const bufferPda = delegateBufferPdaFromDelegatedAccountAndOwnerProgram(playerChoicePda, PROGRAM_ADDRESS);
  const delegationRecordPda = delegationRecordPdaFromDelegatedAccount(playerChoicePda);
  const delegationMetadataPda = delegationMetadataPdaFromDelegatedAccount(playerChoicePda);

  const delegatePlayerChoiceIx = await erRpsProgram.methods
    .delegatePda(
      { playerChoice: { gameId: id, player: player } }
    )
    .accountsStrict({
      payer: player,
      validator: ER_VALIDATOR,
      pda: playerChoicePda,
      systemProgram: anchor.web3.SystemProgram.programId,
      bufferPda: bufferPda,
      delegationRecordPda: delegationRecordPda,
      delegationProgram: DELEGATION_PROGRAM_ID,
      delegationMetadataPda: delegationMetadataPda,
      ownerProgram: PROGRAM_ADDRESS,
    })
    .instruction();

  return [createGameIx, createPlayerChoicePermissionIx, delegatePermissionPlayerChoice, delegatePlayerChoiceIx];
};

export const getGamePermissionIx = async (gameId: number, player1: anchor.web3.PublicKey, player2: anchor.web3.PublicKey, payer: anchor.web3.PublicKey) => {
  if (![player1, player2].some(p => p.equals(payer))) {
    throw new Error("Payer must be one of the players");
  }

  const id = new anchor.BN(gameId);
  const gamePda = getGamePda(id);
  const permissionForGame = permissionPdaFromAccount(gamePda);

  let membersForGame: Member[] | null = [
    {
      flags: AUTHORITY_FLAG | TX_LOGS_FLAG,
      pubkey: player1,
    },
    {
      flags: AUTHORITY_FLAG | TX_LOGS_FLAG,
      pubkey: player2,
    }
  ]

  const createGamePermissionIx = await erRpsProgram.methods
    .createPermission(
      { game: { gameId: id } },
      membersForGame,
    )
    .accountsStrict({
      payer: payer,
      permissionedAccount: gamePda,
      permission: permissionForGame,
      systemProgram: anchor.web3.SystemProgram.programId,
      permissionProgram: PERMISSION_PROGRAM_ID,
    })
    .instruction();

  const delegatePermissionGame = createDelegatePermissionInstruction({
    payer: payer,
    validator: ER_VALIDATOR,
    permissionedAccount: [gamePda, false],
    authority: [payer, true],
  })

  return [createGamePermissionIx, delegatePermissionGame];
}

export const getJoinGameIx = async (gameId: number, player: anchor.web3.PublicKey) => {
  const id = new anchor.BN(gameId);
  const gamePda = getGamePda(id);

  const playerChoicePda = getPlayerChoicePda(id, player);

  const joinGameIx = await erRpsProgram.methods
    .joinGame(id)
    .accountsStrict({
      game: gamePda,
      playerChoice: playerChoicePda,
      player: player,
      systemProgram: anchor.web3.SystemProgram.programId,
    })
    .instruction();

  let members: Member[] | null = [
    {
      flags: AUTHORITY_FLAG | TX_LOGS_FLAG,
      pubkey: player
    }
  ];

  const permissionForPlayerChoice = permissionPdaFromAccount(playerChoicePda);

  const createPlayerChoicePermissionIx = await erRpsProgram.methods
    .createPermission(
      { playerChoice: { gameId: id, player: player } },
      members,
    )
    .accountsStrict({
      payer: player,
      permissionedAccount: playerChoicePda,
      permission: permissionForPlayerChoice,
      systemProgram: anchor.web3.SystemProgram.programId,
      permissionProgram: PERMISSION_PROGRAM_ID,
    })
    .instruction();


  const delegatePermissionPlayerChoice = createDelegatePermissionInstruction({
    payer: player,
    validator: ER_VALIDATOR,
    permissionedAccount: [playerChoicePda, false],
    authority: [player, true],
  })

  const bufferPda = delegateBufferPdaFromDelegatedAccountAndOwnerProgram(playerChoicePda, PROGRAM_ADDRESS);
  const delegationRecordPda = delegationRecordPdaFromDelegatedAccount(playerChoicePda);
  const delegationMetadataPda = delegationMetadataPdaFromDelegatedAccount(playerChoicePda);

  const delegatePlayerChoiceIx = await erRpsProgram.methods
    .delegatePda(
      { playerChoice: { gameId: id, player: player } }
    )
    .accountsStrict({
      payer: player,
      validator: ER_VALIDATOR,
      pda: playerChoicePda,
      systemProgram: anchor.web3.SystemProgram.programId,
      bufferPda: bufferPda,
      delegationRecordPda: delegationRecordPda,
      delegationProgram: DELEGATION_PROGRAM_ID,
      delegationMetadataPda: delegationMetadataPda,
      ownerProgram: PROGRAM_ADDRESS,
    })
    .instruction();

  return [joinGameIx, createPlayerChoicePermissionIx, delegatePermissionPlayerChoice, delegatePlayerChoiceIx];
}

export const getDelegateGameIx = async (gameId: number, payer: anchor.web3.PublicKey) => {
  const id = new anchor.BN(gameId);
  const gamePda = getGamePda(id);

  const bufferPda = delegateBufferPdaFromDelegatedAccountAndOwnerProgram(gamePda, PROGRAM_ADDRESS);
  const delegationRecordPda = delegationRecordPdaFromDelegatedAccount(gamePda);
  const delegationMetadataPda = delegationMetadataPdaFromDelegatedAccount(gamePda);

  const delegateGameIx = await erRpsProgram.methods
    .delegatePda(
      { game: { gameId: id } }
    )
    .accountsStrict({
      payer: payer,
      validator: ER_VALIDATOR,
      pda: gamePda,
      systemProgram: anchor.web3.SystemProgram.programId,
      bufferPda: bufferPda,
      delegationRecordPda: delegationRecordPda,
      delegationProgram: DELEGATION_PROGRAM_ID,
      delegationMetadataPda: delegationMetadataPda,
      ownerProgram: PROGRAM_ADDRESS,
    })
    .instruction();

  return [delegateGameIx];
}

export const getMakeChoiceIx = async (gameId: number, player: anchor.web3.PublicKey, choice: number) => {
  const id = new anchor.BN(gameId);
  const playerChoicePda = getPlayerChoicePda(id, player);

  const makeChoiceIx = await erRpsProgram.methods
    .makeChoice(id, getChoice(choice))
    .accountsStrict({
      playerChoice: playerChoicePda,
      player: player
    })
    .instruction();

  return [makeChoiceIx];
}

export const getRevealWinnerIx = async (gameId: number, player1: anchor.web3.PublicKey, player2: anchor.web3.PublicKey, payer: anchor.web3.PublicKey) => {
  const id = new anchor.BN(gameId);
  const gamePda = getGamePda(id);
  const permissionForGame = permissionPdaFromAccount(gamePda);

  const player1ChoicePda = getPlayerChoicePda(id, player1);
  const permissionForPlayer1Choice = permissionPdaFromAccount(player1ChoicePda);

  const player2ChoicePda = getPlayerChoicePda(id, player2);
  const permissionForPlayer2Choice = permissionPdaFromAccount(player2ChoicePda);

  const revealWinnerIx = await erRpsProgram.methods
    .revealWinner()
    .accountsStrict({
      game: gamePda,
      player1Choice: player1ChoicePda,
      player2Choice: player2ChoicePda,
      permissionGame: permissionForGame,
      permissionProgram: PERMISSION_PROGRAM_ID,
      permission1: permissionForPlayer1Choice,
      permission2: permissionForPlayer2Choice,
      magicProgram: MAGIC_PROGRAM_ID,
      magicContext: MAGIC_CONTEXT_ID,
      payer: payer,
    })
    .instruction();

  return [revealWinnerIx];
}

export const getChecksOwnChoice = async (connection: Connection, gameId: number, player: anchor.web3.PublicKey) => {
  const id = new anchor.BN(gameId);
  const playerChoicePda = getPlayerChoicePda(id, player);

  const accountInfo = await connection.getAccountInfo(playerChoicePda);

  if (!accountInfo) {
    throw new Error("Player choice account not found");
  }

  const playerChoiceData = accountInfo.data;

  const playerChoiceAccount = erRpsProgram.account.playerChoice.coder.accounts.decode("playerChoice", playerChoiceData);

  return playerChoiceAccount.choice
}

export const getWinner = async (connection: Connection, gameId: number) => {
  const id = new anchor.BN(gameId);
  const gamePda = getGamePda(id);

  const accountInfo = await connection.getAccountInfo(gamePda);
  if (!accountInfo) {
    throw new Error("Game account not found");
  }
  const gameAccount = erRpsProgram.account.game.coder.accounts.decode("game", accountInfo.data);

  console.log("gameAccount", gameAccount, gameAccount.player1.toBase58(), gameAccount.player2.toBase58());

  return gameAccount;
}

function getChoice(choice: number) {
  switch (choice) {
    case 0: return { rock: {} };
    case 1: return { paper: {} };
    case 2: return { scissors: {} };
    default: throw new Error("Invalid random value");
  }
}