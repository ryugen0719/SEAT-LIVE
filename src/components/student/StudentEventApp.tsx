import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Clock, MapPin, Sparkles } from 'lucide-react';
import {
  ASSIGNMENT_TYPE_LABELS,
  EVENT_STATUS_LABELS,
  EventSeat,
  EventStatus,
  MINI_GAME_LABELS,
  ParticipantStatus,
  RegistrationMode,
} from '../../engine/types';
import { EventBundle, SeatLiveRepository } from '../../services/storeTypes';
import { formatUserErrorMessage } from '../../utils/errorFormat';
import { CountdownTimer } from '../CountdownTimer';
import { PhaseProgressBar } from '../PhaseProgressBar';
import { SeatMap } from '../SeatMap';
import { StudentBattleArena } from './StudentBattleArena';
import { formatSeatPosition } from '../../utils/seatDisplay';
import { playConfirmSound, playTapSound } from '../../utils/sound';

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
  const [draftSeat, setDraftSeat] = useState<EventSeat | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setHasLoadedSnapshot(false);
    return repo.subscribeEventBundle(
      eventId,
      'student',
      studentUid,
      (data) => {
        setBundle(data);
        setHasLoadedSnapshot(true);
      },
      (err) => {
        setError(formatUserErrorMessage(err, 'イベントへの接続に失敗しました。'));
        setHasLoadedSnapshot(true);
      },
    );
  }, [repo, eventId, studentUid]);

  // Clear local confirmation sheet when phase changes
  useEffect(() => {
    setDraftSeat(null);
    setSuccessMsg(null);
  }, [bundle?.event?.status]);

  if (!hasLoadedSnapshot) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12">
        <div className="surface-card rounded-3xl p-6 text-center text-sm text-[#4C5953]">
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
            <AlertTriangle className="w-6 h-6 text-[#C77A14]" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-base font-bold text-[#1D2622]">
              イベントが見つかりませんでした
            </h2>
            <p className="text-xs text-[#4C5953] leading-relaxed">
              {error ?? '前回の席替えイベントが終了したか、接続情報が古くなっています。'}
            </p>
          </div>
          <button
            type="button"
            onClick={onLeave}
            className="w-full min-h-[48px] rounded-2xl bg-[#1F5E4B] text-white text-sm font-bold hover:bg-[#184C3C] transition-colors"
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
            <AlertTriangle className="w-6 h-6 text-[#C77A14]" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-base font-bold text-[#1D2622]">
              参加端末の紐づけが解除されました
            </h2>
            <p className="text-xs text-[#4C5953] leading-relaxed">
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
              className="w-full min-h-[48px] rounded-2xl bg-[#1F5E4B] text-white text-sm font-bold hover:bg-[#184C3C] transition-colors"
            >
              参加画面へ戻って再接続する
            </button>
            <button
              type="button"
              onClick={onLeave}
              className="w-full min-h-[44px] rounded-2xl bg-[#EBEEE9] text-xs font-bold text-[#1D2622] hover:bg-[#E1E6DE] transition-colors"
            >
              トップページへ戻る
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentRound: 1 | 2 =
    event.status === EventStatus.PREFERENCE_2 || event.status === EventStatus.BATTLE_2 ? 2 : 1;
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

  const joinedCount = participants.filter(
    (p) => p.participantStatus === ParticipantStatus.JOINED,
  ).length;
  const isSelfEntryCheckIn =
    event.registrationMode === RegistrationMode.SELF_ENTRY &&
    event.status === EventStatus.CHECK_IN;
  const displayPresentTotal =
    event.status === EventStatus.CHECK_IN ? participants.length : event.presentCount;

  const isSelectingPhase =
    (event.status === EventStatus.PREFERENCE_1 || event.status === EventStatus.PREFERENCE_2) &&
    !myAssignment;

  const isBattlePhase =
    (event.status === EventStatus.BATTLE_1 || event.status === EventStatus.BATTLE_2) &&
    myBattle !== undefined;

  // Plain-language "いまやること" guidance line tailored to this student
  const currentInstruction = (() => {
    if (event.status === EventStatus.CANCELLED) return 'このイベントは中止されました。';
    if (event.status === EventStatus.COMPLETED) {
      return myAssignment
        ? `あなたの新しい席は ${myAssignment.seatLabel}（${formatSeatPosition(myAssignment.row, myAssignment.column)}）です！`
        : '新しい座席表が確定しました。';
    }
    if (isBattlePhase && myBattle) {
      return `座席 ${myBattle.targetSeatLabel} をかけた「${MINI_GAME_LABELS[myBattle.gameType]}」争奪戦に参加してください。`;
    }
    if (isSelectingPhase) {
      return myCurrentPrefSeat
        ? `座席 ${myCurrentPrefSeat.label} を希望済みです（締切までタップで変更できます）。`
        : `下の座席表から、第${currentRound}希望の空席を1つタップしてください。`;
    }
    if (myAssignment) {
      return `座席 ${myAssignment.seatLabel} に仮確定しました。全員の完了をお待ちください。`;
    }
    if (event.status === EventStatus.CHECK_IN) {
      return '受付完了です！先生が第1希望を開始するまで画面を開いたままお待ちください。';
    }
    if (event.status === EventStatus.FINAL_REVIEW) {
      return '先生が最終確認を行っています。確定発表までもう少しお待ちください。';
    }
    return '他の席の進行を待っています。画面を閉じずにお待ちください。';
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
      {/* Compact Mobile Identity + Progress + Clear "いまやること" Banner */}
      <div className="surface-card rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] text-[#6F7D77] truncate">
              {event.className} · {event.title}
            </div>
            <div className="font-display text-lg font-bold text-[#1D2622] truncate">
              {me ? `${me.studentNumber}番 ${me.displayName}` : '参加者'}
            </div>
          </div>
          {myAssignment ? (
            <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#144335] bg-[#E2F0EB] rounded-xl px-3 py-1.5 whitespace-nowrap shrink-0">
              <MapPin className="w-3.5 h-3.5" />
              確定席 {myAssignment.seatLabel}
            </span>
          ) : (
            <span className="text-xs font-bold text-[#144335] bg-[#E2F0EB] rounded-xl px-3 py-1 whitespace-nowrap shrink-0">
              参加中
            </span>
          )}
        </div>

        <PhaseProgressBar status={event.status} variant="mobile" />

        {/* Clear Plain-Language "いまやること" Guidance Strip */}
        <div
          className={`rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm font-bold leading-snug ${
            isSelectingPhase
              ? 'bg-[#E6F0FA] text-[#1A4677]'
              : isBattlePhase
                ? 'surface-warm'
                : 'bg-[#F4F5F2] text-[#1D2622]'
          }`}
        >
          {currentInstruction}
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
          <h2 className="font-display text-lg font-bold text-[#7A3B26]">
            このイベントは中止されました
          </h2>
          <p className="text-sm text-[#4C5953]">
            先生の案内をお待ちください。新しく作成された場合は、新しいQRコードから参加してください。
          </p>
          <button
            type="button"
            onClick={onLeave}
            className="min-h-[48px] px-6 py-2.5 rounded-2xl bg-[#EBEEE9] text-sm font-bold text-[#1D2622] hover:bg-[#E1E6DE] transition-colors"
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
            <div className="w-14 h-14 rounded-2xl bg-[#E2F0EB] text-[#1F5E4B] flex items-center justify-center mx-auto">
              {myAssignment ? (
                <CheckCircle2 className="w-7 h-7" />
              ) : (
                <Clock className="w-7 h-7" />
              )}
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#1D2622]">
                {myAssignment
                  ? `座席 ${myAssignment.seatLabel} に決定しました`
                  : EVENT_STATUS_LABELS[event.status]}
              </h2>
              {myAssignment && (
                <div className="text-sm font-bold text-[#1F5E4B]">
                  {formatSeatPosition(myAssignment.row, myAssignment.column)}
                </div>
              )}
              <p className="text-sm text-[#4C5953] leading-relaxed">
                {event.status === EventStatus.CHECK_IN
                  ? '全員の参加が揃うまでお待ちください。先生が第1希望受付を開始すると、自動的に座席表が表示されます。'
                  : myAssignment
                    ? '他のクラスの人の席替えが完了し、先生が最終座席表を確定するまでこのままお待ちください。'
                    : event.status === EventStatus.FINAL_REVIEW
                      ? '先生が最終的な座席表の確認・ランダム割り当てを行っています。確定まで少しお待ちください。'
                      : '他の座席の争奪戦が進行中です。次の案内まで画面を閉じずにお待ちください。'}
              </p>
            </div>

            <div className="rounded-2xl bg-[#F4F5F2] py-2.5 px-4 text-xs text-[#4C5953] font-mono tabular-nums">
              {isSelfEntryCheckIn
                ? `登録状況：現在 ${participants.length} 名が登録済み（有効座席 ${event.availableSeatCount}席）`
                : `参加準備状況：${joinedCount} / ${displayPresentTotal} 名が参加済み`}
            </div>
          </div>
        )}

      {/* SCREEN 2: SEAT PREFERENCE SELECTION */}
      {isSelectingPhase && (
        <div className="surface-card rounded-3xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-[#1D2622]">
                第{currentRound}希望の座席をタップ
              </h2>
              <p className="text-xs text-[#4C5953] mt-0.5">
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
              className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-sm shadow-[0_-8px_28px_rgba(29,38,34,0.09)] px-4 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]"
              role="dialog"
              aria-label="希望座席の確認"
            >
              <div className="max-w-3xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-baseline justify-between sm:block gap-2">
                  <div className="text-sm sm:text-base font-extrabold text-[#1D2622]">
                    座席 <span className="font-mono text-[#2866A8]">{draftSeat.label}</span>{' '}
                    <span className="text-xs sm:text-sm font-semibold text-[#4C5953]">
                      （{formatSeatPosition(draftSeat.row, draftSeat.column)}）
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setDraftSeat(null)}
                    className="min-h-[48px] px-4 rounded-2xl bg-[#EBEEE9] text-sm font-bold text-[#1D2622] hover:bg-[#E1E6DE] active:scale-[0.98] transition-all"
                  >
                    キャンセル
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleSubmitPreference}
                    className="min-h-[48px] flex-1 sm:flex-none px-6 rounded-2xl bg-[#1F5E4B] text-white text-sm font-bold hover:bg-[#184C3C] active:scale-[0.98] transition-all disabled:opacity-40"
                  >
                    {submitting ? '送信中...' : 'この席を希望する'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SCREEN 3: MINI-GAME BATTLE ARENA (key={myBattle.battleId} resets local state across R1 -> R2!) */}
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
              className="bg-[#1F5E4B] text-white rounded-3xl p-6 sm:p-7 text-center space-y-2 shadow-[0_10px_28px_rgba(31,94,75,0.22)]"
              data-testid="student-final-result"
            >
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FDE3B3]">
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
              <h2 className="font-display text-base font-bold text-[#1D2622]">完成した座席表</h2>
              {myAssignment && (
                <span className="text-xs font-bold text-[#1F5E4B]">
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
