import { RandomIntFn, secureRandomInt, secureShuffle } from './random';
import { createTournamentBattle, pickMiniGameForSeat } from './rps';
import {
  AssignmentType,
  AttendanceStatus,
  EventParticipant,
  EventSeat,
  IntegrityCheckItem,
  IntegrityReport,
  MiniGameMode,
  RoundNumber,
  SeatAssignment,
  SeatBattle,
  SeatPreference,
} from './types';

export interface ResolveRoundInput {
  round: RoundNumber;
  participants: EventParticipant[];
  seats: EventSeat[];
  preferences: SeatPreference[];
  existingAssignments: SeatAssignment[];
  rpsTimeLimitSec: number;
  miniGameMode?: MiniGameMode;
  nowMs: number;
  rng?: RandomIntFn;
}

export interface ResolveRoundOutput {
  newAssignments: SeatAssignment[];
  newBattles: SeatBattle[];
  ignoredPreferences: SeatPreference[];
}

/**
 * Processes all preferences submitted for Round 1, Round 2, or Round 3:
 * - Excludes absent students and already-assigned students.
 * - Excludes disabled seats and already-assigned seats.
 * - 1 valid applicant -> immediate PREFERENCE assignment.
 * - 2+ valid applicants -> independent SeatBattle using configured MiniGameMode.
 * - Unsubmitted present students are left unassigned (never excluded).
 */
export function resolvePreferencesRound(input: ResolveRoundInput): ResolveRoundOutput {
  const {
    round,
    participants,
    seats,
    preferences,
    existingAssignments,
    rpsTimeLimitSec,
    miniGameMode = MiniGameMode.UNIQUE_CARD,
    nowMs,
    rng = secureRandomInt,
  } = input;

  const participantMap = new Map(participants.map((p) => [p.studentId, p]));
  const seatMap = new Map(seats.map((s) => [s.seatId, s]));
  const assignedStudentIds = new Set(existingAssignments.map((a) => a.studentId));
  const assignedSeatIds = new Set(existingAssignments.map((a) => a.seatId));

  // Deduplicate preferences by studentId (latest submittedAtMs wins)
  const latestPrefByStudent = new Map<string, SeatPreference>();
  for (const pref of preferences) {
    if (pref.round !== round) continue;
    const prev = latestPrefByStudent.get(pref.studentId);
    if (!prev || pref.submittedAtMs >= prev.submittedAtMs) {
      latestPrefByStudent.set(pref.studentId, pref);
    }
  }

  const applicantsBySeat = new Map<string, string[]>();
  const ignoredPreferences: SeatPreference[] = [];

  for (const pref of latestPrefByStudent.values()) {
    const participant = participantMap.get(pref.studentId);
    const seat = seatMap.get(pref.seatId);

    const isEligibleStudent =
      participant !== undefined &&
      participant.attendance === AttendanceStatus.PRESENT &&
      !assignedStudentIds.has(participant.studentId);

    const isEligibleSeat =
      seat !== undefined &&
      seat.enabled &&
      !assignedSeatIds.has(seat.seatId) &&
      seat.assignedStudentId === null;

    if (!isEligibleStudent || !isEligibleSeat) {
      ignoredPreferences.push(pref);
      continue;
    }

    const list = applicantsBySeat.get(seat.seatId) ?? [];
    list.push(participant.studentId);
    applicantsBySeat.set(seat.seatId, list);
  }

  const newAssignments: SeatAssignment[] = [];
  const newBattles: SeatBattle[] = [];
  const participantNames: Record<string, string> = {};
  for (const p of participants) {
    participantNames[p.studentId] = p.displayName;
  }

  // Deterministic seat iteration order
  const sortedSeatIds = [...applicantsBySeat.keys()].sort();

  for (const seatId of sortedSeatIds) {
    const applicantIds = applicantsBySeat.get(seatId)!;
    const seat = seatMap.get(seatId)!;

    if (applicantIds.length === 1) {
      const studentId = applicantIds[0];
      const student = participantMap.get(studentId)!;
      newAssignments.push({
        studentId,
        displayName: student.displayName,
        seatId: seat.seatId,
        seatLabel: seat.label,
        row: seat.row,
        column: seat.column,
        assignmentType: AssignmentType.PREFERENCE,
        confirmedAtMs: nowMs,
      });
    } else if (applicantIds.length >= 2) {
      const battleId = `B_R${round}_${seat.seatId}`;
      const gameType = pickMiniGameForSeat(miniGameMode, rng);
      const battle = createTournamentBattle({
        battleId,
        round,
        targetSeatId: seat.seatId,
        targetSeatLabel: seat.label,
        participantIds: applicantIds,
        participantNames,
        rpsTimeLimitSec,
        gameType,
        nowMs,
        rng,
      });
      newBattles.push(battle);
    }
  }

  return { newAssignments, newBattles, ignoredPreferences };
}

export interface FinalRandomInput {
  participants: EventParticipant[];
  seats: EventSeat[];
  existingAssignments: SeatAssignment[];
  nowMs: number;
  rng?: RandomIntFn;
}

/**
 * Assigns remaining unassigned PRESENT students to remaining enabled seats
 * using Web Crypto API Fisher-Yates shuffle (Spec 6-2).
 */
export function runFinalRandomAssignment(input: FinalRandomInput): SeatAssignment[] {
  const { participants, seats, existingAssignments, nowMs, rng = secureRandomInt } = input;

  const assignedStudentIds = new Set(existingAssignments.map((a) => a.studentId));
  const assignedSeatIds = new Set(existingAssignments.map((a) => a.seatId));

  const unassignedPresent = participants
    .filter(
      (p) => p.attendance === AttendanceStatus.PRESENT && !assignedStudentIds.has(p.studentId),
    )
    .sort((a, b) => a.studentNumber - b.studentNumber);

  if (unassignedPresent.length === 0) {
    return [];
  }

  const remainingSeats = seats
    .filter((s) => s.enabled && !assignedSeatIds.has(s.seatId) && s.assignedStudentId === null)
    .sort((a, b) => a.seatId.localeCompare(b.seatId));

  if (remainingSeats.length < unassignedPresent.length) {
    throw new Error(
      `残席不足: 未割り当て出席者 ${unassignedPresent.length} 名に対して、使用可能な残席が ${remainingSeats.length} 席しかありません。`,
    );
  }

  const shuffledSeats = secureShuffle(remainingSeats, rng);
  return unassignedPresent.map((student, idx) => {
    const seat = shuffledSeats[idx];
    return {
      studentId: student.studentId,
      displayName: student.displayName,
      seatId: seat.seatId,
      seatLabel: seat.label,
      row: seat.row,
      column: seat.column,
      assignmentType: AssignmentType.RANDOM,
      confirmedAtMs: nowMs,
    };
  });
}

/**
 * Automated Data Integrity Verification (Spec 13-4).
 * Event CANNOT be marked COMPLETED unless ALL 5 invariants pass.
 */
export function verifyDataIntegrity(params: {
  participants: EventParticipant[];
  seats: EventSeat[];
  assignments: SeatAssignment[];
}): IntegrityReport {
  const { participants, seats, assignments } = params;

  const presentStudents = participants.filter((p) => p.attendance === AttendanceStatus.PRESENT);
  const absentStudents = participants.filter((p) => p.attendance === AttendanceStatus.ABSENT);
  const presentIds = new Set(presentStudents.map((p) => p.studentId));
  const absentIds = new Set(absentStudents.map((p) => p.studentId));

  const enabledSeats = seats.filter((s) => s.enabled);
  const disabledSeats = seats.filter((s) => !s.enabled);
  const disabledSeatIds = new Set(disabledSeats.map((s) => s.seatId));
  const validSeatIds = new Set(seats.map((s) => s.seatId));

  const assignmentsPerStudent = new Map<string, number>();
  const assignmentsPerSeat = new Map<string, number>();

  for (const a of assignments) {
    assignmentsPerStudent.set(a.studentId, (assignmentsPerStudent.get(a.studentId) ?? 0) + 1);
    assignmentsPerSeat.set(a.seatId, (assignmentsPerSeat.get(a.seatId) ?? 0) + 1);
  }

  // Check 1: 出席者数 == 割り当て済み人数
  const check1Passed = presentStudents.length > 0 && presentStudents.length === assignments.length;

  // Check 2: 各出席生徒の割り当て数 == 1
  const studentsNotExactlyOne = presentStudents.filter(
    (p) => (assignmentsPerStudent.get(p.studentId) ?? 0) !== 1,
  );
  const unknownAssignedStudents = assignments.filter(
    (a) => !presentIds.has(a.studentId) && !absentIds.has(a.studentId),
  );
  const check2Passed = studentsNotExactlyOne.length === 0 && unknownAssignedStudents.length === 0;

  // Check 3: 各座席の割り当て人数 <= 1
  const overbookedSeats = [...assignmentsPerSeat.entries()].filter(([, count]) => count > 1);
  const invalidSeatRefs = assignments.filter((a) => !validSeatIds.has(a.seatId));
  const check3Passed = overbookedSeats.length === 0 && invalidSeatRefs.length === 0;

  // Check 4: 欠席者の割り当て数 == 0
  const absentAssignments = assignments.filter((a) => absentIds.has(a.studentId));
  const check4Passed = absentAssignments.length === 0;

  // Check 5: 使用不可座席の割り当て人数 == 0
  const disabledSeatAssignments = assignments.filter((a) => disabledSeatIds.has(a.seatId));
  const check5Passed = disabledSeatAssignments.length === 0;

  const checks: IntegrityCheckItem[] = [
    {
      key: 'present_equals_assigned',
      label: '出席者数と割り当て済み人数が一致',
      passed: check1Passed,
      detail: `出席 ${presentStudents.length}名 / 割り当て済み ${assignments.length}名`,
    },
    {
      key: 'one_seat_per_student',
      label: '全出席者に1席ずつ割り当て',
      passed: check2Passed,
      detail: check2Passed
        ? `全 ${presentStudents.length}名に過不足なく1席を割り当て`
        : `未割り当て・重複の生徒が ${studentsNotExactlyOne.length + unknownAssignedStudents.length}名あります`,
    },
    {
      key: 'max_one_student_per_seat',
      label: '同じ席に複数人が重複していない',
      passed: check3Passed,
      detail: check3Passed
        ? '全座席の割り当て人数は1名以下'
        : `重複座席 ${overbookedSeats.length}席 / 不正参照 ${invalidSeatRefs.length}件`,
    },
    {
      key: 'no_absent_assigned',
      label: '欠席者に座席が割り当てられていない',
      passed: check4Passed,
      detail: check4Passed
        ? `欠席 ${absentStudents.length}名への割り当て 0件`
        : `欠席者 ${absentAssignments.length}名に誤割り当てあり`,
    },
    {
      key: 'no_disabled_seat_assigned',
      label: '使用不可座席が割り当てられていない',
      passed: check5Passed,
      detail: check5Passed
        ? `使用不可 ${disabledSeats.length}席への割り当て 0件`
        : `使用不可座席 ${disabledSeatAssignments.length}席に誤割り当てあり`,
    },
  ];

  const assignedPresentCount = presentStudents.filter(
    (p) => (assignmentsPerStudent.get(p.studentId) ?? 0) >= 1,
  ).length;

  return {
    valid: checks.every((c) => c.passed),
    presentCount: presentStudents.length,
    absentCount: absentStudents.length,
    enabledSeatCount: enabledSeats.length,
    disabledSeatCount: disabledSeats.length,
    assignedCount: assignments.length,
    unassignedCount: Math.max(0, presentStudents.length - assignedPresentCount),
    emptyEnabledSeatCount: Math.max(0, enabledSeats.length - assignments.length),
    checks,
  };
}
