import { RandomIntFn, secureRandomInt, secureShuffle } from './random';
import {
  BattleMatch,
  BattleStatus,
  MatchResolution,
  MatchStatus,
  RpsHand,
  SCHEMA_LIMITS,
  SeatBattle,
} from './types';

export function compareHands(handA: RpsHand, handB: RpsHand): 'A' | 'B' | 'DRAW' {
  if (handA === handB) return 'DRAW';
  if (
    (handA === RpsHand.ROCK && handB === RpsHand.SCISSORS) ||
    (handA === RpsHand.SCISSORS && handB === RpsHand.PAPER) ||
    (handA === RpsHand.PAPER && handB === RpsHand.ROCK)
  ) {
    return 'A';
  }
  return 'B';
}

/**
 * Generates a fixed single-elimination bracket for 2..N contestants (Spec 5-4).
 * Odd counts produce a bye match in that bracket round; seeding is shuffled
 * once via Web Crypto API and never mutated mid-tournament.
 */
export function createTournamentBattle(params: {
  battleId: string;
  round: 1 | 2;
  targetSeatId: string;
  targetSeatLabel: string;
  participantIds: string[];
  participantNames: Record<string, string>;
  rpsTimeLimitSec: number;
  nowMs: number;
  rng?: RandomIntFn;
}): SeatBattle {
  const {
    battleId,
    round,
    targetSeatId,
    targetSeatLabel,
    participantIds,
    participantNames,
    rpsTimeLimitSec,
    nowMs,
    rng = secureRandomInt,
  } = params;

  if (participantIds.length < 2) {
    throw new Error('Battle requires at least 2 participants');
  }

  const seeded = secureShuffle(participantIds, rng);
  const matches: BattleMatch[] = [];

  // Build Round 1 pairs (and bye if odd)
  const r1Matches = buildBracketRoundMatches({
    battleId,
    bracketRound: 1,
    entrants: seeded,
    participantNames,
    nowMs,
    rpsTimeLimitSec,
    activateFirstPlayable: true,
  });
  matches.push(...r1Matches);

  const firstActive = matches.find((m) => m.status === MatchStatus.IN_PROGRESS) ?? null;

  return {
    battleId,
    round,
    targetSeatId,
    targetSeatLabel,
    participantIds: seeded,
    status: firstActive ? BattleStatus.IN_PROGRESS : BattleStatus.COMPLETED,
    winnerStudentId: null,
    currentMatchId: firstActive ? firstActive.matchId : null,
    matches,
    updatedAtMs: nowMs,
  };
}

function buildBracketRoundMatches(params: {
  battleId: string;
  bracketRound: number;
  entrants: string[];
  participantNames: Record<string, string>;
  nowMs: number;
  rpsTimeLimitSec: number;
  activateFirstPlayable: boolean;
}): BattleMatch[] {
  const {
    battleId,
    bracketRound,
    entrants,
    participantNames,
    nowMs,
    rpsTimeLimitSec,
    activateFirstPlayable,
  } = params;

  const roundMatches: BattleMatch[] = [];
  let activatedOne = false;
  let slotIndex = 0;

  for (let i = 0; i < entrants.length; i += 2) {
    const playerAId = entrants[i];
    const playerBId = i + 1 < entrants.length ? entrants[i + 1] : null;
    const matchId = `${battleId}_R${bracketRound}M${slotIndex + 1}`;

    if (playerBId === null) {
      // Odd player receives automatic BYE (Spec 5-4)
      roundMatches.push({
        matchId,
        bracketRound,
        slotIndex,
        playerAId,
        playerBId: null,
        playerAName: participantNames[playerAId] ?? playerAId,
        playerBName: null,
        subRound: 1,
        consecutiveDraws: 0,
        status: MatchStatus.COMPLETED,
        submittedPlayerIds: [],
        revealedHandA: null,
        revealedHandB: null,
        winnerId: playerAId,
        resolution: MatchResolution.BYE,
        deadlineMs: null,
      });
    } else {
      const shouldActivate = activateFirstPlayable && !activatedOne;
      if (shouldActivate) activatedOne = true;
      roundMatches.push({
        matchId,
        bracketRound,
        slotIndex,
        playerAId,
        playerBId,
        playerAName: participantNames[playerAId] ?? playerAId,
        playerBName: participantNames[playerBId] ?? playerBId,
        subRound: 1,
        consecutiveDraws: 0,
        status: shouldActivate ? MatchStatus.IN_PROGRESS : MatchStatus.PENDING,
        submittedPlayerIds: [],
        revealedHandA: null,
        revealedHandB: null,
        winnerId: null,
        resolution: null,
        deadlineMs: shouldActivate ? nowMs + rpsTimeLimitSec * 1000 : null,
      });
    }
    slotIndex += 1;
  }

  return roundMatches;
}

export interface MatchOutcome {
  outcome: 'REMATCH' | 'COMPLETED';
  updatedMatch: BattleMatch;
}

/**
 * Resolves a single 1v1 RPS match sub-round (Spec 5-5):
 * - Both timed out -> DOUBLE_FORFEIT (winnerId = null)
 * - One timed out -> FORFEIT_WIN for the player who submitted
 * - Different hands -> RPS_WIN
 * - Same hand -> REMATCH (up to 3 consecutive draws; on 3rd draw -> random tiebreak via Web Crypto)
 */
export function resolveMatchSubRound(params: {
  match: BattleMatch;
  handA: RpsHand | null;
  handB: RpsHand | null;
  timedOut: boolean;
  rpsTimeLimitSec: number;
  nowMs: number;
  rng?: RandomIntFn;
}): MatchOutcome {
  const { match, handA, handB, timedOut, rpsTimeLimitSec, nowMs, rng = secureRandomInt } = params;

  if (match.status === MatchStatus.COMPLETED) {
    throw new Error(`Match ${match.matchId} is already completed`);
  }
  if (!match.playerAId || !match.playerBId) {
    throw new Error(`Match ${match.matchId} does not have two players`);
  }

  // Case 1: Timeout with missing submission(s)
  if (!handA || !handB) {
    if (!timedOut) {
      throw new Error('Cannot resolve match before both players submit unless timed out');
    }

    if (!handA && !handB) {
      return {
        outcome: 'COMPLETED',
        updatedMatch: {
          ...match,
          status: MatchStatus.COMPLETED,
          revealedHandA: null,
          revealedHandB: null,
          winnerId: null,
          resolution: MatchResolution.DOUBLE_FORFEIT,
          deadlineMs: null,
        },
      };
    }

    const winnerId = handA ? match.playerAId : match.playerBId;
    return {
      outcome: 'COMPLETED',
      updatedMatch: {
        ...match,
        status: MatchStatus.COMPLETED,
        revealedHandA: handA,
        revealedHandB: handB,
        winnerId,
        resolution: MatchResolution.FORFEIT_WIN,
        deadlineMs: null,
      },
    };
  }

  // Case 2: Both players submitted hands
  const cmp = compareHands(handA, handB);
  if (cmp === 'A' || cmp === 'B') {
    const winnerId = cmp === 'A' ? match.playerAId : match.playerBId;
    return {
      outcome: 'COMPLETED',
      updatedMatch: {
        ...match,
        status: MatchStatus.COMPLETED,
        revealedHandA: handA,
        revealedHandB: handB,
        winnerId,
        resolution: MatchResolution.RPS_WIN,
        deadlineMs: null,
      },
    };
  }

  // Case 3: Draw
  const nextDraws = match.consecutiveDraws + 1;
  if (nextDraws >= SCHEMA_LIMITS.MAX_CONSECUTIVE_DRAWS) {
    // Spec 5-5: 3 consecutive draws -> random winner via Web Crypto API
    const winnerId = rng(2) === 0 ? match.playerAId : match.playerBId;
    return {
      outcome: 'COMPLETED',
      updatedMatch: {
        ...match,
        consecutiveDraws: nextDraws,
        status: MatchStatus.COMPLETED,
        revealedHandA: handA,
        revealedHandB: handB,
        winnerId,
        resolution: MatchResolution.DRAW_RANDOM_TIEBREAK,
        deadlineMs: null,
      },
    };
  }

  // Rematch in next sub-round
  return {
    outcome: 'REMATCH',
    updatedMatch: {
      ...match,
      subRound: match.subRound + 1,
      consecutiveDraws: nextDraws,
      status: MatchStatus.IN_PROGRESS,
      submittedPlayerIds: [],
      revealedHandA: handA,
      revealedHandB: handB,
      winnerId: null,
      resolution: null,
      deadlineMs: nowMs + rpsTimeLimitSec * 1000,
    },
  };
}

/**
 * Advances a SeatBattle after a match update.
 * Prevents double-finalization on already-COMPLETED battles.
 */
export function advanceBattleTournament(params: {
  battle: SeatBattle;
  updatedMatch: BattleMatch;
  participantNames: Record<string, string>;
  rpsTimeLimitSec: number;
  nowMs: number;
}): SeatBattle {
  const { battle, updatedMatch, participantNames, rpsTimeLimitSec, nowMs } = params;

  if (battle.status === BattleStatus.COMPLETED) {
    throw new Error(`Battle ${battle.battleId} is already completed`);
  }

  const nextMatches = battle.matches.map((m) =>
    m.matchId === updatedMatch.matchId ? updatedMatch : m,
  );

  // If the match is still IN_PROGRESS (draw rematch), keep it active
  if (updatedMatch.status !== MatchStatus.COMPLETED) {
    return {
      ...battle,
      matches: nextMatches,
      currentMatchId: updatedMatch.matchId,
      status: BattleStatus.IN_PROGRESS,
      updatedAtMs: nowMs,
    };
  }

  // Check if there is another pending match in the current bracket round
  const currentRound = updatedMatch.bracketRound;
  const nextPendingInRound = nextMatches.find(
    (m) => m.bracketRound === currentRound && m.status === MatchStatus.PENDING,
  );

  if (nextPendingInRound) {
    const activated = nextMatches.map((m) =>
      m.matchId === nextPendingInRound.matchId
        ? {
            ...m,
            status: MatchStatus.IN_PROGRESS,
            deadlineMs: nowMs + rpsTimeLimitSec * 1000,
          }
        : m,
    );
    return {
      ...battle,
      matches: activated,
      currentMatchId: nextPendingInRound.matchId,
      status: BattleStatus.IN_PROGRESS,
      updatedAtMs: nowMs,
    };
  }

  // Current bracket round is completely finished; gather non-null winners
  const currentRoundMatches = nextMatches
    .filter((m) => m.bracketRound === currentRound)
    .sort((a, b) => a.slotIndex - b.slotIndex);

  const winners = currentRoundMatches
    .map((m) => m.winnerId)
    .filter((id): id is string => id !== null);

  // Case A: All players double-forfeited -> No winner, seat returns to unassigned (Spec 5-5)
  if (winners.length === 0) {
    return {
      ...battle,
      matches: nextMatches,
      status: BattleStatus.COMPLETED,
      winnerStudentId: null,
      currentMatchId: null,
      updatedAtMs: nowMs,
    };
  }

  // Case B: Exactly 1 winner remains -> Tournament complete!
  if (winners.length === 1) {
    return {
      ...battle,
      matches: nextMatches,
      status: BattleStatus.COMPLETED,
      winnerStudentId: winners[0],
      currentMatchId: null,
      updatedAtMs: nowMs,
    };
  }

  // Case C: 2+ winners advance to next bracket round
  const nextRoundMatches = buildBracketRoundMatches({
    battleId: battle.battleId,
    bracketRound: currentRound + 1,
    entrants: winners,
    participantNames,
    nowMs,
    rpsTimeLimitSec,
    activateFirstPlayable: true,
  });

  const combined = [...nextMatches, ...nextRoundMatches];
  const nextActive = nextRoundMatches.find((m) => m.status === MatchStatus.IN_PROGRESS) ?? null;

  return {
    ...battle,
    matches: combined,
    status: nextActive ? BattleStatus.IN_PROGRESS : BattleStatus.COMPLETED,
    winnerStudentId: null,
    currentMatchId: nextActive ? nextActive.matchId : null,
    updatedAtMs: nowMs,
  };
}
