import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Flame,
  Gamepad2,
  MapPin,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  ASSIGNMENT_TYPE_LABELS,
  AttendanceStatus,
  BattleStatus,
  EVENT_STATUS_LABELS,
  EventSeat,
  EventStatus,
  getCurrentRoundNumber,
  getRoundMiniGameMode,
  hasParticipantSubmittedRound,
  isBattleStatus,
  isPreferenceStatus,
  MINI_GAME_LABELS,
  MINI_GAME_MODE_LABELS,
  MiniGameType,
  ParticipantStatus,
  RegistrationMode,
  RoundNumber,
  SCHEMA_LIMITS,
} from '../../engine/types';
import { EventBundle, SeatLiveRepository } from '../../services/storeTypes';
import { computeClassAwards, getSeatZoneInsight } from '../../utils/battleReveal';
import { formatUserErrorMessage } from '../../utils/errorFormat';
import { ClassAwardsPanel } from '../ClassAwardsPanel';
import { CountdownTimer } from '../CountdownTimer';
import { MorphStateLabel } from '../MotionPrimitives';
import { PhaseProgressBar } from '../PhaseProgressBar';
import { SeatMap } from '../SeatMap';
import { StudentBattleArena } from './StudentBattleArena';
import { StudentSpectatorStadium } from './StudentSpectatorStadium';
import { formatSeatPosition } from '../../utils/seatDisplay';
import { playConfirmSound, playRevealSound, playTapSound } from '../../utils/sound';

interface Props {
  repo: SeatLiveRepository;
  eventId: string;
  studentId: string;
  studentUid: string;
  onLeave: () => void;
  onReconnect?: (joinCode?: string) => void;
}

export function StudentEventApp({
  repo,
  eventId,
  studentId,
  studentUid,
  onLeave,
  onReconnect,
}: Props) {
  const prefersReducedMotion = useReducedMotion();
  const [bundle, setBundle] = useState<EventBundle | null>(null);
  const [hasLoadedSnapshot, setHasLoadedSnapshot] = useState(false);
  const [syncNonce, setSyncNonce] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [draftSeat, setDraftSeat] = useState<EventSeat | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const prevStatusRef = useRef<EventStatus | null>(null);

  useEffect(() => {
    setHasLoadedSnapshot(false);
    return repo.subscribeEventBundle(
      eventId,
      'student',
      studentUid,
      (data) => {
        setBundle(data);
        setHasLoadedSnapshot(true);
        setSyncing(false);
      },
      (err) => {
        setError(formatUserErrorMessage(err, 'イベントへの接続に失敗しました。'));
        setHasLoadedSnapshot(true);
        setSyncing(false);
      },
      studentId,
    );
  }, [repo, eventId, studentUid, studentId, syncNonce]);

  // Clear local confirmation sheet and play subtle cue when phase changes
  useEffect(() => {
    const nextStatus = bundle?.event?.status ?? null;
    setDraftSeat(null);
    setSuccessMsg(null);
    if (prevStatusRef.current && nextStatus && prevStatusRef.current !== nextStatus) {
      playRevealSound();
    }
    prevStatusRef.current = nextStatus;
  }, [bundle?.event?.status]);

  const participantNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of bundle?.participants ?? []) {
      map[p.studentId] = p.displayName;
    }
    return map;
  }, [bundle?.participants]);

  const classAwards = useMemo(() => {
    if (!bundle || bundle.event?.status !== EventStatus.COMPLETED) return [];
    return computeClassAwards({
      battles: bundle.battles,
      assignments: bundle.assignments,
      cheers: bundle.cheers,
      participants: bundle.participants,
    });
  }, [bundle]);

  if (!hasLoadedSnapshot) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12">
        <div className="surface-card rounded-3xl p-6 text-center text-sm text-[#4A627A]">
          イベントに接続しています...
        </div>
      </div>
    );
  }

  if (!bundle || !bundle.event) {
    return (
      <div className="max-w-md mx-auto px-4 py-12">
        <div className="surface-card rounded-3xl p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl surface-warm flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6 text-[#C94A00]" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-base font-bold text-[#10243E]">
              イベントが見つかりませんでした
            </h2>
            <p className="text-xs text-[#4A627A] leading-relaxed">
              {error ?? '前回の席替えイベントが終了したか、接続情報が古くなっています。'}
            </p>
          </div>
          <button
            type="button"
            onClick={onLeave}
            className="w-full min-h-[48px] rounded-2xl bg-[#007D63] text-white text-sm font-bold hover:bg-[#006852] transition-colors"
          >
            トップページへ戻る
          </button>
        </div>
      </div>
    );
  }

  const { event, participants, seats, battles, assignments, preferences, choices, cheers } = bundle;
  const me = participants.find((p) => p.studentId === studentId);
  const myAssignment = assignments.find((a) => a.studentId === studentId) ?? null;

  // Distinguish takeover by another device vs. teacher manual reset / cleared session
  const isEventActive =
    event.status !== EventStatus.COMPLETED && event.status !== EventStatus.CANCELLED;
  const isSwitchedToOtherDevice =
    isEventActive && me !== undefined && me.uid !== null && me.uid !== studentUid;
  const isBindingReset =
    isEventActive &&
    ((me !== undefined && me.uid === null) || (me === undefined && participants.length > 0));

  if (isSwitchedToOtherDevice) {
    return (
      <div className="max-w-md mx-auto px-4 py-12">
        <div className="surface-card rounded-3xl p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl surface-notice flex items-center justify-center mx-auto">
            <RefreshCw className="w-6 h-6 text-[#0070C9]" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-base font-bold text-[#10243E]">
              別端末へ切り替えられました
            </h2>
            <p className="text-xs text-[#4A627A] leading-relaxed">
              {me.studentNumber}番 {me.displayName} は別の端末で参加が引き継がれたため、この端末の接続を自動で終了しました。元の端末へ戻す場合は、下のボタンから再度切り替えられます。
            </p>
          </div>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (onReconnect) onReconnect(event.joinCode);
                else onLeave();
              }}
              className="w-full min-h-[48px] rounded-2xl bg-[#007D63] text-white text-sm font-bold hover:bg-[#006852] transition-colors whitespace-nowrap"
            >
              参加画面へ戻る
            </button>
            <button
              type="button"
              onClick={onLeave}
              className="w-full min-h-[44px] rounded-2xl bg-[#EAF7FF] text-xs font-bold text-[#10243E] hover:bg-[#D6F0FF] transition-colors whitespace-nowrap"
            >
              トップページへ戻る
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (isBindingReset) {
    return (
      <div className="max-w-md mx-auto px-4 py-12">
        <div className="surface-card rounded-3xl p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl surface-warm flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6 text-[#C94A00]" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-base font-bold text-[#10243E]">
              参加端末の紐づけが解除されました
            </h2>
            <p className="text-xs text-[#4A627A] leading-relaxed">
              先生によるリセット、またはブラウザの再起動により接続が解除されました。下のボタンから再度参加してください。
            </p>
          </div>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (onReconnect) onReconnect(event.joinCode);
                else onLeave();
              }}
              className="w-full min-h-[48px] rounded-2xl bg-[#007D63] text-white text-sm font-bold hover:bg-[#006852] transition-colors whitespace-nowrap"
            >
              参加画面へ戻って再接続する
            </button>
            <button
              type="button"
              onClick={onLeave}
              className="w-full min-h-[44px] rounded-2xl bg-[#EAF7FF] text-xs font-bold text-[#10243E] hover:bg-[#D6F0FF] transition-colors whitespace-nowrap"
            >
              トップページへ戻る
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentRound: RoundNumber = getCurrentRoundNumber(event.status);
  const currentRoundMiniGameMode = getRoundMiniGameMode(event, currentRound);
  const nextRoundNumber: RoundNumber | null =
    currentRound < SCHEMA_LIMITS.MAX_SUPPORTED_ROUNDS
      ? ((currentRound + 1) as RoundNumber)
      : null;
  const nextRoundMiniGameLabel = nextRoundNumber
    ? MINI_GAME_MODE_LABELS[getRoundMiniGameMode(event, nextRoundNumber)]
    : null;

  const myCurrentPref = preferences.find(
    (p) => p.studentId === studentId && p.round === currentRound,
  );
  const myCurrentPrefSeat = myCurrentPref
    ? seats.find((s) => s.seatId === myCurrentPref.seatId) ?? null
    : null;

  // Active battle involving this student for current round
  const myBattle = battles.find(
    (b) => b.round === currentRound && b.participantIds.includes(studentId),
  );
  const currentRoundBattles = battles.filter((b) => b.round === currentRound);
  const remainingBattlesCount = currentRoundBattles.filter(
    (b) => b.status !== BattleStatus.COMPLETED,
  ).length;

  const presentParticipants = participants.filter((p) => p.attendance === AttendanceStatus.PRESENT);
  const joinedCount = presentParticipants.filter(
    (p) => p.participantStatus === ParticipantStatus.JOINED,
  ).length;
  const isSelfEntryCheckIn =
    event.registrationMode === RegistrationMode.SELF_ENTRY &&
    event.status === EventStatus.CHECK_IN;
  const displayPresentTotal =
    event.status === EventStatus.CHECK_IN ? presentParticipants.length : event.presentCount;

  // Class-wide submission count computed cleanly from participant flags (zero private preference leaks!)
  const classSubmittedCount = presentParticipants.filter((p) =>
    hasParticipantSubmittedRound(p, currentRound),
  ).length;
  const assignedSeatCount = seats.filter((s) => s.assignedStudentId !== null).length;
  const roundTargetCount =
    currentRound === 1
      ? displayPresentTotal
      : Math.max(displayPresentTotal - assignedSeatCount, classSubmittedCount);

  const isAnyPreferenceStatus = isPreferenceStatus(event.status);
  const isAnyBattleStatus = isBattleStatus(event.status);

  const isSelectingPhase = isAnyPreferenceStatus && !myAssignment;
  const isBattlePhase = isAnyBattleStatus && myBattle !== undefined;
  const isSpectatorStadiumPhase =
    isAnyBattleStatus && myBattle === undefined && currentRoundBattles.length > 0;

  // Previous round attempted seat for motivating "Revenge Chance!" cue on R2/R3
  const prevRoundPref =
    currentRound > 1
      ? preferences.find((p) => p.studentId === studentId && p.round === currentRound - 1) ?? null
      : null;
  const prevRoundSeat = prevRoundPref
    ? seats.find((s) => s.seatId === prevRoundPref.seatId) ?? null
    : null;
  const remainingOpenSeatCount = seats.filter((s) => s.enabled && !s.assignedStudentId).length;
  const draftSeatInsight = draftSeat
    ? getSeatZoneInsight(draftSeat.row, draftSeat.column, event.rows, event.cols)
    : null;

  // 3-Level Copy Hierarchy ("強: いまの行動" -> "中: つぎ" -> "弱: 進捗")
  const flowGuide = (() => {
    if (event.status === EventStatus.CANCELLED) {
      return {
        now: 'このイベントは中止されました',
        next: '先生の案内に従ってください',
        progressText: null as string | null,
      };
    }
    if (event.status === EventStatus.COMPLETED) {
      return {
        now: myAssignment
          ? `新しい席は「${myAssignment.seatLabel}」に決定！`
          : '新しい座席表が確定しました！',
        next: myAssignment
          ? `${formatSeatPosition(myAssignment.row, myAssignment.column)} · 下の座席表で場所を確認しよう`
          : '下の座席表で自分の席を確認しよう',
        progressText: `確定済み ${assignedSeatCount} / ${displayPresentTotal}名`,
      };
    }
    if (event.status === EventStatus.CHECK_IN || event.status === EventStatus.SETUP) {
      return {
        now: '受付OK！このまま待機しよう',
        next: `つぎ：第1希望の席選び（被ったら「${MINI_GAME_MODE_LABELS[getRoundMiniGameMode(event, 1)]}」）`,
        progressText: isSelfEntryCheckIn
          ? `登録済み ${presentParticipants.length}名`
          : `参加済み ${joinedCount} / ${displayPresentTotal}名`,
      };
    }
    if (isSelectingPhase) {
      return {
        now: myCurrentPrefSeat
          ? `座席 ${myCurrentPrefSeat.label} を希望済み！`
          : `第${currentRound}希望の空席を1つ選ぼう！`,
        next: myCurrentPrefSeat
          ? `締切まで変更OK · 被ったら「${MINI_GAME_MODE_LABELS[currentRoundMiniGameMode]}」`
          : `1人なら即確定！被ったら「${MINI_GAME_MODE_LABELS[currentRoundMiniGameMode]}」で勝負`,
        progressText: `クラス提出 ${classSubmittedCount} / ${roundTargetCount}名`,
      };
    }
    if (isBattlePhase && myBattle) {
      const done = myBattle.status === BattleStatus.COMPLETED;
      return {
        now: done
          ? myBattle.winnerStudentId === studentId
            ? `座席 ${myBattle.targetSeatLabel} を勝ち取った！`
            : `座席 ${myBattle.targetSeatLabel} の争奪戦が終了`
          : `座席 ${myBattle.targetSeatLabel} をかけて勝負！`,
        next: done
          ? nextRoundNumber && nextRoundMiniGameLabel
            ? `つぎ：第${nextRoundNumber}希望（${nextRoundMiniGameLabel}）または最終確認へ`
            : 'つぎ：最終確認・座席発表へ進みます'
          : myBattle.gameType === MiniGameType.UNIQUE_CARD
            ? `${MINI_GAME_LABELS[myBattle.gameType]} · 15秒制限（未提出は失格）`
            : `${MINI_GAME_LABELS[myBattle.gameType]} · 全員提出で即決着`,
        progressText: `クラス争奪戦 残り ${remainingBattlesCount} / ${currentRoundBattles.length}席`,
      };
    }
    if (isAnyPreferenceStatus && myAssignment) {
      return {
        now: `座席 ${myAssignment.seatLabel} に確定済み！`,
        next: 'まだ未確定の人の希望受付が終わるまで待とう',
        progressText: `第${currentRound}希望 提出 ${classSubmittedCount} / ${roundTargetCount}名`,
      };
    }
    if (isAnyBattleStatus) {
      if (currentRoundBattles.length === 0) {
        return {
          now: myAssignment
            ? `座席 ${myAssignment.seatLabel} で仮確定しました！`
            : `第${currentRound}希望の集計が完了しました`,
          next: '先生が次のラウンドへ進むか最終確認へ進むか選んでいます',
          progressText: `仮確定 ${assignedSeatCount} / ${displayPresentTotal}名`,
        };
      }
      return {
        now: myAssignment
          ? `座席 ${myAssignment.seatLabel} で仮確定！観戦して応援しよう`
          : 'みんなの争奪戦を観戦・応援しよう！',
        next:
          nextRoundNumber && nextRoundMiniGameLabel
            ? `つぎ：第${nextRoundNumber}希望（${nextRoundMiniGameLabel}）または最終確認へ`
            : 'つぎ：最終確認・発表へ進みます',
        progressText: `バトル進行中 残り ${remainingBattlesCount} / ${currentRoundBattles.length}席`,
      };
    }
    return {
      now: '先生が最終確認を行っています',
      next: 'まもなくここに新しい座席表が表示されます！',
      progressText: `仮確定 ${assignedSeatCount} / ${displayPresentTotal}名`,
    };
  })();

  const handleSubmitPreference = async () => {
    if (!draftSeat || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await repo.submitPreference(event.id, studentId, studentUid, currentRound, draftSeat.seatId);
      playConfirmSound();
      setSuccessMsg(
        `座席 ${draftSeat.label}（${formatSeatPosition(draftSeat.row, draftSeat.column)}）を第${currentRound}希望として提出しました。`,
      );
      setDraftSeat(null);
    } catch (err) {
      setError(
        formatUserErrorMessage(err, '希望の提出に失敗しました。もう一度お試しください。'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-3 sm:px-5 py-3 sm:py-4 pb-24 space-y-3.5 sm:space-y-4">
      {/* Compact Mobile Identity + Progress + "いま → つぎ" Card */}
      <div className="surface-card rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] text-[#576E85] truncate">
              {event.className} · {event.title}
            </div>
            <div className="font-display text-base sm:text-lg font-extrabold text-[#10243E] truncate">
              {me ? `${me.studentNumber}番 ${me.displayName}` : '参加者'}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSyncing(true);
                setError(null);
                setSyncNonce((n) => n + 1);
              }}
              aria-label="最新状態に再同期"
              className="pressable touch-manipulation min-h-[36px] px-2.5 rounded-xl bg-[#E9F3FA] hover:bg-[#DCECF8] text-[11px] font-bold text-[#4A627A] inline-flex items-center justify-center transition-colors"
            >
              <MorphStateLabel stateKey={syncing ? 'syncing' : 'idle'}>
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin text-[#007D63]' : ''}`} />
                <span>{syncing ? '同期中…' : '再同期'}</span>
              </MorphStateLabel>
            </button>

            {myAssignment ? (
              <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#006B56] bg-[#E3FCF4] rounded-lg px-2.5 py-1.5 whitespace-nowrap">
                <MapPin className="w-3.5 h-3.5" />
                席 {myAssignment.seatLabel}
              </span>
            ) : (
              <span className="text-xs font-bold text-[#006B56] bg-[#E3FCF4] rounded-lg px-2.5 py-1.5 whitespace-nowrap">
                参加中
              </span>
            )}
          </div>
        </div>

        <PhaseProgressBar status={event.status} maxRounds={event.maxRounds} variant="mobile" />

        {/* 3-Level Hierarchy "いま → つぎ" Guidance Strip */}
        <div
          className={`rounded-xl px-3.5 py-3 space-y-1.5 ${
            isSelectingPhase
              ? 'bg-[#EAF7FF]'
              : isBattlePhase
                ? 'bg-[#FFF4BF]'
                : 'bg-[#F4F9FD]'
          }`}
          data-testid="student-now-next-guide"
        >
          <div className="flex items-start gap-2">
            <span
              className={`px-1.5 py-0.5 rounded-md text-[11px] font-extrabold shrink-0 mt-0.5 ${
                isBattlePhase
                  ? 'bg-[#C94A00] text-white'
                  : isSelectingPhase
                    ? 'bg-[#0070C9] text-white'
                    : 'bg-[#007D63] text-white'
              }`}
            >
              いま
            </span>
            <p
              aria-live="polite"
              aria-atomic="true"
              className="font-display text-sm sm:text-base font-extrabold leading-snug text-[#10243E]"
            >
              {flowGuide.now}
            </p>
          </div>
          <div className="flex items-start gap-1.5 pl-0.5">
            <span className="inline-flex items-center gap-0.5 text-[11px] font-bold shrink-0 mt-0.5 text-[#4A627A]">
              <ArrowRight className="w-3 h-3" />
              つぎ
            </span>
            <p className="text-xs font-semibold leading-snug text-[#4A627A]">{flowGuide.next}</p>
          </div>
          {flowGuide.progressText && (
            <div className="text-[11px] font-mono tabular-nums font-bold text-[#576E85]">
              {flowGuide.progressText}
            </div>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="surface-clay rounded-2xl px-4 py-3 text-sm font-medium">{error}</div>
      )}
      {successMsg && (
        <div
          aria-live="polite"
          aria-atomic="true"
          className="surface-notice rounded-2xl px-4 py-3 text-xs sm:text-sm font-bold flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* CANCELLED */}
      {event.status === EventStatus.CANCELLED && (
        <div className="surface-card rounded-3xl p-6 text-center space-y-4">
          <h2 className="font-display text-lg font-bold text-[#A6143C]">
            この席替えは中止されました
          </h2>
          <p className="text-sm text-[#4A627A]">
            先生の案内をお待ちください。新しく作成された場合は、新しいQRコードから参加してください。
          </p>
          <button
            type="button"
            onClick={onLeave}
            className="min-h-[48px] px-6 py-2.5 rounded-2xl bg-[#EAF7FF] text-sm font-bold text-[#10243E] hover:bg-[#D6F0FF] transition-colors"
          >
            トップへ戻る
          </button>
        </div>
      )}

      {/* SCREEN 1A: LIVE SPECTATOR & CHEER STADIUM (Eliminates waiting downtime during battles!) */}
      {isSpectatorStadiumPhase && (
        <StudentSpectatorStadium
          battles={battles}
          cheers={cheers}
          participantNames={participantNames}
          myStudentId={studentId}
          mySeatLabel={myAssignment?.seatLabel ?? null}
          currentRound={currentRound}
          onSendCheer={(battleId, round, cheerType) =>
            repo.submitBattleCheer(event.id, battleId, round, studentId, studentUid, cheerType)
          }
        />
      )}

      {/* SCREEN 1B: WAITING (Check-in / Preference waiting when already assigned / Final review) */}
      {event.status !== EventStatus.CANCELLED &&
        event.status !== EventStatus.COMPLETED &&
        !isSelectingPhase &&
        !isBattlePhase &&
        !isSpectatorStadiumPhase && (
          <div className="surface-card rounded-3xl p-5 sm:p-6 text-center space-y-3.5">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto ${
                myAssignment
                  ? 'bg-[#DFF8F0] text-[#007D63]'
                  : 'bg-[#F3F8FC] text-[#10243E] border border-[#10243E]/[0.07]'
              }`}
            >
              {myAssignment ? (
                <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
              ) : (
                <Clock className="w-6 h-6" aria-hidden="true" />
              )}
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-lg font-extrabold text-[#10243E]">
                {myAssignment
                  ? `座席 ${myAssignment.seatLabel} に仮確定しました`
                  : EVENT_STATUS_LABELS[event.status]}
              </h2>
              {myAssignment && (
                <div className="text-sm font-bold text-[#006B56]">
                  {formatSeatPosition(myAssignment.row, myAssignment.column)}
                </div>
              )}
              <p className="text-xs sm:text-sm text-[#4A627A] leading-relaxed">
                {event.status === EventStatus.CHECK_IN
                  ? '全員の参加が揃うまでお待ちください。先生が第1希望受付を開始すると、自動的に座席表が表示されます。'
                  : myAssignment
                    ? '他のクラスの人の席替えが完了し、先生が最終座席表を確定するまでこのままお待ちください。'
                    : event.status === EventStatus.FINAL_REVIEW
                      ? '先生が最終的な座席表の確認・ランダム割り当てを行っています。確定まで少しお待ちください。'
                      : '他の座席の争奪戦が進行中です。次の案内まで画面を閉じずにお待ちください。'}
              </p>
            </div>

            <div className="rounded-xl bg-[#F4F9FD] py-2 px-3.5 text-xs text-[#4A627A] font-mono tabular-nums">
              {isSelfEntryCheckIn
                ? `登録状況：現在 ${presentParticipants.length} 名が登録済み（有効座席 ${event.availableSeatCount}席）`
                : `参加準備状況：${joinedCount} / ${displayPresentTotal} 名が参加済み`}
            </div>
          </div>
        )}

      {/* SCREEN 2: SEAT PREFERENCE SELECTION */}
      {isSelectingPhase && (
        <div className="surface-card rounded-3xl p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base sm:text-lg font-extrabold text-[#10243E]">
                第{currentRound}希望の座席をタップ
              </h2>
              <p className="text-xs text-[#4A627A] mt-0.5">
                {myCurrentPrefSeat
                  ? `現在提出中：座席 ${myCurrentPrefSeat.label}（${formatSeatPosition(myCurrentPrefSeat.row, myCurrentPrefSeat.column)}）`
                  : '他の人には選んだ席は見えません。締切まで何度でも選び直せます。'}
              </p>
            </div>
            <CountdownTimer deadlineMs={event.phaseDeadlineMs} label="目安" compact />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#4A627A]">
            <div className="flex items-center gap-1.5 font-bold text-[#10243E]">
              <Gamepad2 className="w-4 h-4 text-[#10243E] shrink-0" aria-hidden="true" />
              <span>被ったら「{MINI_GAME_MODE_LABELS[currentRoundMiniGameMode]}」で勝負</span>
            </div>
            <span className="font-mono font-bold tabular-nums whitespace-nowrap">
              残り空席 {remainingOpenSeatCount}席
            </span>
          </div>

          {currentRound > 1 && (
            <div className="rounded-xl bg-[#FFF4BF] px-3 py-2 flex items-center gap-2 text-xs font-bold text-[#9A3D00]">
              <Flame className="w-4 h-4 text-[#9A3D00] shrink-0" aria-hidden="true" />
              <span>
                リベンジチャンス：
                {prevRoundSeat
                  ? `前回は座席 ${prevRoundSeat.label} に挑戦。狙いの空席を選びましょう。`
                  : '残りの空席から狙い目を選んで一発確定を狙いましょう。'}
              </span>
            </div>
          )}

          <SeatMap
            rows={event.rows}
            cols={event.cols}
            seats={seats}
            mode="student-select"
            size="mobile-touch"
            showColumnGuides
            selectedSeatId={draftSeat?.seatId ?? null}
            submittedSeatId={myCurrentPref?.seatId ?? null}
            myStudentId={studentId}
            onSelectSeat={(seat) => {
              playTapSound();
              setDraftSeat(seat);
            }}
          />

          {/* Compact Thumb-Zone Bottom Confirmation Sheet (drawer slide) */}
          <AnimatePresence>
            {draftSeat && (
              <motion.div
                key="student-seat-confirm-sheet"
                initial={
                  prefersReducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, transform: 'translateY(100%)' }
                }
                animate={{
                  opacity: 1,
                  transform: 'translateY(0%)',
                  transition: { duration: 0.26, ease: [0.32, 0.72, 0, 1] },
                }}
                exit={
                  prefersReducedMotion
                    ? { opacity: 0, transition: { duration: 0.14 } }
                    : {
                        opacity: 0,
                        transform: 'translateY(100%)',
                        transition: { duration: 0.18, ease: [0.32, 0.72, 0, 1] },
                      }
                }
                className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-sm shadow-[0_-6px_24px_rgba(16,36,62,0.08)] px-3.5 sm:px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
                role="region"
                aria-label="希望座席の確認"
              >
                <div className="max-w-3xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-[#10243E] truncate">
                      座席 <span className="font-mono text-[#0070C9]">{draftSeat.label}</span>{' '}
                      <span className="text-xs font-semibold text-[#4A627A]">
                        （{formatSeatPosition(draftSeat.row, draftSeat.column)}）
                      </span>
                    </div>
                    {draftSeatInsight && (
                      <div className="text-[11px] font-medium text-[#576E85] truncate">
                        {draftSeatInsight.zoneLabel} · {draftSeatInsight.hint}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setDraftSeat(null)}
                      className="pressable touch-manipulation min-h-[44px] px-3.5 rounded-xl bg-[#F1F7FC] text-xs sm:text-sm font-bold text-[#10243E] hover:bg-[#E1F0FB] transition-colors"
                    >
                      キャンセル
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleSubmitPreference}
                      className="pressable touch-manipulation min-h-[44px] flex-1 sm:flex-none px-5 rounded-xl bg-[#0070C9] hover:bg-[#005EA8] text-white text-xs sm:text-sm font-extrabold transition-colors disabled:opacity-40"
                    >
                      <MorphStateLabel stateKey={submitting ? 'submitting' : 'submit'}>
                        {submitting ? '送信中...' : 'この席を希望する'}
                      </MorphStateLabel>
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* SCREEN 3: MINI-GAME BATTLE ARENA (key={myBattle.battleId} resets local state across R1 -> R2 -> R3!) */}
      {isBattlePhase && myBattle && (
        <StudentBattleArena
          key={myBattle.battleId}
          battle={myBattle}
          myStudentId={studentId}
          myChoices={choices}
          participantNames={participantNames}
          onSubmitChoice={(matchId, subRound, payload) =>
            repo.submitBattleChoice(
              event.id,
              myBattle.battleId,
              matchId,
              subRound,
              studentId,
              studentUid,
              payload,
            )
          }
        />
      )}

      {/* SCREEN 4: FINAL COMPLETED RESULT */}
      {event.status === EventStatus.COMPLETED && (
        <div className="space-y-4">
          {myAssignment && (
            <motion.div
              initial={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, transform: 'scale(0.95) translateY(8px)' }
              }
              animate={{ opacity: 1, transform: 'scale(1) translateY(0px)' }}
              transition={
                prefersReducedMotion
                  ? { duration: 0.16 }
                  : { type: 'spring', duration: 0.45, bounce: 0.22 }
              }
              className="bg-[#007D63] text-white rounded-2xl p-5 sm:p-6 text-center space-y-1.5"
              data-testid="student-final-result"
            >
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FFF4BF]">
                <Sparkles className="w-4 h-4" />
                新しい座席が確定しました
              </div>
              <div className="text-4xl sm:text-5xl font-extrabold font-mono tracking-wider tabular-nums">
                {myAssignment.seatLabel}
              </div>
              <div className="text-sm sm:text-base font-bold text-white">
                {formatSeatPosition(myAssignment.row, myAssignment.column)}
              </div>
              <div className="pt-0.5 text-xs text-white/85">
                決定方法：{ASSIGNMENT_TYPE_LABELS[myAssignment.assignmentType]}
              </div>
            </motion.div>
          )}

          {classAwards.length > 0 && (
            <ClassAwardsPanel
              awards={classAwards}
              highlightStudentId={studentId}
              variant="student"
            />
          )}

          <div className="surface-card rounded-3xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-extrabold text-[#10243E]">完成した座席表</h2>
              {myAssignment && (
                <span className="text-xs font-bold text-[#D1204E]">
                  ピンク色の席があなたの席です
                </span>
              )}
            </div>
            <SeatMap
              rows={event.rows}
              cols={event.cols}
              seats={seats}
              mode="student-result"
              size="mobile-touch"
              showColumnGuides
              myStudentId={studentId}
            />
          </div>
        </div>
      )}
    </div>
  );
}
