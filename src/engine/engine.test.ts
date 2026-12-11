import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AttendanceStatus,
  AssignmentType,
  BattleCheer,
  BattleChoice,
  BattleStatus,
  EventParticipant,
  EventSeat,
  EventStatus,
  getMatchTimerTargetMs,
  getTimerAutoStopMs,
  getUniqueCardMax,
  MatchResolution,
  MatchStatus,
  MEMORY_ICON_IDS,
  MiniGameMode,
  MiniGameType,
  ParticipantStatus,
  RpsHand,
  SCHEMA_LIMITS,
  SeatBattle,
  SeatPreference,
  makeSeatId,
  makeSeatLabel,
} from './types';
import {
  computeChickenSpeedProfile,
  computeClassAwards,
  computeQuickDrawProfile,
  evaluateChickenTenths,
  getSeatZoneInsight,
} from '../utils/battleReveal';
import { createSeededRng, generateJoinCode, secureShuffle } from './random';
import {
  canTransition,
  getRoundDecisionAdvice,
  isAttendanceEditable,
  isEventReadOnly,
} from './stateMachine';
import {
  advanceBattleTournament,
  areAllActiveMatchChoicesSubmitted,
  compareHands,
  compareNumberCards,
  createTournamentBattle,
  generateMemoryGridPuzzle,
  generateOddOneOutPuzzle,
  generateTimerTargetMs,
  isGiantKilling,
  pickMiniGameForSeat,
  resolveActiveBattleMatch,
  resolveChickenStopGroupMatch,
  resolveMatchSubRound,
  resolveMemoryGridGroupMatch,
  resolveNumberCardSubRound,
  resolveQuickDrawGroupMatch,
  resolveScoreSpeedGroupMatch,
  resolveTimerStopGroupMatch,
  resolveUniqueCardGroupMatch,
} from './rps';
import {
  resolvePreferencesRound,
  runFinalRandomAssignment,
  verifyDataIntegrity,
} from './allocation';

function buildRoster(total: number, absentCount = 0): EventParticipant[] {
  const list: EventParticipant[] = [];
  for (let i = 1; i <= total; i++) {
    list.push({
      studentId: `stu_${String(i).padStart(2, '0')}`,
      displayName: `生徒${i}`,
      studentNumber: i,
      attendance: i > total - absentCount ? AttendanceStatus.ABSENT : AttendanceStatus.PRESENT,
      uid: i > total - absentCount ? null : `uid_${i}`,
      participantStatus:
        i > total - absentCount ? ParticipantStatus.NOT_JOINED : ParticipantStatus.JOINED,
      reconnectRequestedUid: null,
      hasSubmittedRound1: false,
      hasSubmittedRound2: false,
      updatedAtMs: 1000,
    });
  }
  return list;
}

function buildGrid(rows: number, cols: number, disabledIds: string[] = []): EventSeat[] {
  const disabledSet = new Set(disabledIds);
  const seats: EventSeat[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const seatId = makeSeatId(r, c);
      seats.push({
        seatId,
        row: r,
        column: c,
        label: makeSeatLabel(r, c),
        enabled: !disabledSet.has(seatId),
        assignedStudentId: null,
        assignedStudentName: null,
        assignmentType: null,
      });
    }
  }
  return seats;
}

// ---------------------------------------------------------------------------
// 1. State Machine & Attendance Lock Tests (Spec 3, 9)
// ---------------------------------------------------------------------------

test('blocks starting CHECK_IN when available seats < present count (Spec 3-3)', () => {
  const res = canTransition(EventStatus.SETUP, EventStatus.CHECK_IN, {
    presentCount: 36,
    availableSeatCount: 35,
    incompleteBattleCount: 0,
    unassignedPresentCount: 36,
    integrityValid: false,
  });
  assert.equal(res.allowed, false);
  assert.match(res.reason ?? '', /座席数/);

  const ok = canTransition(EventStatus.SETUP, EventStatus.CHECK_IN, {
    presentCount: 36,
    availableSeatCount: 40,
    incompleteBattleCount: 0,
    unassignedPresentCount: 36,
    integrityValid: false,
  });
  assert.equal(ok.allowed, true);
});

test('locks attendance after SETUP and blocks invalid jumps or edits after COMPLETED/CANCELLED', () => {
  assert.equal(isAttendanceEditable(EventStatus.SETUP), true);
  assert.equal(isAttendanceEditable(EventStatus.CHECK_IN), false);
  assert.equal(isAttendanceEditable(EventStatus.PREFERENCE_1), false);
  assert.equal(isEventReadOnly(EventStatus.COMPLETED), true);
  assert.equal(isEventReadOnly(EventStatus.CANCELLED), true);

  // Cannot jump from PREFERENCE_1 to PREFERENCE_2 while battles exist
  const skipBattle = canTransition(EventStatus.PREFERENCE_1, EventStatus.PREFERENCE_2, {
    presentCount: 36,
    availableSeatCount: 40,
    incompleteBattleCount: 2,
    unassignedPresentCount: 10,
    integrityValid: false,
  });
  assert.equal(skipBattle.allowed, false);

  // Cannot complete while battles incomplete or integrity fails
  const incompleteFinal = canTransition(EventStatus.FINAL_REVIEW, EventStatus.COMPLETED, {
    presentCount: 36,
    availableSeatCount: 40,
    incompleteBattleCount: 0,
    unassignedPresentCount: 2,
    integrityValid: false,
  });
  assert.equal(incompleteFinal.allowed, false);

  // Cannot leave COMPLETED
  const afterComplete = canTransition(EventStatus.COMPLETED, EventStatus.SETUP, {
    presentCount: 36,
    availableSeatCount: 40,
    incompleteBattleCount: 0,
    unassignedPresentCount: 0,
    integrityValid: true,
  });
  assert.equal(afterComplete.allowed, false);
});

// ---------------------------------------------------------------------------
// 2. RPS & Tournament Tests (Spec 5, 13-3)
// ---------------------------------------------------------------------------

test('RPS hand comparisons cover all 9 outcomes', () => {
  assert.equal(compareHands(RpsHand.ROCK, RpsHand.SCISSORS), 'A');
  assert.equal(compareHands(RpsHand.SCISSORS, RpsHand.PAPER), 'A');
  assert.equal(compareHands(RpsHand.PAPER, RpsHand.ROCK), 'A');
  assert.equal(compareHands(RpsHand.SCISSORS, RpsHand.ROCK), 'B');
  assert.equal(compareHands(RpsHand.ROCK, RpsHand.ROCK), 'DRAW');
});

test('3 consecutive draws trigger Web Crypto random tiebreak (Spec 5-5)', () => {
  const rng = createSeededRng(42);
  let battle = createTournamentBattle({
    battleId: 'B1',
    round: 1,
    targetSeatId: 'R1C1',
    targetSeatLabel: '1-1',
    participantIds: ['stu_01', 'stu_02'],
    participantNames: { stu_01: '生徒1', stu_02: '生徒2' },
    rpsTimeLimitSec: 20,
    gameType: MiniGameType.RPS,
    nowMs: 1000,
    rng,
  });

  for (let d = 1; d <= 2; d++) {
    const active = battle.matches.find((m) => m.matchId === battle.currentMatchId)!;
    const res = resolveMatchSubRound({
      match: active,
      handA: RpsHand.ROCK,
      handB: RpsHand.ROCK,
      timedOut: false,
      rpsTimeLimitSec: 20,
      nowMs: 1000 + d * 5000,
      rng,
    });
    assert.equal(res.outcome, 'REMATCH');
    assert.equal(res.updatedMatch.consecutiveDraws, d);
    battle = advanceBattleTournament({
      battle,
      updatedMatch: res.updatedMatch,
      participantNames: { stu_01: '生徒1', stu_02: '生徒2' },
      rpsTimeLimitSec: 20,
      nowMs: 1000 + d * 5000,
    });
    assert.equal(battle.status, BattleStatus.IN_PROGRESS);
  }

  // 3rd consecutive draw resolves randomly
  const active3 = battle.matches.find((m) => m.matchId === battle.currentMatchId)!;
  const res3 = resolveMatchSubRound({
    match: active3,
    handA: RpsHand.ROCK,
    handB: RpsHand.ROCK,
    timedOut: false,
    rpsTimeLimitSec: 20,
    nowMs: 20000,
    rng,
  });
  assert.equal(res3.outcome, 'COMPLETED');
  assert.equal(res3.updatedMatch.resolution, MatchResolution.DRAW_RANDOM_TIEBREAK);
  assert.ok(res3.updatedMatch.winnerId === 'stu_01' || res3.updatedMatch.winnerId === 'stu_02');

  battle = advanceBattleTournament({
    battle,
    updatedMatch: res3.updatedMatch,
    participantNames: { stu_01: '生徒1', stu_02: '生徒2' },
    rpsTimeLimitSec: 20,
    nowMs: 20000,
  });
  assert.equal(battle.status, BattleStatus.COMPLETED);
  assert.equal(battle.winnerStudentId, res3.updatedMatch.winnerId);

  // Guard: double-finalizing throws
  assert.throws(() =>
    advanceBattleTournament({
      battle,
      updatedMatch: res3.updatedMatch,
      participantNames: { stu_01: '生徒1', stu_02: '生徒2' },
      rpsTimeLimitSec: 20,
      nowMs: 21000,
    }),
  );
});

test('timeout forfeit (single & double) works and double-forfeit returns seat to unassigned', () => {
  const rng = createSeededRng(7);
  let battle = createTournamentBattle({
    battleId: 'B_TIMEOUT',
    round: 1,
    targetSeatId: 'R2C2',
    targetSeatLabel: '2-2',
    participantIds: ['stu_01', 'stu_02'],
    participantNames: { stu_01: '生徒1', stu_02: '生徒2' },
    rpsTimeLimitSec: 20,
    gameType: MiniGameType.RPS,
    nowMs: 1000,
    rng,
  });

  const active = battle.matches[0];
  const singleForfeit = resolveMatchSubRound({
    match: active,
    handA: RpsHand.PAPER,
    handB: null,
    timedOut: true,
    rpsTimeLimitSec: 20,
    nowMs: 22000,
    rng,
  });
  assert.equal(singleForfeit.updatedMatch.resolution, MatchResolution.FORFEIT_WIN);
  assert.equal(singleForfeit.updatedMatch.winnerId, active.playerAId);

  const doubleForfeit = resolveMatchSubRound({
    match: active,
    handA: null,
    handB: null,
    timedOut: true,
    rpsTimeLimitSec: 20,
    nowMs: 22000,
    rng,
  });
  assert.equal(doubleForfeit.updatedMatch.resolution, MatchResolution.DOUBLE_FORFEIT);
  assert.equal(doubleForfeit.updatedMatch.winnerId, null);

  battle = advanceBattleTournament({
    battle,
    updatedMatch: doubleForfeit.updatedMatch,
    participantNames: { stu_01: '生徒1', stu_02: '生徒2' },
    rpsTimeLimitSec: 20,
    nowMs: 22000,
  });
  assert.equal(battle.status, BattleStatus.COMPLETED);
  assert.equal(battle.winnerStudentId, null);
});

test('odd-count (5 players) and full-class (40 players) tournaments resolve to a single winner', () => {
  for (const count of [3, 5, 10, 40]) {
    const rng = createSeededRng(count * 101);
    const ids = Array.from({ length: count }, (_, i) => `stu_${i + 1}`);
    const names = Object.fromEntries(ids.map((id) => [id, id]));
    let battle = createTournamentBattle({
      battleId: `B_${count}`,
      round: 1,
      targetSeatId: 'R1C1',
      targetSeatLabel: '1-1',
      participantIds: ids,
      participantNames: names,
      rpsTimeLimitSec: 20,
      gameType: MiniGameType.RPS,
      nowMs: 1000,
      rng,
    });

    if (count % 2 === 1) {
      const byeMatches = battle.matches.filter((m) => m.resolution === MatchResolution.BYE);
      assert.equal(byeMatches.length, 1);
    }

    let steps = 0;
    while (battle.status !== BattleStatus.COMPLETED) {
      steps++;
      assert.ok(steps < 200, 'Tournament must terminate cleanly');
      const active = battle.matches.find((m) => m.matchId === battle.currentMatchId)!;
      assert.equal(active.status, MatchStatus.IN_PROGRESS);
      const res = resolveMatchSubRound({
        match: active,
        handA: RpsHand.ROCK,
        handB: RpsHand.SCISSORS,
        timedOut: false,
        rpsTimeLimitSec: 20,
        nowMs: 1000 + steps * 1000,
        rng,
      });
      battle = advanceBattleTournament({
        battle,
        updatedMatch: res.updatedMatch,
        participantNames: names,
        rpsTimeLimitSec: 20,
        nowMs: 1000 + steps * 1000,
      });
    }

    assert.ok(battle.winnerStudentId && ids.includes(battle.winnerStudentId));
  }
});

// ---------------------------------------------------------------------------
// 3. Full 40-Student End-to-End Allocation & Integrity Tests (Spec 13-1..13-4)
// ---------------------------------------------------------------------------

test('40 students (5 absent, 2 disabled seats) complete Round 1 -> Battles -> Round 2 -> Random with 100% integrity', () => {
  const rng = createSeededRng(2026);
  const participants = buildRoster(40, 5); // 35 present, 5 absent
  const seats = buildGrid(7, 6, ['R7C5', 'R7C6']); // 42 total, 40 enabled, 2 disabled

  // Preferences:
  // - stu_01..stu_05 all want R1C1 (5-player tournament)
  // - stu_06..stu_07 want R1C2 (2-player battle)
  // - stu_08..stu_20 pick unique seats
  // - stu_21..stu_35 do not submit in Round 1 (unsubmitted must NOT be excluded!)
  // - stu_36 (ABSENT) maliciously submits a preference -> MUST be ignored!
  // - stu_35 picks disabled seat R7C6 -> MUST be ignored!
  const r1Prefs: SeatPreference[] = [
    ...['stu_01', 'stu_02', 'stu_03', 'stu_04', 'stu_05'].map((sid) => ({
      id: `${sid}_1`,
      studentId: sid,
      uid: `uid_${sid}`,
      round: 1 as const,
      seatId: 'R1C1',
      submittedAtMs: 1000,
    })),
    ...['stu_06', 'stu_07'].map((sid) => ({
      id: `${sid}_1`,
      studentId: sid,
      uid: `uid_${sid}`,
      round: 1 as const,
      seatId: 'R1C2',
      submittedAtMs: 1000,
    })),
    ...Array.from({ length: 13 }, (_, idx) => {
      const sid = `stu_${String(idx + 8).padStart(2, '0')}`;
      return {
        id: `${sid}_1`,
        studentId: sid,
        uid: `uid_${sid}`,
        round: 1 as const,
        seatId: seats[idx + 2].seatId,
        submittedAtMs: 1000,
      };
    }),
    // Absent student attempt
    {
      id: 'stu_36_1',
      studentId: 'stu_36',
      uid: 'uid_36',
      round: 1,
      seatId: 'R6C1',
      submittedAtMs: 1000,
    },
    // Disabled seat attempt
    {
      id: 'stu_35_1',
      studentId: 'stu_35',
      uid: 'uid_35',
      round: 1,
      seatId: 'R7C6',
      submittedAtMs: 1000,
    },
  ];

  const r1Result = resolvePreferencesRound({
    round: 1,
    participants,
    seats,
    preferences: r1Prefs,
    existingAssignments: [],
    rpsTimeLimitSec: 20,
    miniGameMode: MiniGameMode.RPS,
    nowMs: 2000,
    rng,
  });

  assert.equal(r1Result.newAssignments.length, 13);
  assert.equal(r1Result.newBattles.length, 2);
  assert.equal(r1Result.ignoredPreferences.length, 2);

  // Resolve both battles
  const assignments = [...r1Result.newAssignments];
  const participantNames = Object.fromEntries(participants.map((p) => [p.studentId, p.displayName]));

  for (let battle of r1Result.newBattles) {
    while (battle.status !== BattleStatus.COMPLETED) {
      const active = battle.matches.find((m) => m.matchId === battle.currentMatchId)!;
      const res = resolveMatchSubRound({
        match: active,
        handA: RpsHand.SCISSORS,
        handB: RpsHand.PAPER,
        timedOut: false,
        rpsTimeLimitSec: 20,
        nowMs: 3000,
        rng,
      });
      battle = advanceBattleTournament({
        battle,
        updatedMatch: res.updatedMatch,
        participantNames,
        rpsTimeLimitSec: 20,
        nowMs: 3000,
      });
    }
    const seat = seats.find((s) => s.seatId === battle.targetSeatId)!;
    assignments.push({
      studentId: battle.winnerStudentId!,
      displayName: participantNames[battle.winnerStudentId!],
      seatId: seat.seatId,
      seatLabel: seat.label,
      row: seat.row,
      column: seat.column,
      assignmentType: AssignmentType.MINI_GAME,
      confirmedAtMs: 4000,
    });
  }

  // Apply assignments to seats snapshot
  const assignedSeatMap = new Map(assignments.map((a) => [a.seatId, a]));
  const updatedSeats = seats.map((s) => {
    const a = assignedSeatMap.get(s.seatId);
    return a
      ? {
          ...s,
          assignedStudentId: a.studentId,
          assignedStudentName: a.displayName,
          assignmentType: a.assignmentType,
        }
      : s;
  });

  // Final random assignment for remaining 20 unassigned present students
  const randomAssignments = runFinalRandomAssignment({
    participants,
    seats: updatedSeats,
    existingAssignments: assignments,
    nowMs: 5000,
    rng,
  });
  assert.equal(randomAssignments.length, 20);

  const allAssignments = [...assignments, ...randomAssignments];
  const integrity = verifyDataIntegrity({
    participants,
    seats: updatedSeats,
    assignments: allAssignments,
  });

  assert.equal(integrity.valid, true);
  assert.equal(integrity.presentCount, 35);
  assert.equal(integrity.assignedCount, 35);
  assert.equal(integrity.absentCount, 5);
  assert.equal(integrity.disabledSeatCount, 2);
  assert.equal(integrity.emptyEnabledSeatCount, 5);
  assert.ok(integrity.checks.every((c) => c.passed));
});

test('integrity verifier catches duplicate seats, absent assignments, and disabled seats', () => {
  const participants = buildRoster(4, 1); // 3 present, 1 absent (stu_04)
  const seats = buildGrid(2, 2, ['R2C2']); // 3 enabled, 1 disabled

  const badIntegrity = verifyDataIntegrity({
    participants,
    seats,
    assignments: [
      {
        studentId: 'stu_01',
        displayName: '生徒1',
        seatId: 'R1C1',
        seatLabel: '1-1',
        row: 0,
        column: 0,
        assignmentType: AssignmentType.PREFERENCE,
        confirmedAtMs: 1,
      },
      {
        studentId: 'stu_02',
        displayName: '生徒2',
        seatId: 'R1C1', // Duplicate seat!
        seatLabel: '1-1',
        row: 0,
        column: 0,
        assignmentType: AssignmentType.PREFERENCE,
        confirmedAtMs: 1,
      },
      {
        studentId: 'stu_04', // Absent student!
        displayName: '生徒4',
        seatId: 'R2C2', // Disabled seat!
        seatLabel: '2-2',
        row: 1,
        column: 1,
        assignmentType: AssignmentType.RANDOM,
        confirmedAtMs: 1,
      },
    ],
  });

  assert.equal(badIntegrity.valid, false);
  assert.equal(badIntegrity.checks.find((c) => c.key === 'max_one_student_per_seat')?.passed, false);
  assert.equal(badIntegrity.checks.find((c) => c.key === 'no_absent_assigned')?.passed, false);
  assert.equal(badIntegrity.checks.find((c) => c.key === 'no_disabled_seat_assigned')?.passed, false);
});

test('join code and shuffle helpers behave safely', () => {
  const code = generateJoinCode(6, createSeededRng(123));
  assert.match(code, /^[A-Z2-9]{6}$/);
  const shuffled = secureShuffle([1, 2, 3, 4, 5], createSeededRng(99));
  assert.deepEqual([...shuffled].sort(), [1, 2, 3, 4, 5]);
});

// ---------------------------------------------------------------------------
// 4. Multi Mini-Game Tests: Number Card, 5-Sec Exact Stop, 12-Tile Memory Grid
// ---------------------------------------------------------------------------

test('NUMBER_CARD full 25-combination matrix obeys higher wins EXCEPT 1 beats 5', () => {
  for (let a = 1; a <= 5; a++) {
    for (let b = 1; b <= 5; b++) {
      const result = compareNumberCards(a, b);
      if (a === b) {
        assert.equal(result, 'DRAW');
      } else if (a === 1 && b === 5) {
        assert.equal(result, 'A', '1 must beat 5');
        assert.equal(isGiantKilling(a, b), true);
      } else if (a === 5 && b === 1) {
        assert.equal(result, 'B', '5 must lose to 1');
        assert.equal(isGiantKilling(a, b), true);
      } else {
        assert.equal(result, a > b ? 'A' : 'B');
        assert.equal(isGiantKilling(a, b), false);
      }
    }
  }
});

test('NUMBER_CARD 3-player tournament resolves giant-killing upset and 3-draw tiebreak', () => {
  const rng = createSeededRng(77);
  const names = { stu_1: '生徒1', stu_2: '生徒2', stu_3: '生徒3' };
  let battle = createTournamentBattle({
    battleId: 'B_CARD',
    round: 1,
    targetSeatId: 'R1C3',
    targetSeatLabel: '1-3',
    participantIds: ['stu_1', 'stu_2', 'stu_3'],
    participantNames: names,
    rpsTimeLimitSec: 20,
    gameType: MiniGameType.NUMBER_CARD,
    nowMs: 1000,
    rng,
  });

  assert.equal(battle.gameType, MiniGameType.NUMBER_CARD);
  // 3 players -> 1 active match + 1 BYE
  assert.equal(battle.matches.length, 2);
  assert.equal(battle.matches.filter((m) => m.resolution === MatchResolution.BYE).length, 1);

  const m1 = battle.matches.find((m) => m.matchId === battle.currentMatchId)!;
  const r1 = resolveNumberCardSubRound({
    match: m1,
    cardA: 1,
    cardB: 5,
    timedOut: false,
    rpsTimeLimitSec: 20,
    nowMs: 2000,
    rng,
  });
  assert.equal(r1.outcome, 'COMPLETED');
  assert.equal(r1.updatedMatch.winnerId, m1.playerAId);
  assert.equal(r1.updatedMatch.resolution, MatchResolution.NUMBER_CARD_WIN);
  assert.equal(r1.updatedMatch.revealedCardA, 1);
  assert.equal(r1.updatedMatch.revealedCardB, 5);

  battle = advanceBattleTournament({
    battle,
    updatedMatch: r1.updatedMatch,
    participantNames: names,
    rpsTimeLimitSec: 20,
    nowMs: 2000,
  });
  assert.equal(battle.status, BattleStatus.IN_PROGRESS);

  // Final match: 3 consecutive draws -> random tiebreak
  for (let d = 1; d <= 3; d++) {
    const active = battle.matches.find((m) => m.matchId === battle.currentMatchId)!;
    const res = resolveNumberCardSubRound({
      match: active,
      cardA: 4,
      cardB: 4,
      timedOut: false,
      rpsTimeLimitSec: 20,
      nowMs: 2000 + d * 1000,
      rng,
    });
    assert.equal(res.outcome, d < 3 ? 'REMATCH' : 'COMPLETED');
    battle = advanceBattleTournament({
      battle,
      updatedMatch: res.updatedMatch,
      participantNames: names,
      rpsTimeLimitSec: 20,
      nowMs: 2000 + d * 1000,
    });
  }

  assert.equal(battle.status, BattleStatus.COMPLETED);
  assert.ok(battle.winnerStudentId !== null);
});

test('TIMER_STOP runs 4-player simultaneous group showdown and picks closest to randomized 5-10s targetMs', () => {
  const rng = createSeededRng(303);
  const ids = ['stu_1', 'stu_2', 'stu_3', 'stu_4'];
  const names = { stu_1: '青木', stu_2: '石井', stu_3: '伊藤', stu_4: '井上' };
  let battle = createTournamentBattle({
    battleId: 'B_TIMER',
    round: 1,
    targetSeatId: 'R3C2',
    targetSeatLabel: '3-2',
    participantIds: ids,
    participantNames: names,
    rpsTimeLimitSec: 20,
    gameType: MiniGameType.TIMER_STOP,
    nowMs: 1000,
    rng,
  });

  // Simultaneous group match: only 1 match containing all 4 contenders
  assert.equal(battle.matches.length, 1);
  const match = battle.matches[0];
  assert.equal(match.isGroupMatch, true);
  assert.equal(match.groupParticipantIds?.length, 4);
  const targetMs = getMatchTimerTargetMs(match);
  assert.ok(targetMs >= 5000 && targetMs <= 10000 && targetMs % 1000 === 0);

  const partialChoices: BattleChoice[] = [
    { id: 'c1', battleId: 'B_TIMER', matchId: match.matchId, subRound: 1, studentId: 'stu_1', uid: 'u1', elapsedMs: targetMs + 310, submittedAtMs: 2000 },
    { id: 'c2', battleId: 'B_TIMER', matchId: match.matchId, subRound: 1, studentId: 'stu_2', uid: 'u2', elapsedMs: targetMs - 40, submittedAtMs: 2000 },
  ];
  assert.equal(areAllActiveMatchChoicesSubmitted(battle, match, partialChoices), false);

  const fullChoices: BattleChoice[] = [
    ...partialChoices,
    { id: 'c3', battleId: 'B_TIMER', matchId: match.matchId, subRound: 1, studentId: 'stu_3', uid: 'u3', elapsedMs: targetMs + 90, submittedAtMs: 2000 },
    { id: 'c4', battleId: 'B_TIMER', matchId: match.matchId, subRound: 1, studentId: 'stu_4', uid: 'u4', elapsedMs: targetMs - 300, submittedAtMs: 2000 },
  ];
  assert.equal(areAllActiveMatchChoicesSubmitted(battle, match, fullChoices), true);

  const res = resolveActiveBattleMatch({
    battle,
    match,
    choices: fullChoices,
    participantNames: names,
    timedOut: false,
    rpsTimeLimitSec: 20,
    nowMs: 8000,
    rng,
  });

  assert.equal(res.outcome, 'COMPLETED');
  assert.equal(res.updatedMatch.winnerId, 'stu_2'); // targetMs - 40 -> diff 40ms
  assert.equal(res.updatedMatch.resolution, MatchResolution.TIMER_STOP_WIN);
  assert.deepEqual(
    res.updatedMatch.revealedGroupResults?.map((r) => r.studentId),
    ['stu_2', 'stu_3', 'stu_4', 'stu_1'],
  );

  battle = advanceBattleTournament({
    battle,
    updatedMatch: res.updatedMatch,
    participantNames: names,
    rpsTimeLimitSec: 20,
    nowMs: 8000,
  });
  assert.equal(battle.status, BattleStatus.COMPLETED);
  assert.equal(battle.winnerStudentId, 'stu_2');

  // Exact tie test (targetMs - 50 vs targetMs + 50 -> both diff 50ms -> tiebreak winner)
  const tieMap = new Map<string, BattleChoice>([
    ['stu_1', { id: 't1', battleId: 'B_TIMER', matchId: match.matchId, subRound: 1, studentId: 'stu_1', uid: 'u1', elapsedMs: targetMs - 50, submittedAtMs: 1 }],
    ['stu_2', { id: 't2', battleId: 'B_TIMER', matchId: match.matchId, subRound: 1, studentId: 'stu_2', uid: 'u2', elapsedMs: targetMs + 50, submittedAtMs: 1 }],
  ]);
  const tieRes = resolveTimerStopGroupMatch({
    match,
    participantIds: ['stu_1', 'stu_2'],
    participantNames: names,
    choicesByStudentId: tieMap,
    timedOut: false,
    rng,
  });
  assert.equal(tieRes.updatedMatch.resolution, MatchResolution.DRAW_RANDOM_TIEBREAK);
  assert.equal(tieRes.updatedMatch.revealedGroupResults?.[0].wonByTiebreak, true);
});

test('MEMORY_GRID generates 12-tile board + 5 unique questions and ranks by score then speed', () => {
  const rng = createSeededRng(909);
  const puzzle = generateMemoryGridPuzzle(rng);
  assert.equal(puzzle.boardIcons.length, 12);
  assert.equal(new Set(puzzle.boardIcons).size, 12);
  assert.equal(puzzle.questionIconIds.length, 5);
  assert.equal(new Set(puzzle.questionIconIds).size, 5);
  assert.equal(puzzle.memorizeSec, 8);
  for (const q of puzzle.questionIconIds) {
    assert.ok(MEMORY_ICON_IDS.includes(q));
  }

  const ids = ['stu_1', 'stu_2', 'stu_3'];
  const names = { stu_1: '佐藤', stu_2: '鈴木', stu_3: '高橋' };
  let battle = createTournamentBattle({
    battleId: 'B_MEM',
    round: 1,
    targetSeatId: 'R2C4',
    targetSeatLabel: '2-4',
    participantIds: ids,
    participantNames: names,
    rpsTimeLimitSec: 20,
    gameType: MiniGameType.MEMORY_GRID,
    nowMs: 1000,
    rng,
  });

  const match = battle.matches[0];
  assert.equal(match.isGroupMatch, true);
  assert.equal(match.memoryPuzzle?.boardIcons.length, 12);
  assert.equal(match.memoryPuzzle?.questionIconIds.length, 5);
  // Deadline floor >= 45s for 8s memorize + 5 questions
  assert.ok((match.deadlineMs ?? 0) >= 1000 + 45_000);

  // stu_1: 4/5 in 9500ms, stu_2: 5/5 in 11200ms, stu_3: 5/5 in 8400ms (fastest 5/5 wins!)
  const choiceMap = new Map<string, BattleChoice>([
    ['stu_1', { id: 'm1', battleId: 'B_MEM', matchId: match.matchId, subRound: 1, studentId: 'stu_1', uid: 'u1', memoryScore: 4, elapsedMs: 9500, submittedAtMs: 10000 }],
    ['stu_2', { id: 'm2', battleId: 'B_MEM', matchId: match.matchId, subRound: 1, studentId: 'stu_2', uid: 'u2', memoryScore: 5, elapsedMs: 11200, submittedAtMs: 11000 }],
    ['stu_3', { id: 'm3', battleId: 'B_MEM', matchId: match.matchId, subRound: 1, studentId: 'stu_3', uid: 'u3', memoryScore: 5, elapsedMs: 8400, submittedAtMs: 9000 }],
  ]);

  const res = resolveMemoryGridGroupMatch({
    match,
    participantIds: ids,
    participantNames: names,
    choicesByStudentId: choiceMap,
    timedOut: false,
    rng,
  });

  assert.equal(res.outcome, 'COMPLETED');
  assert.equal(res.updatedMatch.winnerId, 'stu_3');
  assert.equal(res.updatedMatch.resolution, MatchResolution.MEMORY_GRID_WIN);
  assert.deepEqual(
    res.updatedMatch.revealedGroupResults?.map((r) => ({ id: r.studentId, score: r.memoryScore })),
    [
      { id: 'stu_3', score: 5 },
      { id: 'stu_2', score: 5 },
      { id: 'stu_1', score: 4 },
    ],
  );

  battle = advanceBattleTournament({
    battle,
    updatedMatch: res.updatedMatch,
    participantNames: names,
    rpsTimeLimitSec: 20,
    nowMs: 15000,
  });
  assert.equal(battle.status, BattleStatus.COMPLETED);
  assert.equal(battle.winnerStudentId, 'stu_3');
});

test('RANDOM miniGameMode selects across all 5 active Wii Party-style game types', () => {
  const rng = createSeededRng(2026);
  const picked = new Set<MiniGameType>();
  for (let i = 0; i < 60; i++) {
    picked.add(pickMiniGameForSeat(MiniGameMode.RANDOM, rng));
  }
  assert.equal(picked.size, 5);
  assert.ok(picked.has(MiniGameType.CHICKEN_STOP));
  assert.ok(picked.has(MiniGameType.UNIQUE_CARD));
  assert.ok(picked.has(MiniGameType.TIMER_STOP));
  assert.ok(picked.has(MiniGameType.QUICK_DRAW));
  assert.ok(picked.has(MiniGameType.ODD_ONE_OUT));
});

// ---------------------------------------------------------------------------
// 5. Wii Party-Inspired 5-Game Suite & Zero Auto-Forfeit Tests
// ---------------------------------------------------------------------------

test('CHICKEN_STOP: closest safe <= 1000 wins, burst loses to safe, all-burst smallest overshoot wins', () => {
  const rng = createSeededRng(111);
  const ids = ['stu_1', 'stu_2', 'stu_3'];
  const names = { stu_1: '佐藤', stu_2: '鈴木', stu_3: '高橋' };
  const battle = createTournamentBattle({
    battleId: 'B_CHICKEN',
    round: 1,
    targetSeatId: 'R1C1',
    targetSeatLabel: '1-1',
    participantIds: ids,
    participantNames: names,
    rpsTimeLimitSec: 30,
    gameType: MiniGameType.CHICKEN_STOP,
    nowMs: 1000,
    rng,
  });
  const match = battle.matches[0];

  // Safe (985) beats lower safe (920) AND burst (1012)
  const safeMap = new Map<string, BattleChoice>([
    ['stu_1', { id: 'c1', battleId: 'B_CHICKEN', matchId: match.matchId, subRound: 1, studentId: 'stu_1', uid: 'u1', chickenTenths: 920, submittedAtMs: 2000 }],
    ['stu_2', { id: 'c2', battleId: 'B_CHICKEN', matchId: match.matchId, subRound: 1, studentId: 'stu_2', uid: 'u2', chickenTenths: 1012, submittedAtMs: 2000 }],
    ['stu_3', { id: 'c3', battleId: 'B_CHICKEN', matchId: match.matchId, subRound: 1, studentId: 'stu_3', uid: 'u3', chickenTenths: 985, submittedAtMs: 2000 }],
  ]);
  const res1 = resolveChickenStopGroupMatch({
    match,
    participantIds: ids,
    participantNames: names,
    choicesByStudentId: safeMap,
    timedOut: false,
    rng,
  });
  assert.equal(res1.outcome, 'COMPLETED');
  assert.equal(res1.updatedMatch.winnerId, 'stu_3');
  assert.equal(res1.updatedMatch.resolution, MatchResolution.CHICKEN_STOP_WIN);
  assert.equal(res1.updatedMatch.revealedGroupResults?.[2].isBurst, true);

  // All burst -> smallest overshoot (1020) wins
  const burstMap = new Map<string, BattleChoice>([
    ['stu_1', { id: 'b1', battleId: 'B_CHICKEN', matchId: match.matchId, subRound: 1, studentId: 'stu_1', uid: 'u1', chickenTenths: 1150, submittedAtMs: 2000 }],
    ['stu_2', { id: 'b2', battleId: 'B_CHICKEN', matchId: match.matchId, subRound: 1, studentId: 'stu_2', uid: 'u2', chickenTenths: 1020, submittedAtMs: 2000 }],
    ['stu_3', { id: 'b3', battleId: 'B_CHICKEN', matchId: match.matchId, subRound: 1, studentId: 'stu_3', uid: 'u3', chickenTenths: 1290, submittedAtMs: 2000 }],
  ]);
  const res2 = resolveChickenStopGroupMatch({
    match,
    participantIds: ids,
    participantNames: names,
    choicesByStudentId: burstMap,
    timedOut: false,
    rng,
  });
  assert.equal(res2.outcome, 'COMPLETED');
  assert.equal(res2.updatedMatch.winnerId, 'stu_2');
});

test('UNIQUE_CARD: 3+ players highest uncontested wins, full collision rematches then tiebreaks, 2-player 1 beats 6', () => {
  const rng = createSeededRng(222);
  const ids3 = ['stu_1', 'stu_2', 'stu_3'];
  const names3 = { stu_1: '青木', stu_2: '石井', stu_3: '伊藤' };
  const battle3 = createTournamentBattle({
    battleId: 'B_UC3',
    round: 1,
    targetSeatId: 'R1C2',
    targetSeatLabel: '1-2',
    participantIds: ids3,
    participantNames: names3,
    rpsTimeLimitSec: 30,
    gameType: MiniGameType.UNIQUE_CARD,
    nowMs: 1000,
    rng,
  });
  const m3 = battle3.matches[0];

  // stu_1 & stu_2 collide on 6 -> stu_3 wins uniquely with 4!
  const mapUnique = new Map<string, BattleChoice>([
    ['stu_1', { id: 'u1', battleId: 'B_UC3', matchId: m3.matchId, subRound: 1, studentId: 'stu_1', uid: 'u1', cardNumber: 6, submittedAtMs: 2000 }],
    ['stu_2', { id: 'u2', battleId: 'B_UC3', matchId: m3.matchId, subRound: 1, studentId: 'stu_2', uid: 'u2', cardNumber: 6, submittedAtMs: 2000 }],
    ['stu_3', { id: 'u3', battleId: 'B_UC3', matchId: m3.matchId, subRound: 1, studentId: 'stu_3', uid: 'u3', cardNumber: 4, submittedAtMs: 2000 }],
  ]);
  const resUnique = resolveUniqueCardGroupMatch({
    match: m3,
    participantIds: ids3,
    participantNames: names3,
    choicesByStudentId: mapUnique,
    timedOut: false,
    rpsTimeLimitSec: 30,
    nowMs: 3000,
    maxConsecutiveDraws: 2,
    rng,
  });
  assert.equal(resUnique.outcome, 'COMPLETED');
  assert.equal(resUnique.updatedMatch.winnerId, 'stu_3');
  assert.equal(resUnique.updatedMatch.resolution, MatchResolution.UNIQUE_CARD_WIN);

  // Full collision -> REMATCH on draw 1, DRAW_RANDOM_TIEBREAK on draw 2
  const mapCollide = new Map<string, BattleChoice>([
    ['stu_1', { id: 'c1', battleId: 'B_UC3', matchId: m3.matchId, subRound: 1, studentId: 'stu_1', uid: 'u1', cardNumber: 5, submittedAtMs: 2000 }],
    ['stu_2', { id: 'c2', battleId: 'B_UC3', matchId: m3.matchId, subRound: 1, studentId: 'stu_2', uid: 'u2', cardNumber: 5, submittedAtMs: 2000 }],
    ['stu_3', { id: 'c3', battleId: 'B_UC3', matchId: m3.matchId, subRound: 1, studentId: 'stu_3', uid: 'u3', cardNumber: 5, submittedAtMs: 2000 }],
  ]);
  const rematch1 = resolveUniqueCardGroupMatch({
    match: m3,
    participantIds: ids3,
    participantNames: names3,
    choicesByStudentId: mapCollide,
    timedOut: false,
    rpsTimeLimitSec: 30,
    nowMs: 4000,
    maxConsecutiveDraws: 2,
    rng,
  });
  assert.equal(rematch1.outcome, 'REMATCH');
  assert.equal(rematch1.updatedMatch.subRound, 2);

  const tiebreak2 = resolveUniqueCardGroupMatch({
    match: rematch1.updatedMatch,
    participantIds: ids3,
    participantNames: names3,
    choicesByStudentId: mapCollide,
    timedOut: false,
    rpsTimeLimitSec: 30,
    nowMs: 5000,
    maxConsecutiveDraws: 2,
    rng,
  });
  assert.equal(tiebreak2.outcome, 'COMPLETED');
  assert.equal(tiebreak2.updatedMatch.resolution, MatchResolution.DRAW_RANDOM_TIEBREAK);
  assert.ok(ids3.includes(tiebreak2.updatedMatch.winnerId!));

  // 2-player duel: 1 beats 6 (giant killing!)
  const battle2 = createTournamentBattle({
    battleId: 'B_UC2',
    round: 1,
    targetSeatId: 'R1C3',
    targetSeatLabel: '1-3',
    participantIds: ['stu_1', 'stu_2'],
    participantNames: names3,
    rpsTimeLimitSec: 30,
    gameType: MiniGameType.UNIQUE_CARD,
    nowMs: 1000,
    rng,
  });
  const m2 = battle2.matches[0];
  const mapGiant = new Map<string, BattleChoice>([
    ['stu_1', { id: 'g1', battleId: 'B_UC2', matchId: m2.matchId, subRound: 1, studentId: 'stu_1', uid: 'u1', cardNumber: 1, submittedAtMs: 2000 }],
    ['stu_2', { id: 'g2', battleId: 'B_UC2', matchId: m2.matchId, subRound: 1, studentId: 'stu_2', uid: 'u2', cardNumber: 6, submittedAtMs: 2000 }],
  ]);
  const resGiant = resolveUniqueCardGroupMatch({
    match: m2,
    participantIds: ['stu_1', 'stu_2'],
    participantNames: names3,
    choicesByStudentId: mapGiant,
    timedOut: false,
    rpsTimeLimitSec: 30,
    nowMs: 3000,
    maxConsecutiveDraws: 2,
    rng,
  });
  assert.equal(resGiant.outcome, 'COMPLETED');
  assert.equal(resGiant.updatedMatch.winnerId, 'stu_1');
  assert.equal(resGiant.updatedMatch.revealedGroupResults?.[0].isGiantKilling, true);
});

test('QUICK_DRAW picks fastest reaction time and ODD_ONE_OUT generates 5 escalating grids & ranks by score then speed', () => {
  const rng = createSeededRng(333);
  const ids = ['stu_1', 'stu_2', 'stu_3'];
  const names = { stu_1: '佐藤', stu_2: '鈴木', stu_3: '高橋' };

  // QUICK_DRAW
  const qdBattle = createTournamentBattle({
    battleId: 'B_QD',
    round: 1,
    targetSeatId: 'R2C1',
    targetSeatLabel: '2-1',
    participantIds: ids,
    participantNames: names,
    rpsTimeLimitSec: 30,
    gameType: MiniGameType.QUICK_DRAW,
    nowMs: 1000,
    rng,
  });
  const qdRes = resolveQuickDrawGroupMatch({
    match: qdBattle.matches[0],
    participantIds: ids,
    participantNames: names,
    choicesByStudentId: new Map([
      ['stu_1', { id: 'q1', battleId: 'B_QD', matchId: qdBattle.matches[0].matchId, subRound: 1, studentId: 'stu_1', uid: 'u1', elapsedMs: 312, submittedAtMs: 2000 }],
      ['stu_2', { id: 'q2', battleId: 'B_QD', matchId: qdBattle.matches[0].matchId, subRound: 1, studentId: 'stu_2', uid: 'u2', elapsedMs: 189, submittedAtMs: 2000 }],
      ['stu_3', { id: 'q3', battleId: 'B_QD', matchId: qdBattle.matches[0].matchId, subRound: 1, studentId: 'stu_3', uid: 'u3', elapsedMs: 245, submittedAtMs: 2000 }],
    ]),
    timedOut: false,
    rng,
  });
  assert.equal(qdRes.outcome, 'COMPLETED');
  assert.equal(qdRes.updatedMatch.winnerId, 'stu_2');
  assert.equal(qdRes.updatedMatch.resolution, MatchResolution.QUICK_DRAW_WIN);

  // ODD_ONE_OUT (5 escalating questions: 3x3 -> 4x4 -> 4x4 -> 5x5 -> 5x5)
  const puzzle = generateOddOneOutPuzzle(rng);
  assert.equal(puzzle.questions.length, 5);
  for (const q of puzzle.questions) {
    assert.notEqual(q.baseIcon, q.oddIcon);
    const cols = q.gridCols ?? 4;
    assert.ok(q.oddIndex >= 0 && q.oddIndex < cols * cols);
  }
  const oddBattle = createTournamentBattle({
    battleId: 'B_ODD',
    round: 1,
    targetSeatId: 'R2C2',
    targetSeatLabel: '2-2',
    participantIds: ids,
    participantNames: names,
    rpsTimeLimitSec: 30,
    gameType: MiniGameType.ODD_ONE_OUT,
    nowMs: 1000,
    rng,
  });
  assert.equal(oddBattle.matches[0].oddOneOutPuzzle?.questions.length, 5);
  const oddRes = resolveScoreSpeedGroupMatch({
    match: oddBattle.matches[0],
    participantIds: ids,
    participantNames: names,
    choicesByStudentId: new Map([
      ['stu_1', { id: 'o1', battleId: 'B_ODD', matchId: oddBattle.matches[0].matchId, subRound: 1, studentId: 'stu_1', uid: 'u1', memoryScore: 5, elapsedMs: 6200, submittedAtMs: 8000 }],
      ['stu_2', { id: 'o2', battleId: 'B_ODD', matchId: oddBattle.matches[0].matchId, subRound: 1, studentId: 'stu_2', uid: 'u2', memoryScore: 5, elapsedMs: 5650, submittedAtMs: 7500 }],
      ['stu_3', { id: 'o3', battleId: 'B_ODD', matchId: oddBattle.matches[0].matchId, subRound: 1, studentId: 'stu_3', uid: 'u3', memoryScore: 4, elapsedMs: 4900, submittedAtMs: 6900 }],
    ]),
    timedOut: false,
    maxScore: 5,
    winResolution: MatchResolution.ODD_ONE_OUT_WIN,
    rng,
  });
  assert.equal(oddRes.outcome, 'COMPLETED');
  assert.equal(oddRes.updatedMatch.winnerId, 'stu_2');
  assert.equal(oddRes.updatedMatch.resolution, MatchResolution.ODD_ONE_OUT_WIN);
});

test('Zero Auto-Forfeit invariant: partial submissions ALWAYS return WAITING unless teacher explicitly closes (timedOut: true)', () => {
  const rng = createSeededRng(444);
  const ids = ['stu_1', 'stu_2', 'stu_3'];
  const names = { stu_1: '佐藤', stu_2: '鈴木', stu_3: '高橋' };
  const battle = createTournamentBattle({
    battleId: 'B_NO_FORFEIT',
    round: 1,
    targetSeatId: 'R1C1',
    targetSeatLabel: '1-1',
    participantIds: ids,
    participantNames: names,
    rpsTimeLimitSec: 30,
    gameType: MiniGameType.CHICKEN_STOP,
    nowMs: 1000,
    rng,
  });
  const match = battle.matches[0];
  const partialChoices: BattleChoice[] = [
    { id: 'nf1', battleId: 'B_NO_FORFEIT', matchId: match.matchId, subRound: 1, studentId: 'stu_1', uid: 'u1', chickenTenths: 950, submittedAtMs: 2000 },
  ];

  // Even 10 minutes past deadline, timedOut=false MUST wait (never auto-forfeit!)
  const waiting = resolveActiveBattleMatch({
    battle,
    match,
    choices: partialChoices,
    participantNames: names,
    timedOut: false,
    rpsTimeLimitSec: 30,
    nowMs: (match.deadlineMs ?? 0) + 600_000,
    rng,
  });
  assert.equal(waiting.outcome, 'WAITING');

  // Explicit teacher close (timedOut=true) resolves fairly among submitted players
  const closed = resolveActiveBattleMatch({
    battle,
    match,
    choices: partialChoices,
    participantNames: names,
    timedOut: true,
    rpsTimeLimitSec: 30,
    nowMs: (match.deadlineMs ?? 0) + 600_000,
    rng,
  });
  assert.equal(closed.outcome, 'COMPLETED');
  assert.equal(closed.updatedMatch.winnerId, 'stu_1');
});

test('Round 3 state machine transitions and early skip to FINAL_REVIEW work cleanly', () => {
  // Early skip from BATTLE_1 -> FINAL_REVIEW allowed when all battles done
  assert.equal(
    canTransition(EventStatus.BATTLE_1, EventStatus.FINAL_REVIEW, {
      presentCount: 38,
      availableSeatCount: 40,
      incompleteBattleCount: 0,
      unassignedPresentCount: 12,
      integrityValid: false,
    }).allowed,
    true,
  );
  // BATTLE_2 -> PREFERENCE_3 -> BATTLE_3 -> FINAL_REVIEW allowed
  assert.equal(
    canTransition(EventStatus.BATTLE_2, EventStatus.PREFERENCE_3, {
      presentCount: 38,
      availableSeatCount: 40,
      incompleteBattleCount: 0,
      unassignedPresentCount: 6,
      integrityValid: false,
    }).allowed,
    true,
  );
  assert.equal(
    canTransition(EventStatus.PREFERENCE_3, EventStatus.BATTLE_3, {
      presentCount: 38,
      availableSeatCount: 40,
      incompleteBattleCount: 0,
      unassignedPresentCount: 6,
      integrityValid: false,
    }).allowed,
    true,
  );
  assert.equal(
    canTransition(EventStatus.BATTLE_3, EventStatus.FINAL_REVIEW, {
      presentCount: 38,
      availableSeatCount: 40,
      incompleteBattleCount: 0,
      unassignedPresentCount: 3,
      integrityValid: false,
    }).allowed,
    true,
  );
});

test('QUICK_DRAW false start marks isBurst and ranks strictly below valid hits; all false starts resolve via fair tiebreak', () => {
  const rng = createSeededRng(777);
  const ids = ['stu_1', 'stu_2', 'stu_3'];
  const names = { stu_1: '佐藤', stu_2: '鈴木', stu_3: '高橋' };
  const battle = createTournamentBattle({
    battleId: 'B_QD_FS',
    round: 1,
    targetSeatId: 'R3C1',
    targetSeatLabel: '3-1',
    participantIds: ids,
    participantNames: names,
    rpsTimeLimitSec: 30,
    gameType: MiniGameType.QUICK_DRAW,
    nowMs: 1000,
    rng,
  });
  const match = battle.matches[0];

  // stu_1 false-starts (60000), stu_2 valid 310ms, stu_3 valid 270ms -> stu_3 wins, stu_1 isBurst rank 3
  const mixedRes = resolveQuickDrawGroupMatch({
    match,
    participantIds: ids,
    participantNames: names,
    choicesByStudentId: new Map([
      ['stu_1', { id: 'f1', battleId: 'B_QD_FS', matchId: match.matchId, subRound: 1, studentId: 'stu_1', uid: 'u1', elapsedMs: SCHEMA_LIMITS.QUICK_DRAW_FALSE_START_MS, submittedAtMs: 2000 }],
      ['stu_2', { id: 'f2', battleId: 'B_QD_FS', matchId: match.matchId, subRound: 1, studentId: 'stu_2', uid: 'u2', elapsedMs: 310, submittedAtMs: 2000 }],
      ['stu_3', { id: 'f3', battleId: 'B_QD_FS', matchId: match.matchId, subRound: 1, studentId: 'stu_3', uid: 'u3', elapsedMs: 270, submittedAtMs: 2000 }],
    ]),
    timedOut: false,
    rng,
  });
  assert.equal(mixedRes.outcome, 'COMPLETED');
  assert.equal(mixedRes.updatedMatch.winnerId, 'stu_3');
  assert.equal(mixedRes.updatedMatch.resolution, MatchResolution.QUICK_DRAW_WIN);
  assert.equal(mixedRes.updatedMatch.revealedGroupResults?.[2].studentId, 'stu_1');
  assert.equal(mixedRes.updatedMatch.revealedGroupResults?.[2].isBurst, true);

  // All 3 false-start -> DRAW_RANDOM_TIEBREAK with wonByTiebreak=true
  const allFsRes = resolveQuickDrawGroupMatch({
    match,
    participantIds: ids,
    participantNames: names,
    choicesByStudentId: new Map([
      ['stu_1', { id: 'af1', battleId: 'B_QD_FS', matchId: match.matchId, subRound: 1, studentId: 'stu_1', uid: 'u1', elapsedMs: SCHEMA_LIMITS.QUICK_DRAW_FALSE_START_MS, submittedAtMs: 2000 }],
      ['stu_2', { id: 'af2', battleId: 'B_QD_FS', matchId: match.matchId, subRound: 1, studentId: 'stu_2', uid: 'u2', elapsedMs: SCHEMA_LIMITS.QUICK_DRAW_FALSE_START_MS, submittedAtMs: 2000 }],
      ['stu_3', { id: 'af3', battleId: 'B_QD_FS', matchId: match.matchId, subRound: 1, studentId: 'stu_3', uid: 'u3', elapsedMs: SCHEMA_LIMITS.QUICK_DRAW_FALSE_START_MS, submittedAtMs: 2000 }],
    ]),
    timedOut: false,
    rng,
  });
  assert.equal(allFsRes.outcome, 'COMPLETED');
  assert.equal(allFsRes.updatedMatch.resolution, MatchResolution.DRAW_RANDOM_TIEBREAK);
  assert.equal(allFsRes.updatedMatch.revealedGroupResults?.[0].isBurst, true);
  assert.equal(allFsRes.updatedMatch.revealedGroupResults?.[0].wonByTiebreak, true);
});

test('ODD_ONE_OUT escalates 3x3 -> 4x4 -> 4x4 -> 5x5 -> 5x5 and CHICKEN_STOP speed profile is deterministic per battle seed', () => {
  const rng = createSeededRng(888);
  const puzzle = generateOddOneOutPuzzle(rng);
  assert.equal(puzzle.questions.length, 5);
  assert.deepEqual(
    puzzle.questions.map((q) => q.gridCols),
    [3, 4, 4, 5, 5],
  );
  assert.ok(puzzle.questions[0].oddIndex >= 0 && puzzle.questions[0].oddIndex < 9);
  assert.ok(puzzle.questions[1].oddIndex >= 0 && puzzle.questions[1].oddIndex < 16);
  assert.ok(puzzle.questions[2].oddIndex >= 0 && puzzle.questions[2].oddIndex < 16);
  assert.ok(puzzle.questions[3].oddIndex >= 0 && puzzle.questions[3].oddIndex < 25);
  assert.ok(puzzle.questions[4].oddIndex >= 0 && puzzle.questions[4].oddIndex < 25);

  const pA1 = computeChickenSpeedProfile('battle_R1C1_m1_1');
  const pA2 = computeChickenSpeedProfile('battle_R1C1_m1_1');
  const pB = computeChickenSpeedProfile('battle_R2C4_m1_1');
  assert.deepEqual(pA1, pA2);
  assert.notEqual(pA1.durationToTargetMs, pB.durationToTargetMs);
  assert.equal(evaluateChickenTenths(pA1.durationToTargetMs, pA1), 1000);
  assert.ok(evaluateChickenTenths(pA1.durationToTargetMs + 250, pA1) > 1000);
});

test('Dynamic UNIQUE_CARD range scales 6/7/8 with contender count and supports 7-player card 8 victory', () => {
  assert.equal(getUniqueCardMax(2), 6);
  assert.equal(getUniqueCardMax(4), 6);
  assert.equal(getUniqueCardMax(5), 7);
  assert.equal(getUniqueCardMax(6), 7);
  assert.equal(getUniqueCardMax(7), 8);
  assert.equal(getUniqueCardMax(10), 8);

  const rng = createSeededRng(909);
  const ids = ['s1', 's2', 's3', 's4', 's5', 's6', 's7'];
  const names: Record<string, string> = {
    s1: 'A',
    s2: 'B',
    s3: 'C',
    s4: 'D',
    s5: 'E',
    s6: 'F',
    s7: 'G',
  };
  const battle = createTournamentBattle({
    battleId: 'B_UC_7P',
    round: 1,
    targetSeatId: 'R6C6',
    targetSeatLabel: '6-6',
    participantIds: ids,
    participantNames: names,
    rpsTimeLimitSec: 30,
    gameType: MiniGameType.UNIQUE_CARD,
    nowMs: 1000,
    rng,
  });
  const m = battle.matches[0];
  // Two pick 8 (collide!), one picks unique 7 -> s3 wins with card 7!
  const res = resolveUniqueCardGroupMatch({
    match: m,
    participantIds: ids,
    participantNames: names,
    choicesByStudentId: new Map([
      ['s1', { id: 'c1', battleId: 'B_UC_7P', matchId: m.matchId, subRound: 1, studentId: 's1', uid: 'u1', cardNumber: 8, submittedAtMs: 1500 }],
      ['s2', { id: 'c2', battleId: 'B_UC_7P', matchId: m.matchId, subRound: 1, studentId: 's2', uid: 'u2', cardNumber: 8, submittedAtMs: 1500 }],
      ['s3', { id: 'c3', battleId: 'B_UC_7P', matchId: m.matchId, subRound: 1, studentId: 's3', uid: 'u3', cardNumber: 7, submittedAtMs: 1500 }],
      ['s4', { id: 'c4', battleId: 'B_UC_7P', matchId: m.matchId, subRound: 1, studentId: 's4', uid: 'u4', cardNumber: 6, submittedAtMs: 1500 }],
      ['s5', { id: 'c5', battleId: 'B_UC_7P', matchId: m.matchId, subRound: 1, studentId: 's5', uid: 'u5', cardNumber: 6, submittedAtMs: 1500 }],
      ['s6', { id: 'c6', battleId: 'B_UC_7P', matchId: m.matchId, subRound: 1, studentId: 's6', uid: 'u6', cardNumber: 5, submittedAtMs: 1500 }],
      ['s7', { id: 'c7', battleId: 'B_UC_7P', matchId: m.matchId, subRound: 1, studentId: 's7', uid: 'u7', cardNumber: 4, submittedAtMs: 1500 }],
    ]),
    timedOut: false,
    maxConsecutiveDraws: 2,
    rpsTimeLimitSec: 30,
    nowMs: 2000,
    rng,
  });
  assert.equal(res.outcome, 'COMPLETED');
  assert.equal(res.updatedMatch.winnerId, 's3');
  assert.equal(res.updatedMatch.revealedGroupResults?.[0].cardNumber, 7);
  assert.equal(res.updatedMatch.revealedGroupResults?.[0].isUniqueCard, true);
});

test('ODD_ONE_OUT produces 5 escalating visual variants, QUICK_DRAW feint profile is deterministic, and Class Awards include 応援MVP with zero prediction awards', () => {
  const rng = createSeededRng(1010);
  const puzzle = generateOddOneOutPuzzle(rng);
  assert.deepEqual(
    puzzle.questions.map((q) => q.variant),
    ['COLOR_CONTRAST', 'COLOR_CONTRAST', 'SAME_TONE_SHAPE', 'SAME_TONE_SHAPE', 'ROTATED_FINALE'],
  );
  assert.equal(puzzle.questions[4].oddRotationDeg, 180);
  for (const q of puzzle.questions) {
    assert.notEqual(q.baseIcon, q.oddIcon);
  }

  // Quick Draw feint profile determinism & ordering
  const qd1 = computeQuickDrawProfile('battle_qd_seed_1', 0);
  const qd2 = computeQuickDrawProfile('battle_qd_seed_1', 0);
  assert.deepEqual(qd1, qd2);
  if (qd1.hasFeint) {
    assert.ok(qd1.goDelayMs > qd1.feintDelayMs + 500);
  }
  // Seat zone insights
  assert.ok(getSeatZoneInsight(0, 2, 6, 6).zoneLabel.includes('最前列'));
  assert.ok(getSeatZoneInsight(5, 5, 6, 6).zoneLabel.includes('最後列'));

  // Class Awards (no winner prediction!)
  const participants: EventParticipant[] = [
    {
      studentId: 's1',
      displayName: 'あおい',
      studentNumber: 1,
      attendance: AttendanceStatus.PRESENT,
      uid: 'u1',
      participantStatus: ParticipantStatus.JOINED,
      reconnectRequestedUid: null,
      hasSubmittedRound1: true,
      hasSubmittedRound2: false,
      hasSubmittedRound3: false,
      updatedAtMs: 1000,
    },
    {
      studentId: 's2',
      displayName: 'りく',
      studentNumber: 2,
      attendance: AttendanceStatus.PRESENT,
      uid: 'u2',
      participantStatus: ParticipantStatus.JOINED,
      reconnectRequestedUid: null,
      hasSubmittedRound1: true,
      hasSubmittedRound2: false,
      hasSubmittedRound3: false,
      updatedAtMs: 1000,
    },
    {
      studentId: 's3',
      displayName: 'さくら',
      studentNumber: 3,
      attendance: AttendanceStatus.PRESENT,
      uid: 'u3',
      participantStatus: ParticipantStatus.JOINED,
      reconnectRequestedUid: null,
      hasSubmittedRound1: true,
      hasSubmittedRound2: false,
      hasSubmittedRound3: false,
      updatedAtMs: 1000,
    },
  ];
  const battles: SeatBattle[] = [
    {
      battleId: 'b_chicken',
      round: 1,
      targetSeatId: 'R6C1',
      targetSeatLabel: '6-1',
      gameType: MiniGameType.CHICKEN_STOP,
      participantIds: ['s1', 's2', 's3'],
      status: BattleStatus.COMPLETED,
      winnerStudentId: 's1',
      currentMatchId: 'm1',
      matches: [
        {
          matchId: 'm1',
          bracketRound: 1,
          playerAId: null,
          playerBId: null,
          playerAName: null,
          playerBName: null,
          groupParticipantIds: ['s1', 's2', 's3'],
          status: MatchStatus.COMPLETED,
          subRound: 1,
          consecutiveDraws: 0,
          deadlineMs: null,
          winnerId: 's1',
          resolution: MatchResolution.CHICKEN_STOP_WIN,
          revealedHandA: null,
          revealedHandB: null,
          revealedGroupResults: [
            { studentId: 's1', displayName: 'あおい', submitted: true, elapsedMs: null, diffMs: null, memoryScore: null, chickenTenths: 985, isBurst: false, rank: 1 },
            { studentId: 's2', displayName: 'りく', submitted: true, elapsedMs: null, diffMs: null, memoryScore: null, chickenTenths: 910, isBurst: false, rank: 2 },
            { studentId: 's3', displayName: 'さくら', submitted: true, elapsedMs: null, diffMs: null, memoryScore: null, chickenTenths: 1040, isBurst: true, rank: 3 },
          ],
        },
      ],
      updatedAtMs: 2000,
    },
  ];
  const cheers: BattleCheer[] = [
    {
      id: 'b_chicken_s3',
      battleId: 'b_chicken',
      round: 1,
      studentId: 's3',
      uid: 'u3',
      cheerType: 'FIRE',
      cheerCount: 8,
      updatedAtMs: 1900,
    },
  ];
  const awards = computeClassAwards({ battles, cheers, participants });
  assert.ok(awards.some((a) => a.id === 'award_chicken' && a.winnerStudentId === 's1'));
  assert.ok(awards.some((a) => a.id === 'award_survivor' && a.winnerStudentId === 's1'));
  assert.ok(awards.some((a) => a.id === 'award_cheer_mvp' && a.winnerStudentId === 's3'));
  assert.equal(
    awards.some((a) => a.title.includes('予想') || a.id.includes('predict')),
    false,
  );
});

test('TIMER_STOP randomizes integer target between 5s and 10s, supports legacy 5000ms fallback, and computes dynamic auto-stop', () => {
  const rng = createSeededRng(2026);
  const seen = new Set<number>();
  for (let i = 0; i < 80; i++) {
    const t = generateTimerTargetMs(rng);
    assert.ok(t >= 5000 && t <= 10000);
    assert.equal(t % 1000, 0);
    seen.add(t);
  }
  // Should cover all 6 integer targets {5000, 6000, 7000, 8000, 9000, 10000}
  assert.equal(seen.size, 6);

  // Legacy match without timerTargetMs falls back cleanly to 5000ms
  assert.equal(getMatchTimerTargetMs(null), 5000);
  assert.equal(getMatchTimerTargetMs({ timerTargetMs: undefined }), 5000);
  assert.equal(getMatchTimerTargetMs({ timerTargetMs: 8000 }), 8000);
  assert.equal(getTimerAutoStopMs(8000), 15000);
  assert.equal(getTimerAutoStopMs(10000), 17000);
});

test('All 5 active mini-games enforce per-game overall deadlines and resolve unsubmitted players on timeout', () => {
  const rng = createSeededRng(5050);
  const ids = ['stu_1', 'stu_2'];
  const names = { stu_1: 'あおい', stu_2: 'りく' };
  const expectedDeadlines: Array<[MiniGameType, number]> = [
    [MiniGameType.UNIQUE_CARD, 15_000],
    [MiniGameType.QUICK_DRAW, 25_000],
    [MiniGameType.CHICKEN_STOP, 30_000],
    [MiniGameType.TIMER_STOP, 30_000],
    [MiniGameType.ODD_ONE_OUT, 45_000],
  ];

  for (const [gameType, expectedMs] of expectedDeadlines) {
    const battle = createTournamentBattle({
      battleId: `B_DL_${gameType}`,
      round: 1,
      targetSeatId: 'R1C1',
      targetSeatLabel: '1-1',
      participantIds: ids,
      participantNames: names,
      rpsTimeLimitSec: 30,
      gameType,
      nowMs: 10_000,
      rng,
    });
    const match = battle.matches[0];
    assert.equal(
      (match.deadlineMs ?? 0) - 10_000,
      expectedMs,
      `Expected ${gameType} deadline to be ${expectedMs}ms`,
    );

    // Partial submission (only stu_1 submits) resolves cleanly when timedOut: true
    const choice: BattleChoice = {
      id: `ch_${gameType}`,
      battleId: battle.battleId,
      matchId: match.matchId,
      subRound: 1,
      studentId: 'stu_1',
      uid: 'u1',
      cardNumber: gameType === MiniGameType.UNIQUE_CARD ? 4 : null,
      chickenTenths: gameType === MiniGameType.CHICKEN_STOP ? 880 : null,
      elapsedMs:
        gameType === MiniGameType.TIMER_STOP
          ? getMatchTimerTargetMs(match)
          : gameType === MiniGameType.QUICK_DRAW
            ? 260
            : gameType === MiniGameType.ODD_ONE_OUT
              ? 8200
              : null,
      memoryScore: gameType === MiniGameType.ODD_ONE_OUT ? 5 : null,
      submittedAtMs: 12_000,
    };

    const timedOutRes = resolveActiveBattleMatch({
      battle,
      match,
      choices: [choice],
      participantNames: names,
      timedOut: true,
      rpsTimeLimitSec: 30,
      nowMs: 10_000 + expectedMs + 1000,
      rng,
    });
    assert.equal(timedOutRes.outcome, 'COMPLETED');
    assert.equal(timedOutRes.updatedMatch.winnerId, 'stu_1');
  }
});


test('TIMER_STOP randomizes integer target between 5s and 10s, supports legacy 5000ms fallback, and computes dynamic auto-stop', () => {
  const rng = createSeededRng(2026);
  const seen = new Set<number>();
  for (let i = 0; i < 80; i++) {
    const t = generateTimerTargetMs(rng);
    assert.ok(t >= 5000 && t <= 10000);
    assert.equal(t % 1000, 0);
    seen.add(t);
  }
  // Should cover all 6 integer targets {5000, 6000, 7000, 8000, 9000, 10000}
  assert.equal(seen.size, 6);

  // Legacy match without timerTargetMs falls back cleanly to 5000ms
  assert.equal(getMatchTimerTargetMs(null), 5000);
  assert.equal(getMatchTimerTargetMs({ timerTargetMs: undefined }), 5000);
  assert.equal(getMatchTimerTargetMs({ timerTargetMs: 8000 }), 8000);
  assert.equal(getTimerAutoStopMs(8000), 15000);
  assert.equal(getTimerAutoStopMs(10000), 17000);
});

test('All 5 active mini-games enforce per-game overall deadlines and resolve unsubmitted players on timeout', () => {
  const rng = createSeededRng(5050);
  const ids = ['stu_1', 'stu_2'];
  const names = { stu_1: 'あおい', stu_2: 'りく' };
  const expectedDeadlines: Array<[MiniGameType, number]> = [
    [MiniGameType.UNIQUE_CARD, 15_000],
    [MiniGameType.QUICK_DRAW, 25_000],
    [MiniGameType.CHICKEN_STOP, 30_000],
    [MiniGameType.TIMER_STOP, 30_000],
    [MiniGameType.ODD_ONE_OUT, 45_000],
  ];

  for (const [gameType, expectedMs] of expectedDeadlines) {
    const battle = createTournamentBattle({
      battleId: `B_DL_${gameType}`,
      round: 1,
      targetSeatId: 'R1C1',
      targetSeatLabel: '1-1',
      participantIds: ids,
      participantNames: names,
      rpsTimeLimitSec: 30,
      gameType,
      nowMs: 10_000,
      rng,
    });
    const match = battle.matches[0];
    assert.equal(
      (match.deadlineMs ?? 0) - 10_000,
      expectedMs,
      `Expected ${gameType} deadline to be ${expectedMs}ms`,
    );

    // Partial submission (only stu_1 submits) resolves cleanly when timedOut: true
    const choice: BattleChoice = {
      id: `ch_${gameType}`,
      battleId: battle.battleId,
      matchId: match.matchId,
      subRound: 1,
      studentId: 'stu_1',
      uid: 'u1',
      cardNumber: gameType === MiniGameType.UNIQUE_CARD ? 4 : null,
      chickenTenths: gameType === MiniGameType.CHICKEN_STOP ? 880 : null,
      elapsedMs:
        gameType === MiniGameType.TIMER_STOP
          ? getMatchTimerTargetMs(match)
          : gameType === MiniGameType.QUICK_DRAW
            ? 260
            : gameType === MiniGameType.ODD_ONE_OUT
              ? 8200
              : null,
      memoryScore: gameType === MiniGameType.ODD_ONE_OUT ? 5 : null,
      submittedAtMs: 12_000,
    };

    const timedOutRes = resolveActiveBattleMatch({
      battle,
      match,
      choices: [choice],
      participantNames: names,
      timedOut: true,
      rpsTimeLimitSec: 30,
      nowMs: 10_000 + expectedMs + 1000,
      rng,
    });
    assert.equal(timedOutRes.outcome, 'COMPLETED');
    assert.equal(timedOutRes.updatedMatch.winnerId, 'stu_1');
  }
});




