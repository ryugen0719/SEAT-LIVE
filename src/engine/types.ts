// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const SCHEMA_LIMITS = {
  CLASS_NAME_MAX: 60,
  EVENT_TITLE_MAX: 80,
  DISPLAY_NAME_MAX: 40,
  ID_MAX: 128,
  JOIN_CODE_MIN: 6,
  JOIN_CODE_MAX: 12,
  MAX_ROWS: 12,
  MAX_COLS: 12,
  MIN_PREF_TIME_SEC: 15,
  MAX_PREF_TIME_SEC: 600,
  MIN_RPS_TIME_SEC: 10,
  MAX_RPS_TIME_SEC: 120,
  DEFAULT_PREF_TIME_SEC: 90,
  DEFAULT_RPS_TIME_SEC: 20,
  MAX_CONSECUTIVE_DRAWS: 3,
} as const;

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const JOIN_CODE_PATTERN = /^[A-Z0-9]{6,12}$/;

export enum EventStatus {
  SETUP = 'SETUP',
  CHECK_IN = 'CHECK_IN',
  PREFERENCE_1 = 'PREFERENCE_1',
  BATTLE_1 = 'BATTLE_1',
  PREFERENCE_2 = 'PREFERENCE_2',
  BATTLE_2 = 'BATTLE_2',
  FINAL_REVIEW = 'FINAL_REVIEW',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum AttendanceStatus {
  PRESENT = 'PRESENT',
  ABSENT = 'ABSENT',
}

export enum ParticipantStatus {
  NOT_JOINED = 'NOT_JOINED',
  JOINED = 'JOINED',
  RECONNECT_REQUESTED = 'RECONNECT_REQUESTED',
}

export enum AssignmentType {
  PREFERENCE = 'PREFERENCE',
  MINI_GAME = 'MINI_GAME',
  RANDOM = 'RANDOM',
  TEACHER_ADJUST = 'TEACHER_ADJUST',
}

export enum AbsentSeatPolicy {
  ALL_OPEN = 'ALL_OPEN',
  LOCK_SPECIFIC = 'LOCK_SPECIFIC',
}

export enum RpsHand {
  ROCK = 'ROCK',
  PAPER = 'PAPER',
  SCISSORS = 'SCISSORS',
}

export enum BattleStatus {
  PENDING = 'PENDING',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
}

export enum MatchStatus {
  PENDING = 'PENDING',
  IN_PROGRESS = 'IN_PROGRESS',
  REVEALED = 'REVEALED',
  COMPLETED = 'COMPLETED',
}

export enum MatchResolution {
  RPS_WIN = 'RPS_WIN',
  BYE = 'BYE',
  FORFEIT_WIN = 'FORFEIT_WIN',
  DOUBLE_FORFEIT = 'DOUBLE_FORFEIT',
  DRAW_RANDOM_TIEBREAK = 'DRAW_RANDOM_TIEBREAK',
}

export interface Classroom {
  id: string;
  name: string;
  teacherUid: string;
  rows: number;
  cols: number;
  disabledSeatIds: string[];
  studentCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ClassStudent {
  id: string;
  displayName: string;
  studentNumber: number;
  enabled: boolean;
  createdAtMs: number;
}

export interface SeatEvent {
  id: string;
  title: string;
  classId: string;
  className: string;
  hostUid: string;
  joinCode: string;
  status: EventStatus;
  round: 0 | 1 | 2;
  rows: number;
  cols: number;
  absentSeatPolicy: AbsentSeatPolicy;
  preferenceTimeLimitSec: number;
  rpsTimeLimitSec: number;
  phaseDeadlineMs: number | null;
  presentCount: number;
  availableSeatCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface EventParticipant {
  studentId: string;
  displayName: string;
  studentNumber: number;
  attendance: AttendanceStatus;
  uid: string | null;
  participantStatus: ParticipantStatus;
  reconnectRequestedUid: string | null;
  hasSubmittedRound1: boolean;
  hasSubmittedRound2: boolean;
  updatedAtMs: number;
}

export interface EventSeat {
  seatId: string;
  row: number;
  column: number;
  label: string;
  enabled: boolean;
  assignedStudentId: string | null;
  assignedStudentName: string | null;
  assignmentType: AssignmentType | null;
}

export interface SeatPreference {
  id: string; // `${studentId}_${round}`
  studentId: string;
  uid: string;
  round: 1 | 2;
  seatId: string;
  submittedAtMs: number;
}

export interface BattleMatch {
  matchId: string;
  bracketRound: number; // 1 = first round, 2 = semi, etc.
  slotIndex: number;
  playerAId: string | null;
  playerBId: string | null;
  playerAName: string | null;
  playerBName: string | null;
  subRound: number; // increments on draw rematches
  consecutiveDraws: number;
  status: MatchStatus;
  submittedPlayerIds: string[];
  revealedHandA: RpsHand | null;
  revealedHandB: RpsHand | null;
  winnerId: string | null;
  resolution: MatchResolution | null;
  deadlineMs: number | null;
}

export interface SeatBattle {
  battleId: string;
  round: 1 | 2;
  targetSeatId: string;
  targetSeatLabel: string;
  participantIds: string[];
  status: BattleStatus;
  winnerStudentId: string | null;
  currentMatchId: string | null;
  matches: BattleMatch[];
  updatedAtMs: number;
}

export interface BattleChoice {
  id: string; // `${matchId}_${subRound}_${studentId}`
  battleId: string;
  matchId: string;
  subRound: number;
  studentId: string;
  uid: string;
  hand: RpsHand;
  submittedAtMs: number;
}

export interface SeatAssignment {
  studentId: string;
  displayName: string;
  seatId: string;
  seatLabel: string;
  row: number;
  column: number;
  assignmentType: AssignmentType;
  confirmedAtMs: number;
}

export interface IntegrityCheckItem {
  key: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface IntegrityReport {
  valid: boolean;
  presentCount: number;
  absentCount: number;
  enabledSeatCount: number;
  disabledSeatCount: number;
  assignedCount: number;
  unassignedCount: number;
  emptyEnabledSeatCount: number;
  checks: IntegrityCheckItem[];
}

export const EVENT_STATUS_LABELS: Record<EventStatus, string> = {
  [EventStatus.SETUP]: 'イベント設定中',
  [EventStatus.CHECK_IN]: '参加受付中',
  [EventStatus.PREFERENCE_1]: '第1希望受付中',
  [EventStatus.BATTLE_1]: '第1希望 争奪戦',
  [EventStatus.PREFERENCE_2]: '第2希望受付中',
  [EventStatus.BATTLE_2]: '第2希望 争奪戦',
  [EventStatus.FINAL_REVIEW]: '最終割り当て・確認',
  [EventStatus.COMPLETED]: '座席表確定',
  [EventStatus.CANCELLED]: 'イベント中止',
};

export const ASSIGNMENT_TYPE_LABELS: Record<AssignmentType, string> = {
  [AssignmentType.PREFERENCE]: '希望確定',
  [AssignmentType.MINI_GAME]: 'ミニゲーム勝利',
  [AssignmentType.RANDOM]: 'ランダム',
  [AssignmentType.TEACHER_ADJUST]: '先生による調整',
};

export const RPS_HAND_LABELS: Record<RpsHand, string> = {
  [RpsHand.ROCK]: 'グー',
  [RpsHand.SCISSORS]: 'チョキ',
  [RpsHand.PAPER]: 'パー',
};

export function makeSeatId(row: number, col: number): string {
  return `R${row + 1}C${col + 1}`;
}

export function makeSeatLabel(row: number, col: number): string {
  return `${col + 1}-${row + 1}`;
}
