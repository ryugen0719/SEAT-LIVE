import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Flame, Play, Square, Trophy } from 'lucide-react';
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
  computeChickenSpeedProfile,
  computeCloseMarginCallout,
  evaluateChickenTenths,
  getGodRecordBadge,
} from '../../utils/battleReveal';
import {
  playBurstSound,
  playConfirmSound,
  playCountdownBeep,
  playHeartbeatTick,
  playTapSound,
  playWinSound,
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
  onSubmitChicken: (matchId: string, subRound: number, chickenTenths: number) => Promise<void>;
}

const TARGET_TENTHS = SCHEMA_LIMITS.CHICKEN_TARGET_TENTHS; // 1000 (100.0%)
const MAX_TENTHS = SCHEMA_LIMITS.CHICKEN_MAX_TENTHS; // 1300 (130.0%)

function formatTenths(tenths: number): string {
  return `${(tenths / 10).toFixed(1)}%`;
}

export function StudentChickenStopBattle({
  battle,
  myStudentId,
  myChoices,
  participantNames,
  onSubmitChicken,
}: Props) {
  const prefersReducedMotion = useReducedMotion();
  const activeMatch =
    battle.matches.find((m) => m.matchId === battle.currentMatchId) ??
    battle.matches[battle.matches.length - 1] ??
    null;

  const [stage, setStage] = useState<'ready' | 'countdown' | 'running' | 'stopped'>('ready');
  const [countdownNum, setCountdownNum] = useState<number>(3);
  const [currentTenths, setCurrentTenths] = useState(0);
  const [stoppedTenths, setStoppedTenths] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startedAtRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const countdownTimersRef = useRef<number[]>([]);
  const lastBeatStepRef = useRef<number>(-1);
  const stopLockRef = useRef(false);

  const speedProfile = useMemo(() => {
    const seed = `${battle.battleId}_${activeMatch?.matchId ?? 'm1'}_${activeMatch?.subRound ?? 1}`;
    return computeChickenSpeedProfile(seed);
  }, [battle.battleId, activeMatch?.matchId, activeMatch?.subRound]);

  const mySubmittedChoice = activeMatch
    ? myChoices.find(
        (c) =>
          c.battleId === battle.battleId &&
          c.matchId === activeMatch.matchId &&
          c.subRound === activeMatch.subRound &&
          c.studentId === myStudentId &&
          typeof c.chickenTenths === 'number',
      )
    : undefined;

  const completedKey =
    battle.status === BattleStatus.COMPLETED && activeMatch
      ? `${battle.battleId}_${activeMatch.matchId}_done`
      : null;
  const iWon = battle.winnerStudentId === myStudentId;
  const { isRevealing, skipReveal } = useBattleRevealDrama(completedKey, iWon);

  const clearTimers = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    countdownTimersRef.current.forEach((id) => window.clearTimeout(id));
    countdownTimersRef.current = [];
  }, []);

  useEffect(() => {
    clearTimers();
    setStage('ready');
    setCountdownNum(3);
    setCurrentTenths(0);
    setStoppedTenths(null);
    setError(null);
    startedAtRef.current = null;
    lastBeatStepRef.current = -1;
    stopLockRef.current = false;
  }, [activeMatch?.matchId, activeMatch?.subRound, clearTimers]);

  useEffect(() => clearTimers, [clearTimers]);

  const commitStop = useCallback(
    async (finalTenths: number) => {
      if (!activeMatch || stopLockRef.current) return;
      stopLockRef.current = true;
      clearTimers();

      const clamped = Math.max(0, Math.min(MAX_TENTHS, Math.round(finalTenths)));
      setCurrentTenths(clamped);
      setStoppedTenths(clamped);
      setStage('stopped');

      if (clamped > TARGET_TENTHS) {
        playBurstSound();
      } else if (clamped >= 950) {
        playWinSound();
      } else {
        playConfirmSound();
      }

      setSubmitting(true);
      setError(null);
      try {
        await onSubmitChicken(activeMatch.matchId, activeMatch.subRound, clamped);
      } catch (err) {
        stopLockRef.current = false;
        setStage('ready');
        setStoppedTenths(null);
        setError(err instanceof Error ? err.message : '送信に失敗しました。もう一度お試しください。');
      } finally {
        setSubmitting(false);
      }
    },
    [activeMatch, clearTimers, onSubmitChicken],
  );

  const launchGauge = useCallback(() => {
    stopLockRef.current = false;
    lastBeatStepRef.current = -1;
    startedAtRef.current = performance.now();
    setStage('running');
    playCountdownBeep(true);

    const tick = () => {
      if (startedAtRef.current === null || stopLockRef.current) return;
      const elapsed = performance.now() - startedAtRef.current;
      const tenths = evaluateChickenTenths(elapsed, speedProfile);
      setCurrentTenths(tenths);

      if (tenths >= 700 && tenths <= TARGET_TENTHS) {
        const beatStep = Math.floor((tenths - 700) / 50);
        if (beatStep > lastBeatStepRef.current) {
          lastBeatStepRef.current = beatStep;
          playHeartbeatTick(Math.min(1, (tenths - 700) / 300));
        }
      }

      if (tenths >= 1050) {
        void commitStop(tenths);
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [speedProfile, commitStop]);

  const handleStart = useCallback(() => {
    if (stage !== 'ready' || submitting || mySubmittedChoice) return;
    clearTimers();
    playTapSound();
    setError(null);

    if (prefersReducedMotion) {
      launchGauge();
      return;
    }

    setStage('countdown');
    setCountdownNum(3);
    playCountdownBeep(false);

    const t1 = window.setTimeout(() => {
      setCountdownNum(2);
      playCountdownBeep(false);
    }, 330);
    const t2 = window.setTimeout(() => {
      setCountdownNum(1);
      playCountdownBeep(false);
    }, 660);
    const t3 = window.setTimeout(() => {
      launchGauge();
    }, 990);

    countdownTimersRef.current = [t1, t2, t3];
  }, [stage, submitting, mySubmittedChoice, clearTimers, prefersReducedMotion, launchGauge]);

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

  const handleStopNow = () => {
    if (stage !== 'running' || startedAtRef.current === null || stopLockRef.current) return;
    const elapsed = performance.now() - startedAtRef.current;
    const tenths = evaluateChickenTenths(elapsed, speedProfile);
    void commitStop(tenths);
  };

  if (battle.status === BattleStatus.COMPLETED) {
    if (isRevealing) {
      return (
        <BattleRevealCurtain
          seatLabel={battle.targetSeatLabel}
          subtitle="全員のストップ位置を集計中"
          onSkip={skipReveal}
        />
      );
    }

    const results = activeMatch?.revealedGroupResults ?? [];
    const marginCallout = computeCloseMarginCallout(MiniGameType.CHICKEN_STOP, results);
    const myEntry = results.find((r) => r.studentId === myStudentId);
    const myBadge = myEntry ? getGodRecordBadge(MiniGameType.CHICKEN_STOP, myEntry) : null;
    const cliffPosPct = (1000 / 1150) * 100;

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
              ? '同記録のため抽選で勝者が決まりました。'
              : '100.0%を超えず最もギリギリで止めた1名が勝利。'}
          </p>
        </div>

        {results.length > 0 && (
          <div className="pt-2 text-left space-y-2">
            <div className="flex items-center justify-between text-[11px] font-bold text-[#576E85]">
              <span>ストップ位置 · 座席 {battle.targetSeatLabel}</span>
              <span className="font-mono text-[#D92350]">崖 100.0%</span>
            </div>
            <div className="space-y-1.5">
              {results.map((entry) => {
                const isMe = entry.studentId === myStudentId;
                const isWinnerRow = entry.studentId === battle.winnerStudentId;
                const entryBadge = getGodRecordBadge(MiniGameType.CHICKEN_STOP, entry);
                const pctOfTrack =
                  entry.submitted && entry.chickenTenths != null
                    ? Math.min(100, (entry.chickenTenths / 1150) * 100)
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
                    <div className="flex items-center justify-between gap-2 text-xs min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <span className="font-mono font-bold text-[#4A627A] shrink-0 w-6 tabular-nums">
                          {entry.submitted ? `${entry.rank}位` : '未'}
                        </span>
                        <span className="font-bold text-[#10243E] truncate">
                          {entry.displayName}
                          {isMe ? '（自分）' : ''}
                        </span>
                        {entryBadge && <GodRecordBadgeChip badge={entryBadge} />}
                      </div>
                      <span
                        className={`font-mono font-extrabold shrink-0 whitespace-nowrap tabular-nums ${
                          entry.isBurst
                            ? 'text-[#D92350]'
                            : isWinnerRow
                              ? 'text-[#006B56]'
                              : 'text-[#10243E]'
                        }`}
                      >
                        {entry.submitted && entry.chickenTenths != null
                          ? entry.isBurst
                            ? `ドボン ${formatTenths(entry.chickenTenths)}`
                            : `${formatTenths(entry.chickenTenths)}${entry.wonByTiebreak ? ' · 抽選' : ''}`
                          : '未提出'}
                      </span>
                    </div>

                    {entry.submitted && entry.chickenTenths != null && (
                      <div className="relative h-2 rounded-full bg-white/80 overflow-hidden">
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-[#D1204E] z-10"
                          style={{ left: `${cliffPosPct}%` }}
                          aria-hidden="true"
                        />
                        <div
                          className={`h-full rounded-full ${
                            entry.isBurst
                              ? 'bg-[#D1204E]'
                              : isWinnerRow
                                ? 'bg-[#007D63]'
                                : 'bg-[#0070C9]'
                          }`}
                          style={{ width: `${pctOfTrack}%` }}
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
  const displayTenths = mySubmittedChoice?.chickenTenths ?? stoppedTenths ?? currentTenths;
  const isBurst = displayTenths > TARGET_TENTHS;
  const isDangerZone = stage === 'running' && displayTenths >= 800 && !isBurst;
  const isExtremeZone = stage === 'running' && displayTenths >= 920 && !isBurst;
  const barScaleMaxTenths = 1100;
  const barWidthPct = Math.min(100, (displayTenths / barScaleMaxTenths) * 100);
  const cliffBoundaryPct = (TARGET_TENTHS / barScaleMaxTenths) * 100;
  const myLocalDone = Boolean(mySubmittedChoice) || stage === 'stopped';

  return (
    <motion.div
      animate={
        isDangerZone && !prefersReducedMotion
          ? { x: isExtremeZone ? [-2, 2, -1, 1, 0] : [-1, 1, 0] }
          : { x: 0 }
      }
      transition={
        isDangerZone && !prefersReducedMotion
          ? { duration: isExtremeZone ? 0.16 : 0.24, repeat: Infinity }
          : { duration: 0.1 }
      }
      className="surface-card rounded-2xl p-4 sm:p-5 space-y-3.5 overflow-x-hidden"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4A627A]">
            <Flame className="w-3.5 h-3.5 text-[#10243E] shrink-0" aria-hidden="true" />
            <span>
              チキン止め · {contenderCount}名一斉 · {speedProfile.speedLabel}
            </span>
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
          <strong className="text-[#10243E]">100.0%直前</strong>でストップ（超えるとドボン）。終盤は加速します。
        </p>
        <BattleRivalStrip
          participantIds={groupIds}
          myStudentId={myStudentId}
          participantNames={participantNames}
        />
      </div>

      {/* Clean Gauge Display — ONLY 100.0% cliff line */}
      <div
        className={`rounded-xl p-4 sm:p-5 text-center space-y-3 transition-colors ${
          isBurst
            ? 'bg-[#FFE0E9]'
            : isExtremeZone
              ? 'bg-[#FFE0E9]'
              : isDangerZone
                ? 'bg-[#FFF4BF]'
                : stage === 'stopped' && !isBurst
                  ? 'bg-[#DFF8F0]'
                  : 'bg-[#10243E]'
        }`}
      >
        <div
          className={`text-xs font-bold ${
            isBurst
              ? 'text-[#D92350]'
              : isDangerZone
                ? 'text-[#C24B00]'
                : stage === 'stopped'
                  ? 'text-[#006B56]'
                  : stage === 'countdown'
                    ? 'text-[#FFD000]'
                    : 'text-[#89B4D8]'
          }`}
        >
          {stage === 'countdown'
            ? '発進カウントダウン'
            : isBurst
              ? 'ドボン！100.0%オーバー'
              : isExtremeZone
                ? '崖の目の前！'
                : isDangerZone
                  ? '加速中！'
                  : stage === 'running'
                    ? '上昇中…'
                    : stage === 'stopped'
                      ? displayTenths >= 950
                        ? '神ストップ！記録を送信しました'
                        : 'セーフ！記録を送信しました'
                      : 'スタートで3・2・1発進'}
        </div>

        <div
          className={`font-display text-4xl sm:text-5xl font-extrabold font-mono tracking-tight tabular-nums ${
            stage === 'countdown'
              ? 'text-[#FFD000]'
              : isBurst
                ? 'text-[#D92350]'
                : isDangerZone
                  ? 'text-[#C24B00]'
                  : stage === 'stopped'
                    ? 'text-[#006B56]'
                    : 'text-white'
          }`}
        >
          {stage === 'countdown' ? `${countdownNum}` : formatTenths(displayTenths)}
        </div>

        <div className="space-y-1.5">
          <div className="relative h-5 rounded-full bg-black/20 overflow-hidden p-0.5">
            <div
              className="absolute top-0 bottom-0 right-0 bg-[#D1204E]/30"
              style={{ left: `${cliffBoundaryPct}%` }}
              aria-hidden="true"
            />
            <div
              className={`relative z-10 h-full rounded-full transition-none ${
                isBurst
                  ? 'bg-[#D1204E]'
                  : displayTenths >= 920
                    ? 'bg-[#D1204E]'
                    : displayTenths >= 800
                      ? 'bg-[#C94A00]'
                      : 'bg-[#007D63]'
              }`}
              style={{ width: `${barWidthPct}%` }}
            />
            {/* Single 100.0% cliff boundary line */}
            <div
              className="absolute top-0 bottom-0 w-1 bg-white z-20"
              style={{ left: `${cliffBoundaryPct}%` }}
              aria-hidden="true"
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono font-bold px-0.5">
            <span
              className={
                isBurst || isDangerZone || stage === 'stopped' ? 'text-[#4A627A]' : 'text-[#89B4D8]'
              }
            >
              0%
            </span>
            <span
              className={
                isBurst || isDangerZone || stage === 'stopped' ? 'text-[#D92350]' : 'text-[#FF8AA5]'
              }
            >
              100.0% 崖ライン（超えるとドボン）
            </span>
          </div>
        </div>
      </div>

      {/* Action Button */}
      {myLocalDone ? (
        <div
          className={`rounded-xl px-4 py-3.5 text-center space-y-1 ${
            isBurst ? 'bg-[#FFE0E9]' : 'bg-[#DFF8F0]'
          }`}
        >
          <div
            className={`inline-flex items-center gap-1.5 text-sm font-bold ${
              isBurst ? 'text-[#D92350]' : 'text-[#006B56]'
            }`}
          >
            {isBurst ? <AlertTriangle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
            {isBurst
              ? `ドボン（${formatTenths(displayTenths)}）`
              : `${formatTenths(displayTenths)} でストップ完了`}
          </div>
          <p className="text-xs text-[#4A627A]">全員が止め終わると結果が表示されます。</p>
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
            className="w-full min-h-[54px] sm:min-h-[60px] px-5 py-3 rounded-xl bg-[#0070C9] hover:bg-[#005EA8] text-white font-display text-base sm:text-lg font-extrabold flex items-center justify-center gap-2 transition-colors active:scale-[0.99] touch-manipulation select-none"
          >
            <Play className="w-5 h-5 fill-current" />
            スタート
          </button>
          <p
            className={`text-center text-xs font-mono font-bold tabular-nums ${
              autoStartSec <= 3 ? 'text-[#C24B00]' : 'text-[#576E85]'
            }`}
          >
            あと {autoStartSec}秒 で自動スタート
          </p>
        </div>
      ) : stage === 'countdown' ? (
        <div className="w-full min-h-[60px] sm:min-h-[68px] rounded-xl bg-[#FFF4BF] flex items-center justify-center font-display text-lg sm:text-xl font-extrabold text-[#9A3D00] select-none">
          準備して… {countdownNum}
        </div>
      ) : (
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            handleStopNow();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleStopNow();
            }
          }}
          disabled={submitting}
          className="w-full min-h-[64px] sm:min-h-[72px] px-5 py-3.5 rounded-xl bg-[#D1204E] hover:bg-[#E02857] text-white font-display text-lg sm:text-xl font-extrabold flex items-center justify-center gap-2 transition-colors active:scale-[0.99] touch-manipulation select-none"
        >
          <Square className="w-5 h-5 fill-current" />
          ここでストップ
        </button>
      )}

      {error && (
        <div className="rounded-xl bg-[#FFE0E9] px-3 py-2 text-xs font-bold text-[#A6143C] text-center">
          {error}
        </div>
      )}
    </motion.div>
  );
}
