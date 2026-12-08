import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, Eye, Play, Trophy, XCircle } from 'lucide-react';
import {
  BattleChoice,
  BattleStatus,
  OddOneOutPuzzle,
  SCHEMA_LIMITS,
  SeatBattle,
} from '../../engine/types';
import { CountdownTimer } from '../CountdownTimer';
import { MemoryIconGlyph } from '../MemoryIconBadge';
import { playConfirmSound, playTapSound, playWinSound } from '../../utils/sound';

interface Props {
  battle: SeatBattle;
  myStudentId: string;
  myChoices: BattleChoice[];
  onSubmitOddOneOut: (
    matchId: string,
    subRound: number,
    memoryScore: number,
    elapsedMs: number,
  ) => Promise<void>;
}

type QuizPhase = 'READY' | 'QUIZ' | 'SUBMITTED';

export function StudentOddOneOutBattle({
  battle,
  myStudentId,
  myChoices,
  onSubmitOddOneOut,
}: Props) {
  const prefersReducedMotion = useReducedMotion();
  const [phase, setPhase] = useState<QuizPhase>('READY');
  const [questionIdx, setQuestionIdx] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [feedback, setFeedback] = useState<{
    tappedIndex: number;
    oddIndex: number;
    isCorrect: boolean;
  } | null>(null);
  const [localScore, setLocalScore] = useState<number | null>(null);
  const [localElapsedMs, setLocalElapsedMs] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Lock puzzle and start time into refs so Firestore re-snapshots NEVER reset progress
  const lockedPuzzleRef = useRef<OddOneOutPuzzle | null>(null);
  const startPerfRef = useRef<number | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  const activeMatch =
    battle.matches.find((m) => m.matchId === battle.currentMatchId) ?? battle.matches[0] ?? null;
  const activeMatchId = activeMatch?.matchId ?? null;
  const activeSubRound = activeMatch?.subRound ?? 1;
  const incomingPuzzle = activeMatch?.oddOneOutPuzzle ?? null;

  const mySubmittedChoice = activeMatch
    ? myChoices.find(
        (c) =>
          c.battleId === battle.battleId &&
          c.matchId === activeMatch.matchId &&
          c.subRound === activeMatch.subRound &&
          c.studentId === myStudentId &&
          typeof c.memoryScore === 'number',
      )
    : undefined;

  const wonBattle =
    battle.status === BattleStatus.COMPLETED && battle.winnerStudentId === myStudentId;
  const lostBattle =
    battle.status === BattleStatus.COMPLETED && battle.winnerStudentId !== myStudentId;

  useEffect(() => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    lockedPuzzleRef.current = null;
    startPerfRef.current = null;
    setPhase('READY');
    setQuestionIdx(0);
    setCorrectCount(0);
    setFeedback(null);
    setLocalScore(null);
    setLocalElapsedMs(null);
    setError(null);
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, [battle.battleId, activeMatchId, activeSubRound]);

  const activePuzzle = lockedPuzzleRef.current ?? incomingPuzzle;
  const currentQuestion =
    activePuzzle && questionIdx < activePuzzle.questions.length
      ? activePuzzle.questions[questionIdx]
      : null;

  const handleStart = () => {
    if (!incomingPuzzle || mySubmittedChoice || submitting) return;
    setError(null);
    lockedPuzzleRef.current = incomingPuzzle;
    startPerfRef.current = performance.now();
    setQuestionIdx(0);
    setCorrectCount(0);
    setFeedback(null);
    playTapSound();
    setPhase('QUIZ');
  };

  const handleTileTap = (tileIndex: number) => {
    if (phase !== 'QUIZ' || !activePuzzle || !currentQuestion || !activeMatch || feedback) return;
    const isCorrect = tileIndex === currentQuestion.oddIndex;
    const nextCorrect = isCorrect ? correctCount + 1 : correctCount;

    setCorrectCount(nextCorrect);
    setFeedback({
      tappedIndex: tileIndex,
      oddIndex: currentQuestion.oddIndex,
      isCorrect,
    });
    if (isCorrect) {
      playConfirmSound();
    } else {
      playTapSound();
    }

    const isLast = questionIdx + 1 >= activePuzzle.questions.length;
    feedbackTimerRef.current = window.setTimeout(async () => {
      setFeedback(null);
      if (!isLast) {
        setQuestionIdx((q) => q + 1);
        return;
      }

      const rawElapsed =
        startPerfRef.current !== null ? Math.round(performance.now() - startPerfRef.current) : 8000;
      const clampedMs = Math.max(
        SCHEMA_LIMITS.TIMER_MIN_MS,
        Math.min(SCHEMA_LIMITS.TIMER_MAX_MS, rawElapsed),
      );
      setLocalScore(nextCorrect);
      setLocalElapsedMs(clampedMs);
      setPhase('SUBMITTED');
      setSubmitting(true);
      try {
        await onSubmitOddOneOut(activeMatch.matchId, activeMatch.subRound, nextCorrect, clampedMs);
        playWinSound();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'スコアの送信に失敗しました。');
        setPhase('READY');
      } finally {
        setSubmitting(false);
      }
    }, 300);
  };

  const displayScore = mySubmittedChoice?.memoryScore ?? localScore;
  const displayElapsedMs = mySubmittedChoice?.elapsedMs ?? localElapsedMs;
  const podium = activeMatch?.revealedGroupResults ?? [];
  const totalQuestions = activePuzzle?.questions.length ?? SCHEMA_LIMITS.ODD_ONE_OUT_QUESTION_COUNT;

  return (
    <div className="surface-card rounded-3xl p-5 sm:p-6 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#EA580C]">
            <Eye className="w-4 h-4" />
            まぎれこみ探し！スピード3問（全員一斉・観察勝負）
          </div>
          <h2 className="font-display text-xl font-bold text-[#0F172A] mt-0.5">
            座席 {battle.targetSeatLabel} 争奪戦
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
            希望者 {battle.participantIds.length}名で同時挑戦・最多正解（同点は最速タイム）が獲得！
          </p>
        </div>

        {activeMatch?.deadlineMs && battle.status !== BattleStatus.COMPLETED && (
          <CountdownTimer deadlineMs={activeMatch.deadlineMs} label="目安" />
        )}
      </div>

      {error && (
        <div className="surface-clay rounded-2xl px-4 py-3 text-sm font-medium">{error}</div>
      )}

      {/* COMPLETED */}
      {battle.status === BattleStatus.COMPLETED && (
        <div className="space-y-4">
          {wonBattle ? (
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              className="rounded-3xl bg-[#0F766E] text-white p-6 text-center space-y-2 shadow-[0_8px_24px_rgba(15,118,110,0.2)]"
            >
              <Trophy className="w-10 h-10 mx-auto text-[#FEF3C7]" />
              <div className="font-display text-xl font-bold">
                観察力No.1！座席 {battle.targetSeatLabel} を獲得しました
              </div>
              {displayScore != null && (
                <div className="font-mono tabular-nums text-sm text-[#FEF3C7] font-bold">
                  あなたの成績：{displayScore} / {totalQuestions} 問正解
                  {displayElapsedMs != null ? `（${(displayElapsedMs / 1000).toFixed(2)}秒）` : ''}
                </div>
              )}
            </motion.div>
          ) : lostBattle ? (
            <div className="rounded-3xl bg-[#F4F6FA] p-5 text-center space-y-1.5">
              <div className="font-display text-lg font-bold text-[#0F172A]">
                今回は座席 {battle.targetSeatLabel} を獲得できませんでした
              </div>
              <p className="text-xs sm:text-sm text-[#475569]">
                次の希望受付（または最終ランダム割り当て）で新しい席が決まります。
              </p>
            </div>
          ) : null}

          {podium.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-[#64748B]">全員のスコアランキング（全3問）</div>
              <div className="space-y-1.5">
                {podium.map((entry) => {
                  const isMe = entry.studentId === myStudentId;
                  const isWinner = entry.studentId === battle.winnerStudentId;
                  return (
                    <div
                      key={entry.studentId}
                      className={`rounded-2xl px-4 py-3 flex items-center justify-between gap-2 text-sm ${
                        isWinner
                          ? 'bg-[#D9F5EE] font-extrabold text-[#0D524C]'
                          : isMe
                            ? 'bg-[#DBEAFE] font-bold text-[#1E40AF]'
                            : 'bg-[#F4F6FA] text-[#475569]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono tabular-nums text-xs font-extrabold w-7 shrink-0">
                          {entry.submitted ? `${entry.rank}位` : '未'}
                        </span>
                        <span className="truncate">
                          {entry.displayName}
                          {isMe ? '（あなた）' : ''}
                        </span>
                      </div>
                      <div className="font-mono tabular-nums text-xs sm:text-sm shrink-0 text-right">
                        {entry.submitted && entry.memoryScore != null ? (
                          <span>
                            <strong>
                              {entry.memoryScore} / {totalQuestions} 問
                            </strong>
                            {entry.elapsedMs != null && (
                              <span className="text-xs opacity-75 ml-1.5">
                                ({(entry.elapsedMs / 1000).toFixed(2)}秒)
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="text-[#64748B]">未提出</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* IN PROGRESS */}
      {battle.status !== BattleStatus.COMPLETED && activePuzzle && (
        <>
          {mySubmittedChoice || phase === 'SUBMITTED' ? (
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="surface-notice rounded-3xl p-6 text-center space-y-3"
            >
              <div className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#0D524C]">
                <CheckCircle2 className="w-5 h-5" />
                {submitting ? '結果を送信中...' : '全3問完了！結果を送信しました'}
              </div>
              {displayScore != null && (
                <div className="space-y-1">
                  <div className="font-mono tabular-nums text-4xl sm:text-5xl font-black text-[#0F172A]">
                    {displayScore}
                    <span className="text-2xl font-bold text-[#475569]"> / {totalQuestions} 問</span>
                  </div>
                  {displayElapsedMs != null && (
                    <div className="font-mono tabular-nums text-xs font-bold text-[#0F766E]">
                      クリアタイム：{(displayElapsedMs / 1000).toFixed(2)}秒
                    </div>
                  )}
                </div>
              )}
              <p className="text-xs text-[#0D524C]/80 leading-relaxed">
                他の参加者が解き終わると自動でランキングと勝者が発表されます。
              </p>
            </motion.div>
          ) : phase === 'READY' ? (
            <div className="space-y-4">
              <div className="rounded-3xl bg-[#F4F6FA] p-5 space-y-2 text-sm text-[#475569]">
                <div className="font-display font-bold text-[#0F172A] text-base">
                  16個の中から「1つだけ違うアイコン」を探そう！
                </div>
                <p className="text-xs sm:text-sm leading-relaxed">
                  全員同じ3問に挑戦します。正確さとスピードの勝負！
                  準備ができたらスタートを押してください。
                </p>
              </div>
              <button
                type="button"
                onClick={handleStart}
                className="touch-manipulation select-none w-full min-h-[70px] rounded-2xl bg-[#0F766E] text-white text-lg sm:text-xl font-bold hover:bg-[#115E59] active:scale-[0.98] transition-all flex items-center justify-center gap-2.5 shadow-[0_6px_18px_rgba(15,118,110,0.2)]"
              >
                <Play className="w-6 h-6 fill-current" />
                スタート！（全3問）
              </button>
            </div>
          ) : (
            currentQuestion && (
              <div className="space-y-3.5">
                <div className="rounded-2xl bg-[#DBEAFE] px-4 py-3 flex items-center justify-between gap-2">
                  <span className="font-display font-bold text-sm sm:text-base text-[#1E40AF]">
                    1つだけ違うアイコンをタップ！
                  </span>
                  <span className="font-mono tabular-nums text-xs sm:text-sm font-extrabold text-[#2563EB] shrink-0">
                    第 {questionIdx + 1} / {totalQuestions} 問（正解 {correctCount}）
                  </span>
                </div>

                {/* Uniform-surface 4x4 grid so players spot icon SHAPE cleanly */}
                <div
                  className="grid grid-cols-4 gap-2 sm:gap-2.5"
                  data-testid="odd-one-out-grid"
                >
                  {Array.from({ length: SCHEMA_LIMITS.ODD_ONE_OUT_GRID_SIZE }, (_, idx) => {
                    const iconId =
                      idx === currentQuestion.oddIndex
                        ? currentQuestion.oddIcon
                        : currentQuestion.baseIcon;
                    const isTapped = feedback?.tappedIndex === idx;
                    const isOddReveal = feedback !== null && feedback.oddIndex === idx;

                    return (
                      <button
                        key={`${questionIdx}-${idx}`}
                        type="button"
                        disabled={feedback !== null}
                        onClick={() => handleTileTap(idx)}
                        data-odd={idx === currentQuestion.oddIndex ? 'true' : 'false'}
                        aria-label={`マス ${idx + 1}`}
                        className={`touch-manipulation select-none rounded-2xl min-h-[68px] sm:min-h-[78px] flex flex-col items-center justify-center gap-0.5 transition-all active:scale-[0.94] ${
                          isOddReveal
                            ? 'bg-[#D9F5EE] text-[#0D524C]'
                            : isTapped && !feedback?.isCorrect
                              ? 'surface-clay'
                              : 'bg-[#F4F6FA] hover:bg-[#DBEAFE] text-[#0F172A]'
                        }`}
                      >
                        <MemoryIconGlyph iconId={iconId} className="w-7 h-7 sm:w-8 sm:h-8" />
                        {isOddReveal && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#0F766E]" />
                        )}
                        {isTapped && !feedback?.isCorrect && (
                          <XCircle className="w-3.5 h-3.5 text-[#9F1239]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )
          )}
        </>
      )}
    </div>
  );
}
