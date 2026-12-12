import {
  AbsentSeatPolicy,
  AttendanceStatus,
  BattleCheer,
  BattleChoice,
  BattleChoicePayload,
  CheerType,
  Classroom,
  ClassStudent,
  EventParticipant,
  EventSeat,
  MiniGameMode,
  RegistrationMode,
  RoundMiniGames,
  RoundNumber,
  SeatAssignment,
  SeatBattle,
  SeatEvent,
  SeatPreference,
} from '../engine/types';

export interface EventBundle {
  event: SeatEvent | null;
  participants: EventParticipant[];
  seats: EventSeat[];
  battles: SeatBattle[];
  assignments: SeatAssignment[];
  preferences: SeatPreference[];
  choices: BattleChoice[];
  cheers: BattleCheer[];
}

export interface CreateClassInput {
  name: string;
  teacherUid: string;
  rows: number;
  cols: number;
  disabledSeatIds: string[];
  registrationMode: RegistrationMode;
  students: { displayName: string; studentNumber: number }[];
}

export interface CreateEventInput {
  title: string;
  classroom: Classroom;
  students: ClassStudent[];
  hostUid: string;
  absentStudentIds: string[];
  disabledSeatIds: string[];
  absentSeatPolicy: AbsentSeatPolicy;
  registrationMode: RegistrationMode;
  miniGameMode: MiniGameMode;
  roundMiniGames?: RoundMiniGames;
  maxRounds?: RoundNumber;
  maxConsecutiveDraws?: number;
  preferenceTimeLimitSec: number;
  rpsTimeLimitSec: number;
}

export interface LiveEventConfigUpdate {
  miniGameMode?: MiniGameMode;
  roundMiniGames?: RoundMiniGames;
  maxRounds?: RoundNumber;
  maxConsecutiveDraws?: number;
  preferenceTimeLimitSec?: number;
  rpsTimeLimitSec?: number;
}

export interface JoinResult {
  status:
    | 'JOINED'
    | 'ALREADY_JOINED_OTHER'
    | 'RECONNECT_REQUESTED'
    | 'NUMBER_TAKEN'
    | 'CAPACITY_FULL'
    | 'REJECTED';
  message: string;
  studentId?: string;
  conflictDisplayName?: string;
}

export type AppMode = 'firebase' | 'demo';

export interface SeatLiveRepository {
  readonly mode: AppMode;

  // Classes
  subscribeClasses(
    teacherUid: string,
    onData: (classes: Classroom[]) => void,
    onError: (err: Error) => void,
  ): () => void;
  subscribeClassStudents(
    classId: string,
    onData: (students: ClassStudent[]) => void,
    onError: (err: Error) => void,
  ): () => void;
  createClass(input: CreateClassInput): Promise<string>;
  updateClass(
    classId: string,
    updates: {
      name: string;
      rows: number;
      cols: number;
      disabledSeatIds: string[];
      registrationMode: RegistrationMode;
      students: { id?: string; displayName: string; studentNumber: number }[];
    },
  ): Promise<void>;
  deleteClass(classId: string): Promise<void>;

  // Events (Teacher)
  subscribeTeacherEvents(
    hostUid: string,
    onData: (events: SeatEvent[]) => void,
    onError: (err: Error) => void,
  ): () => void;
  createEvent(input: CreateEventInput): Promise<SeatEvent>;
  subscribeEventBundle(
    eventId: string,
    role: 'teacher' | 'student',
    viewerUid: string,
    onData: (bundle: EventBundle) => void,
    onError: (err: Error) => void,
    viewerStudentId?: string,
  ): () => void;

  // Teacher Event Setup & Controls
  setParticipantAttendance(
    eventId: string,
    studentId: string,
    attendance: AttendanceStatus,
  ): Promise<void>;
  setSeatEnabled(eventId: string, seatId: string, enabled: boolean): Promise<void>;
  updateSetupConfig(
    eventId: string,
    config: {
      absentSeatPolicy: AbsentSeatPolicy;
      registrationMode?: RegistrationMode;
      miniGameMode?: MiniGameMode;
      roundMiniGames?: RoundMiniGames;
      maxRounds?: RoundNumber;
      maxConsecutiveDraws?: number;
      preferenceTimeLimitSec: number;
      rpsTimeLimitSec: number;
    },
  ): Promise<void>;
  updateLiveEventConfig(eventId: string, config: LiveEventConfigUpdate): Promise<void>;
  extendPhaseDeadline(eventId: string, extraSec: number): Promise<void>;
  addManualParticipant(
    eventId: string,
    studentNumber: number,
    displayName: string,
  ): Promise<string>;
  removeSelfEntryParticipant(eventId: string, studentId: string): Promise<void>;
  startCheckIn(eventId: string): Promise<void>;
  startPreferenceRound(
    eventId: string,
    round: RoundNumber,
    nextMiniGameMode?: MiniGameMode,
  ): Promise<void>;
  closePreferenceRound(
    eventId: string,
    round: RoundNumber,
  ): Promise<{ autoAssignedCount: number; battleCount: number }>;
  resolveBattleMatch(eventId: string, battleId: string, forceTimeout?: boolean): Promise<void>;
  enterFinalReview(eventId: string): Promise<void>;
  runFinalRandom(eventId: string): Promise<number>;
  manualAdjustSeat(eventId: string, studentId: string, targetSeatId: string): Promise<void>;
  confirmFinalSeating(eventId: string): Promise<void>;
  cancelEvent(eventId: string): Promise<void>;
  setEventArchived(eventId: string, archived: boolean): Promise<void>;
  approveReconnect(eventId: string, studentId: string): Promise<void>;
  resetStudentBinding(eventId: string, studentId: string): Promise<void>;

  // Student Actions
  lookupEventByJoinCode(joinCode: string): Promise<string | null>;
  joinAsStudent(
    eventId: string,
    studentId: string,
    studentUid: string,
    options?: { forceTakeover?: boolean },
  ): Promise<JoinResult>;
  selfRegisterStudent(
    eventId: string,
    studentNumber: number,
    displayName: string,
    studentUid: string,
  ): Promise<JoinResult>;
  submitPreference(
    eventId: string,
    studentId: string,
    studentUid: string,
    round: RoundNumber,
    seatId: string,
  ): Promise<void>;
  submitBattleChoice(
    eventId: string,
    battleId: string,
    matchId: string,
    subRound: number,
    studentId: string,
    studentUid: string,
    payload: BattleChoicePayload,
  ): Promise<void>;
  submitBattleCheer(
    eventId: string,
    battleId: string,
    round: RoundNumber,
    studentId: string,
    studentUid: string,
    cheerType: CheerType,
  ): Promise<void>;

  // Optional Demo-only helpers (never present in Firebase mode)
  demoHelpers?: {
    seedDemoClassroom(teacherUid: string): Promise<string>;
    simulateOtherStudentsCheckIn(eventId: string, excludeStudentId?: string): Promise<void>;
    simulateSelfEntryStudents(
      eventId: string,
      targetCount?: number,
      excludeStudentNumber?: number,
    ): Promise<void>;
    simulateOtherStudentsPreferences(
      eventId: string,
      round: RoundNumber,
      excludeStudentId?: string,
    ): Promise<void>;
    simulateOtherStudentsRpsChoices(eventId: string, excludeStudentId?: string): Promise<void>;
  };
}
