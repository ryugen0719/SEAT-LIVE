import { RandomIntFn, secureRandomInt, secureShuffle } from './random';
import {
  ACTIVE_MINI_GAME_TYPES,
  BattleChoice,
  BattleMatch,
  BattleStatus,
  getMatchTimerTargetMs,
  getUniqueCardMax,
  GroupMatchResultEntry,
  isGroupMiniGame,
  MatchResolution,
  MatchStatus,
  MEMORY_ICON_IDS,
  MemoryGridPuzzle,
  MemoryIconId,
  MiniGameMode,
  MiniGameType,
  OddOneOutPuzzle,
  OddOneOutQuestion,
  OddOneOutStageVariant,
  RoundNumber,
  RpsHand,
  SCHEMA_LIMITS,
  SeatBattle,
} from './types';

export type HandOutcome = 'A' | 'B' | 'DRAW';

/**
 * Resolves the concrete MiniGameType for a single contested seat based on the configured MiniGameMode.
 */
export function pickMiniGameForSeat(
  mode: MiniGameMode = MiniGameMode.UNIQUE_CARD,
  rng: RandomIntFn = secureRandomInt,
): MiniGameType {
  if (mode === MiniGameMode.RANDOM) {
    return ACTIVE_MINI_GAME_TYPES[rng(ACTIVE_MINI_GAME_TYPES.length)];
  }
  return mode as unknown as MiniGameType;
}

/**
 * Pure RPS comparison (legacy compatibility).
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
 * Pure Number Card (1..maxCard) comparison:
 * Higher card wins, EXCEPT 1 beats maxCard (giant-killing rule)!
 */
export function compareNumberCards(cardA: number, cardB: number, maxCard = 5): HandOutcome {
  if (cardA === cardB) return 'DRAW';
  if (cardA === 1 && cardB === maxCard) return 'A';
  if (cardA === maxCard && cardB === 1) return 'B';
  return cardA > cardB ? 'A' : 'B';
}

/**
 * Returns true if the showdown was a giant-killing upset (1 beating maxCard).
 */
export function isGiantKilling(
  cardA: number | null | undefined,
  cardB: number | null | undefined,
  maxCard = 5,
): boolean {
  return (cardA === 1 && cardB === maxCard) || (cardA === maxCard && cardB === 1);
}

/**
 * Escalating silhouette-curated icon pairs for Odd One Out (違うものをさがせ！):
 * Q1 (3x3 warm-up): unmistakable silhouette contrast for an instant confidence boost.
 * Q2 (4x4 main): crisp playful contrast in a 16-tile grid.
 * Q3 (4x4 finale): closer silhouette shapes for a thrilling photo finish!
 */
const ODD_ONE_OUT_TIER_1: ReadonlyArray<[MemoryIconId, MemoryIconId]> = [
  ['SUN', 'STAR'],
  ['HEART', 'CLOVER'],
  ['BOOK', 'CROWN'],
  ['APPLE', 'FLAME'],
  ['UMBRELLA', 'ROCKET'],
  ['MUSIC', 'SUN'],
];

const ODD_ONE_OUT_TIER_2: ReadonlyArray<[MemoryIconId, MemoryIconId]> = [
  ['MUSIC', 'BELL'],
  ['STAR', 'CROWN'],
  ['CLOVER', 'SUN'],
  ['APPLE', 'HEART'],
  ['BOOK', 'BELL'],
  ['UMBRELLA', 'STAR'],
];

const ODD_ONE_OUT_TIER_3: ReadonlyArray<[MemoryIconId, MemoryIconId]> = [
  ['FLAME', 'ROCKET'],
  ['BELL', 'HEART'],
  ['UMBRELLA', 'CLOVER'],
  ['SUN', 'CROWN'],
  ['APPLE', 'CLOVER'],
  ['MUSIC', 'ROCKET'],
];

/**
 * Generates a shared randomized integer-second target duration (5..10s => 5000..10000ms)
 * for a TIMER_STOP battle so every contender on the same seat aims for the exact same target.
 */
export function generateTimerTargetMs(rng: RandomIntFn = secureRandomInt): number {
  const minSec = SCHEMA_LIMITS.TIMER_TARGET_MIN_SEC;
  const maxSec = SCHEMA_LIMITS.TIMER_TARGET_MAX_SEC;
  const span = maxSec - minSec + 1;
  return (minSec + rng(span)) * 1000;
}

/**
 * Generates 5 fair, shared escalating Odd One Out puzzles
 * (Q1: 3x3 color -> Q2: 4x4 color -> Q3: 4x4 silhouette -> Q4: 5x5 silhouette -> Q5: 5x5 rotated finale)
 * for all contenders on a contested seat.
 */
export function generateOddOneOutPuzzle(
  rng: RandomIntFn = secureRandomInt,
): OddOneOutPuzzle {
  const tiers: Array<{
    pairs: ReadonlyArray<[MemoryIconId, MemoryIconId]>;
    gridCols: number;
    variant: OddOneOutStageVariant;
    oddRotationDeg?: number;
  }> = [
    { pairs: ODD_ONE_OUT_TIER_1, gridCols: 3, variant: 'COLOR_CONTRAST' },
    { pairs: ODD_ONE_OUT_TIER_1, gridCols: 4, variant: 'COLOR_CONTRAST' },
    { pairs: ODD_ONE_OUT_TIER_2, gridCols: 4, variant: 'SAME_TONE_SHAPE' },
    { pairs: ODD_ONE_OUT_TIER_2, gridCols: 5, variant: 'SAME_TONE_SHAPE' },
    { pairs: ODD_ONE_OUT_TIER_3, gridCols: 5, variant: 'ROTATED_FINALE', oddRotationDeg: 180 },
  ];

  const usedKeys = new Set<string>();
  const questions: OddOneOutQuestion[] = tiers.map(({ pairs, gridCols, variant, oddRotationDeg }) => {
    const candidates = secureShuffle([...pairs], rng);
    const chosen =
      candidates.find(([a, b]) => !usedKeys.has(`${a}_${b}`) && !usedKeys.has(`${b}_${a}`)) ??
      candidates[0];
    usedKeys.add(`${chosen[0]}_${chosen[1]}`);
    const flip = rng(2) === 1;
    const cellCount = gridCols * gridCols;
    return {
      baseIcon: flip ? chosen[1] : chosen[0],
      oddIcon: flip ? chosen[0] : chosen[1],
      oddIndex: rng(cellCount),
      gridCols,
      variant,
      ...(oddRotationDeg ? { oddRotationDeg } : {}),
    };
  });

  return { questions };
}

/**
 * Generates a shared 12-tile location memory puzzle (legacy compatibility).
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
 * Effective overall match time limit in seconds for each mini-game.
 * Gives every active mini-game a clean ceiling (10s ready auto-start + play + buffer)
 * so no idle device can stall the classroom round.
 */
export function getEffectiveTimeLimitSec(gameType: MiniGameType, configuredSec: number): number {
  if (gameType === MiniGameType.UNIQUE_CARD) {
    return SCHEMA_LIMITS.UNIQUE_CARD_TIME_LIMIT_SEC;
  }
  if (gameType === MiniGameType.QUICK_DRAW) {
    return SCHEMA_LIMITS.QUICK_DRAW_TIME_LIMIT_SEC;
  }
  if (gameType === MiniGameType.CHICKEN_STOP) {
    return SCHEMA_LIMITS.CHICKEN_STOP_TIME_LIMIT_SEC;
  }
  if (gameType === MiniGameType.TIMER_STOP) {
    return SCHEMA_LIMITS.TIMER_STOP_TIME_LIMIT_SEC;
  }
  if (gameType === MiniGameType.ODD_ONE_OUT) {
    return SCHEMA_LIMITS.ODD_ONE_OUT_TIME_LIMIT_SEC;
  }
  if (gameType === MiniGameType.MEMORY_GRID) {
    return Math.max(configuredSec, SCHEMA_LIMITS.MEMORY_MIN_TIME_LIMIT_SEC);
  }
  return Math.max(configuredSec, 20);
}

/**
 * Legacy 1v1 bracket round builder (kept for historical RPS/NUMBER_CARD compatibility).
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
 * All 5 active Wii Party-inspired games run as a single simultaneous group showdown!
 */
export function createTournamentBattle(params: {
  battleId: string;
  round: RoundNumber;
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
    gameType = MiniGameType.UNIQUE_CARD,
    rng = secureRandomInt,
  } = params;

  if (participantIds.length < 2) {
    throw new Error('Battle requires at least 2 participants');
  }

  const shuffled = secureShuffle(participantIds, rng);
  const effectiveSec = getEffectiveTimeLimitSec(gameType, rpsTimeLimitSec);

  if (isGroupMiniGame(gameType)) {
    const matchId = `${battleId}_G1`;
    const memoryPuzzle =
      gameType === MiniGameType.MEMORY_GRID ? generateMemoryGridPuzzle(rng) : null;
    const oddOneOutPuzzle =
      gameType === MiniGameType.ODD_ONE_OUT ? generateOddOneOutPuzzle(rng) : null;
    const timerTargetMs =
      gameType === MiniGameType.TIMER_STOP ? generateTimerTargetMs(rng) : null;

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
      oddOneOutPuzzle,
      timerTargetMs,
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

  // Legacy 1v1 bracket tournament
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
 * 1. CHICKEN_STOP (ギリギリチキン止め)
 * - Gauge stops at chickenTenths (0..1300 => 0.0%..130.0%).
 * - Target cliff is 1000 (100.0%). Any value > 1000 is BURST!
 * - Safe stops (<= 1000) ALWAYS beat burst stops (> 1000); highest safe value wins.
 * - If ALL submitted players burst, smallest overshoot (> 1000) wins so it resolves in 1 shot.
 */
export function resolveChickenStopGroupMatch(params: {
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
    return c !== undefined && typeof c.chickenTenths === 'number';
  });

  if (!allSubmitted && !timedOut) {
    return { outcome: 'WAITING', updatedMatch: match };
  }

  const submittedEntries: Array<{
    studentId: string;
    displayName: string;
    chickenTenths: number;
    isBurst: boolean;
  }> = [];
  const missingEntries: GroupMatchResultEntry[] = [];

  for (const pid of participantIds) {
    const choice = choicesByStudentId.get(pid);
    const displayName = participantNames[pid] ?? pid;
    if (choice && typeof choice.chickenTenths === 'number') {
      const clamped = Math.max(
        0,
        Math.min(SCHEMA_LIMITS.CHICKEN_MAX_TENTHS, Math.round(choice.chickenTenths)),
      );
      submittedEntries.push({
        studentId: pid,
        displayName,
        chickenTenths: clamped,
        isBurst: clamped > SCHEMA_LIMITS.CHICKEN_TARGET_TENTHS,
      });
    } else {
      missingEntries.push({
        studentId: pid,
        displayName,
        rank: 0,
        elapsedMs: null,
        diffMs: null,
        memoryScore: null,
        chickenTenths: null,
        isBurst: false,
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

  const ordered = secureShuffle(submittedEntries, rng);
  ordered.sort((a, b) => {
    if (a.isBurst !== b.isBurst) return a.isBurst ? 1 : -1;
    if (!a.isBurst) {
      // Safe: higher (closer to 1000) is better
      return b.chickenTenths - a.chickenTenths;
    }
    // Both burst: smaller overshoot (closer to 1000) is better
    return a.chickenTenths - b.chickenTenths;
  });

  const top = ordered[0];
  const tiedTopCount = ordered.filter(
    (e) => e.isBurst === top.isBurst && e.chickenTenths === top.chickenTenths,
  ).length;

  const rankedSubmitted: GroupMatchResultEntry[] = ordered.map((entry, idx) => ({
    studentId: entry.studentId,
    displayName: entry.displayName,
    rank: idx + 1,
    elapsedMs: null,
    diffMs: null,
    memoryScore: null,
    chickenTenths: entry.chickenTenths,
    isBurst: entry.isBurst,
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
      winnerId: top.studentId,
      resolution:
        tiedTopCount > 1
          ? MatchResolution.DRAW_RANDOM_TIEBREAK
          : submittedEntries.length === 1 && participantIds.length > 1
            ? MatchResolution.FORFEIT_WIN
            : MatchResolution.CHICKEN_STOP_WIN,
      revealedGroupResults: [...rankedSubmitted, ...rankedMissing],
      deadlineMs: null,
    },
  };
}

/**
 * 2. UNIQUE_CARD (かぶるな！お宝カード心理戦)
 * - Cards 1..6 chosen simultaneously by all contenders.
 * - 3+ contenders: Highest UNIQUE (uncontested) card wins! If everyone collides -> quick rematch (up to maxConsecutiveDraws, then fair RNG tiebreak).
 * - 2 contenders: Higher card wins, EXCEPT 1 beats 6 (giant-killing)! Same card -> quick rematch (up to maxConsecutiveDraws, then fair RNG tiebreak).
 */
export function resolveUniqueCardGroupMatch(params: {
  match: BattleMatch;
  participantIds: string[];
  participantNames: Record<string, string>;
  choicesByStudentId: Map<string, BattleChoice>;
  timedOut: boolean;
  rpsTimeLimitSec: number;
  maxConsecutiveDraws: number;
  nowMs: number;
  rng?: RandomIntFn;
}): ResolveSubRoundResult {
  const {
    match,
    participantIds,
    participantNames,
    choicesByStudentId,
    timedOut,
    rpsTimeLimitSec,
    maxConsecutiveDraws,
    nowMs,
    rng = secureRandomInt,
  } = params;

  if (match.status === MatchStatus.COMPLETED) {
    return { outcome: 'COMPLETED', updatedMatch: match };
  }

  const allSubmitted = participantIds.every((id) => {
    const c = choicesByStudentId.get(id);
    return c !== undefined && typeof c.cardNumber === 'number';
  });

  if (!allSubmitted && !timedOut) {
    return { outcome: 'WAITING', updatedMatch: match };
  }

  const submittedEntries: Array<{
    studentId: string;
    displayName: string;
    cardNumber: number;
  }> = [];
  const missingEntries: GroupMatchResultEntry[] = [];

  const cardMax = getUniqueCardMax(participantIds.length);

  for (const pid of participantIds) {
    const choice = choicesByStudentId.get(pid);
    const displayName = participantNames[pid] ?? pid;
    if (choice && typeof choice.cardNumber === 'number') {
      const clamped = Math.max(
        SCHEMA_LIMITS.UNIQUE_CARD_MIN,
        Math.min(cardMax, Math.round(choice.cardNumber)),
      );
      submittedEntries.push({
        studentId: pid,
        displayName,
        cardNumber: clamped,
      });
    } else {
      missingEntries.push({
        studentId: pid,
        displayName,
        rank: 0,
        elapsedMs: null,
        diffMs: null,
        memoryScore: null,
        cardNumber: null,
        isUniqueCard: false,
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

  // Only 1 student submitted before teacher explicitly closed
  if (submittedEntries.length === 1) {
    const solo = submittedEntries[0];
    const ranked: GroupMatchResultEntry[] = [
      {
        studentId: solo.studentId,
        displayName: solo.displayName,
        rank: 1,
        elapsedMs: null,
        diffMs: null,
        memoryScore: null,
        cardNumber: solo.cardNumber,
        isUniqueCard: true,
        submitted: true,
      },
      ...missingEntries.map((m) => ({ ...m, rank: 2 })),
    ];
    return {
      outcome: 'COMPLETED',
      updatedMatch: {
        ...match,
        status: MatchStatus.COMPLETED,
        winnerId: solo.studentId,
        resolution: MatchResolution.FORFEIT_WIN,
        revealedGroupResults: ranked,
        deadlineMs: null,
      },
    };
  }

  // 2-player head-to-head rule: Higher wins, EXCEPT 1 beats 6!
  if (participantIds.length === 2 && submittedEntries.length === 2) {
    const [a, b] = submittedEntries;
    const cmp = compareNumberCards(a.cardNumber, b.cardNumber, SCHEMA_LIMITS.UNIQUE_CARD_MAX);
    const upset = isGiantKilling(a.cardNumber, b.cardNumber, SCHEMA_LIMITS.UNIQUE_CARD_MAX);

    if (cmp === 'A' || cmp === 'B') {
      const winner = cmp === 'A' ? a : b;
      const loser = cmp === 'A' ? b : a;
      return {
        outcome: 'COMPLETED',
        updatedMatch: {
          ...match,
          status: MatchStatus.COMPLETED,
          winnerId: winner.studentId,
          resolution: MatchResolution.UNIQUE_CARD_WIN,
          revealedCardA: a.cardNumber,
          revealedCardB: b.cardNumber,
          revealedGroupResults: [
            {
              studentId: winner.studentId,
              displayName: winner.displayName,
              rank: 1,
              elapsedMs: null,
              diffMs: null,
              memoryScore: null,
              cardNumber: winner.cardNumber,
              isUniqueCard: true,
              isGiantKilling: upset,
              submitted: true,
            },
            {
              studentId: loser.studentId,
              displayName: loser.displayName,
              rank: 2,
              elapsedMs: null,
              diffMs: null,
              memoryScore: null,
              cardNumber: loser.cardNumber,
              isUniqueCard: true,
              isGiantKilling: false,
              submitted: true,
            },
          ],
          deadlineMs: null,
        },
      };
    }

    // Both picked same number!
    const nextDraws = match.consecutiveDraws + 1;
    const collidedResults: GroupMatchResultEntry[] = submittedEntries.map((entry) => ({
      studentId: entry.studentId,
      displayName: entry.displayName,
      rank: 1,
      elapsedMs: null,
      diffMs: null,
      memoryScore: null,
      cardNumber: entry.cardNumber,
      isUniqueCard: false,
      submitted: true,
    }));

    if (nextDraws >= maxConsecutiveDraws || timedOut) {
      const shuffled = secureShuffle(submittedEntries, rng);
      const ranked: GroupMatchResultEntry[] = shuffled.map((entry, idx) => ({
        studentId: entry.studentId,
        displayName: entry.displayName,
        rank: idx + 1,
        elapsedMs: null,
        diffMs: null,
        memoryScore: null,
        cardNumber: entry.cardNumber,
        isUniqueCard: false,
        submitted: true,
        wonByTiebreak: idx === 0,
      }));
      return {
        outcome: 'COMPLETED',
        updatedMatch: {
          ...match,
          consecutiveDraws: nextDraws,
          status: MatchStatus.COMPLETED,
          winnerId: shuffled[0].studentId,
          resolution: MatchResolution.DRAW_RANDOM_TIEBREAK,
          revealedCardA: a.cardNumber,
          revealedCardB: b.cardNumber,
          revealedGroupResults: ranked,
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
        revealedCardA: a.cardNumber,
        revealedCardB: b.cardNumber,
        revealedGroupResults: collidedResults,
        deadlineMs: nowMs + rpsTimeLimitSec * 1000,
      },
    };
  }

  // 3+ contenders rule: Highest UNIQUE (uncontested) card wins!
  const counts = new Map<number, number>();
  for (const entry of submittedEntries) {
    counts.set(entry.cardNumber, (counts.get(entry.cardNumber) ?? 0) + 1);
  }

  const annotated = submittedEntries.map((entry) => ({
    ...entry,
    isUniqueCard: counts.get(entry.cardNumber) === 1,
  }));

  const uniqueEntries = annotated
    .filter((e) => e.isUniqueCard)
    .sort((a, b) => b.cardNumber - a.cardNumber);

  if (uniqueEntries.length > 0) {
    const collidedEntries = annotated
      .filter((e) => !e.isUniqueCard)
      .sort((a, b) => b.cardNumber - a.cardNumber);

    const ordered = [...uniqueEntries, ...collidedEntries];
    const rankedSubmitted: GroupMatchResultEntry[] = ordered.map((entry, idx) => ({
      studentId: entry.studentId,
      displayName: entry.displayName,
      rank: idx + 1,
      elapsedMs: null,
      diffMs: null,
      memoryScore: null,
      cardNumber: entry.cardNumber,
      isUniqueCard: entry.isUniqueCard,
      submitted: true,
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
        winnerId: uniqueEntries[0].studentId,
        resolution: MatchResolution.UNIQUE_CARD_WIN,
        revealedGroupResults: [...rankedSubmitted, ...rankedMissing],
        deadlineMs: null,
      },
    };
  }

  // Zero unique cards — everyone collided!
  const nextDraws = match.consecutiveDraws + 1;
  const collidedSummary: GroupMatchResultEntry[] = [...annotated]
    .sort((a, b) => b.cardNumber - a.cardNumber)
    .map((entry) => ({
      studentId: entry.studentId,
      displayName: entry.displayName,
      rank: 1,
      elapsedMs: null,
      diffMs: null,
      memoryScore: null,
      cardNumber: entry.cardNumber,
      isUniqueCard: false,
      submitted: true,
    }));

  if (nextDraws >= maxConsecutiveDraws || timedOut) {
    const shuffled = secureShuffle(annotated, rng);
    const rankedSubmitted: GroupMatchResultEntry[] = shuffled.map((entry, idx) => ({
      studentId: entry.studentId,
      displayName: entry.displayName,
      rank: idx + 1,
      elapsedMs: null,
      diffMs: null,
      memoryScore: null,
      cardNumber: entry.cardNumber,
      isUniqueCard: false,
      submitted: true,
      wonByTiebreak: idx === 0,
    }));
    const rankedMissing: GroupMatchResultEntry[] = missingEntries.map((entry) => ({
      ...entry,
      rank: rankedSubmitted.length + 1,
    }));
    return {
      outcome: 'COMPLETED',
      updatedMatch: {
        ...match,
        consecutiveDraws: nextDraws,
        status: MatchStatus.COMPLETED,
        winnerId: shuffled[0].studentId,
        resolution: MatchResolution.DRAW_RANDOM_TIEBREAK,
        revealedGroupResults: [...rankedSubmitted, ...rankedMissing],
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
      revealedGroupResults: collidedSummary,
      deadlineMs: nowMs + rpsTimeLimitSec * 1000,
    },
  };
}

/**
 * 3. TIMER_STOP (5〜10秒ランダム ピッタリ時間止め)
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

  const targetMs = getMatchTimerTargetMs(match);

  for (const pid of participantIds) {
    const choice = choicesByStudentId.get(pid);
    const displayName = participantNames[pid] ?? pid;
    if (choice && typeof choice.elapsedMs === 'number') {
      const elapsedMs = Math.round(choice.elapsedMs);
      submittedEntries.push({
        studentId: pid,
        displayName,
        elapsedMs,
        diffMs: Math.abs(elapsedMs - targetMs),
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
 * 4. QUICK_DRAW (反射神経勝負！)
 * Smallest valid reaction elapsedMs wins.
 * False starts submit QUICK_DRAW_FALSE_START_MS (60000) and are marked isBurst: true (即失敗),
 * always ranking strictly below valid reaction hits! If everyone false-starts, fair RNG tiebreak decides.
 */
export function resolveQuickDrawGroupMatch(params: {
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
    isFalseStart: boolean;
  }> = [];
  const missingEntries: GroupMatchResultEntry[] = [];

  for (const pid of participantIds) {
    const choice = choicesByStudentId.get(pid);
    const displayName = participantNames[pid] ?? pid;
    if (choice && typeof choice.elapsedMs === 'number') {
      const clamped = Math.max(
        SCHEMA_LIMITS.TIMER_MIN_MS,
        Math.min(SCHEMA_LIMITS.TIMER_MAX_MS, Math.round(choice.elapsedMs)),
      );
      const isFalseStart = clamped >= SCHEMA_LIMITS.QUICK_DRAW_FALSE_START_MS;
      submittedEntries.push({
        studentId: pid,
        displayName,
        elapsedMs: clamped,
        isFalseStart,
      });
    } else {
      missingEntries.push({
        studentId: pid,
        displayName,
        rank: 0,
        elapsedMs: null,
        diffMs: null,
        memoryScore: null,
        isBurst: false,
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

  const ordered = secureShuffle(submittedEntries, rng);
  ordered.sort((a, b) => {
    if (a.isFalseStart !== b.isFalseStart) return a.isFalseStart ? 1 : -1;
    return a.elapsedMs - b.elapsedMs;
  });

  const top = ordered[0];
  const tiedTopCount = ordered.filter(
    (e) => e.isFalseStart === top.isFalseStart && e.elapsedMs === top.elapsedMs,
  ).length;

  const rankedSubmitted: GroupMatchResultEntry[] = ordered.map((entry, idx) => ({
    studentId: entry.studentId,
    displayName: entry.displayName,
    rank: idx + 1,
    elapsedMs: entry.elapsedMs,
    diffMs: null,
    memoryScore: null,
    isBurst: entry.isFalseStart,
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
      winnerId: top.studentId,
      resolution:
        tiedTopCount > 1
          ? MatchResolution.DRAW_RANDOM_TIEBREAK
          : submittedEntries.length === 1 && participantIds.length > 1
            ? MatchResolution.FORFEIT_WIN
            : MatchResolution.QUICK_DRAW_WIN,
      revealedGroupResults: [...rankedSubmitted, ...rankedMissing],
      deadlineMs: null,
    },
  };
}

/**
 * 5. ODD_ONE_OUT (まぎれこみ探し！スピード3問) & Legacy MEMORY_GRID
 * Highest score (memoryScore) wins; ties broken by smallest total elapsedMs.
 */
export function resolveScoreSpeedGroupMatch(params: {
  match: BattleMatch;
  participantIds: string[];
  participantNames: Record<string, string>;
  choicesByStudentId: Map<string, BattleChoice>;
  timedOut: boolean;
  maxScore: number;
  winResolution: MatchResolution;
  rng?: RandomIntFn;
}): ResolveSubRoundResult {
  const {
    match,
    participantIds,
    participantNames,
    choicesByStudentId,
    timedOut,
    maxScore,
    winResolution,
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
        memoryScore: Math.max(0, Math.min(maxScore, Math.round(choice.memoryScore))),
        elapsedMs:
          typeof choice.elapsedMs === 'number'
            ? Math.round(choice.elapsedMs)
            : SCHEMA_LIMITS.TIMER_MAX_MS,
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
            : winResolution,
      revealedGroupResults: [...rankedSubmitted, ...rankedMissing],
      deadlineMs: null,
    },
  };
}

/** Legacy alias kept for existing tests */
export function resolveMemoryGridGroupMatch(params: {
  match: BattleMatch;
  participantIds: string[];
  participantNames: Record<string, string>;
  choicesByStudentId: Map<string, BattleChoice>;
  timedOut: boolean;
  rng?: RandomIntFn;
}): ResolveSubRoundResult {
  return resolveScoreSpeedGroupMatch({
    ...params,
    maxScore: SCHEMA_LIMITS.MEMORY_QUESTION_COUNT,
    winResolution: MatchResolution.MEMORY_GRID_WIN,
  });
}

/**
 * Legacy RPS 1v1 sub-round resolver (preserved for historical compatibility).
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

  if (match.status === MatchStatus.COMPLETED || !match.playerAId || !match.playerBId) {
    return { outcome: 'COMPLETED', updatedMatch: match };
  }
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

  const nextDraws = match.consecutiveDraws + 1;
  if (nextDraws >= 3) {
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
 * Legacy Number Card (1..5) 1v1 sub-round resolver (preserved for historical compatibility).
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

  if (match.status === MatchStatus.COMPLETED || !match.playerAId || !match.playerBId) {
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

  const cmp = compareNumberCards(cardA!, cardB!, 5);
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
  if (nextDraws >= 3) {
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
 * Unified dispatcher to resolve the active match of any MiniGameType.
 */
export function resolveActiveBattleMatch(params: {
  battle: SeatBattle;
  match: BattleMatch;
  choices: BattleChoice[];
  participantNames: Record<string, string>;
  timedOut: boolean;
  rpsTimeLimitSec: number;
  maxConsecutiveDraws?: number;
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
    maxConsecutiveDraws = SCHEMA_LIMITS.MAX_CONSECUTIVE_DRAWS,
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

  const gameType = battle.gameType ?? MiniGameType.UNIQUE_CARD;
  const effectiveSec = getEffectiveTimeLimitSec(gameType, rpsTimeLimitSec);
  const groupIds = match.groupParticipantIds ?? battle.participantIds;

  if (gameType === MiniGameType.CHICKEN_STOP) {
    return resolveChickenStopGroupMatch({
      match,
      participantIds: groupIds,
      participantNames,
      choicesByStudentId,
      timedOut,
      rng,
    });
  }

  if (gameType === MiniGameType.UNIQUE_CARD) {
    return resolveUniqueCardGroupMatch({
      match,
      participantIds: groupIds,
      participantNames,
      choicesByStudentId,
      timedOut,
      rpsTimeLimitSec: effectiveSec,
      maxConsecutiveDraws,
      nowMs,
      rng,
    });
  }

  if (gameType === MiniGameType.TIMER_STOP) {
    return resolveTimerStopGroupMatch({
      match,
      participantIds: groupIds,
      participantNames,
      choicesByStudentId,
      timedOut,
      rng,
    });
  }

  if (gameType === MiniGameType.QUICK_DRAW) {
    return resolveQuickDrawGroupMatch({
      match,
      participantIds: groupIds,
      participantNames,
      choicesByStudentId,
      timedOut,
      rng,
    });
  }

  if (gameType === MiniGameType.ODD_ONE_OUT) {
    return resolveScoreSpeedGroupMatch({
      match,
      participantIds: groupIds,
      participantNames,
      choicesByStudentId,
      timedOut,
      maxScore:
        match.oddOneOutPuzzle?.questions.length ?? SCHEMA_LIMITS.ODD_ONE_OUT_QUESTION_COUNT,
      winResolution: MatchResolution.ODD_ONE_OUT_WIN,
      rng,
    });
  }

  if (gameType === MiniGameType.MEMORY_GRID) {
    return resolveScoreSpeedGroupMatch({
      match,
      participantIds: groupIds,
      participantNames,
      choicesByStudentId,
      timedOut,
      maxScore: SCHEMA_LIMITS.MEMORY_QUESTION_COUNT,
      winResolution: MatchResolution.MEMORY_GRID_WIN,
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

  // Still in progress (e.g. UNIQUE_CARD everyone-collided rematch)
  if (updatedMatch.status !== MatchStatus.COMPLETED) {
    return {
      ...battle,
      matches,
      updatedAtMs: nowMs,
    };
  }

  // All 5 Wii Party group mini-games complete the entire battle at once!
  if (updatedMatch.isGroupMatch || isGroupMiniGame(battle.gameType ?? MiniGameType.UNIQUE_CARD)) {
    return {
      ...battle,
      status: BattleStatus.COMPLETED,
      winnerStudentId: updatedMatch.winnerId,
      currentMatchId: null,
      matches,
      updatedAtMs: nowMs,
    };
  }

  // Legacy bracket fallback
  const effectiveSec = getEffectiveTimeLimitSec(battle.gameType ?? MiniGameType.RPS, rpsTimeLimitSec);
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

  if (match.isGroupMatch || isGroupMiniGame(battle.gameType ?? MiniGameType.UNIQUE_CARD)) {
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
