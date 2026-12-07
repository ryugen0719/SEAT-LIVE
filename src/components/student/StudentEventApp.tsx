import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, Clock, Sparkles } from 'lucide-react';
import {
  ASSIGNMENT_TYPE_LABELS,
  EVENT_STATUS_LABELS,
  EventSeat,
  EventStatus,
  ParticipantStatus,
} from '../../engine/types';
import { EventBundle, SeatLiveRepository } from '../../services/storeTypes';
import { CountdownTimer } from '../CountdownTimer';
import { PhaseProgressBar } from '../PhaseProgressBar';
import { SeatMap } from '../SeatMap';
import { StudentRpsBattle } from './StudentRpsBattle';
import { playConfirmSound, playTapSound } from '../../utils/sound';

interface Props {
  repo: SeatLiveRepository;
  eventId: string;
  studentId: string;
  studentUid: string;
  onLeave: () => void;
}

export function StudentEventApp({ repo, eventId, studentId, studentUid, onLeave }: Props) {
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

  // Clear local confirmation modal if phase changes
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

  const currentRound: 1 | 2 = event.status === EventStatus.PREFERENCE_2 || event.status === EventStatus.BATTLE_2 ? 2 : 1;
  const myCurrentPref = preferences.find(
    (p) => p.studentId === studentId && p.round === currentRound,
  );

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

  const handleSubmitPreference = async () => {
    if (!draftSeat || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await repo.submitPreference(event.id, studentId, studentUid, currentRound, draftSeat.seatId);
      playConfirmSound();
      setSuccessMsg(`座席 ${draftSeat.label} を第${currentRound}希望として提出しました。`);
      setDraftSeat(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '希望の提出に失敗しました。もう一度お試しください。');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-5 pb-20 space-y-5">
      {/* Compact Student Identity & Phase Strip */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 truncate">
              {event.className} · {event.title}
            </div>
            <div className="text-base font-bold text-slate-900 truncate">
              {me ? `${me.studentNumber}番 ${me.displayName}` : '参加者'}
            </div>
          </div>
          <span className="text-xs font-semibold text-[#143B2E] whitespace-nowrap shrink-0">
            {myAssignment ? `確定席 ${myAssignment.seatLabel}` : '参加中'}
          </span>
        </div>
        <PhaseProgressBar status={event.status} />
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl border border-[#143B2E]/30 bg-[#EDF5F1] px-4 py-3 text-sm text-[#143B2E] flex items-center gap-2">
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
            className="px-5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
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
          <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#EDF5F1] text-[#143B2E] flex items-center justify-center mx-auto">
              <Clock className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-bold text-slate-900">
                {myAssignment
                  ? `あなたの席は「${myAssignment.seatLabel}」に決定しました`
                  : EVENT_STATUS_LABELS[event.status]}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {event.status === EventStatus.CHECK_IN
                  ? '全員の参加が揃うまでお待ちください。先生が第1希望受付を開始すると、自動的に座席表が表示されます。'
                  : myAssignment
                    ? '他のクラスの人の席替えが完了し、先生が座席表を確定するまでこのままお待ちください。'
                    : event.status === EventStatus.FINAL_REVIEW
                      ? '先生が最終的な座席表の確認・ランダム割り当てを行っています。確定まで少しお待ちください。'
                      : '他の座席の争奪戦が進行中です。次の案内まで画面を閉じずにお待ちください。'}
              </p>
            </div>

            {/* Only participant count is shown (Spec 8-2) */}
            <div className="pt-3 border-t border-slate-100 text-xs text-slate-500 tabular-nums">
              現在の参加準備状況：{joinedCount} / {event.presentCount} 名が参加済み
            </div>
          </div>
        )}

      {/* SCREEN 2: SEAT PREFERENCE SELECTION (Spec 4, 8-3) */}
      {isSelectingPhase && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                第{currentRound}希望の座席を選択
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {myCurrentPref
                  ? `提出済み：座席 ${seats.find((s) => s.seatId === myCurrentPref.seatId)?.label ?? myCurrentPref.seatId}（受付終了まで変更可能）`
                  : '希望する空席を1つタップしてください。他の人には選択内容は見えません。'}
              </p>
            </div>
            <CountdownTimer deadlineMs={event.phaseDeadlineMs} label="目安" compact />
          </div>

          <SeatMap
            rows={event.rows}
            cols={event.cols}
            seats={seats}
            mode="student-select"
            selectedSeatId={draftSeat?.seatId ?? null}
            submittedSeatId={myCurrentPref?.seatId ?? null}
            myStudentId={studentId}
            onSelectSeat={(seat) => {
              playTapSound();
              setDraftSeat(seat);
            }}
          />

          {/* Sticky Bottom Confirmation Drawer/Bar when a seat is tapped (Spec 4-2) */}
          {draftSeat && (
            <div
              className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 shadow-lg p-4"
              role="dialog"
              aria-label="希望座席の確認"
            >
              <div className="max-w-3xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500">
                    第{currentRound}希望の確認
                  </div>
                  <div className="text-base font-bold text-slate-900">
                    座席 <span className="font-mono text-[#1D4ED8]">{draftSeat.label}</span>（左から
                    {draftSeat.column + 1}列目・前から{draftSeat.row + 1}番目）を希望しますか？
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setDraftSeat(null)}
                    className="min-h-[48px] px-4 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
                  >
                    選び直す
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleSubmitPreference}
                    className="min-h-[48px] flex-1 sm:flex-none px-6 rounded-xl bg-[#143B2E] text-white text-sm font-bold hover:bg-[#1B4F3E] disabled:opacity-40"
                  >
                    {submitting ? '送信中...' : 'この席を希望する'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SCREEN 3: RPS MINI-GAME (Spec 5, 8-4) */}
      {isBattlePhase && myBattle && (
        <StudentRpsBattle
          battle={myBattle}
          myStudentId={studentId}
          myChoices={choices}
          onSubmitHand={(matchId, subRound, hand) =>
            repo.submitBattleChoice(
              event.id,
              myBattle.battleId,
              matchId,
              subRound,
              studentId,
              studentUid,
              hand,
            )
          }
        />
      )}

      {/* SCREEN 4: FINAL COMPLETED RESULT (Spec 8-5) */}
      {event.status === EventStatus.COMPLETED && (
        <div className="space-y-5">
          {myAssignment && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-[#143B2E] text-white rounded-2xl p-6 text-center space-y-2"
              data-testid="student-final-result"
            >
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-white/80">
                <Sparkles className="w-4 h-4 text-amber-300" />
                新しい座席が確定しました
              </div>
              <div className="text-4xl sm:text-5xl font-bold font-mono tracking-wider tabular-nums">
                {myAssignment.seatLabel}
              </div>
              <div className="text-sm text-white/90">
                左から {myAssignment.column + 1} 列目 · 黒板から {myAssignment.row + 1} 番目
              </div>
              <div className="pt-2 text-xs text-white/80">
                割り当て方法：{ASSIGNMENT_TYPE_LABELS[myAssignment.assignmentType]}
              </div>
            </motion.div>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">完成した座席表</h2>
            <SeatMap
              rows={event.rows}
              cols={event.cols}
              seats={seats}
              mode="student-result"
              myStudentId={studentId}
            />
          </div>
        </div>
      )}
    </div>
  );
}
