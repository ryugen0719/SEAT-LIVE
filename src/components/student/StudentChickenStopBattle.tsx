import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Flame, Play, Sparkles, Square, Trophy } from 'lucide-react';
import {
  BattleChoice,
  BattleStatus,
  MatchResolution,
  MatchStatus,
  MiniGameType,
  SCHEMA_LIMITS,
  SeatBattle,
} from '../../engine/types';
import {
  computeChickenSpeedProfile,
  computeCloseMarginCallout,
  evaluateChickenTenths,
  getGodRecordBadge,
} from '../../utils/battleReveal';
import {
  playBurstSound,
  playConfirmSound,
  playHeartbeatTick,
  playTapSound,
  playWinSound,
} from '../../utils/sound';
import {
  BattleRevealCurtain,
  GodRecordBadgeChip,
  useBattleRevealDrama,
} from './BattleRevealOverlay';

interface Props {
  battle: SeatBattle;
  myStudentId: string;
  myChoices: BattleChoice[];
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
  onSubmitChicken,
}: Props) {
  const prefersReducedMotion = useReducedMotion();
  const activeMatch =
    battle.matches.find((m) => m.matchId === battle.currentMatchId) ??
    battle.matches[battle.matches.length - 1] ??
    null;

  const [stage, setStage] = useState<'ready' | 'running' | 'stopped'>('ready');
  const [currentTenths, setCurrentTenths] = useState(0);
  const [stoppedTenths, setStoppedTenths] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startedAtRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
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

  useEffect(() => {
    setStage('ready');
    setCurrentTenths(0);
    setStoppedTenths(null);
    setError(null);
    startedAtRef.current = null;
    lastBeatStepRef.current = -1;
    stopLockRef.current = false;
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

  const commitStop = async (finalTenths: number) => {
    if (!activeMatch || stopLockRef.current) return;
    stopLockRef.current = true;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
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
  };

  const handleStart = () => {
    if (stage !== 'ready' || submitting || mySubmittedChoice) return;
    playTapSound();
    setError(null);
    stopLockRef.current = false;
    lastBeatStepRef.current = -1;
    startedAtRef.current = performance.now();
    setStage('running');

    const tick = () => {
      if (startedAtRef.current === null || stopLockRef.current) return;
      const elapsed = performance.now() - startedAtRef.current;
      const tenths = evaluateChickenTenths(elapsed, speedProfile);
      setCurrentTenths(tenths);

      // Rising heartbeat ticks in the 70%..100% cliff zone
      if (tenths >= 700 && tenths <= TARGET_TENTHS) {
        const beatStep = Math.floor((tenths - 700) / 50); // 70, 75, 80, 85, 90, 95%
        if (beatStep > lastBeatStepRef.current) {
          lastBeatStepRef.current = beatStep;
          playHeartbeatTick(Math.min(1, (tenths - 700) / 300));
        }
      }

      // Auto-burst cleanly if player waits past 105.0%
      if (tenths >= 1050) {
        void commitStop(tenths);
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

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
          subtitle="ギリギリ止めろ！ 全員のストップ位置を開票中…"
          onSkip={skipReveal}
        />
      );
    }

    const results = activeMatch?.revealedGroupResults ?? [];
    const marginCallout = computeCloseMarginCallout(MiniGameType.CHICKEN_STOP, results);
    const myEntry = results.find((r) => r.studentId === myStudentId);
    const myBadge = myEntry ? getGodRecordBadge(MiniGameType.CHICKEN_STOP, myEntry) : null;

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
            {activeMatch?.resolution === MatchResolution.DRAW_RANDOM_TIEBREAK
              ? '同記録のため公平抽選で勝者が決まりました。'
              : '100.0%を超えず最もギリギリで止めた1名が勝利！'}
          </p>
        </div>

        {results.length > 0 && (
          <div className="bg-white/95 rounded-2xl border border-[#DCEBF7] p-3 text-left space-y-1.5">
            <div className="text-[11px] font-extrabold text-[#7A90A6] px-1">
              全員の結果（座席 {battle.targetSeatLabel}）
            </div>
            {results.map((entry) => {
              const isMe = entry.studentId === myStudentId;
              const isWinnerRow = entry.studentId === battle.winnerStudentId;
              const entryBadge = getGodRecordBadge(MiniGameType.CHICKEN_STOP, entry);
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
                    {entry.submitted && entry.chickenTenths != null ? (
                      entry.isBurst ? (
                        <span className="text-[#D92350]">
                          ドボン {formatTenths(entry.chickenTenths)}
                        </span>
                      ) : (
                        <span>
                          {formatTenths(entry.chickenTenths)}
                          {entry.wonByTiebreak ? ' · 抽選勝' : ''}
                        </span>
                      )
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

  if (!activeMatch || activeMatch.status !== MatchStatus.IN_PROGRESS) {
    return (
      <div className="bg-white rounded-3xl border border-[#DCEBF7] p-6 text-center space-y-2">
        <div className="text-sm font-bold text-[#4A627A]">バトル開始を準備しています...</div>
      </div>
    );
  }

  const contenderCount = activeMatch.groupParticipantIds?.length ?? battle.participantIds.length;
  const displayTenths =
    mySubmittedChoice?.chickenTenths ?? stoppedTenths ?? currentTenths;
  const isBurst = displayTenths > TARGET_TENTHS;
  const isDangerZone = stage === 'running' && displayTenths >= 800 && !isBurst;
  const isExtremeZone = stage === 'running' && displayTenths >= 920 && !isBurst;
  const barWidthPct = Math.min(100, (displayTenths / TARGET_TENTHS) * 100);
  const myLocalDone = Boolean(mySubmittedChoice) || stage === 'stopped';

  return (
    <motion.div
      animate={
        isDangerZone && !prefersReducedMotion
          ? {
              x: isExtremeZone ? [-3, 3, -2, 2, 0] : [-1.5, 1.5, -1, 1, 0],
            }
          : { x: 0 }
      }
      transition={
        isDangerZone && !prefersReducedMotion
          ? { duration: isExtremeZone ? 0.16 : 0.24, repeat: Infinity }
          : { duration: 0.1 }
      }
      className="bg-white rounded-3xl border-2 border-[#FF6B00]/35 p-5 sm:p-6 space-y-5 shadow-[0_8px_24px_rgba(255,107,0,0.12)]"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#C24B00] bg-[#FFF4BF] px-3 py-1 rounded-full">
            <Flame className="w-3.5 h-3.5" />
            ギリギリ止めろ！（{contenderCount}名一斉）
          </span>
          <h3 className="font-display text-xl font-extrabold text-[#10243E] mt-2">
            座席 {battle.targetSeatLabel} 争奪戦
          </h3>
        </div>
        <div className="text-right">
          <div className="text-[10px] font-extrabold text-[#7A90A6]">今回のペース</div>
          <div className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-[#EAF7FF] text-[#005EA8] text-xs font-extrabold">
            {speedProfile.speedLabel}
          </div>
        </div>
      </div>

      {/* Clear 3-level rule guidance */}
      <div className="rounded-2xl bg-[#FFF8DC] px-4 py-3 text-center space-y-0.5">
        <div className="text-sm font-extrabold text-[#10243E]">
          100.0%を超えずに、いちばんギリギリでストップ！
        </div>
        <div className="text-[11px] font-semibold text-[#7A5400]">
          80%から一気に加速！100.0%を超えるとドボン（95%以上で「神ストップ！」）
        </div>
      </div>

      {/* Gauge Display */}
      <div
        className={`rounded-2xl p-5 text-center space-y-3 border-2 transition-colors ${
          isBurst
            ? 'bg-[#FFE5EC] border-[#FF3B6B]'
            : isExtremeZone
              ? 'bg-[#FFE5EC] border-[#FF3B6B]'
              : isDangerZone
                ? 'bg-[#FFF3CC] border-[#FF6B00]'
                : stage === 'stopped' && !isBurst
                  ? 'bg-[#E3FCF4] border-[#00B894]'
                  : 'bg-[#10243E] border-[#10243E]'
        }`}
      >
        <div
          className={`text-xs font-extrabold tracking-wide ${
            isBurst
              ? 'text-[#D92350]'
              : isDangerZone
                ? 'text-[#C24B00]'
                : stage === 'stopped'
                  ? 'text-[#006B56]'
                  : 'text-[#89B4D8]'
          }`}
        >
          {isBurst
            ? 'ドボン！100.0%オーバー！'
            : isExtremeZone
              ? 'いま！！崖のすぐ目の前！！'
              : isDangerZone
                ? 'ドキドキ加速ゾーン！！'
                : stage === 'running'
                  ? 'グングン上昇中…！'
                  : stage === 'stopped'
                    ? displayTenths >= 950
                      ? '神ストップ！！記録を送信しました'
                      : 'セーフ！記録を送信しました'
                    : 'スタートでゲージ発進！'}
        </div>

        <div
          className={`font-display text-5xl sm:text-6xl font-extrabold font-mono tracking-tight tabular-nums ${
            isBurst
              ? 'text-[#D92350]'
              : isDangerZone
                ? 'text-[#C24B00]'
                : stage === 'stopped'
                  ? 'text-[#006B56]'
                  : 'text-white'
          }`}
        >
          {formatTenths(displayTenths)}
        </div>

        {/* Visual cliff bar */}
        <div className="relative h-6 rounded-full bg-black/15 overflow-hidden p-0.5">
          {/* 80% danger marker */}
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-[#FFD000]/80 z-10"
            style={{ left: '80%' }}
            aria-hidden="true"
          />
          <div
            className={`h-full rounded-full transition-none ${
              isBurst
                ? 'bg-[#FF3B6B]'
                : displayTenths >= 900
                  ? 'bg-gradient-to-r from-[#FF6B00] to-[#FF3B6B]'
                  : displayTenths >= 800
                    ? 'bg-gradient-to-r from-[#FFD000] to-[#FF6B00]'
                    : 'bg-gradient-to-r from-[#00D6A3] via-[#0095FF] to-[#FFD000]'
            }`}
            style={{ width: `${barWidthPct}%` }}
          />
          <div className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-mono font-extrabold text-white drop-shadow">
            100% 崖
          </div>
        </div>
      </div>

      {/* Action Button: uses onPointerDown for zero touch-release latency! */}
      {myLocalDone ? (
        <div
          className={`rounded-2xl border-2 p-4 text-center space-y-1.5 ${
            isBurst
              ? 'bg-[#FFE5EC] border-[#FF3B6B]/50'
              : 'bg-[#E3FCF4] border-[#00B894]/50'
          }`}
        >
          <div
            className={`inline-flex items-center gap-1.5 text-sm font-extrabold ${
              isBurst ? 'text-[#D92350]' : 'text-[#006B56]'
            }`}
          >
            {isBurst ? (
              <AlertTriangle className="w-4 h-4" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            {isBurst
              ? `ドボン！（${formatTenths(displayTenths)}）`
              : `${formatTenths(displayTenths)} でストップ完了！`}
          </div>
          <p className="text-xs font-semibold text-[#4A627A]">
            他の挑戦者が止め終わると自動で勝者が発表されます。
          </p>
        </div>
      ) : stage === 'ready' ? (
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
          className="toy-btn-orange w-full min-h-[68px] px-6 py-4 rounded-2xl font-display text-xl font-extrabold flex items-center justify-center gap-2.5 touch-manipulation select-none"
        >
          <Play className="w-6 h-6 fill-current" />
          スタート！
        </button>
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
          className="toy-btn-berry w-full min-h-[84px] px-6 py-5 rounded-2xl font-display text-2xl font-extrabold flex items-center justify-center gap-2.5 touch-manipulation select-none"
        >
          <Square className="w-6 h-6 fill-current" />
          ここでストップ！！
        </button>
      )}

      {error && (
        <div className="rounded-xl bg-[#FFE5EC] border border-[#FF3B6B]/40 px-3 py-2 text-xs font-bold text-[#A6143C] text-center">
          {error}
        </div>
      )}
    </motion.div>
  );
}
