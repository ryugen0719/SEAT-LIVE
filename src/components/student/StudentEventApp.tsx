import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, Clock, MapPin, Sparkles } from 'lucide-react';
import {
  ASSIGNMENT_TYPE_LABELS,
  EVENT_STATUS_LABELS,
  EventSeat,
  EventStatus,
  MINI_GAME_LABELS,
  ParticipantStatus,
} from '../../engine/types';
import { EventBundle, SeatLiveRepository } from '../../services/storeTypes';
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
}

export function StudentEventApp({ repo, eventId, studentId, studentUid, onLeave }: Props) {
  const prefersReducedMotion = useReducedMotion();
  const [bundle, setBundle] = useState<EventBundle | null>(null);
  const [draftSeat, setDraftSeat] = useState<EventSeat | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    return repo.subscribeEventBundle(
      eventId,
      'student',
      studentUid,
      (data) => setBundle(data),
      (err) => setError(err.message),
    );
  }, [repo, eventId, studentUid]);

  // Clear local confirmation sheet when phase changes
  useEffect(() => {
    setDraftSeat(null);
    setSuccessMsg(null);
  }, [bundle?.event?.status]);

  if (!bundle || !bundle.event) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-sm text-slate-600">
          イベントに接続しています...
        </div>
      </div>
    );
  }

  const { event, participants, seats, battles, assignments, preferences, choices } = bundle;
  const me = participants.find((p) => p.studentId === studentId);
  const myAssignment = assignments.find((a) => a.studentId === studentId) ?? null;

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
        err instanceof Error ? err.message : '希望の提出に失敗しました。もう一度お試しください。',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-3.5 sm:px-5 py-3.5 pb-28 space-y-3.5">
      {/* Compact Mobile Identity + Progress + Clear "いまやること" Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] text-slate-500 truncate">
              {event.className} · {event.title}
            </div>
            <div className="text-base font-extrabold text-slate-900 truncate">
              {me ? `${me.studentNumber}番 ${me.displayName}` : '参加者'}
            </div>
          </div>
          {myAssignment ? (
            <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#143B2E] bg-[#EDF5F1] border border-[#143B2E]/25 rounded-lg px-2.5 py-1 whitespace-nowrap shrink-0">
              <MapPin className="w-3.5 h-3.5" />
              確定席 {myAssignment.seatLabel}
            </span>
          ) : (
            <span className="text-xs font-bold text-[#143B2E] whitespace-nowrap shrink-0">
              参加中
            </span>
          )}
        </div>

        <PhaseProgressBar status={event.status} variant="mobile" />

        {/* Clear Plain-Language "いまやること" Guidance Strip */}
        <div
          className={`rounded-xl px-3 py-2 text-xs sm:text-sm font-semibold leading-snug ${
            isSelectingPhase
              ? 'bg-[#EFF6FF] text-[#1E3A8A] border border-[#1D4ED8]/20'
              : isBattlePhase
                ? 'bg-amber-50 text-amber-950 border border-amber-300/60'
                : 'bg-[#F6F8F7] text-slate-800 border border-slate-200/80'
          }`}
        >
          {currentInstruction}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl border border-[#143B2E]/30 bg-[#EDF5F1] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#143B2E] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* CANCELLED */}
      {event.status === EventStatus.CANCELLED && (
        <div className="bg-white border border-red-200 rounded-2xl p-6 text-center space-y-4">
          <h2 className="text-lg font-bold text-red-800">このイベントは中止されました</h2>
          <p className="text-sm text-slate-600">
            先生の案内をお待ちください。新しく作成された場合は、新しいQRコードから参加してください。
          </p>
          <button
            type="button"
            onClick={onLeave}
            className="min-h-[48px] px-5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
          >
            トップへ戻る
          </button>
        </div>
      )}

      {/* SCREEN 1: WAITING (CHECK_IN, FINAL_REVIEW, or already-assigned waiting during R2/Battles) */}
      {event.status !== EventStatus.CANCELLED &&
        event.status !== EventStatus.COMPLETED &&
        !isSelectingPhase &&
        !isBattlePhase && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#EDF5F1] text-[#143B2E] flex items-center justify-center mx-auto">
              {myAssignment ? (
                <CheckCircle2 className="w-6 h-6" />
              ) : (
                <Clock className="w-6 h-6" />
              )}
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                {myAssignment
                  ? `座席 ${myAssignment.seatLabel} に決定しました`
                  : EVENT_STATUS_LABELS[event.status]}
              </h2>
              {myAssignment && (
                <div className="text-sm font-bold text-[#143B2E]">
                  {formatSeatPosition(myAssignment.row, myAssignment.column)}
                </div>
              )}
              <p className="text-sm text-slate-600 leading-relaxed">
                {event.status === EventStatus.CHECK_IN
                  ? '全員の参加が揃うまでお待ちください。先生が第1希望受付を開始すると、自動的に座席表が表示されます。'
                  : myAssignment
                    ? '他のクラスの人の席替えが完了し、先生が最終座席表を確定するまでこのままお待ちください。'
                    : event.status === EventStatus.FINAL_REVIEW
                      ? '先生が最終的な座席表の確認・ランダム割り当てを行っています。確定まで少しお待ちください。'
                      : '他の座席の争奪戦が進行中です。次の案内まで画面を閉じずにお待ちください。'}
              </p>
            </div>

            {/* Only participant count is shown (Spec 8-2) */}
            <div className="pt-3 border-t border-slate-100 text-xs text-slate-500 font-mono tabular-nums">
              参加準備状況：{joinedCount} / {event.presentCount} 名が参加済み
            </div>
          </div>
        )}

      {/* SCREEN 2: SEAT PREFERENCE SELECTION (Spec 4, 8-3) */}
      {isSelectingPhase && (
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                第{currentRound}希望の座席をタップ
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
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

          {/* Compact Thumb-Zone Bottom Confirmation Sheet (<= 15% mobile height) */}
          {draftSeat && (
            <div
              className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-xs border-t border-slate-200 shadow-lg px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))]"
              role="dialog"
              aria-label="希望座席の確認"
            >
              <div className="max-w-3xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-baseline justify-between sm:block gap-2">
                  <div className="text-sm sm:text-base font-extrabold text-slate-900">
                    座席 <span className="font-mono text-[#1D4ED8]">{draftSeat.label}</span>{' '}
                    <span className="text-xs sm:text-sm font-semibold text-slate-600">
                      （{formatSeatPosition(draftSeat.row, draftSeat.column)}）
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setDraftSeat(null)}
                    className="min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 active:scale-[0.98]"
                  >
                    キャンセル
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleSubmitPreference}
                    className="min-h-[48px] flex-1 sm:flex-none px-6 rounded-xl bg-[#143B2E] text-white text-sm font-extrabold hover:bg-[#1B4F3E] active:scale-[0.98] transition-all disabled:opacity-40"
                  >
                    {submitting ? '送信中...' : 'この席を希望する'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SCREEN 3: MINI-GAME BATTLE ARENA */}
      {isBattlePhase && myBattle && (
        <StudentBattleArena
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

      {/* SCREEN 4: FINAL COMPLETED RESULT (Spec 8-5) */}
      {event.status === EventStatus.COMPLETED && (
        <div className="space-y-4">
          {myAssignment && (
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              className="bg-[#143B2E] text-white rounded-2xl p-5 sm:p-6 text-center space-y-2 shadow-sm"
              data-testid="student-final-result"
            >
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-200">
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

          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-slate-900">完成した座席表</h2>
              {myAssignment && (
                <span className="text-xs font-bold text-[#143B2E]">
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
