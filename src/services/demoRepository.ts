import {
  resolvePreferencesRound,
  runFinalRandomAssignment,
  verifyDataIntegrity,
} from '../engine/allocation';
import { generateJoinCode, secureRandomInt } from '../engine/random';
import {
  advanceBattleTournament,
  areAllActiveMatchChoicesSubmitted,
  resolveActiveBattleMatch,
} from '../engine/rps';
import { canTransition } from '../engine/stateMachine';
import {
  AbsentSeatPolicy,
  AssignmentType,
  AttendanceStatus,
  BattleCheer,
  BattleChoice,
  BattleStatus,
  CHEER_OPTIONS,
  Classroom,
  ClassStudent,
  DEFAULT_ROUND_MINI_GAMES,
  EventParticipant,
  EventSeat,
  EventStatus,
  getBattleStatusForRound,
  getMatchTimerTargetMs,
  getPreferenceStatusForRound,
  getRoundMiniGameMode,
  getUniqueCardMax,
  isGroupMiniGame,
  isPreferenceStatus,
  makeSeatId,
  makeSeatLabel,
  makeSelfEntryStudentId,
  MiniGameType,
  parseMaxConsecutiveDraws,
  parseMaxRounds,
  parseMiniGameMode,
  parseMiniGameType,
  parseRegistrationMode,
  parseRoundMiniGames,
  ParticipantStatus,
  RegistrationMode,
  RoundNumber,
  RpsHand,
  SCHEMA_LIMITS,
  SeatAssignment,
  SeatBattle,
  SeatEvent,
  SeatPreference,
} from '../engine/types';
import {
  CreateClassInput,
  CreateEventInput,
  EventBundle,
  JoinResult,
  LiveEventConfigUpdate,
  SeatLiveRepository,
} from './storeTypes';

const STORAGE_KEY = 'seat_live_demo_db_v1';
const CHANNEL_NAME = 'seat_live_demo_sync_v1';

interface DemoDbState {
  classes: Record<string, Classroom>;
  classStudents: Record<string, ClassStudent[]>;
  joinCodes: Record<string, { eventId: string; active: boolean }>;
  events: Record<string, SeatEvent>;
  participants: Record<string, EventParticipant[]>;
  seats: Record<string, EventSeat[]>;
  preferences: Record<string, SeatPreference[]>;
  battles: Record<string, SeatBattle[]>;
  choices: Record<string, BattleChoice[]>;
  cheers: Record<string, BattleCheer[]>;
  assignments: Record<string, SeatAssignment[]>;
}

const SAMPLE_JAPANESE_STUDENTS = [
  '青木 陽菜', '石井 蓮', '伊藤 結衣', '井上 湊', '上田 凛',
  '岡田 悠真', '加藤 芽依', '木村 陽翔', '小林 紬', '斎藤 樹',
  '佐々木 陽葵', '佐藤 朝陽', '清水 莉子', '鈴木 悠人', '高橋 さくら',
  '田中 律', '谷口 葵', '中川 碧', '中村 結愛', '西村 颯太',
  '橋本 杏', '林 暖', '原田 詩', '藤田 湊斗', '前田 琴音',
  '松本 陸', '三浦 心春', '宮崎 瑛太', '村上 美月', '森 蓮司',
  '山口 結菜', '山田 蒼大', '山本 陽菜乃', '吉田 悠', '渡辺 蒼',
  '阿部 栞', '遠藤 優斗', '大野 美咲', '近藤 健太', '坂本 真央',
];

function emptyState(): DemoDbState {
  return {
    classes: {},
    classStudents: {},
    joinCodes: {},
    events: {},
    participants: {},
    seats: {},
    preferences: {},
    battles: {},
    choices: {},
    cheers: {},
    assignments: {},
  };
}

function loadState(): DemoDbState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    return { ...emptyState(), ...JSON.parse(raw) };
  } catch {
    return emptyState();
  }
}

const listeners = new Set<() => void>();
let bc: BroadcastChannel | null = null;
if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
  bc = new BroadcastChannel(CHANNEL_NAME);
  bc.onmessage = () => {
    for (const fn of listeners) fn();
  };
}

function saveState(next: DemoDbState) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  for (const fn of listeners) fn();
  bc?.postMessage({ type: 'sync', ts: Date.now() });
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) cb();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener('storage', onStorage);
  };
}

function makeId(prefix: string): string {
  const bytes = new Uint8Array(5);
  globalThis.crypto.getRandomValues(bytes);
  return `${prefix}_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export const demoRepository: SeatLiveRepository = {
  mode: 'demo',

  subscribeClasses(teacherUid, onData) {
    const emit = () => {
      const db = loadState();
      const list = Object.values(db.classes)
        .filter((c) => c.teacherUid === teacherUid)
        .map((c) => ({ ...c, registrationMode: parseRegistrationMode(c.registrationMode) }))
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(list);
    };
    emit();
    return subscribe(emit);
  },

  subscribeClassStudents(classId, onData) {
    const emit = () => {
      const db = loadState();
      onData([...(db.classStudents[classId] ?? [])].sort((a, b) => a.studentNumber - b.studentNumber));
    };
    emit();
    return subscribe(emit);
  },

  async createClass(input: CreateClassInput): Promise<string> {
    const db = loadState();
    const id = makeId('cls');
    const now = Date.now();
    const students: ClassStudent[] = input.students
      .map((s, idx) => ({
        id: `stu_${String(idx + 1).padStart(3, '0')}`,
        displayName: s.displayName.trim().slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
        studentNumber: s.studentNumber || idx + 1,
        enabled: true,
        createdAtMs: now,
      }))
      .filter((s) => s.displayName.length > 0);

    db.classes[id] = {
      id,
      name: input.name.trim().slice(0, SCHEMA_LIMITS.CLASS_NAME_MAX),
      teacherUid: input.teacherUid,
      rows: input.rows,
      cols: input.cols,
      disabledSeatIds: [...input.disabledSeatIds],
      studentCount: students.length,
      registrationMode: input.registrationMode,
      createdAtMs: now,
      updatedAtMs: now,
    };
    db.classStudents[id] = students;
    saveState(db);
    return id;
  },

  async updateClass(classId, updates) {
    const db = loadState();
    const existing = db.classes[classId];
    if (!existing) return;
    const now = Date.now();
    const students: ClassStudent[] = updates.students
      .map((s, idx) => ({
        id: s.id ?? `stu_${String(idx + 1).padStart(3, '0')}`,
        displayName: s.displayName.trim().slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
        studentNumber: s.studentNumber || idx + 1,
        enabled: true,
        createdAtMs: now,
      }))
      .filter((s) => s.displayName.length > 0);

    db.classes[classId] = {
      ...existing,
      name: updates.name.trim().slice(0, SCHEMA_LIMITS.CLASS_NAME_MAX),
      rows: updates.rows,
      cols: updates.cols,
      disabledSeatIds: [...updates.disabledSeatIds],
      studentCount: students.length,
      registrationMode: updates.registrationMode,
      updatedAtMs: now,
    };
    db.classStudents[classId] = students;
    saveState(db);
  },

  async deleteClass(classId) {
    const db = loadState();
    delete db.classes[classId];
    delete db.classStudents[classId];
    saveState(db);
  },

  subscribeTeacherEvents(hostUid, onData) {
    const emit = () => {
      const db = loadState();
      const list = Object.values(db.events)
        .filter((e) => e.hostUid === hostUid)
        .map((e) => {
          const mg = parseMiniGameMode(e.miniGameMode);
          return {
            ...e,
            miniGameMode: mg,
            roundMiniGames: parseRoundMiniGames(e.roundMiniGames, mg),
            maxRounds: parseMaxRounds(e.maxRounds),
            maxConsecutiveDraws: parseMaxConsecutiveDraws(e.maxConsecutiveDraws),
            registrationMode: parseRegistrationMode(e.registrationMode),
            archived: Boolean(e.archived ?? false),
            archivedAtMs: typeof e.archivedAtMs === 'number' ? e.archivedAtMs : null,
          };
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(list);
    };
    emit();
    return subscribe(emit);
  },

  async createEvent(input: CreateEventInput): Promise<SeatEvent> {
    const db = loadState();
    const id = makeId('evt');
    const joinCode = generateJoinCode(6);
    const now = Date.now();
    const absentSet = new Set(input.absentStudentIds);
    const disabledSet = new Set(input.disabledSeatIds);

    const isSelfEntry = input.registrationMode === RegistrationMode.SELF_ENTRY;
    const participants: EventParticipant[] = isSelfEntry
      ? []
      : input.students.map((s) => ({
          studentId: s.id,
          displayName: s.displayName,
          studentNumber: s.studentNumber,
          attendance: absentSet.has(s.id) ? AttendanceStatus.ABSENT : AttendanceStatus.PRESENT,
          uid: null,
          participantStatus: ParticipantStatus.NOT_JOINED,
          reconnectRequestedUid: null,
          hasSubmittedRound1: false,
          hasSubmittedRound2: false,
          hasSubmittedRound3: false,
          updatedAtMs: now,
        }));

    const seats: EventSeat[] = [];
    for (let r = 0; r < input.classroom.rows; r++) {
      for (let c = 0; c < input.classroom.cols; c++) {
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

    const roundMiniGames = parseRoundMiniGames(
      input.roundMiniGames ?? DEFAULT_ROUND_MINI_GAMES,
      input.miniGameMode,
    );
    const maxRounds = parseMaxRounds(input.maxRounds);
    const maxConsecutiveDraws = parseMaxConsecutiveDraws(input.maxConsecutiveDraws);

    const event: SeatEvent = {
      id,
      title: input.title.trim().slice(0, SCHEMA_LIMITS.EVENT_TITLE_MAX),
      classId: input.classroom.id,
      className: input.classroom.name,
      hostUid: input.hostUid,
      joinCode,
      status: EventStatus.SETUP,
      round: 0,
      rows: input.classroom.rows,
      cols: input.classroom.cols,
      absentSeatPolicy: input.absentSeatPolicy,
      registrationMode: input.registrationMode,
      miniGameMode: roundMiniGames.round1,
      roundMiniGames,
      maxRounds,
      maxConsecutiveDraws,
      preferenceTimeLimitSec: input.preferenceTimeLimitSec,
      rpsTimeLimitSec: input.rpsTimeLimitSec,
      phaseDeadlineMs: null,
      presentCount: participants.filter((p) => p.attendance === AttendanceStatus.PRESENT).length,
      availableSeatCount: seats.filter((s) => s.enabled).length,
      createdAtMs: now,
      updatedAtMs: now,
    };

    db.events[id] = event;
    db.joinCodes[joinCode] = { eventId: id, active: true };
    db.participants[id] = participants;
    db.seats[id] = seats;
    db.preferences[id] = [];
    db.battles[id] = [];
    db.choices[id] = [];
    db.cheers[id] = [];
    db.assignments[id] = [];
    saveState(db);
    return event;
  },

  subscribeEventBundle(eventId, role, viewerUid, onData) {
    const emit = () => {
      const db = loadState();
      const evt = db.events[eventId] ?? null;
      const allParticipants = db.participants[eventId] ?? [];
      const allPrefs = db.preferences[eventId] ?? [];
      const allChoices = db.choices[eventId] ?? [];
      const allCheers = [...(db.cheers[eventId] ?? [])].sort((a, b) => b.updatedAtMs - a.updatedAtMs);

      const normalizedEvent = evt
        ? (() => {
            const mg = parseMiniGameMode(evt.miniGameMode);
            return {
              ...evt,
              miniGameMode: mg,
              roundMiniGames: parseRoundMiniGames(evt.roundMiniGames, mg),
              maxRounds: parseMaxRounds(evt.maxRounds),
              maxConsecutiveDraws: parseMaxConsecutiveDraws(evt.maxConsecutiveDraws),
              registrationMode: parseRegistrationMode(evt.registrationMode),
              archived: Boolean(evt.archived ?? false),
              archivedAtMs: typeof evt.archivedAtMs === 'number' ? evt.archivedAtMs : null,
            };
          })()
        : null;
      const normalizedBattles = (db.battles[eventId] ?? []).map((b) => ({
        ...b,
        gameType: parseMiniGameType(b.gameType),
      }));

      const bundle: EventBundle = {
        event: normalizedEvent,
        participants:
          role === 'teacher'
            ? allParticipants
            : allParticipants.filter((p) => p.attendance === AttendanceStatus.PRESENT),
        seats: db.seats[eventId] ?? [],
        battles: normalizedBattles,
        assignments: db.assignments[eventId] ?? [],
        preferences: role === 'teacher' ? allPrefs : allPrefs.filter((p) => p.uid === viewerUid),
        choices: role === 'teacher' ? allChoices : allChoices.filter((c) => c.uid === viewerUid),
        cheers: allCheers,
      };
      onData(bundle);
    };
    emit();
    return subscribe(emit);
  },

  async setParticipantAttendance(eventId, studentId, attendance) {
    const db = loadState();
    const evt = db.events[eventId];
    if (!evt || evt.status !== EventStatus.SETUP) {
      throw new Error('受付開始後は出席状況を変更できません。');
    }
    const list = db.participants[eventId] ?? [];
    db.participants[eventId] = list.map((p) =>
      p.studentId === studentId ? { ...p, attendance, updatedAtMs: Date.now() } : p,
    );
    db.events[eventId] = {
      ...evt,
      presentCount: db.participants[eventId].filter((p) => p.attendance === AttendanceStatus.PRESENT)
        .length,
      updatedAtMs: Date.now(),
    };
    saveState(db);
  },

  async setSeatEnabled(eventId, seatId, enabled) {
    const db = loadState();
    const evt = db.events[eventId];
    if (!evt || evt.status !== EventStatus.SETUP) {
      throw new Error('受付開始後は使用不可座席を変更できません。');
    }
    const seats = db.seats[eventId] ?? [];
    db.seats[eventId] = seats.map((s) => (s.seatId === seatId ? { ...s, enabled } : s));
    db.events[eventId] = {
      ...evt,
      availableSeatCount: db.seats[eventId].filter((s) => s.enabled).length,
      updatedAtMs: Date.now(),
    };
    saveState(db);
  },

  async updateSetupConfig(eventId, config) {
    const db = loadState();
    const evt = db.events[eventId];
    if (!evt || evt.status !== EventStatus.SETUP) return;
    db.events[eventId] = { ...evt, ...config, updatedAtMs: Date.now() };
    saveState(db);
  },

  async updateLiveEventConfig(eventId: string, config: LiveEventConfigUpdate) {
    const db = loadState();
    const evt = db.events[eventId];
    if (!evt || evt.status === EventStatus.COMPLETED || evt.status === EventStatus.CANCELLED) return;
    const nextRoundMiniGames = config.roundMiniGames ?? evt.roundMiniGames;
    db.events[eventId] = {
      ...evt,
      ...config,
      roundMiniGames: nextRoundMiniGames,
      miniGameMode: config.miniGameMode ?? nextRoundMiniGames?.round1 ?? evt.miniGameMode,
      updatedAtMs: Date.now(),
    };
    saveState(db);
  },

  async extendPhaseDeadline(eventId: string, extraSec: number) {
    const db = loadState();
    const evt = db.events[eventId];
    if (!evt || evt.status === EventStatus.COMPLETED || evt.status === EventStatus.CANCELLED) return;
    const base = Math.max(Date.now(), evt.phaseDeadlineMs ?? Date.now());
    db.events[eventId] = {
      ...evt,
      phaseDeadlineMs: base + Math.max(10, Math.trunc(extraSec)) * 1000,
      updatedAtMs: Date.now(),
    };
    saveState(db);
  },

  async addManualParticipant(eventId, studentNumber, displayName) {
    const db = loadState();
    const evt = db.events[eventId];
    if (!evt) throw new Error('イベントが見つかりません。');
    const regMode = parseRegistrationMode(evt.registrationMode);
    if (evt.status !== EventStatus.CHECK_IN || regMode !== RegistrationMode.SELF_ENTRY) {
      throw new Error('生徒セルフ入力の参加受付中のみ手動追加できます。');
    }
    const cleanName = displayName.trim().slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX);
    const num = Math.trunc(studentNumber);
    if (!cleanName) throw new Error('氏名を入力してください。');
    if (!Number.isInteger(num) || num < 1 || num > 200) {
      throw new Error('出席番号は1〜200の数字で入力してください。');
    }
    const studentId = makeSelfEntryStudentId(num);
    const list = db.participants[eventId] ?? [];
    if (list.some((p) => p.studentId === studentId)) {
      throw new Error(`出席番号 ${num}番 はすでに登録されています。`);
    }
    const nextList = [
      ...list,
      {
        studentId,
        displayName: cleanName,
        studentNumber: num,
        attendance: AttendanceStatus.PRESENT,
        uid: null,
        participantStatus: ParticipantStatus.NOT_JOINED,
        reconnectRequestedUid: null,
        hasSubmittedRound1: false,
        hasSubmittedRound2: false,
        hasSubmittedRound3: false,
        updatedAtMs: Date.now(),
      },
    ].sort((a, b) => a.studentNumber - b.studentNumber);
    db.participants[eventId] = nextList;
    saveState(db);
    return studentId;
  },

  async removeSelfEntryParticipant(eventId, studentId) {
    const db = loadState();
    const evt = db.events[eventId];
    if (!evt) return;
    if (
      evt.status !== EventStatus.CHECK_IN ||
      parseRegistrationMode(evt.registrationMode) !== RegistrationMode.SELF_ENTRY
    ) {
      throw new Error('参加受付中のみ登録を取り消せます。');
    }
    db.participants[eventId] = (db.participants[eventId] ?? []).filter(
      (p) => p.studentId !== studentId,
    );
    saveState(db);
  },

  async startCheckIn(eventId) {
    const db = loadState();
    const evt = db.events[eventId];
    if (!evt) throw new Error('イベントが見つかりません。');
    const regMode = parseRegistrationMode(evt.registrationMode);
    const check = canTransition(evt.status, EventStatus.CHECK_IN, {
      presentCount: evt.presentCount,
      availableSeatCount: evt.availableSeatCount,
      incompleteBattleCount: 0,
      unassignedPresentCount: evt.presentCount,
      integrityValid: false,
      registrationMode: regMode,
    });
    if (!check.allowed) throw new Error(check.reason);
    db.events[eventId] = { ...evt, status: EventStatus.CHECK_IN, updatedAtMs: Date.now() };
    saveState(db);
  },

  async startPreferenceRound(eventId, round, nextMiniGameMode) {
    const db = loadState();
    const evt = db.events[eventId];
    if (!evt) throw new Error('イベントが見つかりません。');
    const target = getPreferenceStatusForRound(round);
    const incompleteBattles = (db.battles[eventId] ?? []).filter(
      (b) => b.status !== BattleStatus.COMPLETED,
    ).length;
    const assignments = db.assignments[eventId] ?? [];
    const presentCount = (db.participants[eventId] ?? []).filter(
      (p) => p.attendance === AttendanceStatus.PRESENT,
    ).length;
    const regMode = parseRegistrationMode(evt.registrationMode);
    const check = canTransition(evt.status, target, {
      presentCount,
      availableSeatCount: evt.availableSeatCount,
      incompleteBattleCount: incompleteBattles,
      unassignedPresentCount: Math.max(0, presentCount - assignments.length),
      integrityValid: false,
      registrationMode: regMode,
      currentRound: evt.round,
    });
    if (!check.allowed) throw new Error(check.reason);
    const now = Date.now();
    const nextRoundMiniGames = nextMiniGameMode
      ? { ...evt.roundMiniGames, [`round${round}`]: nextMiniGameMode }
      : evt.roundMiniGames;
    db.events[eventId] = {
      ...evt,
      status: target,
      round,
      maxRounds: Math.max(parseMaxRounds(evt.maxRounds), round) as RoundNumber,
      roundMiniGames: nextRoundMiniGames,
      miniGameMode: round === 1 && nextMiniGameMode ? nextMiniGameMode : evt.miniGameMode,
      presentCount: evt.status === EventStatus.CHECK_IN ? presentCount : evt.presentCount,
      phaseDeadlineMs: now + evt.preferenceTimeLimitSec * 1000,
      updatedAtMs: now,
    };
    saveState(db);
  },

  async closePreferenceRound(eventId, round) {
    const db = loadState();
    const evt = db.events[eventId];
    if (!evt) throw new Error('イベントが見つかりません。');
    const expected = getPreferenceStatusForRound(round);
    if (evt.status !== expected) throw new Error('希望受付中ではありません。');

    const now = Date.now();
    const participants = db.participants[eventId] ?? [];
    const seats = db.seats[eventId] ?? [];
    const preferences = db.preferences[eventId] ?? [];
    const existingAssignments = db.assignments[eventId] ?? [];

    const result = resolvePreferencesRound({
      round,
      participants,
      seats,
      preferences,
      existingAssignments,
      rpsTimeLimitSec: evt.rpsTimeLimitSec,
      miniGameMode: getRoundMiniGameMode(evt, round),
      nowMs: now,
    });

    const nextAssignments = [...existingAssignments, ...result.newAssignments];
    const newBySeat = new Map(result.newAssignments.map((a) => [a.seatId, a]));
    db.assignments[eventId] = nextAssignments;
    db.seats[eventId] = seats.map((s) => {
      const a = newBySeat.get(s.seatId);
      return a
        ? {
            ...s,
            assignedStudentId: a.studentId,
            assignedStudentName: a.displayName,
            assignmentType: a.assignmentType,
          }
        : s;
    });
    db.battles[eventId] = [...(db.battles[eventId] ?? []), ...result.newBattles];

    let nextStatus: EventStatus;
    const nextRound: RoundNumber = round;
    if (result.newBattles.length > 0) {
      nextStatus = getBattleStatusForRound(round);
    } else if (nextAssignments.length < evt.presentCount && round < SCHEMA_LIMITS.MAX_SUPPORTED_ROUNDS) {
      nextStatus = getBattleStatusForRound(round);
    } else {
      nextStatus = EventStatus.FINAL_REVIEW;
    }

    const isNextPref = isPreferenceStatus(nextStatus);
    db.events[eventId] = {
      ...evt,
      status: nextStatus,
      round: nextRound,
      phaseDeadlineMs: isNextPref ? now + evt.preferenceTimeLimitSec * 1000 : null,
      updatedAtMs: now,
    };
    saveState(db);
    return {
      autoAssignedCount: result.newAssignments.length,
      battleCount: result.newBattles.length,
    };
  },

  async resolveBattleMatch(eventId, battleId, forceTimeout = false) {
    const db = loadState();
    const evt = db.events[eventId];
    const battles = db.battles[eventId] ?? [];
    const battleRaw = battles.find((b) => b.battleId === battleId);
    if (!evt || !battleRaw || battleRaw.status === BattleStatus.COMPLETED || !battleRaw.currentMatchId) {
      return;
    }
    const battle: SeatBattle = {
      ...battleRaw,
      gameType: parseMiniGameType(battleRaw.gameType),
    };

    const activeMatch = battle.matches.find((m) => m.matchId === battle.currentMatchId);
    if (!activeMatch) return;

    const allChoices = db.choices[eventId] ?? [];
    const now = Date.now();
    const isUniqueCardExpired =
      battle.gameType === MiniGameType.UNIQUE_CARD &&
      activeMatch.deadlineMs != null &&
      now >= activeMatch.deadlineMs;
    const timedOut = forceTimeout || isUniqueCardExpired;
    const allSubmitted = areAllActiveMatchChoicesSubmitted(battle, activeMatch, allChoices);
    if (!allSubmitted && !timedOut) return;

    const participants = db.participants[eventId] ?? [];
    const participantNames = Object.fromEntries(participants.map((p) => [p.studentId, p.displayName]));

    const outcome = resolveActiveBattleMatch({
      battle,
      match: activeMatch,
      choices: allChoices,
      participantNames,
      timedOut,
      rpsTimeLimitSec: evt.rpsTimeLimitSec,
      maxConsecutiveDraws: parseMaxConsecutiveDraws(evt.maxConsecutiveDraws),
      nowMs: now,
    });
    if (outcome.outcome === 'WAITING') return;

    const nextBattle = advanceBattleTournament({
      battle,
      updatedMatch: outcome.updatedMatch,
      participantNames,
      rpsTimeLimitSec: evt.rpsTimeLimitSec,
      nowMs: now,
    });

    db.battles[eventId] = battles.map((b) => (b.battleId === battleId ? nextBattle : b));

    if (nextBattle.status === BattleStatus.COMPLETED && nextBattle.winnerStudentId) {
      const winnerId = nextBattle.winnerStudentId;
      const seat = (db.seats[eventId] ?? []).find((s) => s.seatId === nextBattle.targetSeatId);
      if (seat) {
        const assignment: SeatAssignment = {
          studentId: winnerId,
          displayName: participantNames[winnerId] ?? winnerId,
          seatId: seat.seatId,
          seatLabel: seat.label,
          row: seat.row,
          column: seat.column,
          assignmentType: AssignmentType.MINI_GAME,
          confirmedAtMs: now,
        };
        db.assignments[eventId] = [
          ...(db.assignments[eventId] ?? []).filter((a) => a.studentId !== winnerId),
          assignment,
        ];
        db.seats[eventId] = (db.seats[eventId] ?? []).map((s) =>
          s.seatId === seat.seatId
            ? {
                ...s,
                assignedStudentId: winnerId,
                assignedStudentName: assignment.displayName,
                assignmentType: AssignmentType.MINI_GAME,
              }
            : s,
        );
      }
    }

    saveState(db);
  },

  async enterFinalReview(eventId) {
    const db = loadState();
    const evt = db.events[eventId];
    if (!evt) return;
    const incompleteBattles = (db.battles[eventId] ?? []).filter(
      (b) => b.status !== BattleStatus.COMPLETED,
    ).length;
    const assignments = db.assignments[eventId] ?? [];
    const check = canTransition(evt.status, EventStatus.FINAL_REVIEW, {
      presentCount: evt.presentCount,
      availableSeatCount: evt.availableSeatCount,
      incompleteBattleCount: incompleteBattles,
      unassignedPresentCount: Math.max(0, evt.presentCount - assignments.length),
      integrityValid: false,
    });
    if (!check.allowed) throw new Error(check.reason);

    db.events[eventId] = {
      ...evt,
      status: EventStatus.FINAL_REVIEW,
      phaseDeadlineMs: null,
      updatedAtMs: Date.now(),
    };
    saveState(db);
  },

  async runFinalRandom(eventId) {
    const db = loadState();
    const evt = db.events[eventId];
    if (!evt || evt.status !== EventStatus.FINAL_REVIEW) {
      throw new Error('最終確認フェーズでのみ実行できます。');
    }
    const randomNew = runFinalRandomAssignment({
      participants: db.participants[eventId] ?? [],
      seats: db.seats[eventId] ?? [],
      existingAssignments: db.assignments[eventId] ?? [],
      nowMs: Date.now(),
    });
    if (randomNew.length === 0) return 0;

    db.assignments[eventId] = [...(db.assignments[eventId] ?? []), ...randomNew];
    const bySeat = new Map(randomNew.map((a) => [a.seatId, a]));
    db.seats[eventId] = (db.seats[eventId] ?? []).map((s) => {
      const a = bySeat.get(s.seatId);
      return a
        ? {
            ...s,
            assignedStudentId: a.studentId,
            assignedStudentName: a.displayName,
            assignmentType: a.assignmentType,
          }
        : s;
    });
    saveState(db);
    return randomNew.length;
  },

  async manualAdjustSeat(eventId, studentId, targetSeatId) {
    const db = loadState();
    const evt = db.events[eventId];
    if (!evt || evt.status !== EventStatus.FINAL_REVIEW) {
      throw new Error('最終確認フェーズでのみ手動調整できます。');
    }
    const part = (db.participants[eventId] ?? []).find((p) => p.studentId === studentId);
    const seat = (db.seats[eventId] ?? []).find((s) => s.seatId === targetSeatId);
    if (!part || part.attendance !== AttendanceStatus.PRESENT) {
      throw new Error('出席者のみ割り当てできます。');
    }
    if (!seat || !seat.enabled || (seat.assignedStudentId && seat.assignedStudentId !== studentId)) {
      throw new Error('使用可能な空席を選択してください。');
    }

    const prev = (db.assignments[eventId] ?? []).find((a) => a.studentId === studentId);
    const nextAssignment: SeatAssignment = {
      studentId,
      displayName: part.displayName,
      seatId: seat.seatId,
      seatLabel: seat.label,
      row: seat.row,
      column: seat.column,
      assignmentType: AssignmentType.TEACHER_ADJUST,
      confirmedAtMs: Date.now(),
    };

    db.assignments[eventId] = [
      ...(db.assignments[eventId] ?? []).filter((a) => a.studentId !== studentId),
      nextAssignment,
    ];
    db.seats[eventId] = (db.seats[eventId] ?? []).map((s) => {
      if (prev && s.seatId === prev.seatId && prev.seatId !== targetSeatId) {
        return { ...s, assignedStudentId: null, assignedStudentName: null, assignmentType: null };
      }
      if (s.seatId === targetSeatId) {
        return {
          ...s,
          assignedStudentId: studentId,
          assignedStudentName: part.displayName,
          assignmentType: AssignmentType.TEACHER_ADJUST,
        };
      }
      return s;
    });
    saveState(db);
  },

  async confirmFinalSeating(eventId) {
    const db = loadState();
    const evt = db.events[eventId];
    if (!evt) return;

    const report = verifyDataIntegrity({
      participants: db.participants[eventId] ?? [],
      seats: db.seats[eventId] ?? [],
      assignments: db.assignments[eventId] ?? [],
    });

    const check = canTransition(evt.status, EventStatus.COMPLETED, {
      presentCount: report.presentCount,
      availableSeatCount: report.enabledSeatCount,
      incompleteBattleCount: 0,
      unassignedPresentCount: report.unassignedCount,
      integrityValid: report.valid,
    });
    if (!check.allowed) throw new Error(check.reason);

    db.events[eventId] = {
      ...evt,
      status: EventStatus.COMPLETED,
      phaseDeadlineMs: null,
      updatedAtMs: Date.now(),
    };
    if (db.joinCodes[evt.joinCode]) {
      db.joinCodes[evt.joinCode].active = false;
    }
    saveState(db);
  },

  async cancelEvent(eventId) {
    const db = loadState();
    const evt = db.events[eventId];
    if (!evt || evt.status === EventStatus.COMPLETED || evt.status === EventStatus.CANCELLED) return;
    db.events[eventId] = {
      ...evt,
      status: EventStatus.CANCELLED,
      phaseDeadlineMs: null,
      updatedAtMs: Date.now(),
    };
    if (db.joinCodes[evt.joinCode]) {
      db.joinCodes[evt.joinCode].active = false;
    }
    saveState(db);
  },

  async setEventArchived(eventId, archived) {
    const db = loadState();
    const evt = db.events[eventId];
    if (!evt) return;
    if (
      evt.status !== EventStatus.SETUP &&
      evt.status !== EventStatus.COMPLETED &&
      evt.status !== EventStatus.CANCELLED
    ) {
      throw new Error('進行中の席替えイベントはアーカイブできません。終了または中止後にアーカイブしてください。');
    }
    const now = Date.now();
    db.events[eventId] = {
      ...evt,
      archived,
      archivedAtMs: archived ? now : null,
      updatedAtMs: now,
    };
    saveState(db);
  },

  async approveReconnect(eventId, studentId) {
    const db = loadState();
    db.participants[eventId] = (db.participants[eventId] ?? []).map((p) => {
      if (p.studentId === studentId && p.reconnectRequestedUid) {
        return {
          ...p,
          uid: p.reconnectRequestedUid,
          participantStatus: ParticipantStatus.JOINED,
          reconnectRequestedUid: null,
          updatedAtMs: Date.now(),
        };
      }
      return p;
    });
    saveState(db);
  },

  async resetStudentBinding(eventId, studentId) {
    const db = loadState();
    db.participants[eventId] = (db.participants[eventId] ?? []).map((p) =>
      p.studentId === studentId
        ? {
            ...p,
            uid: null,
            participantStatus: ParticipantStatus.NOT_JOINED,
            reconnectRequestedUid: null,
            updatedAtMs: Date.now(),
          }
        : p,
    );
    saveState(db);
  },

  async lookupEventByJoinCode(joinCode) {
    const db = loadState();
    const entry = db.joinCodes[joinCode.trim().toUpperCase()];
    return entry ? entry.eventId : null;
  },

  async joinAsStudent(eventId, studentId, studentUid, options): Promise<JoinResult> {
    const db = loadState();
    const evt = db.events[eventId];
    if (!evt) return { status: 'REJECTED', message: 'イベントが見つかりません。' };
    if (evt.status === EventStatus.CANCELLED) {
      return { status: 'REJECTED', message: 'このイベントは中止されました。' };
    }
    if (evt.status === EventStatus.SETUP) {
      return { status: 'REJECTED', message: '先生が参加受付を開始するまでお待ちください。' };
    }

    const list = db.participants[eventId] ?? [];
    const target = list.find((p) => p.studentId === studentId);
    if (!target || target.attendance !== AttendanceStatus.PRESENT) {
      return { status: 'REJECTED', message: '欠席登録されているため参加できません。' };
    }
    if (target.uid === studentUid) {
      return { status: 'JOINED', studentId, message: '前回の参加状態を復元しました。' };
    }
    if (target.uid === null) {
      if (evt.status === EventStatus.COMPLETED) {
        return { status: 'REJECTED', message: 'すでに終了したイベントです。' };
      }
      db.participants[eventId] = list.map((p) =>
        p.studentId === studentId
          ? {
              ...p,
              uid: studentUid,
              participantStatus: ParticipantStatus.JOINED,
              updatedAtMs: Date.now(),
            }
          : p,
      );
      saveState(db);
      return { status: 'JOINED', studentId, message: 'イベントに参加しました。' };
    }

    if (evt.status === EventStatus.COMPLETED) {
      return {
        status: 'REJECTED',
        message: 'すでに終了したイベントのため、端末を切り替えられません。',
      };
    }

    if (!options?.forceTakeover) {
      return {
        status: 'ALREADY_JOINED_OTHER',
        studentId,
        conflictDisplayName: target.displayName,
        message:
          'この名前はすでに別端末で参加中です。自分の名前であれば、この端末へ切り替えられます。',
      };
    }

    db.participants[eventId] = list.map((p) =>
      p.studentId === studentId
        ? {
            ...p,
            uid: studentUid,
            participantStatus: ParticipantStatus.JOINED,
            reconnectRequestedUid: null,
            updatedAtMs: Date.now(),
          }
        : p,
    );
    saveState(db);
    return {
      status: 'JOINED',
      studentId,
      message: 'この端末へ切り替えました。',
    };
  },

  async selfRegisterStudent(eventId, studentNumber, displayName, studentUid): Promise<JoinResult> {
    const db = loadState();
    const evt = db.events[eventId];
    if (!evt) return { status: 'REJECTED', message: 'イベントが見つかりません。' };
    if (evt.status === EventStatus.CANCELLED) {
      return { status: 'REJECTED', message: 'このイベントは中止されました。' };
    }
    if (evt.status === EventStatus.SETUP) {
      return { status: 'REJECTED', message: '先生が参加受付を開始するまでお待ちください。' };
    }
    if (parseRegistrationMode(evt.registrationMode) !== RegistrationMode.SELF_ENTRY) {
      return { status: 'REJECTED', message: 'この席替えは名簿選択方式です。一覧から名前を選んでください。' };
    }
    if (evt.status !== EventStatus.CHECK_IN) {
      return {
        status: 'REJECTED',
        message: '新規参加の受付は終了しました。すでに登録済みの場合は一覧から自分の名前を選んで再接続してください。',
      };
    }

    const cleanName = displayName.trim().slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX);
    const num = Math.trunc(studentNumber);
    if (!Number.isInteger(num) || num < 1 || num > 200) {
      return { status: 'REJECTED', message: '出席番号は1〜200の半角数字で入力してください。' };
    }
    if (!cleanName) {
      return { status: 'REJECTED', message: '氏名を入力してください。' };
    }

    const list = db.participants[eventId] ?? [];
    const alreadyMine = list.find((p) => p.uid === studentUid);
    if (alreadyMine) {
      return {
        status: 'JOINED',
        studentId: alreadyMine.studentId,
        message: `すでに登録済みの「${alreadyMine.displayName}」で参加を復元しました。`,
      };
    }

    const studentId = makeSelfEntryStudentId(num);
    const existing = list.find((p) => p.studentId === studentId);
    if (existing) {
      if (existing.uid === studentUid) {
        return { status: 'JOINED', studentId, message: '前回の登録状態を復元しました。' };
      }
      if (existing.uid === null) {
        db.participants[eventId] = list.map((p) =>
          p.studentId === studentId
            ? { ...p, uid: studentUid, participantStatus: ParticipantStatus.JOINED, updatedAtMs: Date.now() }
            : p,
        );
        saveState(db);
        return { status: 'JOINED', studentId, message: 'イベントに参加しました。' };
      }
      return {
        status: 'NUMBER_TAKEN',
        studentId,
        conflictDisplayName: existing.displayName,
        message: `出席番号 ${num}番 はすでに登録されています。番号の間違いがないか確認してください。`,
      };
    }

    const presentNow = list.filter((p) => p.attendance === AttendanceStatus.PRESENT).length;
    if (presentNow >= evt.availableSeatCount) {
      return {
        status: 'CAPACITY_FULL',
        message: `参加人数が有効な座席数（${evt.availableSeatCount}席）の上限に達しています。先生にお知らせください。`,
      };
    }

    db.participants[eventId] = [
      ...list,
      {
        studentId,
        displayName: cleanName,
        studentNumber: num,
        attendance: AttendanceStatus.PRESENT,
        uid: studentUid,
        participantStatus: ParticipantStatus.JOINED,
        reconnectRequestedUid: null,
        hasSubmittedRound1: false,
        hasSubmittedRound2: false,
        hasSubmittedRound3: false,
        updatedAtMs: Date.now(),
      },
    ].sort((a, b) => a.studentNumber - b.studentNumber);
    saveState(db);

    return {
      status: 'JOINED',
      studentId,
      message: '登録してイベントに参加しました。',
    };
  },

  async submitPreference(eventId, studentId, studentUid, round, seatId) {
    const db = loadState();
    const evt = db.events[eventId];
    const expected = getPreferenceStatusForRound(round);
    if (!evt || evt.status !== expected) {
      throw new Error('希望受付期間外のため送信できません。');
    }
    const prefId = `${studentId}_${round}`;
    const existing = db.preferences[eventId] ?? [];
    const nextPref: SeatPreference = {
      id: prefId,
      studentId,
      uid: studentUid,
      round,
      seatId,
      submittedAtMs: Date.now(),
    };
    db.preferences[eventId] = [...existing.filter((p) => p.id !== prefId), nextPref];
    db.participants[eventId] = (db.participants[eventId] ?? []).map((p) =>
      p.studentId === studentId
        ? {
            ...p,
            ...(round === 1
              ? { hasSubmittedRound1: true }
              : round === 2
                ? { hasSubmittedRound2: true }
                : round === 3
                  ? { hasSubmittedRound3: true }
                  : round === 4
                    ? { hasSubmittedRound4: true }
                    : { hasSubmittedRound5: true }),
            updatedAtMs: Date.now(),
          }
        : p,
    );
    saveState(db);
  },

  async submitBattleChoice(eventId, battleId, matchId, subRound, studentId, studentUid, payload) {
    const db = loadState();
    const choiceId = `${matchId}_${subRound}_${studentId}`;
    const existing = db.choices[eventId] ?? [];
    if (existing.some((c) => c.id === choiceId)) {
      return; // Immutable once submitted
    }
    db.choices[eventId] = [
      ...existing,
      {
        id: choiceId,
        battleId,
        matchId,
        subRound,
        studentId,
        uid: studentUid,
        hand: payload.hand ?? null,
        cardNumber:
          typeof payload.cardNumber === 'number'
            ? Math.max(
                SCHEMA_LIMITS.UNIQUE_CARD_MIN,
                Math.min(SCHEMA_LIMITS.UNIQUE_CARD_MAX_DYNAMIC, Math.round(payload.cardNumber)),
              )
            : null,
        elapsedMs:
          typeof payload.elapsedMs === 'number'
            ? Math.max(
                SCHEMA_LIMITS.TIMER_MIN_MS,
                Math.min(SCHEMA_LIMITS.TIMER_MAX_MS, Math.round(payload.elapsedMs)),
              )
            : null,
        memoryScore:
          typeof payload.memoryScore === 'number'
            ? Math.max(0, Math.min(SCHEMA_LIMITS.MEMORY_QUESTION_COUNT, Math.round(payload.memoryScore)))
            : null,
        chickenTenths:
          typeof payload.chickenTenths === 'number'
            ? Math.max(0, Math.min(SCHEMA_LIMITS.CHICKEN_MAX_TENTHS, Math.round(payload.chickenTenths)))
            : null,
        submittedAtMs: Date.now(),
      },
    ];
    saveState(db);
  },

  async submitBattleCheer(eventId, battleId, round, studentId, studentUid, cheerType) {
    const db = loadState();
    const cheerId = `${battleId}_${studentId}`;
    const list = db.cheers[eventId] ?? [];
    const existing = list.find((c) => c.id === cheerId);
    const prevCount = existing?.cheerCount ?? 0;
    if (prevCount >= SCHEMA_LIMITS.CHEER_MAX_COUNT) return;
    const nextCheer: BattleCheer = {
      id: cheerId,
      battleId,
      round,
      studentId,
      uid: studentUid,
      cheerType,
      cheerCount: Math.min(SCHEMA_LIMITS.CHEER_MAX_COUNT, prevCount + 1),
      updatedAtMs: Date.now(),
    };
    db.cheers[eventId] = [...list.filter((c) => c.id !== cheerId), nextCheer];
    saveState(db);
  },

  demoHelpers: {
    async seedDemoClassroom(teacherUid: string): Promise<string> {
      const db = loadState();
      const existing = Object.values(db.classes).find(
        (c) => c.teacherUid === teacherUid && c.name === '2年3組（体験クラス）',
      );
      if (existing) return existing.id;

      return demoRepository.createClass({
        name: '2年3組（体験クラス）',
        teacherUid,
        rows: 7,
        cols: 6,
        disabledSeatIds: ['R7C5', 'R7C6'], // 42 - 2 = 40 seats
        registrationMode: RegistrationMode.PRE_REGISTERED,
        students: SAMPLE_JAPANESE_STUDENTS.map((name, idx) => ({
          displayName: name,
          studentNumber: idx + 1,
        })),
      });
    },

    async simulateOtherStudentsCheckIn(eventId: string, excludeStudentId?: string) {
      const db = loadState();
      const now = Date.now();
      const participants = db.participants[eventId] ?? [];
      const reservedId =
        excludeStudentId ??
        participants.find((p) => p.attendance === AttendanceStatus.PRESENT && !p.uid)?.studentId;

      db.participants[eventId] = participants.map((p) => {
        if (p.attendance !== AttendanceStatus.PRESENT) return p;
        if (p.studentId === reservedId) return p;
        if (p.uid) return p;
        return {
          ...p,
          uid: `demo_uid_${p.studentId}`,
          participantStatus: ParticipantStatus.JOINED,
          updatedAtMs: now,
        };
      });
      saveState(db);
    },

    async simulateSelfEntryStudents(
      eventId: string,
      targetCount?: number,
      excludeStudentNumber?: number,
    ) {
      const db = loadState();
      const evt = db.events[eventId];
      if (!evt) return;
      const now = Date.now();
      const existing = db.participants[eventId] ?? [];
      const existingIds = new Set(existing.map((p) => p.studentId));
      const maxTotal = Math.min(
        targetCount ?? Math.max(1, evt.availableSeatCount - 1),
        evt.availableSeatCount,
      );

      const additions: EventParticipant[] = [];
      let currentTotal = existing.length;
      for (let i = 0; i < SAMPLE_JAPANESE_STUDENTS.length && currentTotal < maxTotal; i++) {
        const num = i + 1;
        if (excludeStudentNumber && num === excludeStudentNumber) continue;
        const studentId = makeSelfEntryStudentId(num);
        if (existingIds.has(studentId)) continue;
        additions.push({
          studentId,
          displayName: SAMPLE_JAPANESE_STUDENTS[i],
          studentNumber: num,
          attendance: AttendanceStatus.PRESENT,
          uid: `demo_uid_${studentId}`,
          participantStatus: ParticipantStatus.JOINED,
          reconnectRequestedUid: null,
          hasSubmittedRound1: false,
          hasSubmittedRound2: false,
          updatedAtMs: now + i,
        });
        existingIds.add(studentId);
        currentTotal++;
      }

      db.participants[eventId] = [...existing, ...additions].sort(
        (a, b) => a.studentNumber - b.studentNumber,
      );
      saveState(db);
    },

    async simulateOtherStudentsPreferences(
      eventId: string,
      round: RoundNumber,
      excludeStudentId?: string,
    ) {
      const db = loadState();
      const evt = db.events[eventId];
      if (!evt) return;
      const participants = db.participants[eventId] ?? [];
      const seats = (db.seats[eventId] ?? []).filter((s) => s.enabled && !s.assignedStudentId);
      const assignedIds = new Set((db.assignments[eventId] ?? []).map((a) => a.studentId));
      const existingPrefs = db.preferences[eventId] ?? [];
      const alreadySubmittedIds = new Set(
        existingPrefs.filter((p) => p.round === round).map((p) => p.studentId),
      );

      if (seats.length === 0) return;

      const eligible = participants.filter(
        (p) =>
          p.attendance === AttendanceStatus.PRESENT &&
          !assignedIds.has(p.studentId) &&
          p.studentId !== excludeStudentId &&
          !alreadySubmittedIds.has(p.studentId),
      );

      const submitters = round === 1 && eligible.length > 5 ? eligible.slice(0, -2) : eligible;
      const now = Date.now();

      const excludedPref = excludeStudentId
        ? existingPrefs.find((p) => p.round === round && p.studentId === excludeStudentId)
        : undefined;

      const nextPrefs = [...existingPrefs];
      const submittedIds = new Set<string>();

      submitters.forEach((student, idx) => {
        let targetSeatId: string;
        if (excludedPref && idx < 2 && round === 1) {
          targetSeatId = excludedPref.seatId;
        } else if (idx < 3 && seats.length > 2) {
          targetSeatId = seats[seats.length - 1].seatId;
        } else {
          targetSeatId = seats[secureRandomInt(seats.length)].seatId;
        }
        const prefId = `${student.studentId}_${round}`;
        nextPrefs.push({
          id: prefId,
          studentId: student.studentId,
          uid: student.uid ?? `demo_uid_${student.studentId}`,
          round,
          seatId: targetSeatId,
          submittedAtMs: now + idx,
        });
        submittedIds.add(student.studentId);
      });

      db.preferences[eventId] = nextPrefs;
      db.participants[eventId] = participants.map((p) => {
        if (!submittedIds.has(p.studentId)) return p;
        return {
          ...p,
          ...(round === 1
            ? { hasSubmittedRound1: true }
            : round === 2
              ? { hasSubmittedRound2: true }
              : round === 3
                ? { hasSubmittedRound3: true }
                : round === 4
                  ? { hasSubmittedRound4: true }
                  : { hasSubmittedRound5: true }),
          updatedAtMs: now,
        };
      });
      saveState(db);
    },

    async simulateOtherStudentsRpsChoices(eventId: string, excludeStudentId?: string) {
      const db = loadState();
      const battles = db.battles[eventId] ?? [];
      const existingChoices = [...(db.choices[eventId] ?? [])];
      const hands = [RpsHand.ROCK, RpsHand.PAPER, RpsHand.SCISSORS];
      const now = Date.now();

      for (const battle of battles) {
        if (battle.status === BattleStatus.COMPLETED || !battle.currentMatchId) continue;
        const active = battle.matches.find((m) => m.matchId === battle.currentMatchId);
        if (!active) continue;

        const gameType = parseMiniGameType(battle.gameType);
        const targetPlayerIds = isGroupMiniGame(gameType)
          ? active.groupParticipantIds ?? battle.participantIds
          : [active.playerAId, active.playerBId].filter((id): id is string => Boolean(id));

        for (const pid of targetPlayerIds) {
          if (pid === excludeStudentId) continue;
          const choiceId = `${active.matchId}_${active.subRound}_${pid}`;
          if (existingChoices.some((c) => c.id === choiceId)) continue;

          if (gameType === MiniGameType.CHICKEN_STOP) {
            // Realistic gauge stops around 76.0%..104.0% (occasional dramatic burst!)
            const simulatedTenths = 760 + secureRandomInt(281);
            existingChoices.push({
              id: choiceId,
              battleId: battle.battleId,
              matchId: active.matchId,
              subRound: active.subRound,
              studentId: pid,
              uid: `demo_uid_${pid}`,
              chickenTenths: simulatedTenths,
              submittedAtMs: now,
            });
          } else if (gameType === MiniGameType.UNIQUE_CARD) {
            const cardMax = getUniqueCardMax(targetPlayerIds.length);
            existingChoices.push({
              id: choiceId,
              battleId: battle.battleId,
              matchId: active.matchId,
              subRound: active.subRound,
              studentId: pid,
              uid: `demo_uid_${pid}`,
              cardNumber: 1 + secureRandomInt(cardMax),
              submittedAtMs: now,
            });
          } else if (gameType === MiniGameType.TIMER_STOP) {
            const targetMs = getMatchTimerTargetMs(active);
            const simulatedMs = Math.max(500, targetMs - 750 + secureRandomInt(1501));
            existingChoices.push({
              id: choiceId,
              battleId: battle.battleId,
              matchId: active.matchId,
              subRound: active.subRound,
              studentId: pid,
              uid: `demo_uid_${pid}`,
              elapsedMs: simulatedMs,
              submittedAtMs: now,
            });
          } else if (gameType === MiniGameType.QUICK_DRAW) {
            const simulatedMs = 190 + secureRandomInt(290);
            existingChoices.push({
              id: choiceId,
              battleId: battle.battleId,
              matchId: active.matchId,
              subRound: active.subRound,
              studentId: pid,
              uid: `demo_uid_${pid}`,
              elapsedMs: simulatedMs,
              submittedAtMs: now,
            });
          } else if (gameType === MiniGameType.ODD_ONE_OUT) {
            const totalQ =
              active.oddOneOutPuzzle?.questions.length ?? SCHEMA_LIMITS.ODD_ONE_OUT_QUESTION_COUNT;
            const simulatedScore = totalQ;
            const simulatedMs = 6800 + secureRandomInt(11500);
            existingChoices.push({
              id: choiceId,
              battleId: battle.battleId,
              matchId: active.matchId,
              subRound: active.subRound,
              studentId: pid,
              uid: `demo_uid_${pid}`,
              memoryScore: simulatedScore,
              elapsedMs: simulatedMs,
              submittedAtMs: now,
            });
          } else if (gameType === MiniGameType.NUMBER_CARD) {
            existingChoices.push({
              id: choiceId,
              battleId: battle.battleId,
              matchId: active.matchId,
              subRound: active.subRound,
              studentId: pid,
              uid: `demo_uid_${pid}`,
              cardNumber: 1 + secureRandomInt(5),
              submittedAtMs: now,
            });
          } else if (gameType === MiniGameType.MEMORY_GRID) {
            const simulatedScore = 2 + secureRandomInt(4);
            const simulatedMs = 6500 + secureRandomInt(10001);
            existingChoices.push({
              id: choiceId,
              battleId: battle.battleId,
              matchId: active.matchId,
              subRound: active.subRound,
              studentId: pid,
              uid: `demo_uid_${pid}`,
              memoryScore: simulatedScore,
              elapsedMs: simulatedMs,
              submittedAtMs: now,
            });
          } else {
            existingChoices.push({
              id: choiceId,
              battleId: battle.battleId,
              matchId: active.matchId,
              subRound: active.subRound,
              studentId: pid,
              uid: `demo_uid_${pid}`,
              hand: hands[secureRandomInt(3)],
              submittedAtMs: now,
            });
          }
        }
      }

      // Also simulate a few spectator cheers from assigned students so Demo Mode showcases live cheer reactions!
      const activeBattles = battles.filter((b) => b.status !== BattleStatus.COMPLETED);
      if (activeBattles.length > 0) {
        const assignedIds = new Set((db.assignments[eventId] ?? []).map((a) => a.studentId));
        const spectators = (db.participants[eventId] ?? []).filter(
          (p) =>
            p.attendance === AttendanceStatus.PRESENT &&
            p.studentId !== excludeStudentId &&
            assignedIds.has(p.studentId),
        );
        const existingCheers = [...(db.cheers[eventId] ?? [])];
        spectators.slice(0, 4).forEach((spec, idx) => {
          const targetBattle = activeBattles[idx % activeBattles.length];
          const cheerId = `${targetBattle.battleId}_${spec.studentId}`;
          const prev = existingCheers.find((c) => c.id === cheerId);
          const nextCount = Math.min(SCHEMA_LIMITS.CHEER_MAX_COUNT, (prev?.cheerCount ?? 0) + 1 + secureRandomInt(2));
          const picked = CHEER_OPTIONS[secureRandomInt(CHEER_OPTIONS.length)];
          const updated: BattleCheer = {
            id: cheerId,
            battleId: targetBattle.battleId,
            round: targetBattle.round,
            studentId: spec.studentId,
            uid: spec.uid ?? `demo_uid_${spec.studentId}`,
            cheerType: picked.type,
            cheerCount: nextCount,
            updatedAtMs: now + idx * 120,
          };
          const idxExisting = existingCheers.findIndex((c) => c.id === cheerId);
          if (idxExisting >= 0) existingCheers[idxExisting] = updated;
          else existingCheers.push(updated);
        });
        db.cheers[eventId] = existingCheers;
      }

      db.choices[eventId] = existingChoices;
      saveState(db);
    },
  },
};
