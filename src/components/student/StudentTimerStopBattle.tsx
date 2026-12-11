import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, EyeOff, Play, Square, Timer, Trophy } from 'lucide-react';
import {
  BattleChoice,
  BattleStatus,
  getMatchTimerTargetMs,
  getTimerAutoStopMs,
  MatchResolution,
  MatchStatus,
  MiniGameType,
  SCHEMA_LIMITS,
  SeatBattle,
} from '../../engine/types';
import { useReadyAutoStart } from '../../hooks/useReadyAutoStart';
import { computeCloseMarginCallout, getGodRecordBadge } from '../../utils/battleReveal';
import { playConfirmSound, playMetronomeTick, playTapSound } from '../../utils/sound';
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
  onSubmitTime: (matchId: string, subRound: number, elapsedMs: number) => Promise<void>;
}

const MASK_AFTER_MS = SCHEMA_LIMITS.TIMER_MASK_AFTER_MS; // 2000ms

function formatSec(ms: number): string {
  return `${(ms / 1000).toFixed(2)}秒`;
}

function formatDiff(elapsedMs: number, targetMs: number): string {
  const diff = elapsedMs - targetMs;
  const sign = diff >= 0 ? '+' : '-';
  return `${sign}${(Math.abs(diff) / 1000).toFixed(2)}秒`;
}

export function StudentTimerStopBattle({
  battle,
  myStudentId,
  myChoices,
  participantNames,
  onSubmitTime,
}: Props) {
  const prefersReducedMotion = useReducedMotion();
  const activeMatch =
    battle.matches.find((m) => m.matchId === battle.currentMatchId) ??
    battle.matches[battle.matches.length - 1] ??
    null;

  const targetMs = getMatchTimerTargetMs(activeMatch);
  const targetSec = Math.round(targetMs / 1000);
  const targetFormatted = `${targetSec}.00秒`;
  const autoStopMs = getTimerAutoStopMs(targetMs);

  const [stage, setStage] = useState<'ready' | 'running' | 'stopped'>('ready');
  const [displayMs, setDisplayMs] = useState(0);
  const [stoppedMs, setStoppedMs] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startedAtRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const stopLockRef = useRef(false);
  const metronomeStepRef = useRef(0);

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

  useEffect(() => {
    setStage('ready');
    setDisplayMs(0);
    setStoppedMs(null);
    setError(null);
    startedAtRef.current = null;
    stopLockRef.current = false;
    metronomeStepRef.current = 0;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, [activeMatch?.matchId, activeMatch?.subRound]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const commitStop = useCallback(
    async (elapsedRaw: number) => {
      if (!activeMatch || stopLockRef.current) return;
      stopLockRef.current = true;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }

      const clamped = Math.max(
        SCHEMA_LIMITS.TIMER_MIN_MS,
        Math.min(SCHEMA_LIMITS.TIMER_MAX_MS, Math.round(elapsedRaw)),
      );
      setDisplayMs(clamped);
      setStoppedMs(clamped);
      setStage('stopped');
      playConfirmSound();
      setSubmitting(true);
      setError(null);
      try {
        await onSubmitTime(activeMatch.matchId, activeMatch.subRound, clamped);
      } catch (err) {
        stopLockRef.current = false;
        setStage('ready');
        setStoppedMs(null);
        setError(err instanceof Error ? err.message : '送信に失敗しました。もう一度お試しください。');
      } finally {
        setSubmitting(false);
      }
    },
    [activeMatch, onSubmitTime],
  );

  const handleStart = useCallback(() => {
    if (stage !== 'ready' || submitting || mySubmittedChoice) return;
    playTapSound();
    setError(null);
    stopLockRef.current = false;
    metronomeStepRef.current = 0;
    startedAtRef.current = performance.now();
    setStage('running');

    const tick = () => {
      if (startedAtRef.current === null || stopLockRef.current) return;
      const elapsed = performance.now() - startedAtRef.current;
      setDisplayMs(elapsed);

      if (elapsed >= 1000 && metronomeStepRef.current < 1) {
        metronomeStepRef.current = 1;
        playMetronomeTick(1);
      } else if (elapsed >= 2000 && metronomeStepRef.current < 2) {
        metronomeStepRef.current = 2;
        playMetronomeTick(2);
      }

      if (elapsed >= autoStopMs) {
        void commitStop(autoStopMs);
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [stage, submitting, mySubmittedChoice, autoStopMs, commitStop]);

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
    void commitStop(elapsed);
  };

  if (battle.status === BattleStatus.COMPLETED) {
    if (isRevealing) {
      return (
        <BattleRevealCurtain
          seatLabel={battle.targetSeatLabel}
          subtitle="全員の誤差を集計中"
          onSkip={skipReveal}
        />
      );
    }

    const results = activeMatch?.revealedGroupResults ?? [];
    const marginCallout = computeCloseMarginCallout(MiniGameType.TIMER_STOP, results);
    const myEntry = results.find((r) => r.studentId === myStudentId);
    const myBadge = myEntry ? getGodRecordBadge(MiniGameType.TIMER_STOP, myEntry) : null;

    const rulerMinMs = targetMs - 1500;
    const rulerMaxMs = targetMs + 1500;
    const submittedWithTime = results.filter((r) => r.submitted && r.elapsedMs != null);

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
              ? '誤差が同記録のため抽選で勝者が決まりました。'
              : `今回の目標 ${targetFormatted} にいちばん近い1名が勝利。`}
          </p>
        </div>

        {submittedWithTime.length > 0 && (
          <div className="rounded-xl bg-[#F5F9FC] p-3.5 text-left space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-[#576E85]">
              <span>{targetFormatted} ターゲット定規</span>
              <span className="font-mono text-[#005EA8] whitespace-nowrap">
                中央＝{targetFormatted}
              </span>
            </div>
            <div className="relative pt-3 pb-3 px-2">
              <div className="relative h-2 rounded-full bg-[#DCEAF5]">
                <div
                  className="absolute -top-2 -bottom-2 left-1/2 -translate-x-1/2 w-0.5 bg-[#007D63]"
                  aria-hidden="true"
                />
                {submittedWithTime.map((entry) => {
                  const clamped = Math.max(
                    rulerMinMs,
                    Math.min(rulerMaxMs, entry.elapsedMs ?? targetMs),
                  );
                  const posPct = ((clamped - rulerMinMs) / (rulerMaxMs - rulerMinMs)) * 100;
                  const isWinnerRow = entry.studentId === battle.winnerStudentId;
                  const isMe = entry.studentId === myStudentId;
                  return (
                    <div
                      key={entry.studentId}
                      style={{ left: `${posPct}%` }}
                      title={`${entry.displayName}: ${formatSec(entry.elapsedMs!)}`}
                      className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full ${
                        isWinnerRow
                          ? 'w-3.5 h-3.5 bg-[#007D63] z-20 shadow-[0_0_0_2px_#FFFFFF]'
                          : isMe
                            ? 'w-3 h-3 bg-[#0070C9] z-10 shadow-[0_0_0_2px_#FFFFFF]'
                            : 'w-2.5 h-2.5 bg-[#576E85]'
                      }`}
                    />
                  );
                })}
              </div>
              <div className="flex justify-between text-[11px] font-mono font-bold text-[#576E85] mt-1.5 tabular-nums">
                <span>{(rulerMinMs / 1000).toFixed(1)}秒</span>
                <span className="text-[#006B56]">{targetFormatted}</span>
                <span>{(rulerMaxMs / 1000).toFixed(1)}秒</span>
              </div>
            </div>
          </div>
        )}

        {results.length > 0 && (
          <div className="pt-1 text-left space-y-2">
            <div className="text-[11px] font-bold text-[#576E85]">
              全員の記録 · 目標 {targetFormatted} · 座席 {battle.targetSeatLabel}
            </div>
            <div className="space-y-1.5">
              {results.map((entry) => {
                const isMe = entry.studentId === myStudentId;
                const isWinnerRow = entry.studentId === battle.winnerStudentId;
                const entryBadge = getGodRecordBadge(MiniGameType.TIMER_STOP, entry);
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
                      {entry.submitted && entry.elapsedMs != null ? (
                        <>
                          {formatSec(entry.elapsedMs)}
                          <span className="text-[11px] opacity-80 ml-1">
                            ({formatDiff(entry.elapsedMs, targetMs)})
                          </span>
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

  if (!activeMatch || activeMatch.status !== MatchStatus.IN_PROGRESS) {
    return (
      <div className="surface-card rounded-2xl p-6 text-center">
        <div className="text-sm font-bold text-[#4A627A]">バトル開始を準備しています...</div>
      </div>
    );
  }

  const groupIds = activeMatch.groupParticipantIds ?? battle.participantIds;
  const contenderCount = groupIds.length;
  const isMasked = stage === 'running' && displayMs >= MASK_AFTER_MS;
  const finalMs = mySubmittedChoice?.elapsedMs ?? stoppedMs;
  const myLocalDone = Boolean(mySubmittedChoice) || stage === 'stopped';
  const beatCount = stage === 'running' ? Math.min(2, Math.floor(displayMs / 1000)) : 0;

  return (
    <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3.5 overflow-x-hidden">
      {/* Header — quiet meta, bold seat anchor */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4A627A]">
            <Timer className="w-3.5 h-3.5 text-[#10243E] shrink-0" aria-hidden="true" />
            <span>ピッタリ時間止め · {contenderCount}名一斉</span>
          </div>
          <h3 className="font-display text-lg sm:text-xl font-bold text-[#10243E] mt-0.5 truncate">
            座席 {battle.targetSeatLabel}
          </h3>
        </div>
        {/* Hide ticking countdown during measurement so it never spoils the hidden clock */}
        {activeMatch.deadlineMs && stage === 'ready' && !myLocalDone && (
          <CountdownTimer deadlineMs={activeMatch.deadlineMs} label="開始まで" />
        )}
      </div>

      {/* Prominent Target Callout + Quiet Rival */}
      {!myLocalDone && (
        <div className="rounded-xl bg-[#FFF4BF] px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-[#9A3D00]">今回めざす時間</div>
            <div className="text-xs font-medium text-[#9A3D00]/90">
              スタート2秒後に時計が隠れます
            </div>
          </div>
          <div className="font-display font-mono text-2xl sm:text-3xl font-extrabold text-[#10243E] tabular-nums whitespace-nowrap shrink-0">
            {targetFormatted}
          </div>
        </div>
      )}

      <BattleRivalStrip
        participantIds={groupIds}
        myStudentId={myStudentId}
        participantNames={participantNames}
      />

      {/* Digital Timer Face */}
      <div
        className={`rounded-2xl p-5 sm:p-6 text-center space-y-2.5 transition-colors ${
          myLocalDone ? 'bg-[#DFF8F0]' : 'bg-[#10243E]'
        }`}
      >
        <div
          className={`text-xs font-bold ${
            myLocalDone ? 'text-[#006B56]' : isMasked ? 'text-[#FFD000]' : 'text-[#89B4D8]'
          }`}
        >
          {myLocalDone
            ? 'ストップ完了'
            : isMasked
              ? `目隠し中… 心の中で ${targetSec}秒 を数えて`
              : stage === 'running'
                ? '1秒・2秒のリズムを覚えて…'
                : `目標 ${targetFormatted} ピッタリを狙え`}
        </div>

        <div
          className={`font-display text-5xl sm:text-6xl font-extrabold font-mono tracking-tight tabular-nums whitespace-nowrap flex items-center justify-center gap-2 ${
            myLocalDone ? 'text-[#006B56]' : stage === 'ready' ? 'text-[#FFD000]' : 'text-white'
          }`}
        >
          {myLocalDone && finalMs != null ? (
            formatSec(finalMs)
          ) : isMasked ? (
            <motion.span
              initial={prefersReducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.18 }}
              className="inline-flex items-center gap-2 text-[#FFD000]"
            >
              <EyeOff className="w-6 h-6 sm:w-7 sm:h-7 shrink-0" />
              ?.??秒
            </motion.span>
          ) : stage === 'ready' ? (
            targetFormatted
          ) : (
            formatSec(displayMs)
          )}
        </div>

        {!myLocalDone && (
          <div className="flex items-center justify-center gap-4 pt-0.5 text-[11px] font-bold">
            <span className={beatCount >= 1 ? 'text-[#FFD000]' : 'text-white/40'}>1秒</span>
            <span className="text-white/25" aria-hidden="true">·</span>
            <span className={beatCount >= 2 ? 'text-[#FFD000]' : 'text-white/40'}>2秒</span>
            <span className="text-white/25" aria-hidden="true">·</span>
            <span className={isMasked ? 'text-[#FFD000]' : 'text-white/45'}>
              目隠し → 目標 {targetSec}秒
            </span>
          </div>
        )}

        {myLocalDone && finalMs != null && (
          <div className="text-xs font-mono font-bold text-[#4A627A] tabular-nums">
            目標 {targetFormatted} との誤差：{formatDiff(finalMs, targetMs)}
          </div>
        )}
      </div>

      {/* Action Button */}
      {myLocalDone ? (
        <div className="rounded-xl bg-[#DFF8F0] px-4 py-3.5 text-center space-y-1">
          <div className="inline-flex items-center gap-1.5 text-sm font-bold text-[#006B56]">
            <CheckCircle2 className="w-4 h-4" />
            記録を送信しました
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
            className="toy-btn-blue w-full min-h-[56px] sm:min-h-[62px] px-5 py-3 rounded-xl font-display text-base sm:text-lg font-extrabold flex items-center justify-center gap-2 touch-manipulation select-none whitespace-nowrap"
          >
            <Play className="w-5 h-5 fill-current" />
            スタート（目標 {targetSec}秒）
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
          className="toy-btn-berry w-full min-h-[66px] sm:min-h-[74px] px-5 py-3.5 rounded-xl font-display text-lg sm:text-xl font-extrabold flex items-center justify-center gap-2 touch-manipulation select-none whitespace-nowrap"
        >
          <Square className="w-5 h-5 fill-current" />
          {targetFormatted} でストップ
        </button>
      )}

      {error && (
        <div className="rounded-xl bg-[#FFE0E9] px-3 py-2 text-xs font-bold text-[#A6143C] text-center">
          {error}
        </div>
      )}
    </div>
  );
}
