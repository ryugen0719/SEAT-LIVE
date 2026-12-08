export enum EventStatus {
  SETUP = 'SETUP',
  CHECK_IN = 'CHECK_IN',
  PREFERENCE_1 = 'PREFERENCE_1',
  BATTLE_1 = 'BATTLE_1',
  PREFERENCE_2 = 'PREFERENCE_2',
  BATTLE_2 = 'BATTLE_2',
  PREFERENCE_3 = 'PREFERENCE_3',
  BATTLE_3 = 'BATTLE_3',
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
  // Active Wii Party-inspired all-simultaneous lineup (8-15s each)
  CHICKEN_STOP = 'CHICKEN_STOP',
  UNIQUE_CARD = 'UNIQUE_CARD',
  TIMER_STOP = 'TIMER_STOP',
  QUICK_DRAW = 'QUICK_DRAW',
  ODD_ONE_OUT = 'ODD_ONE_OUT',
  // Legacy types preserved for safe viewing of historical events
  RPS = 'RPS',
  NUMBER_CARD = 'NUMBER_CARD',
  MEMORY_GRID = 'MEMORY_GRID',
}

export enum MiniGameMode {
  CHICKEN_STOP = 'CHICKEN_STOP',
  UNIQUE_CARD = 'UNIQUE_CARD',
  TIMER_STOP = 'TIMER_STOP',
  QUICK_DRAW = 'QUICK_DRAW',
  ODD_ONE_OUT = 'ODD_ONE_OUT',
  RANDOM = 'RANDOM',
  // Legacy modes preserved for historical compatibility
  RPS = 'RPS',
  NUMBER_CARD = 'NUMBER_CARD',
  MEMORY_GRID = 'MEMORY_GRID',
}

export type RoundNumber = 1 | 2 | 3;

export interface RoundMiniGames {
  round1: MiniGameMode;
  round2: MiniGameMode;
  round3: MiniGameMode;
}

export const DEFAULT_ROUND_MINI_GAMES: RoundMiniGames = {
  round1: MiniGameMode.UNIQUE_CARD,
  round2: MiniGameMode.CHICKEN_STOP,
  round3: MiniGameMode.QUICK_DRAW,
};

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
  CHICKEN_STOP_WIN = 'CHICKEN_STOP_WIN',
  UNIQUE_CARD_WIN = 'UNIQUE_CARD_WIN',
  TIMER_STOP_WIN = 'TIMER_STOP_WIN',
  QUICK_DRAW_WIN = 'QUICK_DRAW_WIN',
  ODD_ONE_OUT_WIN = 'ODD_ONE_OUT_WIN',
  // Legacy & common resolutions
  RPS_WIN = 'RPS_WIN',
  NUMBER_CARD_WIN = 'NUMBER_CARD_WIN',
  MEMORY_GRID_WIN = 'MEMORY_GRID_WIN',
  BYE = 'BYE',
  FORFEIT_WIN = 'FORFEIT_WIN',
  DOUBLE_FORFEIT = 'DOUBLE_FORFEIT',
  DRAW_RANDOM_TIEBREAK = 'DRAW_RANDOM_TIEBREAK',
}

/**
 * The 5 active Wii Party-inspired simultaneous mini-games selectable for new events.
 */
export const ACTIVE_MINI_GAME_TYPES: readonly MiniGameType[] = [
  MiniGameType.CHICKEN_STOP,
  MiniGameType.UNIQUE_CARD,
  MiniGameType.TIMER_STOP,
  MiniGameType.QUICK_DRAW,
  MiniGameType.ODD_ONE_OUT,
] as const;

export const ACTIVE_MINI_GAME_MODES: readonly MiniGameMode[] = [
  MiniGameMode.CHICKEN_STOP,
  MiniGameMode.UNIQUE_CARD,
  MiniGameMode.TIMER_STOP,
  MiniGameMode.QUICK_DRAW,
  MiniGameMode.ODD_ONE_OUT,
  MiniGameMode.RANDOM,
] as const;

/** Alias kept for backward compatibility */
export const ALL_MINI_GAME_TYPES = ACTIVE_MINI_GAME_TYPES;

export function isGroupMiniGame(gameType: MiniGameType): boolean {
  return (
    gameType === MiniGameType.CHICKEN_STOP ||
    gameType === MiniGameType.UNIQUE_CARD ||
    gameType === MiniGameType.TIMER_STOP ||
    gameType === MiniGameType.QUICK_DRAW ||
    gameType === MiniGameType.ODD_ONE_OUT ||
    gameType === MiniGameType.MEMORY_GRID
  );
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
  /** Distinct icon IDs asked in sequence */
  questionIconIds: MemoryIconId[];
  /** Memorize duration in seconds */
  memorizeSec: number;
}

export interface OddOneOutQuestion {
  /** Majority icon placed in all cells except oddIndex */
  baseIcon: MemoryIconId;
  /** Single odd-one-out icon placed at oddIndex */
  oddIcon: MemoryIconId;
  /** 0..(gridCols*gridCols - 1) index in the grid */
  oddIndex: number;
  /** Grid columns & rows (3 for 3x3 warm-up, 4 for 4x4 main/finale; defaults to 4 for legacy puzzles) */
  gridCols?: number;
}

export interface OddOneOutPuzzle {
  /** 3 sequential escalating odd-one-out grids (3x3 -> 4x4 -> 4x4 finale) shared fairly by all contenders */
  questions: OddOneOutQuestion[];
}

export interface GroupMatchResultEntry {
  studentId: string;
  displayName: string;
  rank: number;
  elapsedMs: number | null;
  diffMs: number | null;
  memoryScore: number | null;
  chickenTenths?: number | null;
  isBurst?: boolean;
  cardNumber?: number | null;
  isUniqueCard?: boolean;
  isGiantKilling?: boolean;
  submitted: boolean;
  wonByTiebreak?: boolean;
}

export interface BattleChoicePayload {
  hand?: RpsHand | null;
  cardNumber?: number | null;
  elapsedMs?: number | null;
  memoryScore?: number | null;
  chickenTenths?: number | null;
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
  round: 0 | 1 | 2 | 3;
  rows: number;
  cols: number;
  absentSeatPolicy: AbsentSeatPolicy;
  registrationMode: RegistrationMode;
  miniGameMode: MiniGameMode;
  roundMiniGames: RoundMiniGames;
  maxRounds: RoundNumber;
  maxConsecutiveDraws: number;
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
  hasSubmittedRound3?: boolean;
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
  round: RoundNumber;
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
  oddOneOutPuzzle?: OddOneOutPuzzle | null;
  revealedGroupResults?: GroupMatchResultEntry[];
  deadlineMs: number | null;
}

export interface SeatBattle {
  battleId: string;
  round: RoundNumber;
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
  chickenTenths?: number | null;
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
  [EventStatus.BATTLE_1]: '争奪戦（第1希望）',
  [EventStatus.PREFERENCE_2]: '第2希望受付中',
  [EventStatus.BATTLE_2]: '争奪戦（第2希望）',
  [EventStatus.PREFERENCE_3]: '第3希望受付中',
  [EventStatus.BATTLE_3]: '争奪戦（第3希望）',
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
  [MiniGameType.CHICKEN_STOP]: 'ギリギリ止めろ！',
  [MiniGameType.UNIQUE_CARD]: 'かぶるな！数字勝負',
  [MiniGameType.TIMER_STOP]: '5秒ピッタリ止め！',
  [MiniGameType.QUICK_DRAW]: '反射神経勝負！',
  [MiniGameType.ODD_ONE_OUT]: '違うものをさがせ！',
  [MiniGameType.RPS]: 'じゃんけん（旧形式）',
  [MiniGameType.NUMBER_CARD]: '数字カード（旧形式）',
  [MiniGameType.MEMORY_GRID]: '記憶力対決（旧形式）',
};

export const MINI_GAME_SHORT_LABELS: Record<MiniGameType, string> = {
  [MiniGameType.CHICKEN_STOP]: 'ギリギリ止めろ！',
  [MiniGameType.UNIQUE_CARD]: 'かぶるな！数字',
  [MiniGameType.TIMER_STOP]: '5秒ピッタリ！',
  [MiniGameType.QUICK_DRAW]: '反射神経勝負！',
  [MiniGameType.ODD_ONE_OUT]: '違うものをさがせ！',
  [MiniGameType.RPS]: 'じゃんけん',
  [MiniGameType.NUMBER_CARD]: '数字カード',
  [MiniGameType.MEMORY_GRID]: '記憶力対決',
};

export const MINI_GAME_MODE_LABELS: Record<MiniGameMode, string> = {
  [MiniGameMode.CHICKEN_STOP]: 'ギリギリ止めろ！',
  [MiniGameMode.UNIQUE_CARD]: 'かぶるな！数字勝負',
  [MiniGameMode.TIMER_STOP]: '5秒ピッタリ止め！',
  [MiniGameMode.QUICK_DRAW]: '反射神経勝負！',
  [MiniGameMode.ODD_ONE_OUT]: '違うものをさがせ！',
  [MiniGameMode.RANDOM]: 'おまかせランダム！',
  [MiniGameMode.RPS]: 'じゃんけん（旧形式）',
  [MiniGameMode.NUMBER_CARD]: '数字カード（旧形式）',
  [MiniGameMode.MEMORY_GRID]: '記憶力対決（旧形式）',
};

export const MINI_GAME_MODE_DESCRIPTIONS: Record<
  MiniGameMode,
  { summary: string; format: string; durationLabel: string }
> = {
  [MiniGameMode.CHICKEN_STOP]: {
    summary: '毎回スピードが変わるゲージを100.0%の崖ギリギリでストップ！超えたらドボン。',
    format: '全員一斉・度胸勝負',
    durationLabel: '約8秒',
  },
  [MiniGameMode.UNIQUE_CARD]: {
    summary: '1〜6から1枚選択！3人以上は被らない最大数、2人は「1が6に勝つ」心理戦。',
    format: '全員一斉・読み合い',
    durationLabel: '約10秒',
  },
  [MiniGameMode.TIMER_STOP]: {
    summary: '2秒後に隠れる時計を心で数え、5.00秒に最も近い1名が勝利！',
    format: '全員一斉・感覚勝負',
    durationLabel: '約10秒',
  },
  [MiniGameMode.QUICK_DRAW]: {
    summary: '合図が出た瞬間に最速タップ！合図前のフライングは即失敗の緊張勝負。',
    format: '全員一斉・反射勝負',
    durationLabel: '約8秒',
  },
  [MiniGameMode.ODD_ONE_OUT]: {
    summary: '3×3から4×4へ進化する全3問で仲間外れを最速発見！誤タップは+0.5秒罰則。',
    format: '全員一斉・観察勝負',
    durationLabel: '約12秒',
  },
  [MiniGameMode.RANDOM]: {
    summary: '争奪戦が発生した席ごとに、厳選5種のミニゲームからランダム選出！',
    format: '席ごとに自動選出',
    durationLabel: '約8〜15秒',
  },
  [MiniGameMode.RPS]: {
    summary: 'グー・チョキ・パーの定番勝負（旧形式）。',
    format: '1対1',
    durationLabel: '約15秒',
  },
  [MiniGameMode.NUMBER_CARD]: {
    summary: '1〜5のカードで心理戦（旧形式）。',
    format: '1対1',
    durationLabel: '約15秒',
  },
  [MiniGameMode.MEMORY_GRID]: {
    summary: '12マスのイラスト配置記憶（旧形式）。',
    format: '全員一斉',
    durationLabel: '約25秒',
  },
};

export interface PacingPreset {
  id: 'fast' | 'standard' | 'relaxed';
  label: string;
  durationBadge: string;
  description: string;
  maxRounds: RoundNumber;
  preferenceTimeLimitSec: number;
  rpsTimeLimitSec: number;
  maxConsecutiveDraws: number;
}

export const PACING_PRESETS: readonly PacingPreset[] = [
  {
    id: 'fast',
    label: 'サクッと',
    durationBadge: '約8分',
    description: '最大2ラウンド・希望目安45秒。すき間時間でも確実に終わる構成。',
    maxRounds: 2,
    preferenceTimeLimitSec: 45,
    rpsTimeLimitSec: 25,
    maxConsecutiveDraws: 2,
  },
  {
    id: 'standard',
    label: '標準（おすすめ）',
    durationBadge: '約12分',
    description: '最大3ラウンド・希望目安60秒。3種ミニゲームでバランスよく盛り上がる構成。',
    maxRounds: 3,
    preferenceTimeLimitSec: 60,
    rpsTimeLimitSec: 30,
    maxConsecutiveDraws: 2,
  },
  {
    id: 'relaxed',
    label: 'じっくり',
    durationBadge: '約15分',
    description: '最大3ラウンド・希望目安75秒。座席選びもゲームも余裕を持って楽しむ構成。',
    maxRounds: 3,
    preferenceTimeLimitSec: 75,
    rpsTimeLimitSec: 35,
    maxConsecutiveDraws: 3,
  },
] as const;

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
  MAX_CONSECUTIVE_DRAWS: 2,
  DEFAULT_MAX_ROUNDS: 3 as RoundNumber,
  DEFAULT_PREF_TIME_SEC: 60,
  DEFAULT_RPS_TIME_SEC: 30,
  TIMER_TARGET_MS: 5000,
  TIMER_MASK_AFTER_MS: 2000,
  TIMER_AUTO_STOP_MS: 12000,
  TIMER_MIN_MS: 50,
  TIMER_MAX_MS: 60000,
  CHICKEN_TARGET_TENTHS: 1000, // 100.0%
  CHICKEN_MAX_TENTHS: 1300, // 130.0%
  UNIQUE_CARD_MIN: 1,
  UNIQUE_CARD_MAX: 6,
  ODD_ONE_OUT_QUESTION_COUNT: 3,
  ODD_ONE_OUT_GRID_SIZE: 16,
  ODD_ONE_OUT_PENALTY_MS: 500,
  QUICK_DRAW_PENALTY_MS: 500,
  QUICK_DRAW_FALSE_START_MS: 60000,
  MEMORY_MEMORIZE_SEC: 8,
  MEMORY_QUESTION_COUNT: 5,
  MEMORY_MIN_TIME_LIMIT_SEC: 45,
} as const;

export function makeSeatId(row: number, col: number): string {
  return `R${row + 1}C${col + 1}`;
}

export function makeSeatLabel(row: number, col: number): string {
  return `${row + 1}-${col + 1}`;
}

export function parseMiniGameMode(raw: unknown): MiniGameMode {
  if (
    raw === MiniGameMode.CHICKEN_STOP ||
    raw === MiniGameMode.UNIQUE_CARD ||
    raw === MiniGameMode.TIMER_STOP ||
    raw === MiniGameMode.QUICK_DRAW ||
    raw === MiniGameMode.ODD_ONE_OUT ||
    raw === MiniGameMode.RANDOM ||
    raw === MiniGameMode.RPS ||
    raw === MiniGameMode.NUMBER_CARD ||
    raw === MiniGameMode.MEMORY_GRID
  ) {
    return raw;
  }
  return MiniGameMode.UNIQUE_CARD;
}

export function parseMiniGameType(raw: unknown): MiniGameType {
  if (
    raw === MiniGameType.CHICKEN_STOP ||
    raw === MiniGameType.UNIQUE_CARD ||
    raw === MiniGameType.TIMER_STOP ||
    raw === MiniGameType.QUICK_DRAW ||
    raw === MiniGameType.ODD_ONE_OUT ||
    raw === MiniGameType.RPS ||
    raw === MiniGameType.NUMBER_CARD ||
    raw === MiniGameType.MEMORY_GRID
  ) {
    return raw;
  }
  return MiniGameType.UNIQUE_CARD;
}

export function parseMaxRounds(raw: unknown): RoundNumber {
  if (raw === 1 || raw === 2 || raw === 3) return raw;
  return SCHEMA_LIMITS.DEFAULT_MAX_ROUNDS;
}

export function parseMaxConsecutiveDraws(raw: unknown): number {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= 5) {
    return raw;
  }
  return SCHEMA_LIMITS.MAX_CONSECUTIVE_DRAWS;
}

export function parseRoundMiniGames(
  raw: unknown,
  fallbackMode: MiniGameMode = MiniGameMode.UNIQUE_CARD,
): RoundMiniGames {
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    return {
      round1: parseMiniGameMode(obj.round1 ?? fallbackMode),
      round2: parseMiniGameMode(obj.round2 ?? fallbackMode),
      round3: parseMiniGameMode(obj.round3 ?? fallbackMode),
    };
  }
  return {
    round1: fallbackMode,
    round2: fallbackMode,
    round3: fallbackMode,
  };
}

export function getRoundMiniGameMode(
  event: Pick<SeatEvent, 'miniGameMode' | 'roundMiniGames'>,
  round: RoundNumber,
): MiniGameMode {
  const map = parseRoundMiniGames(event.roundMiniGames, parseMiniGameMode(event.miniGameMode));
  if (round === 1) return map.round1;
  if (round === 2) return map.round2;
  return map.round3;
}

export function getCurrentRoundNumber(status: EventStatus): RoundNumber {
  if (status === EventStatus.PREFERENCE_3 || status === EventStatus.BATTLE_3) return 3;
  if (status === EventStatus.PREFERENCE_2 || status === EventStatus.BATTLE_2) return 2;
  return 1;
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
