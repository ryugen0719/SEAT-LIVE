import {
  AbsentSeatPolicy,
  AttendanceStatus,
  BattleChoice,
  Classroom,
  ClassStudent,
  EventParticipant,
  EventSeat,
  EventStatus,
  RpsHand,
  SeatAssignment,
  SeatBattle,
  SeatEvent,
  SeatPreference,
} from '../engine/types';

export type AppMode = 'firebase' | 'demo';

export interface EventBundle {
  event: SeatEvent | null;
  participants: EventParticipant[];
  seats: EventSeat[];
  battles: SeatBattle[];
  assignments: SeatAssignment[];
  preferences: SeatPreference[]; // host gets all; student gets only own
  choices: BattleChoice[]; // host gets all; student gets only own
}

export interface CreateClassInput {
  name: string;
  teacherUid: string;
  rows: number;
  cols: number;
  disabledSeatIds: string[];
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
  preferenceTimeLimitSec: number;
  rpsTimeLimitSec: number;
}

export interface JoinResult {
  status: 'JOINED' | 'RECONNECT_REQUESTED' | 'REJECTED';
  message: string;
}

export interface SeatLiveRepository {
  readonly mode: AppMode;

  // Classes & Roster
  subscribeClasses(teacherUid: string, onData: (classes: Classroom[]) => void, onError: (err: Error) => void): () => void;
  subscribeClassStudents(classId: string, onData: (students: ClassStudent[]) => void, onError: (err: Error) => void): () => void;
  createClass(input: CreateClassInput): Promise<string>;
  updateClass(
    classId: string,
    updates: {
      name: string;
      rows: number;
      cols: number;
      disabledSeatIds: string[];
      students: { id?: string; displayName: string; studentNumber: number }[];
    },
  ): Promise<void>;
  deleteClass(classId: string): Promise<void>;

  // Events (Teacher)
  subscribeTeacherEvents(hostUid: string, onData: (events: SeatEvent[]) => void, onError: (err: Error) => void): () => void;
  createEvent(input: CreateEventInput): Promise<SeatEvent>;
  subscribeEventBundle(
    eventId: string,
    role: 'teacher' | 'student',
    viewerUid: string,
    onData: (bundle: EventBundle) => void,
    onError: (err: Error) => void,
  ): () => void;

  // Setup modifications (strictly SETUP phase only)
  setParticipantAttendance(eventId: string, studentId: string, attendance: AttendanceStatus): Promise<void>;
  setSeatEnabled(eventId: string, seatId: string, enabled: boolean): Promise<void>;
  updateSetupConfig(
    eventId: string,
    config: { absentSeatPolicy: AbsentSeatPolicy; preferenceTimeLimitSec: number; rpsTimeLimitSec: number },
  ): Promise<void>;

  // Event Lifecycle Transitions
  startCheckIn(eventId: string): Promise<void>;
  startPreferenceRound(eventId: string, round: 1 | 2): Promise<void>;
  closePreferenceRound(eventId: string, round: 1 | 2): Promise<{ autoAssignedCount: number; battleCount: number }>;
  resolveBattleMatch(eventId: string, battleId: string, forceTimeout?: boolean): Promise<void>;
  enterFinalReview(eventId: string): Promise<void>;
  runFinalRandom(eventId: string): Promise<number>;
  manualAdjustSeat(eventId: string, studentId: string, targetSeatId: string): Promise<void>;
  confirmFinalSeating(eventId: string): Promise<void>;
  cancelEvent(eventId: string): Promise<void>;

  // Reconnect Approval
  approveReconnect(eventId: string, studentId: string): Promise<void>;
  resetStudentBinding(eventId: string, studentId: string): Promise<void>;

  // Student Operations
  lookupEventByJoinCode(joinCode: string): Promise<string | null>;
  joinAsStudent(eventId: string, studentId: string, studentUid: string): Promise<JoinResult>;
  submitPreference(eventId: string, studentId: string, studentUid: string, round: 1 | 2, seatId: string): Promise<void>;
  submitBattleChoice(
    eventId: string,
    battleId: string,
    matchId: string,
    subRound: number,
    studentId: string,
    studentUid: string,
    hand: RpsHand,
  ): Promise<void>;

  // Optional Demo Helpers (undefined in Firebase mode)
  demoHelpers?: {
    seedDemoClassroom(teacherUid: string): Promise<string>;
    simulateOtherStudentsCheckIn(eventId: string, excludeStudentId?: string): Promise<void>;
    simulateOtherStudentsPreferences(eventId: string, round: 1 | 2, excludeStudentId?: string): Promise<void>;
    simulateOtherStudentsRpsChoices(eventId: string, excludeStudentId?: string): Promise<void>;
  };
}
