import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, Eye, Play, Trophy, XCircle } from 'lucide-react';
import {
  BattleChoice,
  BattleStatus,
  MiniGameType,
  OddOneOutPuzzle,
  SCHEMA_LIMITS,
  SeatBattle,
} from '../../engine/types';
import { useReadyAutoStart } from '../../hooks/useReadyAutoStart';
import { computeCloseMarginCallout, getGodRecordBadge } from '../../utils/battleReveal';
import {
  playConfirmSound,
  playCorrectPopSound,
  playTapSound,
  playWrongBuzzSound,
} from '../../utils/sound';
import { CountdownTimer } from '../CountdownTimer';
import { MEMORY_ICON_META, MemoryIconGlyph } from '../MemoryIconBadge';
import {
  BattleRevealCurtain,
  BattleRivalStrip,
  GodRecordBadgeChip,
  useBattleRevealDrama,
} from './BattleRevealOverlay';

interface Props {
  battle: SeatBattle;
  myStudentId: string;
  myChoices: BattleChoice[];
  participantNames?: Record<string, string>;
  onSubmitOddOneOut: (
    matchId: string,
    subRound: number,
    memoryScore: number,
    elapsedMs: number,
  ) => Promise<void>;
}

type QuizPhase = 'READY' | 'QUIZ' | 'SUBMITTED';

const STAGE_META = [
  { title: '第1問・カラー導入', hint: '色も形も違う1つをタップ' },
  { title: '第2問・スピード', hint: '広がった盤面から違う1つをタップ' },
  { title: '第3問・シルエット', hint: '同色の中から違う形をタップ' },
  { title: '第4問・5×5探索', hint: '25マスから違う形を見つけよう' },
  { title: '第5問・決勝', hint: '反転・そっくり25マスの最終決戦' },
] as const;

export function StudentOddOneOutBattle({
  battle,
  myStudentId,
  myChoices,
  participantNames,
  onSubmitOddOneOut,
}: Props) {
  const prefersReducedMotion = useReducedMotion();
  const [phase, setPhase] = useState<QuizPhase>('READY');
  const [questionIdx, setQuestionIdx] = useState(0);
  const [mistakeCount, setMistakeCount] = useState(0);
  const [liveElapsedMs, setLiveElapsedMs] = useState(0);
  const [wrongFlash, setWrongFlash] = useState<{ index: number; key: number } | null>(null);
  const [correctFlashIndex, setCorrectFlashIndex] = useState<number | null>(null);
  const [localRawMs, setLocalRawMs] = useState<number | null>(null);
  const [localTotalMs, setLocalTotalMs] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    setLiveElapsedMs(0);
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
    if (phase !== 'QUIZ') return;
    const id = window.setInterval(() => {
      if (startPerfRef.current !== null) {
        const penalty = mistakeCountRef.current * SCHEMA_LIMITS.ODD_ONE_OUT_PENALTY_MS;
        setLiveElapsedMs(Math.round(performance.now() - startPerfRef.current) + penalty);
      }
    }, 50);
    return () => window.clearInterval(id);
  }, [phase]);

  useEffect(() => {
    return () => {
      if (advanceTimerRef.current !== null) window.clearTimeout(advanceTimerRef.current);
      if (wrongTimerRef.current !== null) window.clearTimeout(wrongTimerRef.current);
    };
  }, []);

  const handleStart = useCallback(() => {
    if (!incomingPuzzle || phase !== 'READY' || mySubmittedChoice) return;
    playTapSound();
    lockedPuzzleRef.current = incomingPuzzle;
    startPerfRef.current = performance.now();
    mistakeCountRef.current = 0;
    advancingRef.current = false;
    setMistakeCount(0);
    setLiveElapsedMs(0);
    setQuestionIdx(0);
    setWrongFlash(null);
    setCorrectFlashIndex(null);
    setError(null);
    setPhase('QUIZ');
  }, [incomingPuzzle, phase, mySubmittedChoice]);

  const readyActive =
    battle.status === BattleStatus.IN_PROGRESS &&
    Boolean(activeMatch) &&
    Boolean(incomingPuzzle) &&
    phase === 'READY' &&
    !mySubmittedChoice &&
    !submitting;

  const autoStartSec = useReadyAutoStart({
    active: readyActive,
    resetKey: `${battle.battleId}_${activeMatchId ?? ''}_${activeSubRound}`,
    onAutoStart: handleStart,
  });

  const handleTileTap = async (cellIdx: number) => {
    const puzzle = lockedPuzzleRef.current ?? incomingPuzzle;
    if (!puzzle || !activeMatch || phase !== 'QUIZ' || advancingRef.current || submitting) return;

    const currentQ = puzzle.questions[questionIdx];
    if (!currentQ) return;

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
      }, 170);
      return;
    }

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
    }, 180);
  };

  if (battle.status === BattleStatus.COMPLETED) {
    if (isRevealing) {
      return (
        <BattleRevealCurtain
          seatLabel={battle.targetSeatLabel}
          subtitle="全員のクリアタイムを集計中"
          onSkip={skipReveal}
        />
      );
    }

    const results = activeMatch?.revealedGroupResults ?? [];
    const completedTotalQ =
      activeMatch?.oddOneOutPuzzle?.questions.length ?? SCHEMA_LIMITS.ODD_ONE_OUT_QUESTION_COUNT;
    const marginCallout = computeCloseMarginCallout(MiniGameType.ODD_ONE_OUT, results);
    const myEntry = results.find((r) => r.studentId === myStudentId);
    const myBadge = myEntry
      ? getGodRecordBadge(MiniGameType.ODD_ONE_OUT, myEntry, {
          localMistakeCount: localTotalMs !== null ? mistakeCount : undefined,
          totalQuestions: completedTotalQ,
        })
      : null;

    return (
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.2 }}
        className="surface-card rounded-2xl p-4 sm:p-5 text-center space-y-4 overflow-x-hidden"
      >
        <div
          className={`w-11 h-11 mx-auto rounded-xl flex items-center justify-center ${
            iWon ? 'bg-[#007D63] text-white' : 'bg-[#E9F3FA] text-[#4A627A]'
          }`}
        >
          <Trophy className="w-5 h-5" />
        </div>

        <div className="space-y-1">
          <h3 className="font-display text-lg sm:text-xl font-extrabold text-[#10243E]">
            {iWon
              ? `座席 ${battle.targetSeatLabel} を獲得！`
              : battle.winnerStudentId === null
                ? '今回は勝者なし（空席へ返却）'
                : 'おしい！今回はあと一歩'}
          </h3>
          {(marginCallout || myBadge) && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5 text-xs font-bold">
              {marginCallout && <span className="text-[#9A3D00]">{marginCallout}</span>}
              {myBadge && <GodRecordBadgeChip badge={myBadge} />}
            </div>
          )}
          <p className="text-xs text-[#4A627A]">
            全{completedTotalQ}問を最速タイムでクリアした1名が勝利。
          </p>
        </div>

        {results.length > 0 && (
          <div className="pt-2 text-left space-y-2">
            <div className="text-[11px] font-bold text-[#576E85]">
              クリアタイム順位 · 座席 {battle.targetSeatLabel}
            </div>
            <div className="space-y-1.5">
              {results.map((entry) => {
                const isMe = entry.studentId === myStudentId;
                const isWinnerRow = entry.studentId === battle.winnerStudentId;
                const entryBadge = getGodRecordBadge(MiniGameType.ODD_ONE_OUT, entry, {
                  localMistakeCount: isMe && localTotalMs !== null ? mistakeCount : undefined,
                  totalQuestions: completedTotalQ,
                });
                return (
                  <div
                    key={entry.studentId}
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs sm:text-sm ${
                      isWinnerRow
                        ? 'bg-[#DFF8F0] font-bold text-[#006B56]'
                        : isMe
                          ? 'bg-[#E9F3FA] font-bold text-[#10243E]'
                          : 'bg-[#F5F9FC] text-[#4A627A]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-1 flex-wrap">
                      <span className="w-6 shrink-0 text-xs font-mono font-bold tabular-nums">
                        {entry.submitted ? `${entry.rank}位` : '未'}
                      </span>
                      <span className="truncate text-[#10243E]">
                        {entry.displayName}
                        {isMe ? '（自分）' : ''}
                      </span>
                      {entryBadge && <GodRecordBadgeChip badge={entryBadge} />}
                    </div>
                    <div className="text-xs font-mono font-extrabold shrink-0 whitespace-nowrap tabular-nums">
                      {entry.submitted ? (
                        <>
                          {entry.elapsedMs != null
                            ? `${(entry.elapsedMs / 1000).toFixed(2)}秒`
                            : `${entry.memoryScore ?? 0}/${completedTotalQ}問`}
                          {entry.memoryScore != null && entry.memoryScore < completedTotalQ
                            ? ` (${entry.memoryScore}問)`
                            : ''}
                          {entry.wonByTiebreak ? ' · 抽選' : ''}
                        </>
                      ) : (
                        '未提出'
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </motion.div>
    );
  }

  const puzzle = lockedPuzzleRef.current ?? incomingPuzzle;
  if (!activeMatch || !puzzle || puzzle.questions.length === 0) {
    return (
      <div className="surface-card rounded-2xl p-6 text-center text-sm font-bold text-[#4A627A]">
        問題を準備しています...
      </div>
    );
  }

  const groupIds = activeMatch.groupParticipantIds ?? battle.participantIds;
  const contenderCount = groupIds.length;
  const totalQ = puzzle.questions.length;
  const currentQ = puzzle.questions[Math.min(questionIdx, totalQ - 1)];
  const gridCols = currentQ.gridCols ?? 4;
  const cellCount = gridCols * gridCols;
  const variant =
    currentQ.variant ??
    (questionIdx <= 1
      ? 'COLOR_CONTRAST'
      : questionIdx <= 3
        ? 'SAME_TONE_SHAPE'
        : 'ROTATED_FINALE');
  const stageMeta = STAGE_META[questionIdx] ?? STAGE_META[STAGE_META.length - 1];
  const isSubmitted = Boolean(mySubmittedChoice) || phase === 'SUBMITTED';
  const displayElapsedMs = mySubmittedChoice?.elapsedMs ?? localTotalMs;

  return (
    <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3.5 overflow-x-hidden">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4A627A]">
            <Eye className="w-3.5 h-3.5 text-[#10243E] shrink-0" aria-hidden="true" />
            <span>違い探し · {contenderCount}名一斉</span>
          </div>
          <h3 className="font-display text-lg sm:text-xl font-bold text-[#10243E] mt-0.5 truncate">
            座席 {battle.targetSeatLabel}
          </h3>
        </div>
        {phase === 'QUIZ' ? (
          <div className="text-right shrink-0">
            <div className="font-mono text-base sm:text-lg font-extrabold text-[#10243E] tabular-nums leading-none">
              {(liveElapsedMs / 1000).toFixed(2)}s
            </div>
            <div className="text-[11px] font-bold text-[#007D63] mt-0.5 tabular-nums">
              {questionIdx + 1} / {totalQ} 問
            </div>
          </div>
        ) : (
          activeMatch.deadlineMs &&
          !isSubmitted && <CountdownTimer deadlineMs={activeMatch.deadlineMs} label="制限" />
        )}
      </div>

      {phase !== 'QUIZ' && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-[#4A627A]">
            3×3から5×5へ進化する<strong className="text-[#10243E]">全{totalQ}問</strong>で仲間外れを最速タップ（誤タップ +0.5秒）。
          </p>
          <BattleRivalStrip
            participantIds={groupIds}
            myStudentId={myStudentId}
            participantNames={participantNames}
          />
        </div>
      )}

      {isSubmitted ? (
        <div className="rounded-xl bg-[#DFF8F0] px-4 py-4 text-center space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-sm font-bold text-[#006B56]">
            <CheckCircle2 className="w-4 h-4" />
            全{totalQ}問クリア！記録を送信しました
          </div>
          {displayElapsedMs != null && (
            <div className="font-display text-3xl font-extrabold font-mono text-[#10243E] tabular-nums">
              {(displayElapsedMs / 1000).toFixed(2)}秒
            </div>
          )}
          {localRawMs !== null && (
            <div className="text-xs font-mono text-[#4A627A] tabular-nums">
              {mistakeCount === 0
                ? 'ミスなしクリア'
                : `実測 ${(localRawMs / 1000).toFixed(2)}秒 ＋ 誤タップ${mistakeCount}回 (+${((mistakeCount * SCHEMA_LIMITS.ODD_ONE_OUT_PENALTY_MS) / 1000).toFixed(1)}秒)`}
            </div>
          )}
          <p className="text-xs text-[#4A627A]">他の挑戦者がクリアすると結果が表示されます。</p>
        </div>
      ) : phase === 'READY' ? (
        <div className="space-y-2">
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
            className="w-full min-h-[56px] sm:min-h-[62px] px-5 py-3.5 rounded-xl bg-[#007D63] hover:bg-[#00A282] text-white font-display text-base sm:text-lg font-extrabold flex items-center justify-center gap-2 transition-colors active:scale-[0.99] touch-manipulation select-none"
          >
            <Play className="w-5 h-5 fill-current" />
            スタート（全{totalQ}問）
          </button>
          <p
            className={`text-center text-xs font-mono font-bold tabular-nums ${
              autoStartSec <= 3 ? 'text-[#C24B00]' : 'text-[#576E85]'
            }`}
          >
            あと {autoStartSec}秒 で自動スタート
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <div className="text-xs font-bold text-[#005EA8]">
                {stageMeta.title}（{gridCols}×{gridCols}）
              </div>
              <div className="text-[11px] text-[#4A627A]">{stageMeta.hint}</div>
            </div>
            <div className="flex items-center gap-2">
              {activeMatch.deadlineMs && (
                <CountdownTimer deadlineMs={activeMatch.deadlineMs} label="残り" />
              )}
              {mistakeCount > 0 && !wrongFlash && (
                <span className="text-[11px] font-mono font-bold text-[#D92350] tabular-nums">
                  +{((mistakeCount * SCHEMA_LIMITS.ODD_ONE_OUT_PENALTY_MS) / 1000).toFixed(1)}s
                </span>
              )}
              {wrongFlash && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#D1204E] text-white text-xs font-bold">
                  <XCircle className="w-3.5 h-3.5" />
                  +0.5秒
                </span>
              )}
            </div>
          </div>

          <div
            className={`w-full grid mx-auto ${
              gridCols === 3
                ? 'grid-cols-3 gap-2 max-w-[276px] sm:max-w-[300px]'
                : gridCols === 5
                  ? 'grid-cols-5 gap-1.5 max-w-[344px] sm:max-w-[392px]'
                  : 'grid-cols-4 gap-2 max-w-[320px] sm:max-w-[360px]'
            }`}
          >
            {Array.from({ length: cellCount }, (_, idx) => {
              const isOdd = idx === currentQ.oddIndex;
              const iconId = isOdd ? currentQ.oddIcon : currentQ.baseIcon;
              const isCorrectHit = correctFlashIndex === idx;
              const isWrongHit = wrongFlash?.index === idx;
              const iconMeta = MEMORY_ICON_META[iconId];
              const rotateOdd =
                isOdd && variant === 'ROTATED_FINALE' && currentQ.oddRotationDeg === 180;

              let tileToneClass = 'bg-[#E9F3FA] text-[#10243E] hover:bg-[#D6ECFB]';
              if (variant === 'COLOR_CONTRAST') {
                tileToneClass = `${iconMeta.bg} ${iconMeta.text} hover:brightness-95`;
              } else if (variant === 'SAME_TONE_SHAPE') {
                tileToneClass = 'bg-[#E9F3FA] text-[#005EA8] hover:bg-[#D6ECFB]';
              } else {
                tileToneClass = 'bg-[#EDF3F8] text-[#10243E] hover:bg-[#DCEAF5]';
              }

              return (
                <motion.button
                  key={`${questionIdx}_${idx}`}
                  type="button"
                  animate={
                    isWrongHit && !prefersReducedMotion
                      ? { x: [-4, 4, -3, 3, 0] }
                      : { x: 0 }
                  }
                  transition={{ duration: 0.2 }}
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
                  className={`aspect-square min-h-[48px] rounded-xl flex items-center justify-center transition-colors touch-manipulation select-none active:scale-95 ${
                    isCorrectHit
                      ? 'bg-[#007D63] text-white'
                      : isWrongHit
                        ? 'bg-[#FFE0E9] text-[#D92350]'
                        : tileToneClass
                  }`}
                >
                  <MemoryIconGlyph
                    iconId={iconId}
                    className={`${
                      gridCols === 3
                        ? 'w-9 h-9 sm:w-11 sm:h-11'
                        : gridCols === 5
                          ? 'w-5 h-5 sm:w-7 sm:h-7'
                          : 'w-7 h-7 sm:w-9 sm:h-9'
                    } ${rotateOdd ? 'rotate-180' : ''}`}
                  />
                </motion.button>
              );
            })}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-[#FFE0E9] px-3 py-2 text-xs font-bold text-[#A6143C] text-center">
          {error}
        </div>
      )}
    </div>
  );
}
