import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Brain, CheckCircle2, Play, Trophy, XCircle } from 'lucide-react';
import {
  BattleChoice,
  BattleStatus,
  MemoryIconId,
  SCHEMA_LIMITS,
  SeatBattle,
} from '../../engine/types';
import { CountdownTimer } from '../CountdownTimer';
import { MEMORY_ICON_META, MemoryIconGlyph } from '../MemoryIconBadge';
import { playConfirmSound, playRevealSound, playTapSound, playWinSound } from '../../utils/sound';

interface Props {
  battle: SeatBattle;
  myStudentId: string;
  myChoices: BattleChoice[];
  onSubmitMemoryResult: (
    matchId: string,
    subRound: number,
    memoryScore: number,
    elapsedMs: number,
  ) => Promise<void>;
}

type MemoryPhase = 'READY' | 'MEMORIZE' | 'QUIZ' | 'SUBMITTED';

export function StudentMemoryGridBattle({
  battle,
  myStudentId,
  myChoices,
  onSubmitMemoryResult,
}: Props) {
  const prefersReducedMotion = useReducedMotion();
  const [phase, setPhase] = useState<MemoryPhase>('READY');
  const [memorizeLeftSec, setMemorizeLeftSec] = useState<number>(SCHEMA_LIMITS.MEMORY_MEMORIZE_SEC);
  const [questionIdx, setQuestionIdx] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [feedback, setFeedback] = useState<{
    tappedIndex: number;
    correctIndex: number;
    isCorrect: boolean;
  } | null>(null);
  const [localScore, setLocalScore] = useState<number | null>(null);
  const [localElapsedMs, setLocalElapsedMs] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const quizStartPerfRef = useRef<number | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  const activeMatch =
    battle.matches.find((m) => m.matchId === battle.currentMatchId) ?? battle.matches[0] ?? null;
  const puzzle = activeMatch?.memoryPuzzle ?? null;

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

  const activeMatchId = activeMatch?.matchId ?? null;
  const activeSubRound = activeMatch?.subRound ?? 1;
  const memorizeEndTimeRef = useRef<number | null>(null);

  // Clean up any pending advance timer on unmount
  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  // 8-second memorize countdown anchored to primitive IDs (never rolls back on Firestore snapshots)
  useEffect(() => {
    if (phase !== 'MEMORIZE') {
      memorizeEndTimeRef.current = null;
      return;
    }
    const totalSec = puzzle?.memorizeSec || SCHEMA_LIMITS.MEMORY_MEMORIZE_SEC;
    if (memorizeEndTimeRef.current === null) {
      memorizeEndTimeRef.current = Date.now() + totalSec * 1000;
    }
    const endTime = memorizeEndTimeRef.current;
    setMemorizeLeftSec(Math.max(0, Math.ceil((endTime - Date.now()) / 1000)));

    const id = window.setInterval(() => {
      const rem = Math.max(0, Math.ceil((endTime - Date.now()) / 1000));
      setMemorizeLeftSec(rem);
      if (rem <= 0) {
        window.clearInterval(id);
        memorizeEndTimeRef.current = null;
        playRevealSound();
        quizStartPerfRef.current = performance.now();
        setQuestionIdx(0);
        setCorrectCount(0);
        setFeedback(null);
        setPhase('QUIZ');
      }
    }, 120);

    return () => window.clearInterval(id);
  }, [phase, battle.battleId, activeMatchId, activeSubRound]);

  const currentQuestionIcon: MemoryIconId | null = useMemo(() => {
    if (!puzzle || questionIdx >= puzzle.questionIconIds.length) return null;
    return puzzle.questionIconIds[questionIdx];
  }, [puzzle, questionIdx]);

  const handleStartMemorize = () => {
    if (!puzzle || mySubmittedChoice) return;
    setError(null);
    playTapSound();
    setPhase('MEMORIZE');
  };

  const handleAnswerTile = (tileIndex: number) => {
    if (phase !== 'QUIZ' || !puzzle || !activeMatch || feedback || !currentQuestionIcon) return;

    const correctIndex = puzzle.boardIcons.indexOf(currentQuestionIcon);
    const isCorrect = tileIndex === correctIndex;
    const nextCorrect = isCorrect ? correctCount + 1 : correctCount;

    setCorrectCount(nextCorrect);
    setFeedback({ tappedIndex: tileIndex, correctIndex, isCorrect });
    if (isCorrect) {
      playConfirmSound();
    } else {
      playTapSound();
    }

    const isLastQuestion = questionIdx + 1 >= puzzle.questionIconIds.length;
    feedbackTimerRef.current = window.setTimeout(async () => {
      setFeedback(null);
      if (!isLastQuestion) {
        setQuestionIdx((q) => q + 1);
        return;
      }

      const elapsedMs = Math.max(
        SCHEMA_LIMITS.TIMER_MIN_MS,
        Math.min(
          SCHEMA_LIMITS.TIMER_MAX_MS,
          Math.round(
            quizStartPerfRef.current !== null ? performance.now() - quizStartPerfRef.current : 10000,
          ),
        ),
      );
      setLocalScore(nextCorrect);
      setLocalElapsedMs(elapsedMs);
      setPhase('SUBMITTED');
      setSubmitting(true);
      try {
        await onSubmitMemoryResult(activeMatch.matchId, activeMatch.subRound, nextCorrect, elapsedMs);
        playWinSound();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'スコアの送信に失敗しました。');
      } finally {
        setSubmitting(false);
      }
    }, 520);
  };

  const displayScore = mySubmittedChoice?.memoryScore ?? localScore;
  const displayElapsedMs = mySubmittedChoice?.elapsedMs ?? localElapsedMs;
  const podium = activeMatch?.revealedGroupResults ?? [];

  return (
    <div className="surface-card rounded-3xl p-5 sm:p-6 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#EA580C]">
            <Brain className="w-4 h-4" />
            記憶力対決（12マス位置記憶・全5問）
          </div>
          <h2 className="font-display text-xl font-bold text-[#0F172A] mt-0.5">
            座席 {battle.targetSeatLabel} 争奪戦
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
            希望者 {battle.participantIds.length}名で同時挑戦・最高得点（同点は回答速度）で決定！
          </p>
        </div>

        {activeMatch?.deadlineMs && battle.status !== BattleStatus.COMPLETED && (
          <CountdownTimer deadlineMs={activeMatch.deadlineMs} label="締切" />
        )}
      </div>

      {error && (
        <div className="surface-clay rounded-2xl px-4 py-3 text-sm font-medium">{error}</div>
      )}

      {/* COMPLETED: Winner Banner + Score Ranking */}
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
                1位！座席 {battle.targetSeatLabel} を獲得しました
              </div>
              {displayScore != null && (
                <div className="font-mono tabular-nums text-sm text-[#FEF3C7] font-bold">
                  あなたの成績：{displayScore} / {SCHEMA_LIMITS.MEMORY_QUESTION_COUNT} 問正解
                  {displayElapsedMs != null ? `（${(displayElapsedMs / 1000).toFixed(1)}秒）` : ''}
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
              <div className="text-xs font-bold text-[#64748B]">全員の記憶力スコアランキング（全5問）</div>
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
                            <strong>{entry.memoryScore} / 5 問正解</strong>
                            {entry.elapsedMs != null && (
                              <span className="text-xs opacity-75 ml-1.5">
                                ({(entry.elapsedMs / 1000).toFixed(1)}秒)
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
      {battle.status !== BattleStatus.COMPLETED && puzzle && (
        <>
          {mySubmittedChoice || phase === 'SUBMITTED' ? (
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="surface-notice rounded-3xl p-6 text-center space-y-3"
            >
              <div className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#0D524C]">
                <CheckCircle2 className="w-5 h-5" />
                {submitting ? 'スコアを送信中...' : '全5問完了！結果を送信しました'}
              </div>
              {displayScore != null && (
                <div className="space-y-1">
                  <div className="font-mono tabular-nums text-4xl sm:text-5xl font-black text-[#0F172A]">
                    {displayScore}
                    <span className="text-2xl font-bold text-[#475569]"> / 5 問正解</span>
                  </div>
                  {displayElapsedMs != null && (
                    <div className="font-mono tabular-nums text-xs font-bold text-[#0F766E]">
                      回答時間：{(displayElapsedMs / 1000).toFixed(1)}秒
                    </div>
                  )}
                </div>
              )}
              <p className="text-xs text-[#0D524C]/80 leading-relaxed">
                他の参加者が回答し終わると、全員の順位と座席獲得者が発表されます。
              </p>
            </motion.div>
          ) : phase === 'READY' ? (
            <div className="space-y-4">
              <div className="rounded-3xl bg-[#F4F6FA] p-5 space-y-2.5 text-sm text-[#475569]">
                <div className="font-display font-bold text-[#0F172A] text-base">
                  遊び方（12マス位置記憶）
                </div>
                <ol className="list-decimal list-inside space-y-1 text-xs sm:text-sm leading-relaxed">
                  <li>
                    座席状の<strong className="text-[#0F172A]">12個のイラスト</strong>が
                    <strong className="text-[#0F172A]">8秒間</strong>表示されます。
                  </li>
                  <li>8秒後にすべてのイラストが隠れます。</li>
                  <li>
                    指定されたイラストがどこにあったかを<strong className="text-[#0F172A]">全5問</strong>回答します。
                  </li>
                  <li>最も正解数が多い人（同点は回答が早い人）が席を獲得します！</li>
                </ol>
              </div>
              <button
                type="button"
                onClick={handleStartMemorize}
                className="w-full min-h-[68px] rounded-2xl bg-[#0F766E] text-white text-lg font-bold hover:bg-[#115E59] active:scale-[0.98] transition-all flex items-center justify-center gap-2.5 shadow-[0_6px_18px_rgba(15,118,110,0.2)]"
              >
                <Play className="w-6 h-6 fill-current" />
                記憶タイムを開始（8秒間表示）
              </button>
            </div>
          ) : phase === 'MEMORIZE' ? (
            <div className="space-y-3.5">
              {/* 8-second Memorize Countdown Banner */}
              <div className="rounded-2xl bg-[#0F766E] text-white px-4 py-3 flex items-center justify-between gap-2">
                <div className="text-sm font-bold">
                  12個の配置を暗記しよう！
                </div>
                <div className="font-mono tabular-nums text-xl sm:text-2xl font-black text-[#FEF3C7] whitespace-nowrap shrink-0">
                  残り {memorizeLeftSec}秒
                </div>
              </div>

              {/* Classroom-style 3x4 Seat Grid with 12 Illustrations */}
              <div className="space-y-1.5">
                <div className="text-center text-[11px] font-bold text-[#64748B] tracking-widest">
                  ─── 前（黒板側）───
                </div>
                <div
                  className="grid grid-cols-4 gap-2 sm:gap-2.5"
                  data-testid="memory-grid-memorize"
                >
                  {puzzle.boardIcons.map((iconId, idx) => {
                    const meta = MEMORY_ICON_META[iconId];
                    return (
                      <div
                        key={`${iconId}-${idx}`}
                        className={`rounded-2xl p-2 sm:p-3 min-h-[76px] sm:min-h-[88px] flex flex-col items-center justify-center gap-1 ${meta.bg}`}
                      >
                        <MemoryIconGlyph iconId={iconId} className={`w-7 h-7 sm:w-8 sm:h-8 ${meta.text}`} />
                        <span className="text-[11px] sm:text-xs font-extrabold text-[#0F172A] leading-none">
                          {meta.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            /* QUIZ PHASE: 5 sequential location questions */
            <div className="space-y-3.5">
              {currentQuestionIcon && (
                <div className="rounded-2xl bg-[#DBEAFE] p-3.5 sm:p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center shrink-0 ${MEMORY_ICON_META[currentQuestionIcon].bg}`}
                    >
                      <MemoryIconGlyph
                        iconId={currentQuestionIcon}
                        className={`w-7 h-7 sm:w-8 sm:h-8 ${MEMORY_ICON_META[currentQuestionIcon].text}`}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-[#2563EB] tabular-nums">
                        第 {questionIdx + 1} / {puzzle.questionIconIds.length} 問 · 現在 {correctCount} 問正解
                      </div>
                      <div className="font-display text-base sm:text-lg font-bold text-[#0F172A] leading-snug">
                        「{MEMORY_ICON_META[currentQuestionIcon].label}」はどこ？
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Hidden 3x4 Classroom Desk Grid */}
              <div className="space-y-1.5">
                <div className="text-center text-[11px] font-bold text-[#64748B] tracking-widest">
                  ─── 前（黒板側）───
                </div>
                <div
                  className="grid grid-cols-4 gap-2 sm:gap-2.5"
                  data-testid="memory-grid-quiz"
                >
                  {puzzle.boardIcons.map((iconId, idx) => {
                    const isTapped = feedback?.tappedIndex === idx;
                    const isCorrectReveal = feedback !== null && feedback.correctIndex === idx;
                    const showIcon = isTapped || isCorrectReveal;
                    const meta = MEMORY_ICON_META[iconId];

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={feedback !== null}
                        onClick={() => handleAnswerTile(idx)}
                        aria-label={`マス ${idx + 1} を選択`}
                        className={`rounded-2xl min-h-[76px] sm:min-h-[88px] p-2 flex flex-col items-center justify-center gap-1 transition-all active:scale-[0.95] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
                          isCorrectReveal
                            ? 'bg-[#D9F5EE] text-[#0D524C]'
                            : isTapped && !feedback?.isCorrect
                              ? 'surface-clay'
                              : 'bg-[#F4F6FA] hover:bg-[#DBEAFE] text-[#64748B]'
                        }`}
                      >
                        {showIcon ? (
                          <>
                            <MemoryIconGlyph iconId={iconId} className={`w-7 h-7 ${meta.text}`} />
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold">
                              {isCorrectReveal ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5 text-[#0F766E]" />
                                  正解
                                </>
                              ) : (
                                <>
                                  <XCircle className="w-3.5 h-3.5 text-[#9F1239]" />
                                  {meta.label}
                                </>
                              )}
                            </span>
                          </>
                        ) : (
                          <span className="font-mono tabular-nums text-lg font-extrabold text-[#64748B]">
                            {idx + 1}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
