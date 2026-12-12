import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  resolvePreferencesRound,
  runFinalRandomAssignment,
  verifyDataIntegrity,
} from '../engine/allocation';
import { generateJoinCode } from '../engine/random';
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
  Classroom,
  ClassStudent,
  DEFAULT_ROUND_MINI_GAMES,
  EventParticipant,
  EventSeat,
  EventStatus,
  getBattleStatusForRound,
  getPreferenceStatusForRound,
  getRoundMiniGameMode,
  isPreferenceStatus,
  makeSeatId,
  makeSeatLabel,
  makeSelfEntryStudentId,
  MiniGameType,
  parseCheerType,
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
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  CreateClassInput,
  CreateEventInput,
  EventBundle,
  JoinResult,
  LiveEventConfigUpdate,
  SeatLiveRepository,
} from './storeTypes';

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function makeDocId(prefix: string): string {
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

export const firestoreRepository: SeatLiveRepository = {
  mode: 'firebase',

  subscribeClasses(teacherUid, onData, onError) {
    const path = 'classes';
    const q = query(
      collection(db, path),
      where('teacherUid', '==', teacherUid),
      limit(50),
    );
    return onSnapshot(
      q,
      (snap) => {
        const list: Classroom[] = snap.docs
          // Ignore local optimistic creations before server commits the parent doc
          // so subcollection listeners (classes/{id}/students) never race isClassTeacher()
          .filter((d) => !(d.metadata.hasPendingWrites && d.data().createdAt == null))
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              name: String(data.name ?? ''),
              teacherUid: String(data.teacherUid ?? ''),
              rows: Number(data.rows ?? 6),
              cols: Number(data.cols ?? 6),
              disabledSeatIds: Array.isArray(data.disabledSeatIds) ? data.disabledSeatIds : [],
              studentCount: Number(data.studentCount ?? 0),
              registrationMode: parseRegistrationMode(data.registrationMode),
              createdAtMs: toMs(data.createdAt),
              updatedAtMs: toMs(data.updatedAt),
            };
          })
          .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        onData(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (e) {
          onError(e as Error);
        }
      },
    );
  },

  subscribeClassStudents(classId, onData, onError) {
    const path = `classes/${classId}/students`;
    const q = query(collection(db, path), orderBy('studentNumber', 'asc'), limit(100));
    return onSnapshot(
      q,
      (snap) => {
        const list: ClassStudent[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            displayName: String(data.displayName ?? ''),
            studentNumber: Number(data.studentNumber ?? 0),
            enabled: Boolean(data.enabled ?? true),
            createdAtMs: toMs(data.createdAt),
          };
        });
        onData(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (e) {
          onError(e as Error);
        }
      },
    );
  },

  async createClass(input: CreateClassInput): Promise<string> {
    const classId = makeDocId('cls');
    const cleanName = input.name.trim().slice(0, SCHEMA_LIMITS.CLASS_NAME_MAX);
    const validStudents = input.students
      .slice(0, 200)
      .map((s, idx) => ({
        displayName: s.displayName.trim().slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
        studentNumber: Math.min(200, Math.max(1, Math.trunc(s.studentNumber || idx + 1))),
      }))
      .filter((s) => s.displayName.length > 0);

    const path = `classes/${classId}`;
    try {
      // Step 1: Commit parent class document first so subcollection security rules
      // (isClassTeacher) observe the committed parent document before writing students.
      await setDoc(doc(db, 'classes', classId), {
        name: cleanName,
        teacherUid: input.teacherUid,
        rows: Math.min(SCHEMA_LIMITS.MAX_ROWS, Math.max(1, Math.trunc(input.rows))),
        cols: Math.min(SCHEMA_LIMITS.MAX_COLS, Math.max(1, Math.trunc(input.cols))),
        disabledSeatIds: input.disabledSeatIds.slice(0, 144),
        studentCount: validStudents.length,
        registrationMode: input.registrationMode,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Step 2: Create student roster documents in a batched write
      if (validStudents.length > 0) {
        const batch = writeBatch(db);
        for (let i = 0; i < validStudents.length; i++) {
          const stuId = `stu_${String(i + 1).padStart(3, '0')}`;
          batch.set(doc(db, 'classes', classId, 'students', stuId), {
            displayName: validStudents[i].displayName,
            studentNumber: validStudents[i].studentNumber,
            enabled: true,
            createdAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }

      return classId;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  },

  async updateClass(classId, updates) {
    const path = `classes/${classId}`;
    const validStudents = updates.students
      .slice(0, 200)
      .map((s, idx) => ({
        id: s.id ?? `stu_${String(idx + 1).padStart(3, '0')}`,
        displayName: s.displayName.trim().slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
        studentNumber: Math.min(200, Math.max(1, Math.trunc(s.studentNumber || idx + 1))),
      }))
      .filter((s) => s.displayName.length > 0);

    try {
      const existingSnap = await getDocs(
        query(collection(db, 'classes', classId, 'students'), limit(200)),
      );
      const nextIds = new Set(validStudents.map((s) => s.id));
      const batch = writeBatch(db);

      batch.update(doc(db, 'classes', classId), {
        name: updates.name.trim().slice(0, SCHEMA_LIMITS.CLASS_NAME_MAX),
        rows: Math.min(SCHEMA_LIMITS.MAX_ROWS, Math.max(1, Math.trunc(updates.rows))),
        cols: Math.min(SCHEMA_LIMITS.MAX_COLS, Math.max(1, Math.trunc(updates.cols))),
        disabledSeatIds: updates.disabledSeatIds.slice(0, 144),
        studentCount: validStudents.length,
        registrationMode: updates.registrationMode,
        updatedAt: serverTimestamp(),
      });

      for (const oldDoc of existingSnap.docs) {
        if (!nextIds.has(oldDoc.id)) {
          batch.delete(oldDoc.ref);
        }
      }

      const existingIds = new Set(existingSnap.docs.map((d) => d.id));
      for (const s of validStudents) {
        const ref = doc(db, 'classes', classId, 'students', s.id);
        if (existingIds.has(s.id)) {
          batch.update(ref, {
            displayName: s.displayName,
            studentNumber: s.studentNumber,
            enabled: true,
          });
        } else {
          batch.set(ref, {
            displayName: s.displayName,
            studentNumber: s.studentNumber,
            enabled: true,
            createdAt: serverTimestamp(),
          });
        }
      }

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async deleteClass(classId) {
    const path = `classes/${classId}`;
    try {
      const stuSnap = await getDocs(query(collection(db, path, 'students'), limit(200)));
      if (stuSnap.docs.length > 0) {
        const batch = writeBatch(db);
        for (const d of stuSnap.docs) {
          batch.delete(d.ref);
        }
        await batch.commit();
      }
      await deleteDoc(doc(db, 'classes', classId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },

  subscribeTeacherEvents(hostUid, onData, onError) {
    const path = 'events';
    const q = query(
      collection(db, path),
      where('hostUid', '==', hostUid),
      limit(50),
    );
    return onSnapshot(
      q,
      (snap) => {
        const list: SeatEvent[] = snap.docs
          .filter((d) => !(d.metadata.hasPendingWrites && d.data().createdAt == null))
          .map((d) => parseSeatEvent(d.id, d.data()))
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        onData(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (e) {
          onError(e as Error);
        }
      },
    );
  },

  async createEvent(input: CreateEventInput): Promise<SeatEvent> {
    const eventId = makeDocId('evt');
    const joinCode = generateJoinCode(6);
    const absentSet = new Set(input.absentStudentIds);
    const disabledSet = new Set(input.disabledSeatIds);

    const registrationMode = input.registrationMode;
    const isSelfEntry = registrationMode === RegistrationMode.SELF_ENTRY;
    const presentCount = isSelfEntry
      ? 0
      : input.students.filter((s) => !absentSet.has(s.id)).length;
    const totalSeats = input.classroom.rows * input.classroom.cols;
    const availableSeatCount = totalSeats - disabledSet.size;
    const title = input.title.trim().slice(0, SCHEMA_LIMITS.EVENT_TITLE_MAX);

    const roundMiniGames = parseRoundMiniGames(
      input.roundMiniGames ?? DEFAULT_ROUND_MINI_GAMES,
      input.miniGameMode,
    );
    const maxRounds = parseMaxRounds(input.maxRounds);
    const maxConsecutiveDraws = parseMaxConsecutiveDraws(input.maxConsecutiveDraws);

    const path = `events/${eventId}`;
    try {
      // Step 1: Create parent event doc first so subcollection security rules see it via getEvent()
      await setDoc(doc(db, 'events', eventId), {
        title,
        classId: input.classroom.id,
        className: input.classroom.name,
        hostUid: input.hostUid,
        joinCode,
        status: EventStatus.SETUP,
        round: 0,
        rows: input.classroom.rows,
        cols: input.classroom.cols,
        absentSeatPolicy: input.absentSeatPolicy,
        registrationMode,
        miniGameMode: roundMiniGames.round1,
        roundMiniGames,
        maxRounds,
        maxConsecutiveDraws,
        preferenceTimeLimitSec: input.preferenceTimeLimitSec,
        rpsTimeLimitSec: input.rpsTimeLimitSec,
        phaseDeadlineMs: null,
        presentCount,
        availableSeatCount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Step 2: Create join code lookup, participants (PRE_REGISTERED only), and seats in batched write
      const batch = writeBatch(db);
      batch.set(doc(db, 'joinCodes', joinCode), {
        eventId,
        hostUid: input.hostUid,
        active: true,
        createdAt: serverTimestamp(),
      });

      if (!isSelfEntry) {
        for (const stu of input.students) {
          const attendance = absentSet.has(stu.id)
            ? AttendanceStatus.ABSENT
            : AttendanceStatus.PRESENT;
          batch.set(doc(db, 'events', eventId, 'participants', stu.id), {
            studentId: stu.id,
            displayName: stu.displayName,
            studentNumber: stu.studentNumber,
            attendance,
            uid: null,
            participantStatus: ParticipantStatus.NOT_JOINED,
            reconnectRequestedUid: null,
            hasSubmittedRound1: false,
            hasSubmittedRound2: false,
            hasSubmittedRound3: false,
            updatedAt: serverTimestamp(),
          });
        }
      }

      for (let r = 0; r < input.classroom.rows; r++) {
        for (let c = 0; c < input.classroom.cols; c++) {
          const seatId = makeSeatId(r, c);
          batch.set(doc(db, 'events', eventId, 'seats', seatId), {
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

      await batch.commit();

      return {
        id: eventId,
        title,
        classId: input.classroom.id,
        className: input.classroom.name,
        hostUid: input.hostUid,
        joinCode,
        status: EventStatus.SETUP,
        round: 0,
        rows: input.classroom.rows,
        cols: input.classroom.cols,
        absentSeatPolicy: input.absentSeatPolicy,
        registrationMode,
        miniGameMode: roundMiniGames.round1,
        roundMiniGames,
        maxRounds,
        maxConsecutiveDraws,
        preferenceTimeLimitSec: input.preferenceTimeLimitSec,
        rpsTimeLimitSec: input.rpsTimeLimitSec,
        phaseDeadlineMs: null,
        presentCount,
        availableSeatCount,
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  },

  subscribeEventBundle(eventId, role, viewerUid, onData, onError, viewerStudentId) {
    const state: EventBundle = {
      event: null,
      participants: [],
      seats: [],
      battles: [],
      assignments: [],
      preferences: [],
      choices: [],
      cheers: [],
    };
    let disposed = false;
    let emitQueued = false;
    const emit = () => {
      if (disposed || emitQueued) return;
      emitQueued = true;
      queueMicrotask(() => {
        emitQueued = false;
        if (!disposed) {
          onData({ ...state });
        }
      });
    };

    const unsubs: (() => void)[] = [];
    const choiceUnsubs = new Map<string, () => void>();
    const choicesByBattle = new Map<string, BattleChoice[]>();

    const syncChoicesState = () => {
      const flat: BattleChoice[] = [];
      for (const arr of choicesByBattle.values()) {
        flat.push(...arr);
      }
      state.choices = flat;
      emit();
    };

    const onErr = (op: OperationType, path: string) => (error: unknown) => {
      try {
        handleFirestoreError(error, op, path);
      } catch (e) {
        onError(e as Error);
      }
    };

    const resolveEffectiveStudentId = (): string | null => {
      if (viewerStudentId) return viewerStudentId;
      const found = state.participants.find((p) => p.uid === viewerUid);
      return found ? found.studentId : null;
    };

    /**
     * 40-student Wi-Fi optimization:
     * - Completed battles NEVER keep open choice listeners (results live in revealedGroupResults).
     * - Students ONLY listen to choices for the single active battle they participate in (0 or 1 listener instead of 15!).
     */
    const syncChoiceListeners = () => {
      const myStuId = role === 'student' ? resolveEffectiveStudentId() : null;
      const desiredBattleIds = new Set<string>();

      for (const battle of state.battles) {
        if (battle.status === BattleStatus.COMPLETED) continue;
        if (role === 'student') {
          if (!myStuId || !battle.participantIds.includes(myStuId)) continue;
        }
        desiredBattleIds.add(battle.battleId);
      }

      let removedAny = false;
      for (const [bId, unsub] of choiceUnsubs.entries()) {
        if (!desiredBattleIds.has(bId)) {
          unsub();
          choiceUnsubs.delete(bId);
          choicesByBattle.delete(bId);
          removedAny = true;
        }
      }
      if (removedAny) {
        syncChoicesState();
      }

      for (const battle of state.battles) {
        if (!desiredBattleIds.has(battle.battleId)) continue;
        if (choiceUnsubs.has(battle.battleId)) continue;

        const choiceCol = collection(db, 'events', eventId, 'battles', battle.battleId, 'choices');
        const choiceQuery =
          role === 'teacher'
            ? query(choiceCol, limit(500))
            : query(choiceCol, where('uid', '==', viewerUid), limit(20));

        const cUnsub = onSnapshot(
          choiceQuery,
          (cSnap) => {
            choicesByBattle.set(
              battle.battleId,
              cSnap.docs.map((cd) => {
                const cdata = cd.data();
                return {
                  id: cd.id,
                  battleId: battle.battleId,
                  matchId: String(cdata.matchId ?? ''),
                  subRound: Number(cdata.subRound ?? 1),
                  studentId: String(cdata.studentId ?? ''),
                  uid: String(cdata.uid ?? ''),
                  hand: (cdata.hand as RpsHand | null) ?? null,
                  cardNumber: typeof cdata.cardNumber === 'number' ? cdata.cardNumber : null,
                  elapsedMs: typeof cdata.elapsedMs === 'number' ? cdata.elapsedMs : null,
                  memoryScore: typeof cdata.memoryScore === 'number' ? cdata.memoryScore : null,
                  chickenTenths:
                    typeof cdata.chickenTenths === 'number' ? cdata.chickenTenths : null,
                  submittedAtMs: toMs(cdata.submittedAt),
                };
              }),
            );
            syncChoicesState();
          },
          onErr(OperationType.LIST, `events/${eventId}/battles/${battle.battleId}/choices`),
        );
        choiceUnsubs.set(battle.battleId, cUnsub);
      }
    };

    // 1. Event doc
    unsubs.push(
      onSnapshot(
        doc(db, 'events', eventId),
        (snap) => {
          state.event = snap.exists() ? parseSeatEvent(snap.id, snap.data()) : null;
          emit();
        },
        onErr(OperationType.GET, `events/${eventId}`),
      ),
    );

    // 2. Participants (students strictly query PRESENT only to match DB security rules!)
    const partCol = collection(db, 'events', eventId, 'participants');
    const partQuery =
      role === 'teacher'
        ? query(partCol, orderBy('studentNumber', 'asc'), limit(100))
        : query(partCol, where('attendance', '==', AttendanceStatus.PRESENT), limit(100));

    unsubs.push(
      onSnapshot(
        partQuery,
        (snap) => {
          state.participants = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                studentId: d.id,
                displayName: String(data.displayName ?? ''),
                studentNumber: Number(data.studentNumber ?? 0),
                attendance: data.attendance as AttendanceStatus,
                uid: (data.uid as string | null) ?? null,
                participantStatus: data.participantStatus as ParticipantStatus,
                reconnectRequestedUid: (data.reconnectRequestedUid as string | null) ?? null,
                hasSubmittedRound1: Boolean(data.hasSubmittedRound1),
                hasSubmittedRound2: Boolean(data.hasSubmittedRound2),
                hasSubmittedRound3: Boolean(data.hasSubmittedRound3),
                hasSubmittedRound4: Boolean(data.hasSubmittedRound4),
                hasSubmittedRound5: Boolean(data.hasSubmittedRound5),
                updatedAtMs: toMs(data.updatedAt),
              };
            })
            .sort((a, b) => a.studentNumber - b.studentNumber);
          if (role === 'student') {
            syncChoiceListeners();
          }
          emit();
        },
        onErr(OperationType.LIST, `events/${eventId}/participants`),
      ),
    );

    // 3. Seats
    unsubs.push(
      onSnapshot(
        query(collection(db, 'events', eventId, 'seats'), limit(150)),
        (snap) => {
          state.seats = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                seatId: d.id,
                row: Number(data.row ?? 0),
                column: Number(data.column ?? 0),
                label: String(data.label ?? d.id),
                enabled: Boolean(data.enabled),
                assignedStudentId: (data.assignedStudentId as string | null) ?? null,
                assignedStudentName: (data.assignedStudentName as string | null) ?? null,
                assignmentType: (data.assignmentType as AssignmentType | null) ?? null,
              };
            })
            .sort((a, b) => (a.row !== b.row ? a.row - b.row : a.column - b.column));
          emit();
        },
        onErr(OperationType.LIST, `events/${eventId}/seats`),
      ),
    );

    // 4. Assignments (Teacher watches all; Student watches only own single doc when viewerStudentId is known!)
    if (role === 'student' && viewerStudentId) {
      unsubs.push(
        onSnapshot(
          doc(db, 'events', eventId, 'assignments', viewerStudentId),
          (d) => {
            if (!d.exists()) {
              state.assignments = [];
            } else {
              const data = d.data();
              state.assignments = [
                {
                  studentId: d.id,
                  displayName: String(data.displayName ?? ''),
                  seatId: String(data.seatId ?? ''),
                  seatLabel: String(data.seatLabel ?? ''),
                  row: Number(data.row ?? 0),
                  column: Number(data.column ?? 0),
                  assignmentType: data.assignmentType as AssignmentType,
                  confirmedAtMs: toMs(data.confirmedAt),
                },
              ];
            }
            emit();
          },
          onErr(OperationType.GET, `events/${eventId}/assignments/${viewerStudentId}`),
        ),
      );
    } else {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'events', eventId, 'assignments'), limit(150)),
          (snap) => {
            state.assignments = snap.docs.map((d) => {
              const data = d.data();
              return {
                studentId: d.id,
                displayName: String(data.displayName ?? ''),
                seatId: String(data.seatId ?? ''),
                seatLabel: String(data.seatLabel ?? ''),
                row: Number(data.row ?? 0),
                column: Number(data.column ?? 0),
                assignmentType: data.assignmentType as AssignmentType,
                confirmedAtMs: toMs(data.confirmedAt),
              };
            });
            emit();
          },
          onErr(OperationType.LIST, `events/${eventId}/assignments`),
        ),
      );
    }

    // 5. Preferences (Teacher reads all; Student queries only own uid)
    const prefCol = collection(db, 'events', eventId, 'preferences');
    const prefQuery =
      role === 'teacher'
        ? query(prefCol, limit(300))
        : query(prefCol, where('uid', '==', viewerUid), limit(10));

    unsubs.push(
      onSnapshot(
        prefQuery,
        (snap) => {
          state.preferences = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              studentId: String(data.studentId ?? ''),
              uid: String(data.uid ?? ''),
              round: Number(data.round ?? 1) as RoundNumber,
              seatId: String(data.seatId ?? ''),
              submittedAtMs: toMs(data.submittedAt),
            };
          });
          emit();
        },
        onErr(OperationType.LIST, `events/${eventId}/preferences`),
      ),
    );

    // 6. Battles + pruned choices listeners
    unsubs.push(
      onSnapshot(
        query(collection(db, 'events', eventId, 'battles'), limit(120)),
        (snap) => {
          state.battles = snap.docs.map((d) => {
            const data = d.data();
            return {
              battleId: d.id,
              round: Number(data.round ?? 1) as RoundNumber,
              targetSeatId: String(data.targetSeatId ?? ''),
              targetSeatLabel: String(data.targetSeatLabel ?? ''),
              gameType: parseMiniGameType(data.gameType),
              participantIds: Array.isArray(data.participantIds) ? data.participantIds : [],
              status: data.status as BattleStatus,
              winnerStudentId: (data.winnerStudentId as string | null) ?? null,
              currentMatchId: (data.currentMatchId as string | null) ?? null,
              matches: Array.isArray(data.matches) ? data.matches : [],
              updatedAtMs: toMs(data.updatedAt),
            };
          });
          syncChoiceListeners();
          emit();
        },
        onErr(OperationType.LIST, `events/${eventId}/battles`),
      ),
    );

    // 7. Live Spectator Cheers (bounded single-collection listener)
    unsubs.push(
      onSnapshot(
        query(collection(db, 'events', eventId, 'cheers'), limit(200)),
        (snap) => {
          state.cheers = snap.docs
            .map((d): BattleCheer => {
              const data = d.data();
              return {
                id: d.id,
                battleId: String(data.battleId ?? ''),
                round: (Number(data.round ?? 1) as RoundNumber),
                studentId: String(data.studentId ?? ''),
                uid: String(data.uid ?? ''),
                cheerType: parseCheerType(data.cheerType),
                cheerCount: Number(data.cheerCount ?? 1),
                updatedAtMs: toMs(data.updatedAt),
              };
            })
            .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
          emit();
        },
        onErr(OperationType.LIST, `events/${eventId}/cheers`),
      ),
    );

    return () => {
      disposed = true;
      for (const u of unsubs) u();
      for (const u of choiceUnsubs.values()) u();
    };
  },

  async setParticipantAttendance(eventId, studentId, attendance) {
    const path = `events/${eventId}/participants/${studentId}`;
    try {
      await runTransaction(db, async (tx) => {
        const evtRef = doc(db, 'events', eventId);
        const partRef = doc(db, 'events', eventId, 'participants', studentId);
        const [evtSnap, partSnap] = await Promise.all([tx.get(evtRef), tx.get(partRef)]);
        if (!evtSnap.exists() || !partSnap.exists()) throw new Error('対象データが見つかりません。');
        const evt = evtSnap.data();
        if (evt.status !== EventStatus.SETUP) {
          throw new Error('受付開始後は出席状況を変更できません。');
        }
        const prev = partSnap.data().attendance as AttendanceStatus;
        if (prev === attendance) return;
        const delta = attendance === AttendanceStatus.PRESENT ? 1 : -1;
        tx.update(partRef, { attendance, updatedAt: serverTimestamp() });
        tx.update(evtRef, {
          presentCount: Math.max(0, Number(evt.presentCount ?? 0) + delta),
          updatedAt: serverTimestamp(),
        });
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async setSeatEnabled(eventId, seatId, enabled) {
    const path = `events/${eventId}/seats/${seatId}`;
    try {
      await runTransaction(db, async (tx) => {
        const evtRef = doc(db, 'events', eventId);
        const seatRef = doc(db, 'events', eventId, 'seats', seatId);
        const [evtSnap, seatSnap] = await Promise.all([tx.get(evtRef), tx.get(seatRef)]);
        if (!evtSnap.exists() || !seatSnap.exists()) throw new Error('座席が見つかりません。');
        const evt = evtSnap.data();
        if (evt.status !== EventStatus.SETUP) {
          throw new Error('受付開始後は使用不可座席を変更できません。');
        }
        const prev = Boolean(seatSnap.data().enabled);
        if (prev === enabled) return;
        const delta = enabled ? 1 : -1;
        tx.update(seatRef, { enabled });
        tx.update(evtRef, {
          availableSeatCount: Math.max(0, Number(evt.availableSeatCount ?? 0) + delta),
          updatedAt: serverTimestamp(),
        });
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async updateSetupConfig(eventId, config) {
    const path = `events/${eventId}`;
    try {
      await updateDoc(doc(db, 'events', eventId), {
        absentSeatPolicy: config.absentSeatPolicy,
        ...(config.registrationMode ? { registrationMode: config.registrationMode } : {}),
        ...(config.miniGameMode ? { miniGameMode: config.miniGameMode } : {}),
        ...(config.roundMiniGames ? { roundMiniGames: config.roundMiniGames } : {}),
        ...(config.maxRounds ? { maxRounds: config.maxRounds } : {}),
        ...(typeof config.maxConsecutiveDraws === 'number'
          ? { maxConsecutiveDraws: config.maxConsecutiveDraws }
          : {}),
        preferenceTimeLimitSec: config.preferenceTimeLimitSec,
        rpsTimeLimitSec: config.rpsTimeLimitSec,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async updateLiveEventConfig(eventId: string, config: LiveEventConfigUpdate) {
    const path = `events/${eventId}`;
    try {
      const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (config.roundMiniGames) {
        payload.roundMiniGames = config.roundMiniGames;
        payload.miniGameMode = config.miniGameMode ?? config.roundMiniGames.round1;
      } else if (config.miniGameMode) {
        payload.miniGameMode = config.miniGameMode;
      }
      if (config.maxRounds) payload.maxRounds = config.maxRounds;
      if (typeof config.maxConsecutiveDraws === 'number') {
        payload.maxConsecutiveDraws = config.maxConsecutiveDraws;
      }
      if (typeof config.preferenceTimeLimitSec === 'number') {
        payload.preferenceTimeLimitSec = config.preferenceTimeLimitSec;
      }
      if (typeof config.rpsTimeLimitSec === 'number') {
        payload.rpsTimeLimitSec = config.rpsTimeLimitSec;
      }
      await updateDoc(doc(db, 'events', eventId), payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async extendPhaseDeadline(eventId: string, extraSec: number) {
    const path = `events/${eventId}`;
    try {
      await runTransaction(db, async (tx) => {
        const evtRef = doc(db, 'events', eventId);
        const snap = await tx.get(evtRef);
        if (!snap.exists()) return;
        const data = snap.data();
        const base = Math.max(
          Date.now(),
          typeof data.phaseDeadlineMs === 'number' ? data.phaseDeadlineMs : Date.now(),
        );
        tx.update(evtRef, {
          phaseDeadlineMs: base + Math.max(10, Math.trunc(extraSec)) * 1000,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async addManualParticipant(eventId, studentNumber, displayName) {
    const cleanName = displayName.trim().slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX);
    const num = Math.trunc(studentNumber);
    if (!cleanName) throw new Error('氏名を入力してください。');
    if (!Number.isInteger(num) || num < 1 || num > 200) {
      throw new Error('出席番号は1〜200の数字で入力してください。');
    }
    const studentId = makeSelfEntryStudentId(num);
    const path = `events/${eventId}/participants/${studentId}`;
    try {
      await runTransaction(db, async (tx) => {
        const evtRef = doc(db, 'events', eventId);
        const partRef = doc(db, 'events', eventId, 'participants', studentId);
        const [evtSnap, partSnap] = await Promise.all([tx.get(evtRef), tx.get(partRef)]);
        if (!evtSnap.exists()) throw new Error('イベントが見つかりません。');
        const evt = parseSeatEvent(evtSnap.id, evtSnap.data());
        if (evt.status !== EventStatus.CHECK_IN || evt.registrationMode !== RegistrationMode.SELF_ENTRY) {
          throw new Error('生徒セルフ入力の参加受付中のみ手動追加できます。');
        }
        if (partSnap.exists()) {
          throw new Error(`出席番号 ${num}番 はすでに登録されています。`);
        }
        tx.set(partRef, {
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
          updatedAt: serverTimestamp(),
        });
      });
      return studentId;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  },

  async removeSelfEntryParticipant(eventId, studentId) {
    const path = `events/${eventId}/participants/${studentId}`;
    try {
      await deleteDoc(doc(db, 'events', eventId, 'participants', studentId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  },

  async startCheckIn(eventId) {
    const path = `events/${eventId}`;
    try {
      await runTransaction(db, async (tx) => {
        const evtRef = doc(db, 'events', eventId);
        const evtSnap = await tx.get(evtRef);
        if (!evtSnap.exists()) throw new Error('イベントが見つかりません。');
        const evt = parseSeatEvent(evtSnap.id, evtSnap.data());
        const check = canTransition(evt.status, EventStatus.CHECK_IN, {
          presentCount: evt.presentCount,
          availableSeatCount: evt.availableSeatCount,
          incompleteBattleCount: 0,
          unassignedPresentCount: evt.presentCount,
          integrityValid: false,
          registrationMode: evt.registrationMode,
        });
        if (!check.allowed) throw new Error(check.reason ?? '状態遷移できません。');

        tx.update(evtRef, {
          status: EventStatus.CHECK_IN,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async startPreferenceRound(eventId, round, nextMiniGameMode) {
    const path = `events/${eventId}`;
    const targetStatus = getPreferenceStatusForRound(round);
    try {
      const [battlesSnap, participantsSnap, assignmentsSnap] = await Promise.all([
        getDocs(query(collection(db, 'events', eventId, 'battles'), limit(120))),
        getDocs(query(collection(db, 'events', eventId, 'participants'), limit(150))),
        getDocs(query(collection(db, 'events', eventId, 'assignments'), limit(150))),
      ]);
      const incompleteBattles = battlesSnap.docs.filter(
        (d) => d.data().status !== BattleStatus.COMPLETED,
      ).length;
      const presentCount = participantsSnap.docs.filter(
        (d) => d.data().attendance === AttendanceStatus.PRESENT,
      ).length;

      await runTransaction(db, async (tx) => {
        const evtRef = doc(db, 'events', eventId);
        const evtSnap = await tx.get(evtRef);
        if (!evtSnap.exists()) throw new Error('イベントが見つかりません。');
        const evt = parseSeatEvent(evtSnap.id, evtSnap.data());
        const check = canTransition(evt.status, targetStatus, {
          presentCount,
          availableSeatCount: evt.availableSeatCount,
          incompleteBattleCount: incompleteBattles,
          unassignedPresentCount: Math.max(0, presentCount - assignmentsSnap.size),
          integrityValid: false,
          registrationMode: evt.registrationMode,
          currentRound: evt.round,
        });
        if (!check.allowed) throw new Error(check.reason ?? '状態遷移できません。');

        const updatePayload: Record<string, unknown> = {
          status: targetStatus,
          round,
          maxRounds: Math.max(evt.maxRounds, round),
          phaseDeadlineMs: Date.now() + evt.preferenceTimeLimitSec * 1000,
          updatedAt: serverTimestamp(),
        };
        if (nextMiniGameMode) {
          const nextMap = {
            ...evt.roundMiniGames,
            [`round${round}`]: nextMiniGameMode,
          };
          updatePayload.roundMiniGames = nextMap;
          if (round === 1) {
            updatePayload.miniGameMode = nextMiniGameMode;
          }
        }
        if (evt.status === EventStatus.CHECK_IN) {
          updatePayload.presentCount = presentCount;
        }
        tx.update(evtRef, updatePayload);
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async closePreferenceRound(eventId, round) {
    const path = `events/${eventId}`;
    try {
      const [evtSnap, partSnap, seatSnap, prefSnap, assignSnap] = await Promise.all([
        getDoc(doc(db, 'events', eventId)),
        getDocs(query(collection(db, 'events', eventId, 'participants'), limit(100))),
        getDocs(query(collection(db, 'events', eventId, 'seats'), limit(150))),
        getDocs(query(collection(db, 'events', eventId, 'preferences'), limit(300))),
        getDocs(query(collection(db, 'events', eventId, 'assignments'), limit(150))),
      ]);

      if (!evtSnap.exists()) throw new Error('イベントが見つかりません。');
      const evt = parseSeatEvent(evtSnap.id, evtSnap.data());
      const expectedStatus = getPreferenceStatusForRound(round);
      if (evt.status !== expectedStatus) {
        throw new Error('希望受付中ではないため締め切れません。');
      }

      const participants: EventParticipant[] = partSnap.docs.map((d) => ({
        studentId: d.id,
        displayName: String(d.data().displayName ?? ''),
        studentNumber: Number(d.data().studentNumber ?? 0),
        attendance: d.data().attendance as AttendanceStatus,
        uid: (d.data().uid as string | null) ?? null,
        participantStatus: d.data().participantStatus as ParticipantStatus,
        reconnectRequestedUid: (d.data().reconnectRequestedUid as string | null) ?? null,
        hasSubmittedRound1: Boolean(d.data().hasSubmittedRound1),
        hasSubmittedRound2: Boolean(d.data().hasSubmittedRound2),
        hasSubmittedRound3: Boolean(d.data().hasSubmittedRound3),
        hasSubmittedRound4: Boolean(d.data().hasSubmittedRound4),
        hasSubmittedRound5: Boolean(d.data().hasSubmittedRound5),
        updatedAtMs: toMs(d.data().updatedAt),
      }));

      const seats: EventSeat[] = seatSnap.docs.map((d) => ({
        seatId: d.id,
        row: Number(d.data().row ?? 0),
        column: Number(d.data().column ?? 0),
        label: String(d.data().label ?? d.id),
        enabled: Boolean(d.data().enabled),
        assignedStudentId: (d.data().assignedStudentId as string | null) ?? null,
        assignedStudentName: (d.data().assignedStudentName as string | null) ?? null,
        assignmentType: (d.data().assignmentType as AssignmentType | null) ?? null,
      }));

      const preferences: SeatPreference[] = prefSnap.docs.map((d) => ({
        id: d.id,
        studentId: String(d.data().studentId ?? ''),
        uid: String(d.data().uid ?? ''),
        round: Number(d.data().round ?? 1) as RoundNumber,
        seatId: String(d.data().seatId ?? ''),
        submittedAtMs: toMs(d.data().submittedAt),
      }));

      const existingAssignments: SeatAssignment[] = assignSnap.docs.map((d) => ({
        studentId: d.id,
        displayName: String(d.data().displayName ?? ''),
        seatId: String(d.data().seatId ?? ''),
        seatLabel: String(d.data().seatLabel ?? ''),
        row: Number(d.data().row ?? 0),
        column: Number(d.data().column ?? 0),
        assignmentType: d.data().assignmentType as AssignmentType,
        confirmedAtMs: toMs(d.data().confirmedAt),
      }));

      const nowMs = Date.now();
      const roundMode = getRoundMiniGameMode(evt, round);
      const result = resolvePreferencesRound({
        round,
        participants,
        seats,
        preferences,
        existingAssignments,
        rpsTimeLimitSec: evt.rpsTimeLimitSec,
        miniGameMode: roundMode,
        nowMs,
      });

      const presentCount = participants.filter(
        (p) => p.attendance === AttendanceStatus.PRESENT,
      ).length;
      const totalAssignedAfter = existingAssignments.length + result.newAssignments.length;

      let nextStatus: EventStatus;
      const nextRound: RoundNumber = round;
      if (result.newBattles.length > 0) {
        nextStatus = getBattleStatusForRound(round);
      } else if (totalAssignedAfter < presentCount && round < SCHEMA_LIMITS.MAX_SUPPORTED_ROUNDS) {
        // Pause on BATTLE_N (0 battles) so the teacher sees live settlement progress
        // and explicitly decides whether to run another preference round or jump to random assignment.
        nextStatus = getBattleStatusForRound(round);
      } else {
        nextStatus = EventStatus.FINAL_REVIEW;
      }

      const committed = await runTransaction(db, async (tx) => {
        const evtRef = doc(db, 'events', eventId);
        const freshEvtSnap = await tx.get(evtRef);
        if (!freshEvtSnap.exists()) return false;
        if (freshEvtSnap.data().status !== expectedStatus) return false;

        for (const a of result.newAssignments) {
          tx.set(doc(db, 'events', eventId, 'assignments', a.studentId), {
            studentId: a.studentId,
            displayName: a.displayName,
            seatId: a.seatId,
            seatLabel: a.seatLabel,
            row: a.row,
            column: a.column,
            assignmentType: a.assignmentType,
            confirmedAt: serverTimestamp(),
          });
          tx.update(doc(db, 'events', eventId, 'seats', a.seatId), {
            assignedStudentId: a.studentId,
            assignedStudentName: a.displayName,
            assignmentType: a.assignmentType,
          });
        }

        for (const b of result.newBattles) {
          tx.set(doc(db, 'events', eventId, 'battles', b.battleId), {
            battleId: b.battleId,
            round: b.round,
            targetSeatId: b.targetSeatId,
            targetSeatLabel: b.targetSeatLabel,
            gameType: b.gameType,
            participantIds: b.participantIds,
            status: b.status,
            winnerStudentId: b.winnerStudentId,
            currentMatchId: b.currentMatchId,
            matches: b.matches,
            updatedAt: serverTimestamp(),
          });
        }

        const isNextPref = isPreferenceStatus(nextStatus);
        tx.update(evtRef, {
          status: nextStatus,
          round: nextRound,
          phaseDeadlineMs: isNextPref ? nowMs + evt.preferenceTimeLimitSec * 1000 : null,
          updatedAt: serverTimestamp(),
        });
        return true;
      });

      return committed
        ? {
            autoAssignedCount: result.newAssignments.length,
            battleCount: result.newBattles.length,
          }
        : { autoAssignedCount: 0, battleCount: 0 };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async resolveBattleMatch(eventId, battleId, forceTimeout = false) {
    const path = `events/${eventId}/battles/${battleId}`;
    try {
      const [choicesSnap, partSnap] = await Promise.all([
        getDocs(query(collection(db, 'events', eventId, 'battles', battleId, 'choices'), limit(500))),
        getDocs(query(collection(db, 'events', eventId, 'participants'), limit(150))),
      ]);

      const parsedChoices: BattleChoice[] = choicesSnap.docs.map((cd) => {
        const d = cd.data();
        return {
          id: cd.id,
          battleId,
          matchId: String(d.matchId ?? ''),
          subRound: Number(d.subRound ?? 1),
          studentId: String(d.studentId ?? ''),
          uid: String(d.uid ?? ''),
          hand: (d.hand as RpsHand | null) ?? null,
          cardNumber: typeof d.cardNumber === 'number' ? d.cardNumber : null,
          elapsedMs: typeof d.elapsedMs === 'number' ? d.elapsedMs : null,
          memoryScore: typeof d.memoryScore === 'number' ? d.memoryScore : null,
          chickenTenths: typeof d.chickenTenths === 'number' ? d.chickenTenths : null,
          submittedAtMs: toMs(d.submittedAt),
        };
      });

      const participantNames: Record<string, string> = {};
      for (const pd of partSnap.docs) {
        participantNames[pd.id] = String(pd.data().displayName ?? pd.id);
      }

      // Atomic transaction prevents concurrent double-advancement.
      // CRITICAL: Never auto-forfeit by wall clock! Only resolve when all submit OR teacher clicks forceTimeout.
      await runTransaction(db, async (tx) => {
        const evtRef = doc(db, 'events', eventId);
        const battleRef = doc(db, 'events', eventId, 'battles', battleId);
        const [evtSnap, battleSnap] = await Promise.all([tx.get(evtRef), tx.get(battleRef)]);
        if (!evtSnap.exists() || !battleSnap.exists()) return;

        const evt = parseSeatEvent(evtSnap.id, evtSnap.data());
        const bData = battleSnap.data();
        const battle: SeatBattle = {
          battleId: battleSnap.id,
          round: Number(bData.round ?? 1) as RoundNumber,
          targetSeatId: String(bData.targetSeatId ?? ''),
          targetSeatLabel: String(bData.targetSeatLabel ?? ''),
          gameType: parseMiniGameType(bData.gameType),
          participantIds: Array.isArray(bData.participantIds) ? bData.participantIds : [],
          status: bData.status as BattleStatus,
          winnerStudentId: (bData.winnerStudentId as string | null) ?? null,
          currentMatchId: (bData.currentMatchId as string | null) ?? null,
          matches: Array.isArray(bData.matches) ? bData.matches : [],
          updatedAtMs: toMs(bData.updatedAt),
        };

        if (battle.status === BattleStatus.COMPLETED || !battle.currentMatchId) return;
        const activeMatch = battle.matches.find((m) => m.matchId === battle.currentMatchId);
        if (!activeMatch) return;

        const nowMs = Date.now();
        const isUniqueCardExpired =
          battle.gameType === MiniGameType.UNIQUE_CARD &&
          activeMatch.deadlineMs != null &&
          nowMs >= activeMatch.deadlineMs;
        const timedOut = forceTimeout || isUniqueCardExpired;
        const allSubmitted = areAllActiveMatchChoicesSubmitted(battle, activeMatch, parsedChoices);
        if (!allSubmitted && !timedOut) return;

        const outcome = resolveActiveBattleMatch({
          battle,
          match: activeMatch,
          choices: parsedChoices,
          participantNames,
          timedOut,
          rpsTimeLimitSec: evt.rpsTimeLimitSec,
          maxConsecutiveDraws: evt.maxConsecutiveDraws,
          nowMs,
        });

        if (outcome.outcome === 'WAITING') return;

        const nextBattle = advanceBattleTournament({
          battle,
          updatedMatch: outcome.updatedMatch,
          participantNames,
          rpsTimeLimitSec: evt.rpsTimeLimitSec,
          nowMs,
        });

        const seatRef = doc(db, 'events', eventId, 'seats', nextBattle.targetSeatId);
        const seatSnap =
          nextBattle.status === BattleStatus.COMPLETED && nextBattle.winnerStudentId
            ? await tx.get(seatRef)
            : null;

        tx.update(battleRef, {
          status: nextBattle.status,
          winnerStudentId: nextBattle.winnerStudentId,
          currentMatchId: nextBattle.currentMatchId,
          matches: nextBattle.matches,
          updatedAt: serverTimestamp(),
        });

        if (
          nextBattle.status === BattleStatus.COMPLETED &&
          nextBattle.winnerStudentId &&
          seatSnap?.exists() &&
          !seatSnap.data().assignedStudentId
        ) {
          const winnerId = nextBattle.winnerStudentId;
          const sData = seatSnap.data();
          tx.set(doc(db, 'events', eventId, 'assignments', winnerId), {
            studentId: winnerId,
            displayName: participantNames[winnerId] ?? winnerId,
            seatId: nextBattle.targetSeatId,
            seatLabel: nextBattle.targetSeatLabel,
            row: Number(sData.row ?? 0),
            column: Number(sData.column ?? 0),
            assignmentType: AssignmentType.MINI_GAME,
            confirmedAt: serverTimestamp(),
          });
          tx.update(seatRef, {
            assignedStudentId: winnerId,
            assignedStudentName: participantNames[winnerId] ?? winnerId,
            assignmentType: AssignmentType.MINI_GAME,
          });
        }
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async enterFinalReview(eventId) {
    const path = `events/${eventId}`;
    try {
      const [battlesSnap, partSnap, assignSnap] = await Promise.all([
        getDocs(query(collection(db, 'events', eventId, 'battles'), limit(100))),
        getDocs(query(collection(db, 'events', eventId, 'participants'), limit(100))),
        getDocs(query(collection(db, 'events', eventId, 'assignments'), limit(150))),
      ]);
      const incompleteBattles = battlesSnap.docs.filter(
        (d) => d.data().status !== BattleStatus.COMPLETED,
      ).length;
      const presentCount = partSnap.docs.filter(
        (d) => d.data().attendance === AttendanceStatus.PRESENT,
      ).length;

      await runTransaction(db, async (tx) => {
        const evtRef = doc(db, 'events', eventId);
        const evtSnap = await tx.get(evtRef);
        if (!evtSnap.exists()) throw new Error('イベントが見つかりません。');
        const evt = parseSeatEvent(evtSnap.id, evtSnap.data());
        const check = canTransition(evt.status, EventStatus.FINAL_REVIEW, {
          presentCount,
          availableSeatCount: evt.availableSeatCount,
          incompleteBattleCount: incompleteBattles,
          unassignedPresentCount: Math.max(0, presentCount - assignSnap.size),
          integrityValid: false,
        });
        if (!check.allowed) throw new Error(check.reason ?? '状態遷移できません。');

        tx.update(evtRef, {
          status: EventStatus.FINAL_REVIEW,
          phaseDeadlineMs: null,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async runFinalRandom(eventId) {
    const path = `events/${eventId}/assignments`;
    try {
      const [evtSnap, partSnap, seatSnap, assignSnap] = await Promise.all([
        getDoc(doc(db, 'events', eventId)),
        getDocs(query(collection(db, 'events', eventId, 'participants'), limit(100))),
        getDocs(query(collection(db, 'events', eventId, 'seats'), limit(150))),
        getDocs(query(collection(db, 'events', eventId, 'assignments'), limit(150))),
      ]);
      if (!evtSnap.exists()) throw new Error('イベントが見つかりません。');
      const evt = parseSeatEvent(evtSnap.id, evtSnap.data());
      if (evt.status !== EventStatus.FINAL_REVIEW) {
        throw new Error('最終確認フェーズ以外ではランダム割り当てを実行できません。');
      }

      const participants: EventParticipant[] = partSnap.docs.map((d) => ({
        studentId: d.id,
        displayName: String(d.data().displayName ?? ''),
        studentNumber: Number(d.data().studentNumber ?? 0),
        attendance: d.data().attendance as AttendanceStatus,
        uid: (d.data().uid as string | null) ?? null,
        participantStatus: d.data().participantStatus as ParticipantStatus,
        reconnectRequestedUid: null,
        hasSubmittedRound1: Boolean(d.data().hasSubmittedRound1),
        hasSubmittedRound2: Boolean(d.data().hasSubmittedRound2),
        updatedAtMs: toMs(d.data().updatedAt),
      }));

      const seats: EventSeat[] = seatSnap.docs.map((d) => ({
        seatId: d.id,
        row: Number(d.data().row ?? 0),
        column: Number(d.data().column ?? 0),
        label: String(d.data().label ?? d.id),
        enabled: Boolean(d.data().enabled),
        assignedStudentId: (d.data().assignedStudentId as string | null) ?? null,
        assignedStudentName: (d.data().assignedStudentName as string | null) ?? null,
        assignmentType: (d.data().assignmentType as AssignmentType | null) ?? null,
      }));

      const existingAssignments: SeatAssignment[] = assignSnap.docs.map((d) => ({
        studentId: d.id,
        displayName: String(d.data().displayName ?? ''),
        seatId: String(d.data().seatId ?? ''),
        seatLabel: String(d.data().seatLabel ?? ''),
        row: Number(d.data().row ?? 0),
        column: Number(d.data().column ?? 0),
        assignmentType: d.data().assignmentType as AssignmentType,
        confirmedAtMs: toMs(d.data().confirmedAt),
      }));

      const randomNew = runFinalRandomAssignment({
        participants,
        seats,
        existingAssignments,
        nowMs: Date.now(),
      });

      if (randomNew.length === 0) return 0;

      const assignedCount = await runTransaction(db, async (tx) => {
        const evtRef = doc(db, 'events', eventId);
        const freshEvtSnap = await tx.get(evtRef);
        if (!freshEvtSnap.exists() || freshEvtSnap.data().status !== EventStatus.FINAL_REVIEW) {
          return 0;
        }
        // Verify none of the target seats/students were assigned concurrently
        const seatSnaps = await Promise.all(
          randomNew.map((a) => tx.get(doc(db, 'events', eventId, 'seats', a.seatId))),
        );
        const assignSnaps = await Promise.all(
          randomNew.map((a) => tx.get(doc(db, 'events', eventId, 'assignments', a.studentId))),
        );

        let count = 0;
        for (let i = 0; i < randomNew.length; i++) {
          const a = randomNew[i];
          const sSnap = seatSnaps[i];
          const aSnap = assignSnaps[i];
          if (!sSnap.exists() || !sSnap.data().enabled || sSnap.data().assignedStudentId) continue;
          if (aSnap.exists()) continue;

          tx.set(doc(db, 'events', eventId, 'assignments', a.studentId), {
            studentId: a.studentId,
            displayName: a.displayName,
            seatId: a.seatId,
            seatLabel: a.seatLabel,
            row: a.row,
            column: a.column,
            assignmentType: a.assignmentType,
            confirmedAt: serverTimestamp(),
          });
          tx.update(doc(db, 'events', eventId, 'seats', a.seatId), {
            assignedStudentId: a.studentId,
            assignedStudentName: a.displayName,
            assignmentType: a.assignmentType,
          });
          count++;
        }
        if (count > 0) {
          tx.update(evtRef, { updatedAt: serverTimestamp() });
        }
        return count;
      });
      return assignedCount;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async manualAdjustSeat(eventId, studentId, targetSeatId) {
    const path = `events/${eventId}/assignments/${studentId}`;
    try {
      await runTransaction(db, async (tx) => {
        const evtRef = doc(db, 'events', eventId);
        const partRef = doc(db, 'events', eventId, 'participants', studentId);
        const seatRef = doc(db, 'events', eventId, 'seats', targetSeatId);
        const assignRef = doc(db, 'events', eventId, 'assignments', studentId);

        const [evtSnap, partSnap, seatSnap, assignSnap] = await Promise.all([
          tx.get(evtRef),
          tx.get(partRef),
          tx.get(seatRef),
          tx.get(assignRef),
        ]);
        if (!evtSnap.exists() || !partSnap.exists() || !seatSnap.exists()) {
          throw new Error('対象データが見つかりません。');
        }
        if (evtSnap.data().status !== EventStatus.FINAL_REVIEW) {
          throw new Error('最終確認フェーズでのみ手動調整できます。');
        }
        if (partSnap.data().attendance !== AttendanceStatus.PRESENT) {
          throw new Error('欠席者には座席を割り当てできません。');
        }
        if (!seatSnap.data().enabled) {
          throw new Error('使用不可の座席には割り当てできません。');
        }
        if (seatSnap.data().assignedStudentId && seatSnap.data().assignedStudentId !== studentId) {
          throw new Error('すでに他の生徒が割り当てられている座席です。空席を選択してください。');
        }

        // Release old seat if student had one
        if (assignSnap.exists()) {
          const oldSeatId = String(assignSnap.data().seatId);
          if (oldSeatId !== targetSeatId) {
            tx.update(doc(db, 'events', eventId, 'seats', oldSeatId), {
              assignedStudentId: null,
              assignedStudentName: null,
              assignmentType: null,
            });
          }
        }

        const displayName = String(partSnap.data().displayName);
        tx.set(assignRef, {
          studentId,
          displayName,
          seatId: targetSeatId,
          seatLabel: String(seatSnap.data().label),
          row: Number(seatSnap.data().row),
          column: Number(seatSnap.data().column),
          assignmentType: AssignmentType.TEACHER_ADJUST,
          confirmedAt: serverTimestamp(),
        });
        tx.update(seatRef, {
          assignedStudentId: studentId,
          assignedStudentName: displayName,
          assignmentType: AssignmentType.TEACHER_ADJUST,
        });
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async confirmFinalSeating(eventId) {
    const path = `events/${eventId}`;
    try {
      const [evtSnap, partSnap, seatSnap, assignSnap] = await Promise.all([
        getDoc(doc(db, 'events', eventId)),
        getDocs(query(collection(db, 'events', eventId, 'participants'), limit(100))),
        getDocs(query(collection(db, 'events', eventId, 'seats'), limit(150))),
        getDocs(query(collection(db, 'events', eventId, 'assignments'), limit(150))),
      ]);
      if (!evtSnap.exists()) throw new Error('イベントが見つかりません。');
      const evt = parseSeatEvent(evtSnap.id, evtSnap.data());

      const participants: EventParticipant[] = partSnap.docs.map((d) => ({
        studentId: d.id,
        displayName: String(d.data().displayName ?? ''),
        studentNumber: Number(d.data().studentNumber ?? 0),
        attendance: d.data().attendance as AttendanceStatus,
        uid: (d.data().uid as string | null) ?? null,
        participantStatus: d.data().participantStatus as ParticipantStatus,
        reconnectRequestedUid: null,
        hasSubmittedRound1: Boolean(d.data().hasSubmittedRound1),
        hasSubmittedRound2: Boolean(d.data().hasSubmittedRound2),
        updatedAtMs: toMs(d.data().updatedAt),
      }));

      const seats: EventSeat[] = seatSnap.docs.map((d) => ({
        seatId: d.id,
        row: Number(d.data().row ?? 0),
        column: Number(d.data().column ?? 0),
        label: String(d.data().label ?? d.id),
        enabled: Boolean(d.data().enabled),
        assignedStudentId: (d.data().assignedStudentId as string | null) ?? null,
        assignedStudentName: (d.data().assignedStudentName as string | null) ?? null,
        assignmentType: (d.data().assignmentType as AssignmentType | null) ?? null,
      }));

      const assignments: SeatAssignment[] = assignSnap.docs.map((d) => ({
        studentId: d.id,
        displayName: String(d.data().displayName ?? ''),
        seatId: String(d.data().seatId ?? ''),
        seatLabel: String(d.data().seatLabel ?? ''),
        row: Number(d.data().row ?? 0),
        column: Number(d.data().column ?? 0),
        assignmentType: d.data().assignmentType as AssignmentType,
        confirmedAtMs: toMs(d.data().confirmedAt),
      }));

      const report = verifyDataIntegrity({ participants, seats, assignments });
      const check = canTransition(evt.status, EventStatus.COMPLETED, {
        presentCount: report.presentCount,
        availableSeatCount: report.enabledSeatCount,
        incompleteBattleCount: 0,
        unassignedPresentCount: report.unassignedCount,
        integrityValid: report.valid,
      });

      if (!check.allowed) {
        throw new Error(check.reason ?? '整合性チェックを通過していないため確定できません。');
      }

      const batch = writeBatch(db);
      batch.update(doc(db, 'events', eventId), {
        status: EventStatus.COMPLETED,
        phaseDeadlineMs: null,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'joinCodes', evt.joinCode), {
        active: false,
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async cancelEvent(eventId) {
    const path = `events/${eventId}`;
    try {
      const evtSnap = await getDoc(doc(db, 'events', eventId));
      if (!evtSnap.exists()) return;
      const evt = parseSeatEvent(evtSnap.id, evtSnap.data());
      if (evt.status === EventStatus.COMPLETED || evt.status === EventStatus.CANCELLED) return;

      const batch = writeBatch(db);
      batch.update(doc(db, 'events', eventId), {
        status: EventStatus.CANCELLED,
        phaseDeadlineMs: null,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'joinCodes', evt.joinCode), {
        active: false,
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async setEventArchived(eventId, archived) {
    const path = `events/${eventId}`;
    try {
      await updateDoc(doc(db, 'events', eventId), {
        archived,
        archivedAt: archived ? serverTimestamp() : null,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async approveReconnect(eventId, studentId) {
    const path = `events/${eventId}/participants/${studentId}`;
    try {
      await runTransaction(db, async (tx) => {
        const ref = doc(db, 'events', eventId, 'participants', studentId);
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const reqUid = snap.data().reconnectRequestedUid as string | null;
        if (!reqUid) return;
        tx.update(ref, {
          uid: reqUid,
          participantStatus: ParticipantStatus.JOINED,
          reconnectRequestedUid: null,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async resetStudentBinding(eventId, studentId) {
    const path = `events/${eventId}/participants/${studentId}`;
    try {
      await updateDoc(doc(db, 'events', eventId, 'participants', studentId), {
        uid: null,
        participantStatus: ParticipantStatus.NOT_JOINED,
        reconnectRequestedUid: null,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async lookupEventByJoinCode(joinCode) {
    const clean = joinCode.trim().toUpperCase();
    const path = `joinCodes/${clean}`;
    try {
      const snap = await getDoc(doc(db, 'joinCodes', clean));
      if (!snap.exists()) return null;
      const data = snap.data();
      return String(data.eventId ?? '');
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  },

  async joinAsStudent(eventId, studentId, studentUid, options): Promise<JoinResult> {
    const path = `events/${eventId}/participants/${studentId}`;
    try {
      return await runTransaction(db, async (tx) => {
        const evtSnap = await tx.get(doc(db, 'events', eventId));
        if (!evtSnap.exists()) {
          return { status: 'REJECTED', message: 'イベントが見つかりません。' };
        }
        const status = evtSnap.data().status as EventStatus;
        if (status === EventStatus.CANCELLED) {
          return { status: 'REJECTED', message: 'このイベントは中止されました。' };
        }
        if (status === EventStatus.SETUP) {
          return { status: 'REJECTED', message: '先生が参加受付を開始するまでお待ちください。' };
        }

        const partRef = doc(db, 'events', eventId, 'participants', studentId);
        const partSnap = await tx.get(partRef);
        if (!partSnap.exists()) {
          return { status: 'REJECTED', message: '名簿に該当する生徒が見つかりません。' };
        }
        const pData = partSnap.data();
        if (pData.attendance !== AttendanceStatus.PRESENT) {
          return { status: 'REJECTED', message: '欠席登録されているため参加できません。' };
        }

        const boundUid = (pData.uid as string | null) ?? null;
        if (boundUid === studentUid) {
          return { status: 'JOINED', studentId, message: '前回の参加状態を復元しました。' };
        }

        if (boundUid === null) {
          if (status === EventStatus.COMPLETED) {
            return { status: 'REJECTED', message: 'すでに終了したイベントです。' };
          }
          tx.update(partRef, {
            uid: studentUid,
            participantStatus: ParticipantStatus.JOINED,
            updatedAt: serverTimestamp(),
          });
          return { status: 'JOINED', studentId, message: 'イベントに参加しました。' };
        }

        // Already bound to another device
        if (status === EventStatus.COMPLETED) {
          return {
            status: 'REJECTED',
            message: 'すでに終了したイベントのため、端末を切り替えられません。',
          };
        }

        if (!options?.forceTakeover) {
          return {
            status: 'ALREADY_JOINED_OTHER',
            studentId,
            conflictDisplayName: String(pData.displayName ?? ''),
            message:
              'この名前はすでに別端末で参加中です。自分の名前であれば、この端末へ切り替えられます。',
          };
        }

        // Student explicitly confirmed takeover -> Atomically switch UID to this device
        tx.update(partRef, {
          uid: studentUid,
          participantStatus: ParticipantStatus.JOINED,
          reconnectRequestedUid: null,
          updatedAt: serverTimestamp(),
        });
        return {
          status: 'JOINED',
          studentId,
          message: 'この端末へ切り替えました。',
        };
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  },

  async selfRegisterStudent(eventId, studentNumber, displayName, studentUid): Promise<JoinResult> {
    const cleanName = displayName.trim().slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX);
    const num = Math.trunc(studentNumber);
    if (!Number.isInteger(num) || num < 1 || num > 200) {
      return { status: 'REJECTED', message: '出席番号は1〜200の半角数字で入力してください。' };
    }
    if (!cleanName) {
      return { status: 'REJECTED', message: '氏名を入力してください。' };
    }

    const studentId = makeSelfEntryStudentId(num);
    const path = `events/${eventId}/participants/${studentId}`;
    try {
      // Pre-check: current PRESENT count + detect if this device already registered under another number
      const existingPresentSnap = await getDocs(
        query(
          collection(db, 'events', eventId, 'participants'),
          where('attendance', '==', AttendanceStatus.PRESENT),
          limit(150),
        ),
      );
      const alreadyMine = existingPresentSnap.docs.find((d) => d.data().uid === studentUid);
      if (alreadyMine) {
        return {
          status: 'JOINED',
          studentId: alreadyMine.id,
          message: `すでに登録済みの「${String(alreadyMine.data().displayName ?? '')}」で参加を復元しました。`,
        };
      }
      const currentPresentCount = existingPresentSnap.size;

      // Zero hot-document contention: ONLY writes to participants/num_{studentNumber} (never writes to events/{eventId})
      return await runTransaction(db, async (tx) => {
        const evtSnap = await tx.get(doc(db, 'events', eventId));
        if (!evtSnap.exists()) {
          return { status: 'REJECTED', message: 'イベントが見つかりません。' };
        }
        const evt = parseSeatEvent(evtSnap.id, evtSnap.data());
        if (evt.status === EventStatus.CANCELLED) {
          return { status: 'REJECTED', message: 'このイベントは中止されました。' };
        }
        if (evt.status === EventStatus.SETUP) {
          return { status: 'REJECTED', message: '先生が参加受付を開始するまでお待ちください。' };
        }
        if (evt.registrationMode !== RegistrationMode.SELF_ENTRY) {
          return { status: 'REJECTED', message: 'この席替えは名簿選択方式です。一覧から名前を選んでください。' };
        }
        if (evt.status !== EventStatus.CHECK_IN) {
          return {
            status: 'REJECTED',
            message: '新規参加の受付は終了しました。すでに登録済みの場合は一覧から自分の名前を選んで再接続してください。',
          };
        }

        const partRef = doc(db, 'events', eventId, 'participants', studentId);
        const partSnap = await tx.get(partRef);
        if (partSnap.exists()) {
          const pData = partSnap.data();
          const boundUid = (pData.uid as string | null) ?? null;
          if (boundUid === studentUid) {
            return {
              status: 'JOINED',
              studentId,
              message: '前回の登録状態を復元しました。',
            };
          }
          if (boundUid === null) {
            // Teacher pre-added this student manually during CHECK_IN -> bind now
            tx.update(partRef, {
              uid: studentUid,
              participantStatus: ParticipantStatus.JOINED,
              updatedAt: serverTimestamp(),
            });
            return {
              status: 'JOINED',
              studentId,
              message: 'イベントに参加しました。',
            };
          }
          return {
            status: 'NUMBER_TAKEN',
            studentId,
            conflictDisplayName: String(pData.displayName ?? ''),
            message: `出席番号 ${num}番 はすでに登録されています。番号の間違いがないか確認してください。`,
          };
        }

        if (currentPresentCount >= evt.availableSeatCount) {
          return {
            status: 'CAPACITY_FULL',
            message: `参加人数が有効な座席数（${evt.availableSeatCount}席）の上限に達しています。先生にお知らせください。`,
          };
        }

        tx.set(partRef, {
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
          updatedAt: serverTimestamp(),
        });

        return {
          status: 'JOINED',
          studentId,
          message: '登録してイベントに参加しました。',
        };
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  },

  async submitPreference(eventId, studentId, studentUid, round, seatId) {
    const prefId = `${studentId}_${round}`;
    const path = `events/${eventId}/preferences/${prefId}`;
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'events', eventId, 'preferences', prefId), {
        studentId,
        uid: studentUid,
        round,
        seatId,
        submittedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'events', eventId, 'participants', studentId), {
        ...(round === 1
          ? { hasSubmittedRound1: true }
          : round === 2
            ? { hasSubmittedRound2: true }
            : round === 3
              ? { hasSubmittedRound3: true }
              : round === 4
                ? { hasSubmittedRound4: true }
                : { hasSubmittedRound5: true }),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },

  async submitBattleChoice(eventId, battleId, matchId, subRound, studentId, studentUid, payload) {
    const choiceId = `${matchId}_${subRound}_${studentId}`;
    const path = `events/${eventId}/battles/${battleId}/choices/${choiceId}`;
    try {
      const ref = doc(db, 'events', eventId, 'battles', battleId, 'choices', choiceId);
      const docPayload: Record<string, unknown> = {
        battleId,
        matchId,
        subRound,
        studentId,
        uid: studentUid,
        submittedAt: serverTimestamp(),
      };
      if (payload.hand != null) docPayload.hand = payload.hand;
      if (typeof payload.cardNumber === 'number') {
        docPayload.cardNumber = Math.max(
          SCHEMA_LIMITS.UNIQUE_CARD_MIN,
          Math.min(SCHEMA_LIMITS.UNIQUE_CARD_MAX_DYNAMIC, Math.round(payload.cardNumber)),
        );
      }
      if (typeof payload.elapsedMs === 'number') {
        docPayload.elapsedMs = Math.max(
          SCHEMA_LIMITS.TIMER_MIN_MS,
          Math.min(SCHEMA_LIMITS.TIMER_MAX_MS, Math.round(payload.elapsedMs)),
        );
      }
      if (typeof payload.memoryScore === 'number') {
        docPayload.memoryScore = Math.max(
          0,
          Math.min(SCHEMA_LIMITS.MEMORY_QUESTION_COUNT, Math.round(payload.memoryScore)),
        );
      }
      if (typeof payload.chickenTenths === 'number') {
        docPayload.chickenTenths = Math.max(
          0,
          Math.min(SCHEMA_LIMITS.CHICKEN_MAX_TENTHS, Math.round(payload.chickenTenths)),
        );
      }
      await setDoc(ref, docPayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  },

  async submitBattleCheer(eventId, battleId, round, studentId, studentUid, cheerType) {
    const cheerId = `${battleId}_${studentId}`;
    const path = `events/${eventId}/cheers/${cheerId}`;
    try {
      await runTransaction(db, async (tx) => {
        const ref = doc(db, 'events', eventId, 'cheers', cheerId);
        const snap = await tx.get(ref);
        const prevCount = snap.exists() ? Number(snap.data().cheerCount ?? 0) : 0;
        if (prevCount >= SCHEMA_LIMITS.CHEER_MAX_COUNT) {
          return;
        }
        const nextCount = Math.min(SCHEMA_LIMITS.CHEER_MAX_COUNT, prevCount + 1);
        const payload = {
          battleId,
          round,
          studentId,
          uid: studentUid,
          cheerType,
          cheerCount: nextCount,
          updatedAt: serverTimestamp(),
        };
        if (snap.exists()) {
          tx.update(ref, payload);
        } else {
          tx.set(ref, payload);
        }
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  },
};

function parseSeatEvent(id: string, data: Record<string, unknown>): SeatEvent {
  const miniGameMode = parseMiniGameMode(data.miniGameMode);
  return {
    id,
    title: String(data.title ?? ''),
    classId: String(data.classId ?? ''),
    className: String(data.className ?? ''),
    hostUid: String(data.hostUid ?? ''),
    joinCode: String(data.joinCode ?? ''),
    status: data.status as EventStatus,
    round: Number(data.round ?? 0) as 0 | 1 | 2 | 3,
    rows: Number(data.rows ?? 6),
    cols: Number(data.cols ?? 6),
    absentSeatPolicy: (data.absentSeatPolicy as AbsentSeatPolicy) ?? AbsentSeatPolicy.ALL_OPEN,
    registrationMode: parseRegistrationMode(data.registrationMode),
    miniGameMode,
    roundMiniGames: parseRoundMiniGames(data.roundMiniGames, miniGameMode),
    maxRounds: parseMaxRounds(data.maxRounds),
    maxConsecutiveDraws: parseMaxConsecutiveDraws(data.maxConsecutiveDraws),
    preferenceTimeLimitSec: Number(
      data.preferenceTimeLimitSec ?? SCHEMA_LIMITS.DEFAULT_PREF_TIME_SEC,
    ),
    rpsTimeLimitSec: Number(data.rpsTimeLimitSec ?? SCHEMA_LIMITS.DEFAULT_RPS_TIME_SEC),
    phaseDeadlineMs: typeof data.phaseDeadlineMs === 'number' ? data.phaseDeadlineMs : null,
    presentCount: Number(data.presentCount ?? 0),
    availableSeatCount: Number(data.availableSeatCount ?? 0),
    archived: Boolean(data.archived ?? false),
    archivedAtMs: data.archivedAt ? toMs(data.archivedAt) : null,
    createdAtMs: toMs(data.createdAt),
    updatedAtMs: toMs(data.updatedAt),
  };
}
