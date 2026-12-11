import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Play, Trophy, Zap } from 'lucide-react';
import {
  BattleChoice,
  BattleStatus,
  MatchResolution,
  MatchStatus,
  MiniGameType,
  SCHEMA_LIMITS,
  SeatBattle,
} from '../../engine/types';
import { useReadyAutoStart } from '../../hooks/useReadyAutoStart';
import {
  computeCloseMarginCallout,
  computeQuickDrawProfile,
  getGodRecordBadge,
} from '../../utils/battleReveal';
import {
  playBurstSound,
  playConfirmSound,
  playFeintSound,
  playGoSignalSound,
  playTapSound,
} from '../../utils/sound';
import { CountdownTimer } from '../CountdownTimer';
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
  onSubmitReaction: (matchId: string, subRound: number, elapsedMs: number) => Promise<void>;
}

const ACCIDENTAL_TAP_GUARD_MS = 300;
const FEINT_FLASH_MS = 650;

function formatSec3(ms: number): string {
  return `${(ms / 1000).toFixed(3)}秒`;
}

export function StudentQuickDrawBattle({
  battle,
  myStudentId,
  myChoices,
  participantNames,
  onSubmitReaction,
}: Props) {
  const prefersReducedMotion = useReducedMotion();
  const activeMatch =
    battle.matches.find((m) => m.matchId === battle.currentMatchId) ??
    battle.matches[battle.matches.length - 1] ??
    null;

  const [stage, setStage] = useState<'ready' | 'waiting' | 'feint' | 'go' | 'done' | 'false_start'>(
    'ready',
  );
  const [reactionMs, setReactionMs] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const timersRef = useRef<number[]>([]);
  const goAtRef = useRef<number | null>(null);
  const readyPressedAtRef = useRef<number>(0);
  const lockRef = useRef(false);

  const localJitterRef = useRef(Math.floor(Math.random() * 361) - 180);

  const drawProfile = useMemo(() => {
    const seed = `${battle.battleId}_${activeMatch?.matchId ?? 'm1'}_${activeMatch?.subRound ?? 1}`;
    return computeQuickDrawProfile(seed, localJitterRef.current);
  }, [battle.battleId, activeMatch?.matchId, activeMatch?.subRound]);

  const mySubmittedChoice = activeMatch
    ? myChoices.find(
        (c) =>
          c.battleId === battle.battleId &&
          c.matchId === activeMatch.matchId &&
          c.subRound === activeMatch.subRound &&
          c.studentId === myStudentId &&
          typeof c.elapsedMs === 'number',
      )
    : undefined;

  const completedKey =
    battle.status === BattleStatus.COMPLETED && activeMatch
      ? `${battle.battleId}_${activeMatch.matchId}_done`
      : null;
  const iWon = battle.winnerStudentId === myStudentId;
  const { isRevealing, skipReveal } = useBattleRevealDrama(completedKey, iWon);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(() => {
    clearTimers();
    goAtRef.current = null;
    lockRef.current = false;
    setStage('ready');
    setReactionMs(null);
    setError(null);
  }, [activeMatch?.matchId, activeMatch?.subRound, clearTimers]);

  useEffect(() => clearTimers, [clearTimers]);

  const scheduleSignals = useCallback(() => {
    clearTimers();
    goAtRef.current = null;
    readyPressedAtRef.current = performance.now();
    setStage('waiting');

    if (drawProfile.hasFeint) {
      const feintStartTimer = window.setTimeout(() => {
        if (lockRef.current) return;
        setStage('feint');
        playFeintSound();
      }, drawProfile.feintDelayMs);

      const feintEndTimer = window.setTimeout(() => {
        if (lockRef.current) return;
        setStage('waiting');
      }, Math.min(drawProfile.goDelayMs - 250, drawProfile.feintDelayMs + FEINT_FLASH_MS));

      timersRef.current.push(feintStartTimer, feintEndTimer);
    }

    const goTimer = window.setTimeout(() => {
      if (lockRef.current) return;
      goAtRef.current = performance.now();
      setStage('go');
      playGoSignalSound();
    }, drawProfile.goDelayMs);
    timersRef.current.push(goTimer);
  }, [clearTimers, drawProfile]);

  const handleStart = useCallback(() => {
    if (stage !== 'ready' || submitting || mySubmittedChoice) return;
    playTapSound();
    setError(null);
    lockRef.current = false;
    scheduleSignals();
  }, [stage, submitting, mySubmittedChoice, scheduleSignals]);

  const readyActive =
    battle.status === BattleStatus.IN_PROGRESS &&
    Boolean(activeMatch) &&
    activeMatch?.status === MatchStatus.IN_PROGRESS &&
    stage === 'ready' &&
    !mySubmittedChoice &&
    !submitting;

  const autoStartSec = useReadyAutoStart({
    active: readyActive,
    resetKey: `${battle.battleId}_${activeMatch?.matchId ?? ''}_${activeMatch?.subRound ?? 1}`,
    onAutoStart: handleStart,
  });

  const handleArenaPress = async () => {
    if (!activeMatch || lockRef.current || submitting || mySubmittedChoice) return;

    if (
      (stage === 'waiting' || stage === 'feint') &&
      performance.now() - readyPressedAtRef.current < ACCIDENTAL_TAP_GUARD_MS
    ) {
      return;
    }

    if (stage === 'waiting' || stage === 'feint') {
      lockRef.current = true;
      clearTimers();
      playBurstSound();
      setStage('false_start');
      setReactionMs(SCHEMA_LIMITS.QUICK_DRAW_FALSE_START_MS);
      setSubmitting(true);
      setError(null);
      try {
        await onSubmitReaction(
          activeMatch.matchId,
          activeMatch.subRound,
          SCHEMA_LIMITS.QUICK_DRAW_FALSE_START_MS,
        );
      } catch (err) {
        lockRef.current = false;
        setStage('ready');
        setReactionMs(null);
        setError(err instanceof Error ? err.message : '送信に失敗しました。もう一度お試しください。');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (stage === 'go' && goAtRef.current !== null) {
      lockRef.current = true;
      const rawMs = Math.max(1, Math.round(performance.now() - goAtRef.current));
      const clampedMs = Math.max(
        SCHEMA_LIMITS.TIMER_MIN_MS,
        Math.min(SCHEMA_LIMITS.QUICK_DRAW_FALSE_START_MS - 1, rawMs),
      );
      setReactionMs(clampedMs);
      setStage('done');
      playConfirmSound();
      setSubmitting(true);
      setError(null);
      try {
        await onSubmitReaction(activeMatch.matchId, activeMatch.subRound, clampedMs);
      } catch (err) {
        lockRef.current = false;
        setStage('ready');
        setReactionMs(null);
        setError(err instanceof Error ? err.message : '送信に失敗しました。もう一度お試しください。');
      } finally {
        setSubmitting(false);
      }
    }
  };

  if (battle.status === BattleStatus.COMPLETED) {
    if (isRevealing) {
      return (
        <BattleRevealCurtain
          seatLabel={battle.targetSeatLabel}
          subtitle="全員の反応タイムを比較中"
          onSkip={skipReveal}
        />
      );
    }

    const results = activeMatch?.revealedGroupResults ?? [];
    const marginCallout = computeCloseMarginCallout(MiniGameType.QUICK_DRAW, results);
    const myEntry = results.find((r) => r.studentId === myStudentId);
    const myBadge = myEntry ? getGodRecordBadge(MiniGameType.QUICK_DRAW, myEntry) : null;

    const validTimes = results
      .filter(
        (r) =>
          r.submitted &&
          !r.isBurst &&
          r.elapsedMs != null &&
          r.elapsedMs < SCHEMA_LIMITS.QUICK_DRAW_FALSE_START_MS,
      )
      .map((r) => r.elapsedMs!);
    const maxValidMs = Math.max(500, ...validTimes);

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
            {activeMatch?.resolution === MatchResolution.DRAW_RANDOM_TIEBREAK
              ? '同タイム（または全員フライング）のため抽選で決着しました。'
              : '緑の合図のあとに最速タップした1名が勝利。'}
          </p>
        </div>

        {results.length > 0 && (
          <div className="pt-2 text-left space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-[#576E85]">
              <span>反応タイム · 座席 {battle.targetSeatLabel}</span>
              <span className="font-mono">短いほど速い</span>
            </div>
            <div className="space-y-1.5">
              {results.map((entry) => {
                const isMe = entry.studentId === myStudentId;
                const isWinnerRow = entry.studentId === battle.winnerStudentId;
                const isFalseStart =
                  Boolean(entry.isBurst) ||
                  (entry.elapsedMs != null &&
                    entry.elapsedMs >= SCHEMA_LIMITS.QUICK_DRAW_FALSE_START_MS);
                const entryBadge = getGodRecordBadge(MiniGameType.QUICK_DRAW, entry);
                const barPct =
                  entry.submitted && !isFalseStart && entry.elapsedMs != null
                    ? Math.max(12, Math.min(100, (entry.elapsedMs / maxValidMs) * 100))
                    : 0;

                return (
                  <div
                    key={entry.studentId}
                    className={`py-2.5 px-3 rounded-xl space-y-1.5 ${
                      isWinnerRow
                        ? 'bg-[#DFF8F0]'
                        : isMe
                          ? 'bg-[#E9F3FA]'
                          : 'bg-[#F5F9FC]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 min-w-0 flex-1 flex-wrap">
                        <span className="w-6 shrink-0 font-mono font-bold text-[#4A627A] tabular-nums">
                          {entry.submitted ? `${entry.rank}位` : '未'}
                        </span>
                        <span className="font-bold text-[#10243E] truncate">
                          {entry.displayName}
                          {isMe ? '（自分）' : ''}
                        </span>
                        {entryBadge && <GodRecordBadgeChip badge={entryBadge} />}
                      </div>
                      <div className="font-mono font-extrabold shrink-0 whitespace-nowrap tabular-nums">
                        {entry.submitted && entry.elapsedMs != null ? (
                          isFalseStart ? (
                            <span className="text-[#D92350]">
                              フライング{entry.wonByTiebreak ? ' · 抽選' : ''}
                            </span>
                          ) : (
                            <span className={isWinnerRow ? 'text-[#006B56]' : 'text-[#10243E]'}>
                              {formatSec3(entry.elapsedMs)}
                              {entry.wonByTiebreak ? ' · 抽選' : ''}
                            </span>
                          )
                        ) : (
                          <span className="text-[#576E85]">未提出</span>
                        )}
                      </div>
                    </div>
                    {entry.submitted && !isFalseStart && entry.elapsedMs != null && (
                      <div className="h-1.5 rounded-full bg-white/80 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            isWinnerRow ? 'bg-[#007D63]' : isMe ? 'bg-[#0070C9]' : 'bg-[#576E85]'
                          }`}
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </motion.div>
    );
  }

  if (!activeMatch || activeMatch.status !== MatchStatus.IN_PROGRESS) {
    return (
      <div className="surface-card rounded-2xl p-6 text-center">
        <div className="text-sm font-bold text-[#4A627A]">バトル開始を準備しています...</div>
      </div>
    );
  }

  const groupIds = activeMatch.groupParticipantIds ?? battle.participantIds;
  const contenderCount = groupIds.length;
  const effectiveElapsed = mySubmittedChoice?.elapsedMs ?? reactionMs;
  const isMyFalseStart =
    stage === 'false_start' ||
    (effectiveElapsed != null && effectiveElapsed >= SCHEMA_LIMITS.QUICK_DRAW_FALSE_START_MS);
  const myLocalDone = Boolean(mySubmittedChoice) || stage === 'done' || stage === 'false_start';

  return (
    <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3.5 overflow-x-hidden">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4A627A]">
            <Zap className="w-3.5 h-3.5 text-[#10243E] shrink-0" aria-hidden="true" />
            <span>早押し勝負 · {contenderCount}名一斉</span>
          </div>
          <h3 className="font-display text-lg sm:text-xl font-bold text-[#10243E] mt-0.5 truncate">
            座席 {battle.targetSeatLabel}
          </h3>
        </div>
        {activeMatch.deadlineMs && !myLocalDone && (
          <CountdownTimer deadlineMs={activeMatch.deadlineMs} label="制限" />
        )}
      </div>

      {/* Quiet 1-line rule + rival */}
      <div className="space-y-1">
        <p className="text-xs font-medium text-[#4A627A]">
          <strong className="text-[#10243E]">緑の合図</strong>で最速タップ（黄色フェイント・早押しはフライング）。
        </p>
        <BattleRivalStrip
          participantIds={groupIds}
          myStudentId={myStudentId}
          participantNames={participantNames}
        />
      </div>

      {myLocalDone ? (
        <div
          className={`rounded-xl px-4 py-5 text-center space-y-1.5 ${
            isMyFalseStart ? 'bg-[#FFE0E9]' : 'bg-[#DFF8F0]'
          }`}
        >
          <div
            className={`inline-flex items-center gap-1.5 text-sm font-bold ${
              isMyFalseStart ? 'text-[#D92350]' : 'text-[#006B56]'
            }`}
          >
            {isMyFalseStart ? (
              <AlertTriangle className="w-4 h-4" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            {isMyFalseStart ? 'フライング失敗' : '反応タイムを送信しました'}
          </div>
          {!isMyFalseStart && effectiveElapsed != null && (
            <div className="font-display text-3xl sm:text-4xl font-extrabold font-mono text-[#006B56] tabular-nums">
              {formatSec3(effectiveElapsed)}
            </div>
          )}
          <p className="text-xs text-[#4A627A]">全員が押し終わると結果が表示されます。</p>
        </div>
      ) : stage === 'ready' ? (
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
            disabled={submitting}
            className="w-full min-h-[56px] sm:min-h-[64px] px-5 py-3.5 rounded-xl bg-[#D1204E] hover:bg-[#E02857] text-white font-display text-base sm:text-lg font-extrabold flex items-center justify-center gap-2 transition-colors active:scale-[0.99] touch-manipulation select-none"
          >
            <Play className="w-5 h-5 fill-current" />
            かまえる（スタート）
          </button>
          <p
            className={`text-center text-xs font-mono font-bold tabular-nums ${
              autoStartSec <= 3 ? 'text-[#C24B00]' : 'text-[#576E85]'
            }`}
          >
            あと {autoStartSec}秒 で自動スタート
          </p>
        </div>
      ) : stage === 'feint' ? (
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            void handleArenaPress();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              void handleArenaPress();
            }
          }}
          className="w-full min-h-[168px] sm:min-h-[196px] rounded-2xl bg-[#FFE985] text-[#8C3700] flex flex-col items-center justify-center gap-2 p-5 touch-manipulation select-none cursor-pointer"
        >
          <AlertTriangle className="w-8 h-8 text-[#B54300]" />
          <div className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
            {drawProfile.feintLabel}
          </div>
          <div className="text-xs font-bold text-[#B54300]">フェイント！緑になるまで我慢</div>
        </button>
      ) : stage === 'waiting' ? (
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            void handleArenaPress();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              void handleArenaPress();
            }
          }}
          className="w-full min-h-[168px] sm:min-h-[196px] rounded-2xl bg-[#10243E] text-white flex flex-col items-center justify-center gap-2 p-5 touch-manipulation select-none cursor-pointer"
        >
          <div className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
            かまえて…
          </div>
          <div className="text-xs font-bold text-[#FF9AB2]">まだ押すな（緑を待て）</div>
        </button>
      ) : (
        <motion.button
          type="button"
          initial={prefersReducedMotion ? false : { scale: 0.96 }}
          animate={{ scale: 1 }}
          transition={{ duration: 0.12 }}
          onPointerDown={(e) => {
            e.preventDefault();
            void handleArenaPress();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              void handleArenaPress();
            }
          }}
          className="w-full min-h-[172px] sm:min-h-[200px] rounded-2xl bg-[#007D63] text-white flex flex-col items-center justify-center gap-2 p-5 touch-manipulation select-none cursor-pointer"
        >
          <Zap className="w-10 h-10 fill-current" />
          <div className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight">
            いま！タップ！
          </div>
        </motion.button>
      )}

      {error && (
        <div className="rounded-xl bg-[#FFE0E9] px-3 py-2 text-xs font-bold text-[#A6143C] text-center">
          {error}
        </div>
      )}
    </div>
  );
}
