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

export enum AbsentSeatPolicy {
  ALL_OPEN = 'ALL_OPEN',
  LOCK_SPECIFIC = 'LOCK_SPECIFIC',
}

export enum RegistrationMode {
  PRE_REGISTERED = 'PRE_REGISTERED',
  SELF_ENTRY = 'SELF_ENTRY',
}

export enum AssignmentType {
  PREFERENCE = 'PREFERENCE',
  MINI_GAME = 'MINI_GAME',
  RANDOM = 'RANDOM',
  TEACHER_ADJUST = 'TEACHER_ADJUST',
}

export enum RpsHand {
  ROCK = 'ROCK',
  PAPER = 'PAPER',
  SCISSORS = 'SCISSORS',
}

export enum MiniGameType {
  RPS = 'RPS',
  NUMBER_CARD = 'NUMBER_CARD',
  TIMER_STOP = 'TIMER_STOP',
  MEMORY_GRID = 'MEMORY_GRID',
}

export enum MiniGameMode {
  RPS = 'RPS',
  NUMBER_CARD = 'NUMBER_CARD',
  TIMER_STOP = 'TIMER_STOP',
  MEMORY_GRID = 'MEMORY_GRID',
  RANDOM = 'RANDOM',
}

export enum BattleStatus {
  PENDING = 'PENDING',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
}

export enum MatchStatus {
  PENDING = 'PENDING',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
}

export enum MatchResolution {
  RPS_WIN = 'RPS_WIN',
  NUMBER_CARD_WIN = 'NUMBER_CARD_WIN',
  TIMER_STOP_WIN = 'TIMER_STOP_WIN',
  MEMORY_GRID_WIN = 'MEMORY_GRID_WIN',
  BYE = 'BYE',
  FORFEIT_WIN = 'FORFEIT_WIN',
  DOUBLE_FORFEIT = 'DOUBLE_FORFEIT',
  DRAW_RANDOM_TIEBREAK = 'DRAW_RANDOM_TIEBREAK',
}

export const ALL_MINI_GAME_TYPES: readonly MiniGameType[] = [
  MiniGameType.RPS,
  MiniGameType.NUMBER_CARD,
  MiniGameType.TIMER_STOP,
  MiniGameType.MEMORY_GRID,
] as const;

export function isGroupMiniGame(gameType: MiniGameType): boolean {
  return gameType === MiniGameType.TIMER_STOP || gameType === MiniGameType.MEMORY_GRID;
}

export const MEMORY_ICON_IDS = [
  'APPLE',
  'SUN',
  'STAR',
  'MUSIC',
  'BOOK',
  'BELL',
  'UMBRELLA',
  'HEART',
  'CROWN',
  'FLAME',
  'CLOVER',
  'ROCKET',
] as const;

export type MemoryIconId = (typeof MEMORY_ICON_IDS)[number];

export interface MemoryGridPuzzle {
  /** 12 icon IDs in row-major order (3 rows x 4 cols) */
  boardIcons: MemoryIconId[];
  /** 5 distinct icon IDs asked in sequence */
  questionIconIds: MemoryIconId[];
  /** Memorize duration in seconds (default 8) */
  memorizeSec: number;
}

export interface GroupMatchResultEntry {
  studentId: string;
  displayName: string;
  rank: number;
  elapsedMs: number | null;
  diffMs: number | null;
  memoryScore: number | null;
  submitted: boolean;
  wonByTiebreak?: boolean;
}

export interface BattleChoicePayload {
  hand?: RpsHand | null;
  cardNumber?: number | null;
  elapsedMs?: number | null;
  memoryScore?: number | null;
}

export interface Classroom {
  id: string;
  name: string;
  teacherUid: string;
  rows: number;
  cols: number;
  disabledSeatIds: string[];
  studentCount: number;
  registrationMode: RegistrationMode;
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
  registrationMode: RegistrationMode;
  miniGameMode: MiniGameMode;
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
  id: string;
  studentId: string;
  uid: string;
  round: 1 | 2;
  seatId: string;
  submittedAtMs: number;
}

export interface BattleMatch {
  matchId: string;
  bracketRound: number;
  playerAId: string | null;
  playerAName: string | null;
  playerBId: string | null;
  playerBName: string | null;
  subRound: number;
  consecutiveDraws: number;
  status: MatchStatus;
  winnerId: string | null;
  resolution: MatchResolution | null;
  revealedHandA: RpsHand | null;
  revealedHandB: RpsHand | null;
  revealedCardA?: number | null;
  revealedCardB?: number | null;
  isGroupMatch?: boolean;
  groupParticipantIds?: string[];
  memoryPuzzle?: MemoryGridPuzzle | null;
  revealedGroupResults?: GroupMatchResultEntry[];
  deadlineMs: number | null;
}

export interface SeatBattle {
  battleId: string;
  round: 1 | 2;
  targetSeatId: string;
  targetSeatLabel: string;
  gameType: MiniGameType;
  participantIds: string[];
  status: BattleStatus;
  winnerStudentId: string | null;
  currentMatchId: string | null;
  matches: BattleMatch[];
  updatedAtMs: number;
}

export interface BattleChoice {
  id: string;
  battleId: string;
  matchId: string;
  subRound: number;
  studentId: string;
  uid: string;
  hand?: RpsHand | null;
  cardNumber?: number | null;
  elapsedMs?: number | null;
  memoryScore?: number | null;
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
  [EventStatus.SETUP]: '準備中（出欠・座席設定）',
  [EventStatus.CHECK_IN]: '参加受付中（QR・コード）',
  [EventStatus.PREFERENCE_1]: '第1希望受付中',
  [EventStatus.BATTLE_1]: 'ミニゲーム争奪戦（第1希望）',
  [EventStatus.PREFERENCE_2]: '第2希望受付中',
  [EventStatus.BATTLE_2]: 'ミニゲーム争奪戦（第2希望）',
  [EventStatus.FINAL_REVIEW]: '最終確認・ランダム割り当て',
  [EventStatus.COMPLETED]: '確定済み',
  [EventStatus.CANCELLED]: '中止済み',
};

export const ASSIGNMENT_TYPE_LABELS: Record<AssignmentType, string> = {
  [AssignmentType.PREFERENCE]: '希望確定',
  [AssignmentType.MINI_GAME]: 'ミニゲーム勝利',
  [AssignmentType.RANDOM]: 'ランダム',
  [AssignmentType.TEACHER_ADJUST]: '先生調整',
};

export const RPS_HAND_LABELS: Record<RpsHand, string> = {
  [RpsHand.ROCK]: 'グー',
  [RpsHand.SCISSORS]: 'チョキ',
  [RpsHand.PAPER]: 'パー',
};

export const MINI_GAME_LABELS: Record<MiniGameType, string> = {
  [MiniGameType.RPS]: 'じゃんけん',
  [MiniGameType.NUMBER_CARD]: '数字カード心理戦',
  [MiniGameType.TIMER_STOP]: '5秒ピッタリ止め',
  [MiniGameType.MEMORY_GRID]: '記憶力対決（位置記憶）',
};

export const MINI_GAME_SHORT_LABELS: Record<MiniGameType, string> = {
  [MiniGameType.RPS]: 'じゃんけん',
  [MiniGameType.NUMBER_CARD]: '数字カード',
  [MiniGameType.TIMER_STOP]: '5秒止め',
  [MiniGameType.MEMORY_GRID]: '記憶力対決',
};

export const MINI_GAME_MODE_LABELS: Record<MiniGameMode, string> = {
  [MiniGameMode.RPS]: 'じゃんけん',
  [MiniGameMode.NUMBER_CARD]: '数字カード心理戦',
  [MiniGameMode.TIMER_STOP]: '5秒ピッタリ止め',
  [MiniGameMode.MEMORY_GRID]: '記憶力対決（位置記憶）',
  [MiniGameMode.RANDOM]: 'おまかせランダム',
};

export const MINI_GAME_MODE_DESCRIPTIONS: Record<
  MiniGameMode,
  { summary: string; format: string }
> = {
  [MiniGameMode.RPS]: {
    summary: 'グー・チョキ・パーの定番勝負。3回あいこで公平抽選。',
    format: '1対1 トーナメント',
  },
  [MiniGameMode.NUMBER_CARD]: {
    summary: '1〜5のカードで心理戦。大きい数が勝ち、ただし「1」は「5」に勝つ！',
    format: '1対1 トーナメント',
  },
  [MiniGameMode.TIMER_STOP]: {
    summary: '2秒後に隠れるタイマーを心で数え、5.00秒に最も近い人が勝利！',
    format: '全員一斉 同時決着',
  },
  [MiniGameMode.MEMORY_GRID]: {
    summary: '12マスのイラスト配置を8秒で記憶し、全5問の正解数で勝負！',
    format: '全員一斉 同時決着',
  },
  [MiniGameMode.RANDOM]: {
    summary: '争奪戦が発生した席ごとに、4種類のミニゲームからランダム選出！',
    format: '席ごとに自動選出',
  },
};

export const REGISTRATION_MODE_LABELS: Record<RegistrationMode, string> = {
  [RegistrationMode.PRE_REGISTERED]: '先生が事前に名簿登録',
  [RegistrationMode.SELF_ENTRY]: '生徒が参加時に名前・番号を入力',
};

export const REGISTRATION_MODE_DESCRIPTIONS: Record<RegistrationMode, string> = {
  [RegistrationMode.PRE_REGISTERED]:
    '先生が事前に生徒名簿を1人ずつ登録し、生徒は参加時に名簿から自分の名前を選びます。出欠管理も事前に行えます。',
  [RegistrationMode.SELF_ENTRY]:
    '事前の名簿入力は不要です。QRコードから参加した生徒が、自分で出席番号と氏名を入力して席替えに参加します。',
};

export const SCHEMA_LIMITS = {
  CLASS_NAME_MAX: 60,
  EVENT_TITLE_MAX: 80,
  DISPLAY_NAME_MAX: 40,
  MAX_ROWS: 12,
  MAX_COLS: 12,
  MAX_CONSECUTIVE_DRAWS: 3,
  DEFAULT_PREF_TIME_SEC: 60,
  DEFAULT_RPS_TIME_SEC: 20,
  TIMER_TARGET_MS: 5000,
  TIMER_MASK_AFTER_MS: 2000,
  TIMER_MIN_MS: 100,
  TIMER_MAX_MS: 60000,
  MEMORY_MEMORIZE_SEC: 8,
  MEMORY_QUESTION_COUNT: 5,
  MEMORY_MIN_TIME_LIMIT_SEC: 50,
} as const;

export function makeSeatId(row: number, col: number): string {
  return `R${row + 1}C${col + 1}`;
}

export function makeSeatLabel(row: number, col: number): string {
  return `${row + 1}-${col + 1}`;
}

export function parseMiniGameMode(raw: unknown): MiniGameMode {
  if (
    raw === MiniGameMode.RPS ||
    raw === MiniGameMode.NUMBER_CARD ||
    raw === MiniGameMode.TIMER_STOP ||
    raw === MiniGameMode.MEMORY_GRID ||
    raw === MiniGameMode.RANDOM
  ) {
    return raw;
  }
  return MiniGameMode.RPS;
}

export function parseMiniGameType(raw: unknown): MiniGameType {
  if (
    raw === MiniGameType.RPS ||
    raw === MiniGameType.NUMBER_CARD ||
    raw === MiniGameType.TIMER_STOP ||
    raw === MiniGameType.MEMORY_GRID
  ) {
    return raw;
  }
  return MiniGameType.RPS;
}

export function parseRegistrationMode(raw: unknown): RegistrationMode {
  if (raw === RegistrationMode.SELF_ENTRY) {
    return RegistrationMode.SELF_ENTRY;
  }
  return RegistrationMode.PRE_REGISTERED;
}

export function makeSelfEntryStudentId(studentNumber: number): string {
  const n = Math.min(200, Math.max(1, Math.trunc(studentNumber)));
  return `num_${String(n).padStart(3, '0')}`;
}

/**
 * Converts full-width/half-width digits into a valid student number (1..200), or null if invalid.
 */
export function normalizeStudentNumberInput(raw: string): number | null {
  const halfWidth = raw
    .trim()
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
  if (!/^\d+$/.test(halfWidth)) return null;
  const num = Number.parseInt(halfWidth, 10);
  if (!Number.isInteger(num) || num < 1 || num > 200) return null;
  return num;
}
