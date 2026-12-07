import { RandomIntFn, secureRandomInt, secureShuffle } from './random';
import {
  ALL_MINI_GAME_TYPES,
  BattleChoice,
  BattleMatch,
  BattleStatus,
  GroupMatchResultEntry,
  isGroupMiniGame,
  MatchResolution,
  MatchStatus,
  MEMORY_ICON_IDS,
  MemoryGridPuzzle,
  MiniGameMode,
  MiniGameType,
  RpsHand,
  SCHEMA_LIMITS,
  SeatBattle,
} from './types';

export type HandOutcome = 'A' | 'B' | 'DRAW';

/**
 * Resolves the concrete MiniGameType for a single contested seat based on the event's MiniGameMode.
 */
export function pickMiniGameForSeat(
  mode: MiniGameMode = MiniGameMode.RPS,
  rng: RandomIntFn = secureRandomInt,
): MiniGameType {
  if (mode === MiniGameMode.RANDOM) {
    return ALL_MINI_GAME_TYPES[rng(ALL_MINI_GAME_TYPES.length)];
  }
  return mode as unknown as MiniGameType;
}

/**
 * Pure RPS comparison (Spec 5).
 */
export function compareHands(handA: RpsHand, handB: RpsHand): HandOutcome {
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
 * Pure Number Card (1..5) comparison:
 * Higher card wins, EXCEPT 1 beats 5 (giant-killing rule)!
 * Same number is a DRAW.
 */
export function compareNumberCards(cardA: number, cardB: number): HandOutcome {
  if (cardA === cardB) return 'DRAW';
  if (cardA === 1 && cardB === 5) return 'A';
  if (cardA === 5 && cardB === 1) return 'B';
  return cardA > cardB ? 'A' : 'B';
}

/**
 * Returns true if the showdown was a giant-killing upset (1 beating 5).
 */
export function isGiantKilling(cardA: number | null | undefined, cardB: number | null | undefined): boolean {
  return (cardA === 1 && cardB === 5) || (cardA === 5 && cardB === 1);
}

/**
 * Generates a fair, shared 12-tile (3x4) location memory puzzle with 5 distinct questions.
 */
export function generateMemoryGridPuzzle(
  rng: RandomIntFn = secureRandomInt,
): MemoryGridPuzzle {
  const boardIcons = secureShuffle([...MEMORY_ICON_IDS], rng);
  const questionIconIds = secureShuffle([...MEMORY_ICON_IDS], rng).slice(
    0,
    SCHEMA_LIMITS.MEMORY_QUESTION_COUNT,
  );
  return {
    boardIcons,
    questionIconIds,
    memorizeSec: SCHEMA_LIMITS.MEMORY_MEMORIZE_SEC,
  };
}

/**
 * Effective per-match deadline in seconds.
 * Memory Grid requires 8s memorize + 5 questions, so we ensure a safe floor of 50s.
 */
export function getEffectiveTimeLimitSec(gameType: MiniGameType, configuredSec: number): number {
  if (gameType === MiniGameType.MEMORY_GRID) {
    return Math.max(configuredSec, SCHEMA_LIMITS.MEMORY_MIN_TIME_LIMIT_SEC);
  }
  if (gameType === MiniGameType.TIMER_STOP) {
    return Math.max(configuredSec, 20);
  }
  return configuredSec;
}

/**
 * Creates Round 1 bracket matches for 1v1 tournament games (RPS, NUMBER_CARD).
 * Handles odd participant counts via automatic BYE.
 */
function buildBracketRoundMatches(params: {
  battleId: string;
  bracketRound: number;
  orderedIds: string[];
  participantNames: Record<string, string>;
  rpsTimeLimitSec: number;
  nowMs: number;
}): { matches: BattleMatch[]; firstActiveMatchId: string | null } {
  const { battleId, bracketRound, orderedIds, participantNames, rpsTimeLimitSec, nowMs } = params;
  const matches: BattleMatch[] = [];
  let firstActiveMatchId: string | null = null;
  let matchIndex = 1;

  for (let i = 0; i < orderedIds.length; i += 2) {
    const pA = orderedIds[i];
    const pB = orderedIds[i + 1] ?? null;
    const matchId = `${battleId}_R${bracketRound}_M${matchIndex++}`;

    if (pB === null) {
      // Automatic BYE for odd count
      matches.push({
        matchId,
        bracketRound,
        playerAId: pA,
        playerAName: participantNames[pA] ?? pA,
        playerBId: null,
        playerBName: null,
        subRound: 1,
        consecutiveDraws: 0,
        status: MatchStatus.COMPLETED,
        winnerId: pA,
        resolution: MatchResolution.BYE,
        revealedHandA: null,
        revealedHandB: null,
        revealedCardA: null,
        revealedCardB: null,
        deadlineMs: null,
      });
    } else {
      const isFirst = firstActiveMatchId === null;
      if (isFirst) {
        firstActiveMatchId = matchId;
      }
      matches.push({
        matchId,
        bracketRound,
        playerAId: pA,
        playerAName: participantNames[pA] ?? pA,
        playerBId: pB,
        playerBName: participantNames[pB] ?? pB,
        subRound: 1,
        consecutiveDraws: 0,
        status: isFirst ? MatchStatus.IN_PROGRESS : MatchStatus.PENDING,
        winnerId: null,
        resolution: null,
        revealedHandA: null,
        revealedHandB: null,
        revealedCardA: null,
        revealedCardB: null,
        deadlineMs: isFirst ? nowMs + rpsTimeLimitSec * 1000 : null,
      });
    }
  }

  return { matches, firstActiveMatchId };
}

/**
 * Initializes a brand-new SeatBattle for 2+ contenders on a contested seat.
 * - Head-to-head games (RPS, NUMBER_CARD): Single-elimination bracket tournament.
 * - All-at-once games (TIMER_STOP, MEMORY_GRID): Single simultaneous group match for all contenders.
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
  gameType?: MiniGameType;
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
    gameType = MiniGameType.RPS,
    rng = secureRandomInt,
  } = params;

  if (participantIds.length < 2) {
    throw new Error('Battle requires at least 2 participants');
  }

  const shuffled = secureShuffle(participantIds, rng);
  const effectiveSec = getEffectiveTimeLimitSec(gameType, rpsTimeLimitSec);

  // All-at-once simultaneous group match (TIMER_STOP or MEMORY_GRID)
  if (isGroupMiniGame(gameType)) {
    const matchId = `${battleId}_G1`;
    const memoryPuzzle =
      gameType === MiniGameType.MEMORY_GRID ? generateMemoryGridPuzzle(rng) : null;

    const groupMatch: BattleMatch = {
      matchId,
      bracketRound: 1,
      playerAId: shuffled[0] ?? null,
      playerAName: participantNames[shuffled[0]] ?? shuffled[0] ?? null,
      playerBId: shuffled[1] ?? null,
      playerBName: participantNames[shuffled[1]] ?? shuffled[1] ?? null,
      subRound: 1,
      consecutiveDraws: 0,
      status: MatchStatus.IN_PROGRESS,
      winnerId: null,
      resolution: null,
      revealedHandA: null,
      revealedHandB: null,
      revealedCardA: null,
      revealedCardB: null,
      isGroupMatch: true,
      groupParticipantIds: shuffled,
      memoryPuzzle,
      revealedGroupResults: [],
      deadlineMs: nowMs + effectiveSec * 1000,
    };

    return {
      battleId,
      round,
      targetSeatId,
      targetSeatLabel,
      gameType,
      participantIds: shuffled,
      status: BattleStatus.IN_PROGRESS,
      winnerStudentId: null,
      currentMatchId: matchId,
      matches: [groupMatch],
      updatedAtMs: nowMs,
    };
  }

  // Head-to-head 1v1 bracket tournament (RPS or NUMBER_CARD)
  const { matches, firstActiveMatchId } = buildBracketRoundMatches({
    battleId,
    bracketRound: 1,
    orderedIds: shuffled,
    participantNames,
    rpsTimeLimitSec: effectiveSec,
    nowMs,
  });

  return {
    battleId,
    round,
    targetSeatId,
    targetSeatLabel,
    gameType,
    participantIds: shuffled,
    status: BattleStatus.IN_PROGRESS,
    winnerStudentId: null,
    currentMatchId: firstActiveMatchId,
    matches,
    updatedAtMs: nowMs,
  };
}

export interface ResolveSubRoundResult {
  outcome: 'WAITING' | 'REMATCH' | 'COMPLETED';
  updatedMatch: BattleMatch;
}

/**
 * Resolves a single RPS sub-round given submitted hands (null if unsubmitted) and timeout status.
 */
export function resolveMatchSubRound(params: {
  match: BattleMatch;
  handA: RpsHand | null;
  handB: RpsHand | null;
  timedOut: boolean;
  rpsTimeLimitSec: number;
  nowMs: number;
  rng?: RandomIntFn;
}): ResolveSubRoundResult {
  const {
    match,
    handA,
    handB,
    timedOut,
    rpsTimeLimitSec,
    nowMs,
    rng = secureRandomInt,
  } = params;

  if (match.status === MatchStatus.COMPLETED) {
    return { outcome: 'COMPLETED', updatedMatch: match };
  }

  if (!match.playerAId || !match.playerBId) {
    return { outcome: 'COMPLETED', updatedMatch: match };
  }

  // Timeout forfeit logic (Spec 5-6)
  if ((!handA || !handB) && !timedOut) {
    return { outcome: 'WAITING', updatedMatch: match };
  }

  if (handA && !handB && timedOut) {
    return {
      outcome: 'COMPLETED',
      updatedMatch: {
        ...match,
        status: MatchStatus.COMPLETED,
        winnerId: match.playerAId,
        resolution: MatchResolution.FORFEIT_WIN,
        revealedHandA: handA,
        revealedHandB: null,
        deadlineMs: null,
      },
    };
  }

  if (!handA && handB && timedOut) {
    return {
      outcome: 'COMPLETED',
      updatedMatch: {
        ...match,
        status: MatchStatus.COMPLETED,
        winnerId: match.playerBId,
        resolution: MatchResolution.FORFEIT_WIN,
        revealedHandA: null,
        revealedHandB: handB,
        deadlineMs: null,
      },
    };
  }

  if (!handA && !handB && timedOut) {
    return {
      outcome: 'COMPLETED',
      updatedMatch: {
        ...match,
        status: MatchStatus.COMPLETED,
        winnerId: null,
        resolution: MatchResolution.DOUBLE_FORFEIT,
        revealedHandA: null,
        revealedHandB: null,
        deadlineMs: null,
      },
    };
  }

  // Both hands present
  const cmp = compareHands(handA!, handB!);
  if (cmp === 'A' || cmp === 'B') {
    return {
      outcome: 'COMPLETED',
      updatedMatch: {
        ...match,
        status: MatchStatus.COMPLETED,
        winnerId: cmp === 'A' ? match.playerAId : match.playerBId,
        resolution: MatchResolution.RPS_WIN,
        revealedHandA: handA,
        revealedHandB: handB,
        deadlineMs: null,
      },
    };
  }

  // Draw handling (Spec 5-5: max 3 consecutive draws -> random tiebreak)
  const nextDraws = match.consecutiveDraws + 1;
  if (nextDraws >= SCHEMA_LIMITS.MAX_CONSECUTIVE_DRAWS) {
    const winnerId = rng(2) === 0 ? match.playerAId : match.playerBId;
    return {
      outcome: 'COMPLETED',
      updatedMatch: {
        ...match,
        consecutiveDraws: nextDraws,
        status: MatchStatus.COMPLETED,
        winnerId,
        resolution: MatchResolution.DRAW_RANDOM_TIEBREAK,
        revealedHandA: handA,
        revealedHandB: handB,
        deadlineMs: null,
      },
    };
  }

  return {
    outcome: 'REMATCH',
    updatedMatch: {
      ...match,
      subRound: match.subRound + 1,
      consecutiveDraws: nextDraws,
      revealedHandA: handA,
      revealedHandB: handB,
      deadlineMs: nowMs + rpsTimeLimitSec * 1000,
    },
  };
}

/**
 * Resolves a single Number Card (1..5, 1 beats 5) 1v1 sub-round.
 */
export function resolveNumberCardSubRound(params: {
  match: BattleMatch;
  cardA: number | null;
  cardB: number | null;
  timedOut: boolean;
  rpsTimeLimitSec: number;
  nowMs: number;
  rng?: RandomIntFn;
}): ResolveSubRoundResult {
  const {
    match,
    cardA,
    cardB,
    timedOut,
    rpsTimeLimitSec,
    nowMs,
    rng = secureRandomInt,
  } = params;

  if (match.status === MatchStatus.COMPLETED) {
    return { outcome: 'COMPLETED', updatedMatch: match };
  }
  if (!match.playerAId || !match.playerBId) {
    return { outcome: 'COMPLETED', updatedMatch: match };
  }

  if ((cardA === null || cardB === null) && !timedOut) {
    return { outcome: 'WAITING', updatedMatch: match };
  }

  if (cardA !== null && cardB === null && timedOut) {
    return {
      outcome: 'COMPLETED',
      updatedMatch: {
        ...match,
        status: MatchStatus.COMPLETED,
        winnerId: match.playerAId,
        resolution: MatchResolution.FORFEIT_WIN,
        revealedCardA: cardA,
        revealedCardB: null,
        deadlineMs: null,
      },
    };
  }

  if (cardA === null && cardB !== null && timedOut) {
    return {
      outcome: 'COMPLETED',
      updatedMatch: {
        ...match,
        status: MatchStatus.COMPLETED,
        winnerId: match.playerBId,
        resolution: MatchResolution.FORFEIT_WIN,
        revealedCardA: null,
        revealedCardB: cardB,
        deadlineMs: null,
      },
    };
  }

  if (cardA === null && cardB === null && timedOut) {
    return {
      outcome: 'COMPLETED',
      updatedMatch: {
        ...match,
        status: MatchStatus.COMPLETED,
        winnerId: null,
        resolution: MatchResolution.DOUBLE_FORFEIT,
        revealedCardA: null,
        revealedCardB: null,
        deadlineMs: null,
      },
    };
  }

  const cmp = compareNumberCards(cardA!, cardB!);
  if (cmp === 'A' || cmp === 'B') {
    return {
      outcome: 'COMPLETED',
      updatedMatch: {
        ...match,
        status: MatchStatus.COMPLETED,
        winnerId: cmp === 'A' ? match.playerAId : match.playerBId,
        resolution: MatchResolution.NUMBER_CARD_WIN,
        revealedCardA: cardA,
        revealedCardB: cardB,
        deadlineMs: null,
      },
    };
  }

  const nextDraws = match.consecutiveDraws + 1;
  if (nextDraws >= SCHEMA_LIMITS.MAX_CONSECUTIVE_DRAWS) {
    const winnerId = rng(2) === 0 ? match.playerAId : match.playerBId;
    return {
      outcome: 'COMPLETED',
      updatedMatch: {
        ...match,
        consecutiveDraws: nextDraws,
        status: MatchStatus.COMPLETED,
        winnerId,
        resolution: MatchResolution.DRAW_RANDOM_TIEBREAK,
        revealedCardA: cardA,
        revealedCardB: cardB,
        deadlineMs: null,
      },
    };
  }

  return {
    outcome: 'REMATCH',
    updatedMatch: {
      ...match,
      subRound: match.subRound + 1,
      consecutiveDraws: nextDraws,
      revealedCardA: cardA,
      revealedCardB: cardB,
      deadlineMs: nowMs + rpsTimeLimitSec * 1000,
    },
  };
}

/**
 * Resolves a 5-Second Exact Stop (TIMER_STOP) simultaneous group match.
 * Closest |elapsedMs - 5000| wins; exact ms ties broken via Web Crypto rng.
 */
export function resolveTimerStopGroupMatch(params: {
  match: BattleMatch;
  participantIds: string[];
  participantNames: Record<string, string>;
  choicesByStudentId: Map<string, BattleChoice>;
  timedOut: boolean;
  rng?: RandomIntFn;
}): ResolveSubRoundResult {
  const {
    match,
    participantIds,
    participantNames,
    choicesByStudentId,
    timedOut,
    rng = secureRandomInt,
  } = params;

  if (match.status === MatchStatus.COMPLETED) {
    return { outcome: 'COMPLETED', updatedMatch: match };
  }

  const allSubmitted = participantIds.every((id) => {
    const c = choicesByStudentId.get(id);
    return c !== undefined && typeof c.elapsedMs === 'number';
  });

  if (!allSubmitted && !timedOut) {
    return { outcome: 'WAITING', updatedMatch: match };
  }

  const submittedEntries: Array<{
    studentId: string;
    displayName: string;
    elapsedMs: number;
    diffMs: number;
  }> = [];
  const missingEntries: GroupMatchResultEntry[] = [];

  for (const pid of participantIds) {
    const choice = choicesByStudentId.get(pid);
    const displayName = participantNames[pid] ?? pid;
    if (choice && typeof choice.elapsedMs === 'number') {
      const elapsedMs = Math.round(choice.elapsedMs);
      submittedEntries.push({
        studentId: pid,
        displayName,
        elapsedMs,
        diffMs: Math.abs(elapsedMs - SCHEMA_LIMITS.TIMER_TARGET_MS),
      });
    } else {
      missingEntries.push({
        studentId: pid,
        displayName,
        rank: 0,
        elapsedMs: null,
        diffMs: null,
        memoryScore: null,
        submitted: false,
      });
    }
  }

  // Nobody submitted before timeout
  if (submittedEntries.length === 0) {
    return {
      outcome: 'COMPLETED',
      updatedMatch: {
        ...match,
        status: MatchStatus.COMPLETED,
        winnerId: null,
        resolution: MatchResolution.DOUBLE_FORFEIT,
        revealedGroupResults: missingEntries.map((m) => ({ ...m, rank: 1 })),
        deadlineMs: null,
      },
    };
  }

  // Sort by smallest diffMs; tie-break exact diffMs randomly so tied top players are fairly ordered
  const shuffledForTie = secureShuffle(submittedEntries, rng);
  shuffledForTie.sort((a, b) => a.diffMs - b.diffMs);

  const minDiff = shuffledForTie[0].diffMs;
  const tiedTopCount = shuffledForTie.filter((e) => e.diffMs === minDiff).length;
  const winnerId = shuffledForTie[0].studentId;

  const rankedSubmitted: GroupMatchResultEntry[] = shuffledForTie.map((entry, idx) => ({
    studentId: entry.studentId,
    displayName: entry.displayName,
    rank: idx + 1,
    elapsedMs: entry.elapsedMs,
    diffMs: entry.diffMs,
    memoryScore: null,
    submitted: true,
    wonByTiebreak: idx === 0 && tiedTopCount > 1,
  }));

  const rankedMissing: GroupMatchResultEntry[] = missingEntries.map((entry) => ({
    ...entry,
    rank: rankedSubmitted.length + 1,
  }));

  return {
    outcome: 'COMPLETED',
    updatedMatch: {
      ...match,
      status: MatchStatus.COMPLETED,
      winnerId,
      resolution:
        tiedTopCount > 1
          ? MatchResolution.DRAW_RANDOM_TIEBREAK
          : submittedEntries.length === 1 && participantIds.length > 1
            ? MatchResolution.FORFEIT_WIN
            : MatchResolution.TIMER_STOP_WIN,
      revealedGroupResults: [...rankedSubmitted, ...rankedMissing],
      deadlineMs: null,
    },
  };
}

/**
 * Resolves a Memory Grid (12-tile position recall, 5 questions) simultaneous group match.
 * Highest memoryScore (0..5) wins; ties on score broken by faster completion elapsedMs,
 * and exact (score + elapsedMs) ties broken via Web Crypto rng.
 */
export function resolveMemoryGridGroupMatch(params: {
  match: BattleMatch;
  participantIds: string[];
  participantNames: Record<string, string>;
  choicesByStudentId: Map<string, BattleChoice>;
  timedOut: boolean;
  rng?: RandomIntFn;
}): ResolveSubRoundResult {
  const {
    match,
    participantIds,
    participantNames,
    choicesByStudentId,
    timedOut,
    rng = secureRandomInt,
  } = params;

  if (match.status === MatchStatus.COMPLETED) {
    return { outcome: 'COMPLETED', updatedMatch: match };
  }

  const allSubmitted = participantIds.every((id) => {
    const c = choicesByStudentId.get(id);
    return c !== undefined && typeof c.memoryScore === 'number';
  });

  if (!allSubmitted && !timedOut) {
    return { outcome: 'WAITING', updatedMatch: match };
  }

  const submittedEntries: Array<{
    studentId: string;
    displayName: string;
    memoryScore: number;
    elapsedMs: number;
  }> = [];
  const missingEntries: GroupMatchResultEntry[] = [];

  for (const pid of participantIds) {
    const choice = choicesByStudentId.get(pid);
    const displayName = participantNames[pid] ?? pid;
    if (choice && typeof choice.memoryScore === 'number') {
      submittedEntries.push({
        studentId: pid,
        displayName,
        memoryScore: Math.max(0, Math.min(SCHEMA_LIMITS.MEMORY_QUESTION_COUNT, Math.round(choice.memoryScore))),
        elapsedMs: typeof choice.elapsedMs === 'number' ? Math.round(choice.elapsedMs) : SCHEMA_LIMITS.TIMER_MAX_MS,
      });
    } else {
      missingEntries.push({
        studentId: pid,
        displayName,
        rank: 0,
        elapsedMs: null,
        diffMs: null,
        memoryScore: null,
        submitted: false,
      });
    }
  }

  if (submittedEntries.length === 0) {
    return {
      outcome: 'COMPLETED',
      updatedMatch: {
        ...match,
        status: MatchStatus.COMPLETED,
        winnerId: null,
        resolution: MatchResolution.DOUBLE_FORFEIT,
        revealedGroupResults: missingEntries.map((m) => ({ ...m, rank: 1 })),
        deadlineMs: null,
      },
    };
  }

  // Shuffle first so exact (score + elapsedMs) ties are fairly broken by rng
  const ordered = secureShuffle(submittedEntries, rng);
  ordered.sort((a, b) => {
    if (b.memoryScore !== a.memoryScore) return b.memoryScore - a.memoryScore;
    return a.elapsedMs - b.elapsedMs;
  });

  const top = ordered[0];
  const exactTiedTopCount = ordered.filter(
    (e) => e.memoryScore === top.memoryScore && e.elapsedMs === top.elapsedMs,
  ).length;

  const rankedSubmitted: GroupMatchResultEntry[] = ordered.map((entry, idx) => ({
    studentId: entry.studentId,
    displayName: entry.displayName,
    rank: idx + 1,
    elapsedMs: entry.elapsedMs,
    diffMs: null,
    memoryScore: entry.memoryScore,
    submitted: true,
    wonByTiebreak: idx === 0 && exactTiedTopCount > 1,
  }));

  const rankedMissing: GroupMatchResultEntry[] = missingEntries.map((entry) => ({
    ...entry,
    rank: rankedSubmitted.length + 1,
  }));

  return {
    outcome: 'COMPLETED',
    updatedMatch: {
      ...match,
      status: MatchStatus.COMPLETED,
      winnerId: top.studentId,
      resolution:
        exactTiedTopCount > 1
          ? MatchResolution.DRAW_RANDOM_TIEBREAK
          : submittedEntries.length === 1 && participantIds.length > 1
            ? MatchResolution.FORFEIT_WIN
            : MatchResolution.MEMORY_GRID_WIN,
      revealedGroupResults: [...rankedSubmitted, ...rankedMissing],
      deadlineMs: null,
    },
  };
}

/**
 * Unified dispatcher to resolve the active match of any MiniGameType.
 */
export function resolveActiveBattleMatch(params: {
  battle: SeatBattle;
  match: BattleMatch;
  choices: BattleChoice[];
  participantNames: Record<string, string>;
  timedOut: boolean;
  rpsTimeLimitSec: number;
  nowMs: number;
  rng?: RandomIntFn;
}): ResolveSubRoundResult {
  const {
    battle,
    match,
    choices,
    participantNames,
    timedOut,
    rpsTimeLimitSec,
    nowMs,
    rng = secureRandomInt,
  } = params;

  const choicesByStudentId = new Map<string, BattleChoice>();
  for (const c of choices) {
    if (
      c.battleId === battle.battleId &&
      c.matchId === match.matchId &&
      c.subRound === match.subRound
    ) {
      choicesByStudentId.set(c.studentId, c);
    }
  }

  const gameType = battle.gameType ?? MiniGameType.RPS;
  const effectiveSec = getEffectiveTimeLimitSec(gameType, rpsTimeLimitSec);

  if (gameType === MiniGameType.TIMER_STOP) {
    return resolveTimerStopGroupMatch({
      match,
      participantIds: match.groupParticipantIds ?? battle.participantIds,
      participantNames,
      choicesByStudentId,
      timedOut,
      rng,
    });
  }

  if (gameType === MiniGameType.MEMORY_GRID) {
    return resolveMemoryGridGroupMatch({
      match,
      participantIds: match.groupParticipantIds ?? battle.participantIds,
      participantNames,
      choicesByStudentId,
      timedOut,
      rng,
    });
  }

  if (gameType === MiniGameType.NUMBER_CARD) {
    const cardA = match.playerAId ? (choicesByStudentId.get(match.playerAId)?.cardNumber ?? null) : null;
    const cardB = match.playerBId ? (choicesByStudentId.get(match.playerBId)?.cardNumber ?? null) : null;
    return resolveNumberCardSubRound({
      match,
      cardA,
      cardB,
      timedOut,
      rpsTimeLimitSec: effectiveSec,
      nowMs,
      rng,
    });
  }

  // Default: RPS
  const handA = match.playerAId ? (choicesByStudentId.get(match.playerAId)?.hand ?? null) : null;
  const handB = match.playerBId ? (choicesByStudentId.get(match.playerBId)?.hand ?? null) : null;
  return resolveMatchSubRound({
    match,
    handA,
    handB,
    timedOut,
    rpsTimeLimitSec: effectiveSec,
    nowMs,
    rng,
  });
}

/**
 * Advances the SeatBattle after an active match updates (completed or rematch).
 * Handles both 1v1 bracket tournaments and single-match group showdowns.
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
    throw new Error('Cannot advance an already completed battle');
  }

  const matches = battle.matches.map((m) =>
    m.matchId === updatedMatch.matchId ? updatedMatch : m,
  );

  // If current match is still in progress (e.g. draw rematch), just persist updated match
  if (updatedMatch.status !== MatchStatus.COMPLETED) {
    return {
      ...battle,
      matches,
      updatedAtMs: nowMs,
    };
  }

  // All-at-once group match completes the entire battle in 1 round!
  if (updatedMatch.isGroupMatch || isGroupMiniGame(battle.gameType ?? MiniGameType.RPS)) {
    return {
      ...battle,
      status: BattleStatus.COMPLETED,
      winnerStudentId: updatedMatch.winnerId,
      currentMatchId: null,
      matches,
      updatedAtMs: nowMs,
    };
  }

  const effectiveSec = getEffectiveTimeLimitSec(battle.gameType ?? MiniGameType.RPS, rpsTimeLimitSec);

  // Check if there is another PENDING match in the same bracketRound
  const currentRound = updatedMatch.bracketRound;
  const nextPendingIdx = matches.findIndex(
    (m) => m.bracketRound === currentRound && m.status === MatchStatus.PENDING,
  );

  if (nextPendingIdx !== -1) {
    const nextMatch: BattleMatch = {
      ...matches[nextPendingIdx],
      status: MatchStatus.IN_PROGRESS,
      deadlineMs: nowMs + effectiveSec * 1000,
    };
    matches[nextPendingIdx] = nextMatch;
    return {
      ...battle,
      currentMatchId: nextMatch.matchId,
      matches,
      updatedAtMs: nowMs,
    };
  }

  // All matches in currentRound are COMPLETED — collect surviving winners
  const roundMatches = matches.filter((m) => m.bracketRound === currentRound);
  const winners = roundMatches
    .map((m) => m.winnerId)
    .filter((id): id is string => id !== null);

  if (winners.length === 0) {
    return {
      ...battle,
      status: BattleStatus.COMPLETED,
      winnerStudentId: null,
      currentMatchId: null,
      matches,
      updatedAtMs: nowMs,
    };
  }

  if (winners.length === 1) {
    return {
      ...battle,
      status: BattleStatus.COMPLETED,
      winnerStudentId: winners[0],
      currentMatchId: null,
      matches,
      updatedAtMs: nowMs,
    };
  }

  // Generate next bracket round with surviving winners
  const nextRound = currentRound + 1;
  const built = buildBracketRoundMatches({
    battleId: battle.battleId,
    bracketRound: nextRound,
    orderedIds: winners,
    participantNames,
    rpsTimeLimitSec: effectiveSec,
    nowMs,
  });

  return {
    ...battle,
    currentMatchId: built.firstActiveMatchId,
    matches: [...matches, ...built.matches],
    updatedAtMs: nowMs,
  };
}

/**
 * Checks whether all required participants have submitted choices for the active match.
 */
export function areAllActiveMatchChoicesSubmitted(
  battle: SeatBattle,
  match: BattleMatch,
  choices: BattleChoice[],
): boolean {
  const matchChoices = choices.filter(
    (c) =>
      c.battleId === battle.battleId &&
      c.matchId === match.matchId &&
      c.subRound === match.subRound,
  );
  const submittedIds = new Set(matchChoices.map((c) => c.studentId));

  if (match.isGroupMatch || isGroupMiniGame(battle.gameType ?? MiniGameType.RPS)) {
    const expectedIds = match.groupParticipantIds ?? battle.participantIds;
    return expectedIds.length > 0 && expectedIds.every((id) => submittedIds.has(id));
  }

  return Boolean(
    match.playerAId &&
      match.playerBId &&
      submittedIds.has(match.playerAId) &&
      submittedIds.has(match.playerBId),
  );
}
