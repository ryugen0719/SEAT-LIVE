import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, Eye, Play, Sparkles, Trophy, XCircle } from 'lucide-react';
import {
  BattleChoice,
  BattleStatus,
  MiniGameType,
  OddOneOutPuzzle,
  SCHEMA_LIMITS,
  SeatBattle,
} from '../../engine/types';
import { computeCloseMarginCallout, getGodRecordBadge } from '../../utils/battleReveal';
import {
  playConfirmSound,
  playCorrectPopSound,
  playTapSound,
  playWrongBuzzSound,
} from '../../utils/sound';
import { CountdownTimer } from '../CountdownTimer';
import { MemoryIconGlyph } from '../MemoryIconBadge';
import {
  BattleRevealCurtain,
  GodRecordBadgeChip,
  useBattleRevealDrama,
} from './BattleRevealOverlay';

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

const STAGE_BADGES = [
  '第1問・ウォーミングアップ',
  '第2問・スピード本番',
  '第3問・決勝ステージ！',
] as const;

export function StudentOddOneOutBattle({
  battle,
  myStudentId,
  myChoices,
  onSubmitOddOneOut,
}: Props) {
  const prefersReducedMotion = useReducedMotion();
  const [phase, setPhase] = useState<QuizPhase>('READY');
  const [questionIdx, setQuestionIdx] = useState(0);
  const [mistakeCount, setMistakeCount] = useState(0);
  const [wrongFlash, setWrongFlash] = useState<{ index: number; key: number } | null>(null);
  const [correctFlashIndex, setCorrectFlashIndex] = useState<number | null>(null);
  const [localRawMs, setLocalRawMs] = useState<number | null>(null);
  const [localTotalMs, setLocalTotalMs] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Lock puzzle, start time, and mistake count into refs so Firestore snapshots NEVER reset progress
  const lockedPuzzleRef = useRef<OddOneOutPuzzle | null>(null);
  const startPerfRef = useRef<number | null>(null);
  const mistakeCountRef = useRef(0);
  const advancingRef = useRef(false);
  const advanceTimerRef = useRef<number | null>(null);
  const wrongTimerRef = useRef<number | null>(null);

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

  const completedKey =
    battle.status === BattleStatus.COMPLETED && activeMatch
      ? `${battle.battleId}_${activeMatch.matchId}_done`
      : null;
  const iWon = battle.winnerStudentId === myStudentId;
  const { isRevealing, skipReveal } = useBattleRevealDrama(completedKey, iWon);

  useEffect(() => {
    setPhase('READY');
    setQuestionIdx(0);
    setMistakeCount(0);
    setWrongFlash(null);
    setCorrectFlashIndex(null);
    setLocalRawMs(null);
    setLocalTotalMs(null);
    setError(null);
    lockedPuzzleRef.current = null;
    startPerfRef.current = null;
    mistakeCountRef.current = 0;
    advancingRef.current = false;
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    if (wrongTimerRef.current !== null) {
      window.clearTimeout(wrongTimerRef.current);
      wrongTimerRef.current = null;
    }
  }, [battle.battleId, activeMatchId, activeSubRound]);

  useEffect(() => {
    return () => {
      if (advanceTimerRef.current !== null) window.clearTimeout(advanceTimerRef.current);
      if (wrongTimerRef.current !== null) window.clearTimeout(wrongTimerRef.current);
    };
  }, []);

  const handleStart = () => {
    if (!incomingPuzzle || phase !== 'READY' || mySubmittedChoice) return;
    playTapSound();
    lockedPuzzleRef.current = incomingPuzzle;
    startPerfRef.current = performance.now();
    mistakeCountRef.current = 0;
    advancingRef.current = false;
    setMistakeCount(0);
    setQuestionIdx(0);
    setWrongFlash(null);
    setCorrectFlashIndex(null);
    setError(null);
    setPhase('QUIZ');
  };

  const handleTileTap = async (cellIdx: number) => {
    const puzzle = lockedPuzzleRef.current ?? incomingPuzzle;
    if (!puzzle || !activeMatch || phase !== 'QUIZ' || advancingRef.current || submitting) return;

    const currentQ = puzzle.questions[questionIdx];
    if (!currentQ) return;

    // WRONG TILE => +0.5s penalty & stay on current question until real odd tile is found!
    if (cellIdx !== currentQ.oddIndex) {
      playWrongBuzzSound();
      mistakeCountRef.current += 1;
      setMistakeCount(mistakeCountRef.current);
      setWrongFlash({ index: cellIdx, key: Date.now() });
      if (wrongTimerRef.current !== null) {
        window.clearTimeout(wrongTimerRef.current);
      }
      wrongTimerRef.current = window.setTimeout(() => {
        setWrongFlash(null);
      }, 420);
      return;
    }

    // CORRECT TILE!
    advancingRef.current = true;
    setWrongFlash(null);
    setCorrectFlashIndex(cellIdx);
    playCorrectPopSound(questionIdx + 1);

    const isLast = questionIdx + 1 >= puzzle.questions.length;
    if (!isLast) {
      advanceTimerRef.current = window.setTimeout(() => {
        setCorrectFlashIndex(null);
        setQuestionIdx((prev) => prev + 1);
        advancingRef.current = false;
      }, 190);
      return;
    }

    // Finished all 3 questions! Submit score = 3 and effective time = rawMs + mistakes * 500ms
    const rawElapsedMs =
      startPerfRef.current !== null
        ? Math.max(SCHEMA_LIMITS.TIMER_MIN_MS, Math.round(performance.now() - startPerfRef.current))
        : 3000;
    const penaltyMs = mistakeCountRef.current * SCHEMA_LIMITS.ODD_ONE_OUT_PENALTY_MS;
    const totalMs = Math.max(
      SCHEMA_LIMITS.TIMER_MIN_MS,
      Math.min(SCHEMA_LIMITS.TIMER_MAX_MS - 1, rawElapsedMs + penaltyMs),
    );
    const fullScore = puzzle.questions.length;

    advanceTimerRef.current = window.setTimeout(async () => {
      setLocalRawMs(rawElapsedMs);
      setLocalTotalMs(totalMs);
      setPhase('SUBMITTED');
      setSubmitting(true);
      setError(null);
      playConfirmSound();
      try {
        await onSubmitOddOneOut(activeMatch.matchId, activeMatch.subRound, fullScore, totalMs);
      } catch (err) {
        advancingRef.current = false;
        setPhase('READY');
        setError(err instanceof Error ? err.message : '回答の送信に失敗しました。');
      } finally {
        setSubmitting(false);
      }
    }, 200);
  };

  if (battle.status === BattleStatus.COMPLETED) {
    if (isRevealing) {
      return (
        <BattleRevealCurtain
          seatLabel={battle.targetSeatLabel}
          subtitle="違うものをさがせ！ 全員のクリアタイムを集計中…"
          onSkip={skipReveal}
        />
      );
    }

    const results = activeMatch?.revealedGroupResults ?? [];
    const marginCallout = computeCloseMarginCallout(MiniGameType.ODD_ONE_OUT, results);
    const myEntry = results.find((r) => r.studentId === myStudentId);
    const myBadge = myEntry
      ? getGodRecordBadge(MiniGameType.ODD_ONE_OUT, myEntry, {
          localMistakeCount: localTotalMs !== null ? mistakeCount : undefined,
        })
      : null;

    return (
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ type: 'spring', stiffness: 320, damping: 24 }}
        className={`rounded-3xl border-2 p-6 text-center space-y-4 ${
          iWon
            ? 'bg-[#E3FCF4] border-[#00B894] shadow-[0_8px_24px_rgba(0,184,148,0.18)]'
            : 'bg-white border-[#CFE3F2] shadow-[0_6px_20px_rgba(16,36,62,0.08)]'
        }`}
      >
        <div
          className={`w-14 h-14 mx-auto rounded-2xl flex items-center justify-center ${
            iWon
              ? 'bg-[#00B894] text-white shadow-[0_4px_0_#00896E]'
              : 'bg-[#EAF7FF] text-[#4A627A]'
          }`}
        >
          <Trophy className="w-7 h-7" />
        </div>
        <div className="space-y-1.5">
          <h3 className="font-display text-2xl font-extrabold text-[#10243E]">
            {iWon
              ? `やった！座席 ${battle.targetSeatLabel} を獲得！`
              : battle.winnerStudentId === null
                ? '今回は勝者なし（空席へ返却）'
                : 'おしい！今回はあと一歩！'}
          </h3>
          {marginCallout && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFF4BF] text-[#9A3D00] text-xs font-extrabold">
              <Sparkles className="w-3.5 h-3.5" />
              {marginCallout}
            </div>
          )}
          {myBadge && (
            <div className="pt-1 flex justify-center">
              <GodRecordBadgeChip badge={myBadge} />
            </div>
          )}
          <p className="text-xs font-semibold text-[#4A627A]">
            全3問を最速タイムでクリアした1名が勝利しました！
          </p>
        </div>

        {results.length > 0 && (
          <div className="bg-white/95 rounded-2xl border border-[#DCEBF7] p-3 text-left space-y-1.5">
            <div className="text-[11px] font-extrabold text-[#7A90A6] px-1">
              クリアタイム順位（座席 {battle.targetSeatLabel}）
            </div>
            {results.map((entry) => {
              const isMe = entry.studentId === myStudentId;
              const isWinnerRow = entry.studentId === battle.winnerStudentId;
              const entryBadge = getGodRecordBadge(MiniGameType.ODD_ONE_OUT, entry, {
                localMistakeCount: isMe && localTotalMs !== null ? mistakeCount : undefined,
              });
              return (
                <div
                  key={entry.studentId}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-sm ${
                    isWinnerRow
                      ? 'bg-[#E3FCF4] font-extrabold text-[#006B56] ring-1 ring-[#00B894]/40'
                      : isMe
                        ? 'bg-[#EAF7FF] font-bold text-[#10243E]'
                        : 'text-[#4A627A]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-wrap">
                    <span className="w-6 text-center text-xs font-mono font-extrabold">
                      {entry.submitted ? `${entry.rank}位` : '未'}
                    </span>
                    <span className="truncate">
                      {entry.displayName}
                      {isMe ? '（あなた）' : ''}
                    </span>
                    {entryBadge && <GodRecordBadgeChip badge={entryBadge} />}
                  </div>
                  <div className="text-xs font-mono font-extrabold shrink-0">
                    {entry.submitted ? (
                      <>
                        {entry.elapsedMs != null
                          ? `${(entry.elapsedMs / 1000).toFixed(2)}秒`
                          : `${entry.memoryScore ?? 0}/${SCHEMA_LIMITS.ODD_ONE_OUT_QUESTION_COUNT}問`}
                        {entry.memoryScore != null &&
                        entry.memoryScore < SCHEMA_LIMITS.ODD_ONE_OUT_QUESTION_COUNT
                          ? ` (${entry.memoryScore}問)`
                          : ''}
                        {entry.wonByTiebreak ? ' · 抽選勝' : ''}
                      </>
                    ) : (
                      '未提出'
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </motion.div>
    );
  }

  const puzzle = lockedPuzzleRef.current ?? incomingPuzzle;
  if (!activeMatch || !puzzle || puzzle.questions.length === 0) {
    return (
      <div className="bg-white rounded-3xl border border-[#DCEBF7] p-6 text-center text-sm font-bold text-[#4A627A]">
        問題を準備しています...
      </div>
    );
  }

  const contenderCount = activeMatch.groupParticipantIds?.length ?? battle.participantIds.length;
  const totalQ = puzzle.questions.length;
  const currentQ = puzzle.questions[Math.min(questionIdx, totalQ - 1)];
  const gridCols = currentQ.gridCols ?? 4;
  const cellCount = gridCols * gridCols;
  const isSubmitted = Boolean(mySubmittedChoice) || phase === 'SUBMITTED';
  const displayElapsedMs = mySubmittedChoice?.elapsedMs ?? localTotalMs;

  return (
    <div className="bg-white rounded-3xl border-2 border-[#00B894]/40 p-5 sm:p-6 space-y-5 shadow-[0_8px_24px_rgba(0,184,148,0.12)]">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#006B56] bg-[#D2FAEE] px-3 py-1 rounded-full">
            <Eye className="w-3.5 h-3.5" />
            違うものをさがせ！（{contenderCount}名一斉）
          </span>
          <h3 className="font-display text-xl font-extrabold text-[#10243E] mt-2">
            座席 {battle.targetSeatLabel} 争奪戦
          </h3>
        </div>
        {phase === 'QUIZ' && (
          <div className="text-right space-y-0.5">
            <div className="text-xs font-extrabold text-[#006B56]">
              第 {questionIdx + 1} / {totalQ} 問
            </div>
            {mistakeCount > 0 && (
              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FFE5EC] text-[#D92350] text-[10px] font-extrabold font-mono">
                誤タップ +{((mistakeCount * SCHEMA_LIMITS.ODD_ONE_OUT_PENALTY_MS) / 1000).toFixed(1)}s
              </div>
            )}
          </div>
        )}
      </div>

      {/* Informative pacing guide only during READY */}
      {phase === 'READY' && activeMatch.deadlineMs && !isSubmitted && (
        <div className="flex justify-center">
          <CountdownTimer deadlineMs={activeMatch.deadlineMs} label="目安時間" />
        </div>
      )}

      {isSubmitted ? (
        <div className="rounded-2xl bg-[#E3FCF4] border-2 border-[#00B894]/45 p-5 text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#006B56]">
            <CheckCircle2 className="w-5 h-5" />
            全{totalQ}問クリア！記録を送信しました
          </div>
          {displayElapsedMs != null && (
            <div className="font-display text-3xl font-extrabold font-mono text-[#10243E] tabular-nums">
              {(displayElapsedMs / 1000).toFixed(2)}秒
            </div>
          )}
          {localRawMs !== null && (
            <div className="text-xs font-bold text-[#4A627A] font-mono">
              {mistakeCount === 0
                ? 'ミスなしクリア！'
                : `実測 ${(localRawMs / 1000).toFixed(2)}秒 ＋ 誤タップ${mistakeCount}回 (+${((mistakeCount * SCHEMA_LIMITS.ODD_ONE_OUT_PENALTY_MS) / 1000).toFixed(1)}秒)`}
            </div>
          )}
          <p className="text-xs font-semibold text-[#4A627A]">
            他の挑戦者がクリアすると自動で勝者が発表されます！
          </p>
        </div>
      ) : phase === 'READY' ? (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#E3FCF4] px-4 py-3.5 text-center space-y-1">
            <div className="text-sm font-extrabold text-[#10243E]">
              1つだけ違うイラストを3問連続で最速タップ！
            </div>
            <div className="text-[11px] font-bold text-[#006B56]">
              3×3 → 4×4 → 4×4決勝へ進化！間違えると +0.5秒 ペナルティ
            </div>
          </div>

          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              handleStart();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleStart();
              }
            }}
            className="toy-btn-mint w-full min-h-[70px] px-6 py-4 rounded-2xl font-display text-xl font-extrabold flex items-center justify-center gap-2.5 touch-manipulation select-none"
          >
            <Play className="w-6 h-6 fill-current" />
            スタート！（3問連続）
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Stage progress bar + penalty flash */}
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#EAF7FF] text-[#005EA8] text-xs font-extrabold">
              {STAGE_BADGES[questionIdx] ?? `第${questionIdx + 1}問`}（{gridCols}×{gridCols}）
            </span>
            {wrongFlash && (
              <motion.span
                key={wrongFlash.key}
                initial={prefersReducedMotion ? false : { scale: 0.7, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FF3B6B] text-white text-xs font-extrabold"
              >
                <XCircle className="w-3.5 h-3.5" />
                おっと！ +0.5秒
              </motion.span>
            )}
          </div>

          <div
            className={`grid gap-2 sm:gap-2.5 mx-auto ${
              gridCols === 3 ? 'grid-cols-3 max-w-[300px]' : 'grid-cols-4 max-w-[360px]'
            }`}
          >
            {Array.from({ length: cellCount }, (_, idx) => {
              const iconId = idx === currentQ.oddIndex ? currentQ.oddIcon : currentQ.baseIcon;
              const isCorrectHit = correctFlashIndex === idx;
              const isWrongHit = wrongFlash?.index === idx;

              return (
                <motion.button
                  key={`${questionIdx}_${idx}`}
                  type="button"
                  animate={
                    isWrongHit && !prefersReducedMotion
                      ? { x: [-5, 5, -4, 4, 0] }
                      : isCorrectHit && !prefersReducedMotion
                        ? { scale: [1, 1.14, 1] }
                        : { x: 0, scale: 1 }
                  }
                  transition={{ duration: 0.22 }}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    void handleTileTap(idx);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void handleTileTap(idx);
                    }
                  }}
                  disabled={submitting || correctFlashIndex !== null}
                  aria-label={`マス ${idx + 1}`}
                  className={`aspect-square rounded-2xl border-2 flex items-center justify-center transition-colors touch-manipulation select-none ${
                    isCorrectHit
                      ? 'bg-[#00B894] border-[#00896E] text-white shadow-[0_4px_0_#00896E]'
                      : isWrongHit
                        ? 'bg-[#FFE5EC] border-[#FF3B6B] text-[#D92350]'
                        : 'bg-[#FAFDFE] border-[#CFE3F2] text-[#10243E] shadow-[0_3px_0_#CFE3F2] hover:border-[#0095FF] hover:bg-[#EAF7FF] active:translate-y-0.5'
                  }`}
                >
                  <MemoryIconGlyph
                    iconId={iconId}
                    className={gridCols === 3 ? 'w-10 h-10 sm:w-11 sm:h-11' : 'w-8 h-8 sm:w-9 sm:h-9'}
                  />
                </motion.button>
              );
            })}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-[#FFE5EC] border border-[#FF3B6B]/40 px-3 py-2 text-xs font-bold text-[#A6143C] text-center">
          {error}
        </div>
      )}
    </div>
  );
}
