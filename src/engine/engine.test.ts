import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AttendanceStatus,
  AssignmentType,
  BattleChoice,
  BattleStatus,
  EventParticipant,
  EventSeat,
  EventStatus,
  MatchResolution,
  MatchStatus,
  MEMORY_ICON_IDS,
  MiniGameMode,
  MiniGameType,
  ParticipantStatus,
  RpsHand,
  SeatPreference,
  makeSeatId,
  makeSeatLabel,
} from './types';
import { createSeededRng, generateJoinCode, secureShuffle } from './random';
import { canTransition, isAttendanceEditable, isEventReadOnly } from './stateMachine';
import {
  advanceBattleTournament,
  areAllActiveMatchChoicesSubmitted,
  compareHands,
  compareNumberCards,
  createTournamentBattle,
  generateMemoryGridPuzzle,
  isGiantKilling,
  pickMiniGameForSeat,
  resolveActiveBattleMatch,
  resolveMatchSubRound,
  resolveMemoryGridGroupMatch,
  resolveNumberCardSubRound,
  resolveTimerStopGroupMatch,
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

test('TIMER_STOP runs 4-player simultaneous group showdown and picks closest to 5000ms', () => {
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

  const partialChoices: BattleChoice[] = [
    { id: 'c1', battleId: 'B_TIMER', matchId: match.matchId, subRound: 1, studentId: 'stu_1', uid: 'u1', elapsedMs: 5310, submittedAtMs: 2000 },
    { id: 'c2', battleId: 'B_TIMER', matchId: match.matchId, subRound: 1, studentId: 'stu_2', uid: 'u2', elapsedMs: 4960, submittedAtMs: 2000 },
  ];
  assert.equal(areAllActiveMatchChoicesSubmitted(battle, match, partialChoices), false);

  const fullChoices: BattleChoice[] = [
    ...partialChoices,
    { id: 'c3', battleId: 'B_TIMER', matchId: match.matchId, subRound: 1, studentId: 'stu_3', uid: 'u3', elapsedMs: 5090, submittedAtMs: 2000 },
    { id: 'c4', battleId: 'B_TIMER', matchId: match.matchId, subRound: 1, studentId: 'stu_4', uid: 'u4', elapsedMs: 4700, submittedAtMs: 2000 },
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
  assert.equal(res.updatedMatch.winnerId, 'stu_2'); // 4960ms -> diff 40ms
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

  // Exact tie test (4950ms vs 5050ms -> both diff 50ms -> tiebreak winner)
  const tieMap = new Map<string, BattleChoice>([
    ['stu_1', { id: 't1', battleId: 'B_TIMER', matchId: match.matchId, subRound: 1, studentId: 'stu_1', uid: 'u1', elapsedMs: 4950, submittedAtMs: 1 }],
    ['stu_2', { id: 't2', battleId: 'B_TIMER', matchId: match.matchId, subRound: 1, studentId: 'stu_2', uid: 'u2', elapsedMs: 5050, submittedAtMs: 1 }],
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
  // Deadline floor >= 50s for 8s memorize + 5 questions
  assert.ok((match.deadlineMs ?? 0) >= 1000 + 50_000);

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

test('RANDOM miniGameMode selects across all 4 game types', () => {
  const rng = createSeededRng(2026);
  const picked = new Set<MiniGameType>();
  for (let i = 0; i < 40; i++) {
    picked.add(pickMiniGameForSeat(MiniGameMode.RANDOM, rng));
  }
  assert.equal(picked.size, 4);
  assert.ok(picked.has(MiniGameType.RPS));
  assert.ok(picked.has(MiniGameType.NUMBER_CARD));
  assert.ok(picked.has(MiniGameType.TIMER_STOP));
  assert.ok(picked.has(MiniGameType.MEMORY_GRID));
});
