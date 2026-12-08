import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolvePreferencesRound,
  runFinalRandomAssignment,
  verifyDataIntegrity,
} from './allocation';
import {
  advanceBattleTournament,
  resolveActiveBattleMatch,
} from './rps';
import { canTransition } from './stateMachine';
import {
  AssignmentType,
  AttendanceStatus,
  BattleChoice,
  BattleStatus,
  EventParticipant,
  EventSeat,
  EventStatus,
  makeSeatId,
  makeSeatLabel,
  makeSelfEntryStudentId,
  MiniGameMode,
  MiniGameType,
  normalizeStudentNumberInput,
  ParticipantStatus,
  RegistrationMode,
  RpsHand,
  SeatAssignment,
  SeatBattle,
  SeatPreference,
} from './types';
import { formatUserErrorMessage } from '../utils/errorFormat';

function makeSeededRng(seedStart: number) {
  let s = seedStart >>> 0;
  return (max: number): number => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s % max;
  };
}

function createClassroomSeats(rows: number, cols: number, disabledSeatIds: string[] = []): EventSeat[] {
  const disabledSet = new Set(disabledSeatIds);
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

function createParticipants(
  count: number,
  mode: RegistrationMode,
  absentIndices: number[] = [],
): EventParticipant[] {
  const absentSet = new Set(absentIndices);
  const list: EventParticipant[] = [];
  for (let i = 1; i <= count; i++) {
    const isAbsent = absentSet.has(i);
    list.push({
      studentId: mode === RegistrationMode.SELF_ENTRY ? makeSelfEntryStudentId(i) : `stu_${String(i).padStart(3, '0')}`,
      displayName: `生徒 ${i}`,
      studentNumber: i,
      attendance: isAbsent ? AttendanceStatus.ABSENT : AttendanceStatus.PRESENT,
      uid: isAbsent ? null : `uid_${i}`,
      participantStatus: isAbsent ? ParticipantStatus.NOT_JOINED : ParticipantStatus.JOINED,
      reconnectRequestedUid: null,
      hasSubmittedRound1: false,
      hasSubmittedRound2: false,
      updatedAtMs: 1000 + i,
    });
  }
  return list;
}

function applyAssignmentsToSeats(seats: EventSeat[], assignments: SeatAssignment[]): EventSeat[] {
  const bySeat = new Map(assignments.map((a) => [a.seatId, a]));
  return seats.map((s) => {
    const a = bySeat.get(s.seatId);
    if (!a) return s;
    return {
      ...s,
      assignedStudentId: a.studentId,
      assignedStudentName: a.displayName,
      assignmentType: a.assignmentType,
    };
  });
}

function playBattleToCompletion(params: {
  battle: SeatBattle;
  participantNames: Record<string, string>;
  rng: (max: number) => number;
  forceDoubleForfeit?: boolean;
  forceThreeDraws?: boolean;
}): SeatBattle {
  let current = params.battle;
  let nowMs = 10_000;
  let safetyCounter = 0;

  while (current.status !== BattleStatus.COMPLETED) {
    safetyCounter += 1;
    assert.ok(safetyCounter < 500, `Infinite battle loop detected for ${current.battleId}`);
    const match = current.matches.find((m) => m.matchId === current.currentMatchId);
    assert.ok(match, `Missing active match ${current.currentMatchId}`);

    const choices: BattleChoice[] = [];
    if (!params.forceDoubleForfeit) {
      if (current.gameType === MiniGameType.RPS) {
        const hands = [RpsHand.ROCK, RpsHand.SCISSORS, RpsHand.PAPER];
        const handA = params.forceThreeDraws ? RpsHand.ROCK : hands[params.rng(3)];
        const handB = params.forceThreeDraws ? RpsHand.ROCK : hands[params.rng(3)];
        choices.push(
          {
            id: `${current.battleId}_${match.matchId}_s${match.subRound}_${match.playerAId}`,
            battleId: current.battleId,
            matchId: match.matchId,
            subRound: match.subRound,
            studentId: match.playerAId!,
            uid: `u_${match.playerAId}`,
            hand: handA,
            submittedAtMs: nowMs,
          },
          {
            id: `${current.battleId}_${match.matchId}_s${match.subRound}_${match.playerBId}`,
            battleId: current.battleId,
            matchId: match.matchId,
            subRound: match.subRound,
            studentId: match.playerBId!,
            uid: `u_${match.playerBId}`,
            hand: handB,
            submittedAtMs: nowMs,
          },
        );
      } else if (current.gameType === MiniGameType.NUMBER_CARD) {
        const cardA = params.forceThreeDraws ? 3 : 1 + params.rng(5);
        const cardB = params.forceThreeDraws ? 3 : 1 + params.rng(5);
        choices.push(
          {
            id: `${current.battleId}_${match.matchId}_s${match.subRound}_${match.playerAId}`,
            battleId: current.battleId,
            matchId: match.matchId,
            subRound: match.subRound,
            studentId: match.playerAId!,
            uid: `u_${match.playerAId}`,
            cardNumber: cardA,
            submittedAtMs: nowMs,
          },
          {
            id: `${current.battleId}_${match.matchId}_s${match.subRound}_${match.playerBId}`,
            battleId: current.battleId,
            matchId: match.matchId,
            subRound: match.subRound,
            studentId: match.playerBId!,
            uid: `u_${match.playerBId}`,
            cardNumber: cardB,
            submittedAtMs: nowMs,
          },
        );
      } else if (current.gameType === MiniGameType.CHICKEN_STOP) {
        const ids = match.groupParticipantIds ?? current.participantIds;
        for (const pid of ids) {
          choices.push({
            id: `${current.battleId}_${match.matchId}_s${match.subRound}_${pid}`,
            battleId: current.battleId,
            matchId: match.matchId,
            subRound: match.subRound,
            studentId: pid,
            uid: `u_${pid}`,
            chickenTenths: 750 + params.rng(450), // 75.0%..119.9%
            submittedAtMs: nowMs,
          });
        }
      } else if (current.gameType === MiniGameType.UNIQUE_CARD) {
        const ids = match.groupParticipantIds ?? current.participantIds;
        for (const pid of ids) {
          choices.push({
            id: `${current.battleId}_${match.matchId}_s${match.subRound}_${pid}`,
            battleId: current.battleId,
            matchId: match.matchId,
            subRound: match.subRound,
            studentId: pid,
            uid: `u_${pid}`,
            cardNumber: params.forceThreeDraws ? 4 : 1 + params.rng(6),
            submittedAtMs: nowMs,
          });
        }
      } else if (current.gameType === MiniGameType.QUICK_DRAW) {
        const ids = match.groupParticipantIds ?? current.participantIds;
        for (const pid of ids) {
          choices.push({
            id: `${current.battleId}_${match.matchId}_s${match.subRound}_${pid}`,
            battleId: current.battleId,
            matchId: match.matchId,
            subRound: match.subRound,
            studentId: pid,
            uid: `u_${pid}`,
            elapsedMs: 140 + params.rng(500),
            submittedAtMs: nowMs,
          });
        }
      } else if (current.gameType === MiniGameType.ODD_ONE_OUT) {
        const ids = match.groupParticipantIds ?? current.participantIds;
        for (const pid of ids) {
          choices.push({
            id: `${current.battleId}_${match.matchId}_s${match.subRound}_${pid}`,
            battleId: current.battleId,
            matchId: match.matchId,
            subRound: match.subRound,
            studentId: pid,
            uid: `u_${pid}`,
            memoryScore: params.rng(4),
            elapsedMs: 2500 + params.rng(8000),
            submittedAtMs: nowMs,
          });
        }
      } else if (current.gameType === MiniGameType.TIMER_STOP) {
        const ids = match.groupParticipantIds ?? current.participantIds;
        for (const pid of ids) {
          choices.push({
            id: `${current.battleId}_${match.matchId}_s${match.subRound}_${pid}`,
            battleId: current.battleId,
            matchId: match.matchId,
            subRound: match.subRound,
            studentId: pid,
            uid: `u_${pid}`,
            elapsedMs: 3500 + params.rng(3000),
            submittedAtMs: nowMs,
          });
        }
      } else if (current.gameType === MiniGameType.MEMORY_GRID) {
        const ids = match.groupParticipantIds ?? current.participantIds;
        for (const pid of ids) {
          choices.push({
            id: `${current.battleId}_${match.matchId}_s${match.subRound}_${pid}`,
            battleId: current.battleId,
            matchId: match.matchId,
            subRound: match.subRound,
            studentId: pid,
            uid: `u_${pid}`,
            memoryScore: params.rng(6),
            elapsedMs: 12_000 + params.rng(15_000),
            submittedAtMs: nowMs,
          });
        }
      }
    }

    const res = resolveActiveBattleMatch({
      battle: current,
      match,
      choices,
      participantNames: params.participantNames,
      timedOut: Boolean(params.forceDoubleForfeit),
      rpsTimeLimitSec: 20,
      nowMs,
      rng: params.rng,
    });

    assert.notEqual(res.outcome, 'WAITING');
    current = advanceBattleTournament({
      battle: current,
      updatedMatch: res.updatedMatch,
      participantNames: params.participantNames,
      rpsTimeLimitSec: 20,
      nowMs: nowMs + 100,
    });
    nowMs += 500;
  }

  return current;
}

function runFullLifecycle(params: {
  studentCount: number;
  rows: number;
  cols: number;
  disabledSeatIds?: string[];
  absentIndices?: number[];
  registrationMode: RegistrationMode;
  miniGameMode: MiniGameMode;
  seed: number;
  preferenceStrategy?: 'NORMAL' | 'ALL_ONE_SEAT' | 'ZERO_PREFS';
  forceDoubleForfeit?: boolean;
}) {
  const rng = makeSeededRng(params.seed);
  const participants = createParticipants(
    params.studentCount,
    params.registrationMode,
    params.absentIndices ?? [],
  );
  const participantNames = Object.fromEntries(participants.map((p) => [p.studentId, p.displayName]));
  let seats = createClassroomSeats(params.rows, params.cols, params.disabledSeatIds ?? []);
  let assignments: SeatAssignment[] = [];

  const present = participants.filter((p) => p.attendance === AttendanceStatus.PRESENT);
  const enabledSeats = seats.filter((s) => s.enabled);

  // Round 1 preferences
  const r1Prefs: SeatPreference[] = [];
  if (params.preferenceStrategy !== 'ZERO_PREFS') {
    for (const p of present) {
      // In NORMAL mode, simulate 10% forgetting to submit in Round 1
      if (params.preferenceStrategy === 'NORMAL' && rng(10) === 0) continue;
      const targetSeat =
        params.preferenceStrategy === 'ALL_ONE_SEAT'
          ? enabledSeats[0]
          : enabledSeats[rng(Math.min(enabledSeats.length, 14))]; // Heavy overlap!
      r1Prefs.push({
        id: `R1_${p.studentId}`,
        studentId: p.studentId,
        uid: p.uid ?? `u_${p.studentId}`,
        round: 1,
        seatId: targetSeat.seatId,
        submittedAtMs: 2000 + p.studentNumber,
      });
    }
  }

  const r1Res = resolvePreferencesRound({
    round: 1,
    participants,
    seats,
    preferences: r1Prefs,
    existingAssignments: assignments,
    rpsTimeLimitSec: 20,
    miniGameMode: params.miniGameMode,
    nowMs: 5000,
    rng,
  });

  assignments = [...assignments, ...r1Res.newAssignments];
  seats = applyAssignmentsToSeats(seats, assignments);

  // Play all Round 1 battles
  for (const battle of r1Res.newBattles) {
    const done = playBattleToCompletion({
      battle,
      participantNames,
      rng,
      forceDoubleForfeit: params.forceDoubleForfeit,
    });
    if (done.winnerStudentId) {
      const seat = seats.find((s) => s.seatId === done.targetSeatId)!;
      const winnerAssignment: SeatAssignment = {
        studentId: done.winnerStudentId,
        displayName: participantNames[done.winnerStudentId],
        seatId: seat.seatId,
        seatLabel: seat.label,
        row: seat.row,
        column: seat.column,
        assignmentType: AssignmentType.MINI_GAME,
        confirmedAtMs: 15_000,
      };
      assignments = [...assignments, winnerAssignment];
      seats = applyAssignmentsToSeats(seats, assignments);
    }
  }

  // Round 2 preferences for remaining unassigned present students
  const assignedAfterR1 = new Set(assignments.map((a) => a.studentId));
  const remainingSeatsAfterR1 = seats.filter((s) => s.enabled && s.assignedStudentId === null);
  const unassignedAfterR1 = present.filter((p) => !assignedAfterR1.has(p.studentId));

  const r2Prefs: SeatPreference[] = [];
  if (params.preferenceStrategy !== 'ZERO_PREFS' && remainingSeatsAfterR1.length > 0) {
    for (const p of unassignedAfterR1) {
      if (params.preferenceStrategy === 'NORMAL' && rng(5) === 0) continue;
      const targetSeat =
        params.preferenceStrategy === 'ALL_ONE_SEAT'
          ? remainingSeatsAfterR1[0]
          : remainingSeatsAfterR1[rng(Math.min(remainingSeatsAfterR1.length, 10))];
      r2Prefs.push({
        id: `R2_${p.studentId}`,
        studentId: p.studentId,
        uid: p.uid ?? `u_${p.studentId}`,
        round: 2,
        seatId: targetSeat.seatId,
        submittedAtMs: 20_000 + p.studentNumber,
      });
    }
  }

  const r2Res = resolvePreferencesRound({
    round: 2,
    participants,
    seats,
    preferences: r2Prefs,
    existingAssignments: assignments,
    rpsTimeLimitSec: 20,
    miniGameMode: params.miniGameMode,
    nowMs: 25_000,
    rng,
  });

  assignments = [...assignments, ...r2Res.newAssignments];
  seats = applyAssignmentsToSeats(seats, assignments);

  for (const battle of r2Res.newBattles) {
    const done = playBattleToCompletion({
      battle,
      participantNames,
      rng,
      forceDoubleForfeit: params.forceDoubleForfeit,
    });
    if (done.winnerStudentId) {
      const seat = seats.find((s) => s.seatId === done.targetSeatId)!;
      const winnerAssignment: SeatAssignment = {
        studentId: done.winnerStudentId,
        displayName: participantNames[done.winnerStudentId],
        seatId: seat.seatId,
        seatLabel: seat.label,
        row: seat.row,
        column: seat.column,
        assignmentType: AssignmentType.MINI_GAME,
        confirmedAtMs: 35_000,
      };
      assignments = [...assignments, winnerAssignment];
      seats = applyAssignmentsToSeats(seats, assignments);
    }
  }

  // Final Random Assignment
  const randomAssignments = runFinalRandomAssignment({
    participants,
    seats,
    existingAssignments: assignments,
    nowMs: 40_000,
    rng,
  });
  assignments = [...assignments, ...randomAssignments];
  seats = applyAssignmentsToSeats(seats, assignments);

  const report = verifyDataIntegrity({ participants, seats, assignments });
  assert.equal(report.valid, true, `Integrity failed: ${JSON.stringify(report.checks)}`);
  assert.equal(report.checks.filter((c) => c.passed).length, 5);
  assert.equal(report.assignedCount, present.length);
  assert.equal(report.unassignedCount, 0);

  // Verify FINAL_REVIEW -> COMPLETED state transition succeeds
  const finalCheck = canTransition(EventStatus.FINAL_REVIEW, EventStatus.COMPLETED, {
    presentCount: present.length,
    availableSeatCount: enabledSeats.length,
    incompleteBattleCount: 0,
    unassignedPresentCount: 0,
    integrityValid: report.valid,
    registrationMode: params.registrationMode,
  });
  assert.equal(finalCheck.allowed, true);

  return { report, assignments, r1Battles: r1Res.newBattles, r2Battles: r2Res.newBattles };
}

test('SELF_ENTRY input normalization handles full-width Japanese digits, whitespace, and rejects invalid inputs', () => {
  assert.equal(normalizeStudentNumberInput('１'), 1);
  assert.equal(normalizeStudentNumberInput('  ４０ '), 40);
  assert.equal(normalizeStudentNumberInput('015'), 15);
  assert.equal(normalizeStudentNumberInput('200'), 200);
  assert.equal(normalizeStudentNumberInput('0'), null);
  assert.equal(normalizeStudentNumberInput('-5'), null);
  assert.equal(normalizeStudentNumberInput('201'), null);
  assert.equal(normalizeStudentNumberInput('abc'), null);
  assert.equal(normalizeStudentNumberInput('１２番'), null);

  // Unique deterministic student IDs for 1..40
  const ids = new Set(Array.from({ length: 40 }, (_, i) => makeSelfEntryStudentId(i + 1)));
  assert.equal(ids.size, 40);
  assert.equal(makeSelfEntryStudentId(1), 'num_001');
  assert.equal(makeSelfEntryStudentId(40), 'num_040');
});

test('State machine guards SETUP -> CHECK_IN and CHECK_IN -> PREFERENCE_1 accurately for both modes', () => {
  // SELF_ENTRY allows SETUP -> CHECK_IN with 0 students when seats >= 1
  assert.equal(
    canTransition(EventStatus.SETUP, EventStatus.CHECK_IN, {
      presentCount: 0,
      availableSeatCount: 40,
      incompleteBattleCount: 0,
      unassignedPresentCount: 0,
      integrityValid: false,
      registrationMode: RegistrationMode.SELF_ENTRY,
    }).allowed,
    true,
  );

  // PRE_REGISTERED blocks SETUP -> CHECK_IN with 0 students
  assert.equal(
    canTransition(EventStatus.SETUP, EventStatus.CHECK_IN, {
      presentCount: 0,
      availableSeatCount: 40,
      incompleteBattleCount: 0,
      unassignedPresentCount: 0,
      integrityValid: false,
      registrationMode: RegistrationMode.PRE_REGISTERED,
    }).allowed,
    false,
  );

  // CHECK_IN -> PREFERENCE_1 blocked at 0 students
  assert.equal(
    canTransition(EventStatus.CHECK_IN, EventStatus.PREFERENCE_1, {
      presentCount: 0,
      availableSeatCount: 40,
      incompleteBattleCount: 0,
      unassignedPresentCount: 0,
      integrityValid: false,
      registrationMode: RegistrationMode.SELF_ENTRY,
    }).allowed,
    false,
  );

  // CHECK_IN -> PREFERENCE_1 blocked when 41 students registered for 40 seats
  assert.equal(
    canTransition(EventStatus.CHECK_IN, EventStatus.PREFERENCE_1, {
      presentCount: 41,
      availableSeatCount: 40,
      incompleteBattleCount: 0,
      unassignedPresentCount: 41,
      integrityValid: false,
      registrationMode: RegistrationMode.SELF_ENTRY,
    }).allowed,
    false,
  );

  // CHECK_IN -> PREFERENCE_1 allowed at exact 40/40 capacity
  assert.equal(
    canTransition(EventStatus.CHECK_IN, EventStatus.PREFERENCE_1, {
      presentCount: 40,
      availableSeatCount: 40,
      incompleteBattleCount: 0,
      unassignedPresentCount: 40,
      integrityValid: false,
      registrationMode: RegistrationMode.SELF_ENTRY,
    }).allowed,
    true,
  );
});

test('40-student full lifecycle passes 5/5 integrity across ALL active Wii Party MiniGameModes + RANDOM (38 present, 2 absent)', () => {
  const modes: MiniGameMode[] = [
    MiniGameMode.CHICKEN_STOP,
    MiniGameMode.UNIQUE_CARD,
    MiniGameMode.TIMER_STOP,
    MiniGameMode.QUICK_DRAW,
    MiniGameMode.ODD_ONE_OUT,
    MiniGameMode.RANDOM,
  ];

  modes.forEach((mode, idx) => {
    const { report } = runFullLifecycle({
      studentCount: 40,
      rows: 7,
      cols: 6, // 42 seats
      disabledSeatIds: ['R7C5', 'R7C6'], // 40 enabled seats
      absentIndices: [11, 29], // 38 present, 2 absent (exact real classroom!)
      registrationMode: RegistrationMode.PRE_REGISTERED,
      miniGameMode: mode,
      seed: 1000 + idx * 77,
      preferenceStrategy: 'NORMAL',
    });
    assert.equal(report.presentCount, 38);
    assert.equal(report.absentCount, 2);
    assert.equal(report.disabledSeatCount, 2);
    assert.equal(report.emptyEnabledSeatCount, 2);
  });
});

test('40-student exact capacity (40/40) full lifecycle passes 5/5 integrity in SELF_ENTRY mode', () => {
  const { report } = runFullLifecycle({
    studentCount: 40,
    rows: 5,
    cols: 8, // 40 seats exactly
    registrationMode: RegistrationMode.SELF_ENTRY,
    miniGameMode: MiniGameMode.RANDOM,
    seed: 2026,
    preferenceStrategy: 'NORMAL',
  });
  assert.equal(report.presentCount, 40);
  assert.equal(report.assignedCount, 40);
  assert.equal(report.emptyEnabledSeatCount, 0);
});

test('40-student (38 present, 2 absent) full 3-round lifecycle switching mini-games per round (UNIQUE_CARD -> CHICKEN_STOP -> QUICK_DRAW)', () => {
  const rng = makeSeededRng(202603);
  const participants = createParticipants(40, RegistrationMode.PRE_REGISTERED, [4, 37]);
  const participantNames = Object.fromEntries(participants.map((p) => [p.studentId, p.displayName]));
  let seats = createClassroomSeats(7, 6, ['R7C5', 'R7C6']);
  let assignments: SeatAssignment[] = [];
  const present = participants.filter((p) => p.attendance === AttendanceStatus.PRESENT);

  const roundConfigs: { round: 1 | 2 | 3; mode: MiniGameMode }[] = [
    { round: 1, mode: MiniGameMode.UNIQUE_CARD },
    { round: 2, mode: MiniGameMode.CHICKEN_STOP },
    { round: 3, mode: MiniGameMode.QUICK_DRAW },
  ];

  for (const cfg of roundConfigs) {
    const assignedSet = new Set(assignments.map((a) => a.studentId));
    const unassigned = present.filter((p) => !assignedSet.has(p.studentId));
    const openSeats = seats.filter((s) => s.enabled && s.assignedStudentId === null);
    if (unassigned.length === 0 || openSeats.length === 0) break;

    const prefs: SeatPreference[] = unassigned.map((p) => ({
      id: `R${cfg.round}_${p.studentId}`,
      studentId: p.studentId,
      uid: p.uid!,
      round: cfg.round,
      seatId: openSeats[rng(Math.min(openSeats.length, 8))].seatId, // Force heavy multi-way overlap every round
      submittedAtMs: cfg.round * 10_000 + p.studentNumber,
    }));

    const res = resolvePreferencesRound({
      round: cfg.round,
      participants,
      seats,
      preferences: prefs,
      existingAssignments: assignments,
      rpsTimeLimitSec: 30,
      miniGameMode: cfg.mode,
      nowMs: cfg.round * 15_000,
      rng,
    });
    assignments = [...assignments, ...res.newAssignments];
    seats = applyAssignmentsToSeats(seats, assignments);

    for (const battle of res.newBattles) {
      assert.equal(battle.gameType as string, cfg.mode as string);
      const done = playBattleToCompletion({ battle, participantNames, rng });
      if (done.winnerStudentId) {
        const seat = seats.find((s) => s.seatId === done.targetSeatId)!;
        assignments = [
          ...assignments,
          {
            studentId: done.winnerStudentId,
            displayName: participantNames[done.winnerStudentId],
            seatId: seat.seatId,
            seatLabel: seat.label,
            row: seat.row,
            column: seat.column,
            assignmentType: AssignmentType.MINI_GAME,
            confirmedAtMs: cfg.round * 20_000,
          },
        ];
        seats = applyAssignmentsToSeats(seats, assignments);
      }
    }
  }

  const finalRandom = runFinalRandomAssignment({
    participants,
    seats,
    existingAssignments: assignments,
    nowMs: 90_000,
    rng,
  });
  assignments = [...assignments, ...finalRandom];
  seats = applyAssignmentsToSeats(seats, assignments);

  const report = verifyDataIntegrity({ participants, seats, assignments });
  assert.equal(report.valid, true);
  assert.equal(report.presentCount, 38);
  assert.equal(report.assignedCount, 38);
  assert.equal(report.absentCount, 2);
});

test('Adversarial worst-case: ALL 40 students pick the EXACT SAME seat across all 5 simultaneous Wii Party games', () => {
  const simultaneousModes = [
    MiniGameMode.CHICKEN_STOP,
    MiniGameMode.UNIQUE_CARD,
    MiniGameMode.TIMER_STOP,
    MiniGameMode.QUICK_DRAW,
    MiniGameMode.ODD_ONE_OUT,
  ];
  simultaneousModes.forEach((mode, idx) => {
    const { r1Battles, report } = runFullLifecycle({
      studentCount: 40,
      rows: 5,
      cols: 8,
      registrationMode: RegistrationMode.SELF_ENTRY,
      miniGameMode: mode,
      seed: 4000 + idx,
      preferenceStrategy: 'ALL_ONE_SEAT',
    });
    assert.equal(r1Battles.length, 1);
    assert.equal(r1Battles[0].participantIds.length, 40);
    assert.equal(r1Battles[0].matches[0].isGroupMatch, true);
    assert.equal(report.valid, true);
    assert.equal(report.assignedCount, 40);
  });
});

test('Adversarial edge-cases: 0 preferences submitted, 100% double-forfeit battles, 1-student class, and 3-draw tiebreak', () => {
  // 1. 0 preferences submitted in both Round 1 & Round 2 -> all 40 assigned via Final Random
  const zeroPref = runFullLifecycle({
    studentCount: 40,
    rows: 5,
    cols: 8,
    registrationMode: RegistrationMode.SELF_ENTRY,
    miniGameMode: MiniGameMode.RPS,
    seed: 5001,
    preferenceStrategy: 'ZERO_PREFS',
  });
  assert.equal(zeroPref.assignments.every((a) => a.assignmentType === AssignmentType.RANDOM), true);

  // 2. 100% double forfeit on every contested battle -> seats return to pool and all 40 assigned cleanly
  const doubleForfeit = runFullLifecycle({
    studentCount: 40,
    rows: 5,
    cols: 8,
    registrationMode: RegistrationMode.PRE_REGISTERED,
    miniGameMode: MiniGameMode.RPS,
    seed: 5002,
    preferenceStrategy: 'ALL_ONE_SEAT',
    forceDoubleForfeit: true,
  });
  assert.equal(doubleForfeit.report.valid, true);
  assert.equal(doubleForfeit.report.assignedCount, 40);

  // 3. 1-student class edge case
  const oneStudent = runFullLifecycle({
    studentCount: 1,
    rows: 4,
    cols: 4,
    registrationMode: RegistrationMode.SELF_ENTRY,
    miniGameMode: MiniGameMode.MEMORY_GRID,
    seed: 5003,
    preferenceStrategy: 'NORMAL',
  });
  assert.equal(oneStudent.report.valid, true);
  assert.equal(oneStudent.report.assignedCount, 1);

  // 4. 3 consecutive draws auto-tiebreak on RPS & NUMBER_CARD
  const rng = makeSeededRng(5004);
  for (const mode of [MiniGameMode.RPS, MiniGameMode.NUMBER_CARD]) {
    const participants = createParticipants(2, RegistrationMode.SELF_ENTRY);
    const seats = createClassroomSeats(1, 2);
    const prefs: SeatPreference[] = participants.map((p) => ({
      id: `R1_${p.studentId}`,
      studentId: p.studentId,
      uid: p.uid!,
      round: 1,
      seatId: seats[0].seatId,
      submittedAtMs: 1000,
    }));
    const res = resolvePreferencesRound({
      round: 1,
      participants,
      seats,
      preferences: prefs,
      existingAssignments: [],
      rpsTimeLimitSec: 20,
      miniGameMode: mode,
      nowMs: 2000,
      rng,
    });
    const done = playBattleToCompletion({
      battle: res.newBattles[0],
      participantNames: Object.fromEntries(participants.map((p) => [p.studentId, p.displayName])),
      rng,
      forceThreeDraws: true,
    });
    assert.equal(done.status, BattleStatus.COMPLETED);
    assert.ok(done.winnerStudentId);
    assert.equal(done.matches[0].consecutiveDraws, 3);
  }
});

test('formatUserErrorMessage unwraps raw JSON FirestoreErrorInfo and translates Firebase error codes cleanly', () => {
  const jsonError = new Error(
    JSON.stringify({
      error: 'Missing or insufficient permissions.',
      operationType: 'list',
      path: 'classes/cls_123/students',
    }),
  );
  const formattedJson = formatUserErrorMessage(jsonError);
  assert.equal(formattedJson.startsWith('{'), false);
  assert.match(formattedJson, /受付状況が切り替わったか/);

  const contentionError = Object.assign(new Error('Transaction aborted due to contention'), {
    code: 'aborted',
  });
  assert.match(formatUserErrorMessage(contentionError), /同時にアクセスが集中/);

  const offlineError = new Error('Failed to get document because the client is offline.');
  assert.match(formatUserErrorMessage(offlineError), /通信が一時的に不安定/);

  const cleanJapanese = new Error('出席番号は 1〜200 の半角数字で入力してください。');
  assert.equal(
    formatUserErrorMessage(cleanJapanese),
    '出席番号は 1〜200 の半角数字で入力してください。',
  );
});
