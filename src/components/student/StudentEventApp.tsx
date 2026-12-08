import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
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
  MINI_GAME_LABELS,
  MINI_GAME_MODE_LABELS,
  ParticipantStatus,
  RegistrationMode,
  RoundNumber,
} from '../../engine/types';
import { EventBundle, SeatLiveRepository } from '../../services/storeTypes';
import { formatUserErrorMessage } from '../../utils/errorFormat';
import { CountdownTimer } from '../CountdownTimer';
import { PhaseProgressBar } from '../PhaseProgressBar';
import { SeatMap } from '../SeatMap';
import { StudentBattleArena } from './StudentBattleArena';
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

  if (!hasLoadedSnapshot) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12">
        <div className="surface-card rounded-3xl p-6 text-center text-sm text-[#475569]">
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
            <AlertTriangle className="w-6 h-6 text-[#EA580C]" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              イベントが見つかりませんでした
            </h2>
            <p className="text-xs text-[#475569] leading-relaxed">
              {error ?? '前回の席替えイベントが終了したか、接続情報が古くなっています。'}
            </p>
          </div>
          <button
            type="button"
            onClick={onLeave}
            className="w-full min-h-[48px] rounded-2xl bg-[#0F766E] text-white text-sm font-bold hover:bg-[#115E59] transition-colors"
          >
            トップページへ戻る
          </button>
        </div>
      </div>
    );
  }

  const { event, participants, seats, battles, assignments, preferences, choices } = bundle;
  const me = participants.find((p) => p.studentId === studentId);
  const myAssignment = assignments.find((a) => a.studentId === studentId) ?? null;

  // Detect device binding loss (e.g., teacher reset binding, deleted self-entry, or Safari cleared anonymous UID)
  const isBindingLost =
    event.status !== EventStatus.COMPLETED &&
    event.status !== EventStatus.CANCELLED &&
    ((me !== undefined && me.uid !== studentUid) ||
      (me === undefined && participants.length > 0));

  if (isBindingLost) {
    return (
      <div className="max-w-md mx-auto px-4 py-12">
        <div className="surface-card rounded-3xl p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl surface-warm flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6 text-[#EA580C]" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-base font-bold text-[#0F172A]">
              参加端末の紐づけが解除されました
            </h2>
            <p className="text-xs text-[#475569] leading-relaxed">
              別端末への切り替え・ブラウザの再起動・または先生によるリセットが行われました。下のボタンから再度参加してください。
            </p>
          </div>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (onReconnect) onReconnect(event.joinCode);
                else onLeave();
              }}
              className="w-full min-h-[48px] rounded-2xl bg-[#0F766E] text-white text-sm font-bold hover:bg-[#115E59] transition-colors"
            >
              参加画面へ戻って再接続する
            </button>
            <button
              type="button"
              onClick={onLeave}
              className="w-full min-h-[44px] rounded-2xl bg-[#E9EEF5] text-xs font-bold text-[#0F172A] hover:bg-[#DCE4F0] transition-colors"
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
    currentRound < event.maxRounds ? ((currentRound + 1) as RoundNumber) : null;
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
  const classSubmittedCount = presentParticipants.filter((p) => {
    if (currentRound === 1) return p.hasSubmittedRound1;
    if (currentRound === 2) return p.hasSubmittedRound2;
    return Boolean(p.hasSubmittedRound3);
  }).length;
  const assignedSeatCount = seats.filter((s) => s.assignedStudentId !== null).length;
  const roundTargetCount =
    currentRound === 1
      ? displayPresentTotal
      : Math.max(displayPresentTotal - assignedSeatCount, classSubmittedCount);

  const isAnyPreferenceStatus =
    event.status === EventStatus.PREFERENCE_1 ||
    event.status === EventStatus.PREFERENCE_2 ||
    event.status === EventStatus.PREFERENCE_3;
  const isAnyBattleStatus =
    event.status === EventStatus.BATTLE_1 ||
    event.status === EventStatus.BATTLE_2 ||
    event.status === EventStatus.BATTLE_3;

  const isSelectingPhase = isAnyPreferenceStatus && !myAssignment;
  const isBattlePhase = isAnyBattleStatus && myBattle !== undefined;

  // Crystal-clear "いま → つぎ" guidance tailored to each student
  const flowGuide = (() => {
    if (event.status === EventStatus.CANCELLED) {
      return {
        now: 'このイベントは中止されました。',
        next: '先生の案内に従ってください。',
        progressText: null as string | null,
      };
    }
    if (event.status === EventStatus.COMPLETED) {
      return {
        now: myAssignment
          ? `あなたの新しい席は ${myAssignment.seatLabel}（${formatSeatPosition(myAssignment.row, myAssignment.column)}）に決定！`
          : '新しい座席表が確定しました。',
        next: '下の座席表で自分の位置と周りの席を確認しよう。',
        progressText: `確定済み ${assignedSeatCount} / ${displayPresentTotal}名`,
      };
    }
    if (event.status === EventStatus.CHECK_IN || event.status === EventStatus.SETUP) {
      return {
        now: '参加受付完了！画面を開いたまま待機しよう。',
        next: `全員揃うと第1希望の座席選びがスタート（重複時は「${MINI_GAME_MODE_LABELS[getRoundMiniGameMode(event, 1)]}」）。`,
        progressText: isSelfEntryCheckIn
          ? `現在 ${presentParticipants.length}名が登録済み`
          : `参加済み ${joinedCount} / ${displayPresentTotal}名`,
      };
    }
    if (isSelectingPhase) {
      return {
        now: myCurrentPrefSeat
          ? `座席 ${myCurrentPrefSeat.label} を希望済み！（締切までタップで変更OK）`
          : `下の座席表から、第${currentRound}希望の空席を1つタップしよう。`,
        next: `締切後、1人だけの希望は即確定！重なった席は全員一斉「${MINI_GAME_MODE_LABELS[currentRoundMiniGameMode]}」で勝負！`,
        progressText: `クラス提出状況 ${classSubmittedCount} / ${roundTargetCount}名`,
      };
    }
    if (isBattlePhase && myBattle) {
      const done = myBattle.status === BattleStatus.COMPLETED;
      return {
        now: done
          ? myBattle.winnerStudentId === studentId
            ? `座席 ${myBattle.targetSeatLabel} を獲得しました！`
            : `座席 ${myBattle.targetSeatLabel} の争奪戦が終了しました。`
          : `座席 ${myBattle.targetSeatLabel} をかけて「${MINI_GAME_LABELS[myBattle.gameType]}」に挑戦しよう！`,
        next:
          nextRoundNumber && nextRoundMiniGameLabel
            ? `全争奪戦が終わると、未確定の人は第${nextRoundNumber}希望（次は「${nextRoundMiniGameLabel}」）または最終確認へ進みます。`
            : '全争奪戦が終わると最終確認（残りの席はランダム割り当て）へ進みます。',
        progressText: `クラス争奪戦 残り ${remainingBattlesCount} / ${currentRoundBattles.length}件`,
      };
    }
    if (isAnyPreferenceStatus && myAssignment) {
      return {
        now: `あなたは座席 ${myAssignment.seatLabel} に確定済みです！`,
        next: 'まだ席が決まっていない人の希望受付が終わるまでお待ちください。',
        progressText: `第${currentRound}希望 提出 ${classSubmittedCount} / ${roundTargetCount}名`,
      };
    }
    if (isAnyBattleStatus) {
      return {
        now: myAssignment
          ? `あなたは座席 ${myAssignment.seatLabel} に確定済み！他の席の争奪戦を観戦中…`
          : '他の座席の争奪戦が進行中です。終わるまでお待ちください。',
        next:
          nextRoundNumber && nextRoundMiniGameLabel
            ? `全争奪戦が終わると第${nextRoundNumber}希望（次は「${nextRoundMiniGameLabel}」）または最終確認へ進みます。`
            : '全争奪戦が終わると最終確認・発表へ進みます。',
        progressText: `進行中の争奪戦 残り ${remainingBattlesCount} / ${currentRoundBattles.length}件`,
      };
    }
    return {
      now: '先生が最終確認（未確定の人のランダム割り当て）を行っています。',
      next: '先生が「確定」を押すと、ここにあなたの新しい座席表が表示されます！',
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
    <div className="max-w-3xl mx-auto px-3.5 sm:px-5 py-4 pb-28 space-y-4">
      {/* Compact Mobile Identity + Progress + Crystal-Clear "いま → つぎ" Card */}
      <div className="surface-card rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] text-[#64748B] truncate">
              {event.className} · {event.title}
            </div>
            <div className="font-display text-lg font-bold text-[#0F172A] truncate">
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
              className="touch-manipulation min-h-[34px] px-2.5 rounded-xl bg-[#F4F6FA] hover:bg-[#E9EEF5] text-[11px] font-bold text-[#475569] inline-flex items-center gap-1 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin text-[#0F766E]' : ''}`} />
              <span>再同期</span>
            </button>

            {myAssignment ? (
              <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#0D524C] bg-[#D9F5EE] rounded-xl px-3 py-1.5 whitespace-nowrap">
                <MapPin className="w-3.5 h-3.5" />
                席 {myAssignment.seatLabel}
              </span>
            ) : (
              <span className="text-xs font-bold text-[#0D524C] bg-[#D9F5EE] rounded-xl px-2.5 py-1.5 whitespace-nowrap">
                参加中
              </span>
            )}
          </div>
        </div>

        <PhaseProgressBar status={event.status} maxRounds={event.maxRounds} variant="mobile" />

        {/* Crystal-Clear "いま → つぎ" Guidance Card */}
        <div
          className={`rounded-2xl p-3.5 space-y-2 ${
            isSelectingPhase
              ? 'bg-[#DBEAFE] text-[#1E40AF]'
              : isBattlePhase
                ? 'surface-warm text-[#9A3412]'
                : 'bg-[#F4F6FA] text-[#0F172A]'
          }`}
          data-testid="student-now-next-guide"
        >
          <div className="flex items-start gap-2">
            <span className="px-2 py-0.5 rounded-md bg-white/85 text-[10px] font-extrabold shrink-0 mt-0.5 text-[#0F172A]">
              いま
            </span>
            <p className="text-xs sm:text-sm font-extrabold leading-snug">{flowGuide.now}</p>
          </div>
          <div className="flex items-start gap-2 opacity-90">
            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-white/60 text-[10px] font-bold shrink-0 mt-0.5 text-[#475569]">
              <ArrowRight className="w-2.5 h-2.5" />
              つぎ
            </span>
            <p className="text-[11px] sm:text-xs font-semibold leading-snug">{flowGuide.next}</p>
          </div>
          {flowGuide.progressText && (
            <div className="pt-1 text-[11px] font-mono tabular-nums font-bold opacity-80">
              {flowGuide.progressText}
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="surface-clay rounded-2xl px-4 py-3 text-sm font-medium">{error}</div>
      )}
      {successMsg && (
        <div className="surface-notice rounded-2xl px-4 py-3 text-xs sm:text-sm font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* CANCELLED */}
      {event.status === EventStatus.CANCELLED && (
        <div className="surface-card rounded-3xl p-6 text-center space-y-4">
          <h2 className="font-display text-lg font-bold text-[#9F1239]">
            このイベントは中止されました
          </h2>
          <p className="text-sm text-[#475569]">
            先生の案内をお待ちください。新しく作成された場合は、新しいQRコードから参加してください。
          </p>
          <button
            type="button"
            onClick={onLeave}
            className="min-h-[48px] px-6 py-2.5 rounded-2xl bg-[#E9EEF5] text-sm font-bold text-[#0F172A] hover:bg-[#DCE4F0] transition-colors"
          >
            トップへ戻る
          </button>
        </div>
      )}

      {/* SCREEN 1: WAITING */}
      {event.status !== EventStatus.CANCELLED &&
        event.status !== EventStatus.COMPLETED &&
        !isSelectingPhase &&
        !isBattlePhase && (
          <div className="surface-card rounded-3xl p-6 sm:p-7 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[#D9F5EE] text-[#0F766E] flex items-center justify-center mx-auto">
              {myAssignment ? (
                <CheckCircle2 className="w-7 h-7" />
              ) : (
                <Clock className="w-7 h-7" />
              )}
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#0F172A]">
                {myAssignment
                  ? `座席 ${myAssignment.seatLabel} に仮確定しました`
                  : EVENT_STATUS_LABELS[event.status]}
              </h2>
              {myAssignment && (
                <div className="text-sm font-bold text-[#0F766E]">
                  {formatSeatPosition(myAssignment.row, myAssignment.column)}
                </div>
              )}
              <p className="text-sm text-[#475569] leading-relaxed">
                {event.status === EventStatus.CHECK_IN
                  ? '全員の参加が揃うまでお待ちください。先生が第1希望受付を開始すると、自動的に座席表が表示されます。'
                  : myAssignment
                    ? '他のクラスの人の席替えが完了し、先生が最終座席表を確定するまでこのままお待ちください。'
                    : event.status === EventStatus.FINAL_REVIEW
                      ? '先生が最終的な座席表の確認・ランダム割り当てを行っています。確定まで少しお待ちください。'
                      : '他の座席の争奪戦が進行中です。次の案内まで画面を閉じずにお待ちください。'}
              </p>
            </div>

            <div className="rounded-2xl bg-[#F4F6FA] py-2.5 px-4 text-xs text-[#475569] font-mono tabular-nums">
              {isSelfEntryCheckIn
                ? `登録状況：現在 ${presentParticipants.length} 名が登録済み（有効座席 ${event.availableSeatCount}席）`
                : `参加準備状況：${joinedCount} / ${displayPresentTotal} 名が参加済み`}
            </div>
          </div>
        )}

      {/* SCREEN 2: SEAT PREFERENCE SELECTION */}
      {isSelectingPhase && (
        <div className="surface-card rounded-3xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-[#0F172A]">
                第{currentRound}希望の座席をタップ
              </h2>
              <p className="text-xs text-[#475569] mt-0.5">
                {myCurrentPrefSeat
                  ? `現在提出中：座席 ${myCurrentPrefSeat.label}（${formatSeatPosition(myCurrentPrefSeat.row, myCurrentPrefSeat.column)}）`
                  : '他の人には選んだ席は見えません。締切まで何度でも選び直せます。'}
              </p>
            </div>
            <CountdownTimer deadlineMs={event.phaseDeadlineMs} label="目安" compact />
          </div>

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

          {/* Compact Thumb-Zone Bottom Confirmation Sheet (upward soft shadow, zero border) */}
          {draftSeat && (
            <div
              className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-sm shadow-[0_-8px_28px_rgba(15,23,42,0.09)] px-4 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]"
              role="dialog"
              aria-label="希望座席の確認"
            >
              <div className="max-w-3xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-baseline justify-between sm:block gap-2">
                  <div className="text-sm sm:text-base font-extrabold text-[#0F172A]">
                    座席 <span className="font-mono text-[#2563EB]">{draftSeat.label}</span>{' '}
                    <span className="text-xs sm:text-sm font-semibold text-[#475569]">
                      （{formatSeatPosition(draftSeat.row, draftSeat.column)}）
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setDraftSeat(null)}
                    className="touch-manipulation min-h-[48px] px-4 rounded-2xl bg-[#E9EEF5] text-sm font-bold text-[#0F172A] hover:bg-[#DCE4F0] active:scale-[0.98] transition-all"
                  >
                    キャンセル
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleSubmitPreference}
                    className="touch-manipulation min-h-[48px] flex-1 sm:flex-none px-6 rounded-2xl bg-[#0F766E] text-white text-sm font-bold hover:bg-[#115E59] active:scale-[0.98] transition-all disabled:opacity-40"
                  >
                    {submitting ? '送信中...' : 'この席を希望する'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SCREEN 3: MINI-GAME BATTLE ARENA (key={myBattle.battleId} resets local state across R1 -> R2 -> R3!) */}
      {isBattlePhase && myBattle && (
        <StudentBattleArena
          key={myBattle.battleId}
          battle={myBattle}
          myStudentId={studentId}
          myChoices={choices}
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
              initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              className="bg-[#0F766E] text-white rounded-3xl p-6 sm:p-7 text-center space-y-2 shadow-[0_10px_28px_rgba(15,118,110,0.22)]"
              data-testid="student-final-result"
            >
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FEF3C7]">
                <Sparkles className="w-4 h-4" />
                新しい座席が確定しました！
              </div>
              <div className="text-4xl sm:text-5xl font-extrabold font-mono tracking-wider tabular-nums">
                {myAssignment.seatLabel}
              </div>
              <div className="text-sm sm:text-base font-bold text-white">
                {formatSeatPosition(myAssignment.row, myAssignment.column)}
              </div>
              <div className="pt-1 text-xs text-white/80">
                決定方法：{ASSIGNMENT_TYPE_LABELS[myAssignment.assignmentType]}
              </div>
            </motion.div>
          )}

          <div className="surface-card rounded-3xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#0F172A]">完成した座席表</h2>
              {myAssignment && (
                <span className="text-xs font-bold text-[#0F766E]">
                  濃い緑色があなたの席です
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
