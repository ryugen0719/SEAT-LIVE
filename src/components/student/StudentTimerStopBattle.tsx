import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, EyeOff, Play, Sparkles, Square, Timer, Trophy } from 'lucide-react';
import {
  BattleChoice,
  BattleStatus,
  MatchResolution,
  MatchStatus,
  MiniGameType,
  SCHEMA_LIMITS,
  SeatBattle,
} from '../../engine/types';
import { computeCloseMarginCallout, getGodRecordBadge } from '../../utils/battleReveal';
import { playConfirmSound, playTapSound } from '../../utils/sound';
import {
  BattleRevealCurtain,
  GodRecordBadgeChip,
  useBattleRevealDrama,
} from './BattleRevealOverlay';

interface Props {
  battle: SeatBattle;
  myStudentId: string;
  myChoices: BattleChoice[];
  onSubmitTime: (matchId: string, subRound: number, elapsedMs: number) => Promise<void>;
}

const TARGET_MS = SCHEMA_LIMITS.TIMER_TARGET_MS; // 5000ms
const MASK_AFTER_MS = SCHEMA_LIMITS.TIMER_MASK_AFTER_MS; // 2000ms
const AUTO_STOP_MS = SCHEMA_LIMITS.TIMER_AUTO_STOP_MS; // 12000ms

function formatSec(ms: number): string {
  return `${(ms / 1000).toFixed(2)}秒`;
}

function formatDiff(elapsedMs: number): string {
  const diff = elapsedMs - TARGET_MS;
  const sign = diff >= 0 ? '+' : '-';
  return `${sign}${(Math.abs(diff) / 1000).toFixed(2)}秒`;
}

export function StudentTimerStopBattle({
  battle,
  myStudentId,
  myChoices,
  onSubmitTime,
}: Props) {
  const prefersReducedMotion = useReducedMotion();
  const activeMatch =
    battle.matches.find((m) => m.matchId === battle.currentMatchId) ??
    battle.matches[battle.matches.length - 1] ??
    null;

  const [stage, setStage] = useState<'ready' | 'running' | 'stopped'>('ready');
  const [displayMs, setDisplayMs] = useState(0);
  const [stoppedMs, setStoppedMs] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startedAtRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const stopLockRef = useRef(false);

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

  const commitStop = async (elapsedRaw: number) => {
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
  };

  const handleStart = () => {
    if (stage !== 'ready' || submitting || mySubmittedChoice) return;
    playTapSound();
    setError(null);
    stopLockRef.current = false;
    startedAtRef.current = performance.now();
    setStage('running');

    const tick = () => {
      if (startedAtRef.current === null || stopLockRef.current) return;
      const elapsed = performance.now() - startedAtRef.current;
      setDisplayMs(elapsed);
      // Safety auto-stop if forgotten for 12s so classroom never gets stuck
      if (elapsed >= AUTO_STOP_MS) {
        void commitStop(AUTO_STOP_MS);
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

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
          subtitle="5秒ピッタリ止め！ 全員の誤差を計測中…"
          onSkip={skipReveal}
        />
      );
    }

    const results = activeMatch?.revealedGroupResults ?? [];
    const marginCallout = computeCloseMarginCallout(MiniGameType.TIMER_STOP, results);
    const myEntry = results.find((r) => r.studentId === myStudentId);
    const myBadge = myEntry ? getGodRecordBadge(MiniGameType.TIMER_STOP, myEntry) : null;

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
              ? '誤差が同記録だったため公平抽選で勝者が決まりました。'
              : '5.00秒にいちばん近い1名が勝利！'}
          </p>
        </div>

        {results.length > 0 && (
          <div className="bg-white/95 rounded-2xl border border-[#DCEBF7] p-3 text-left space-y-1.5">
            <div className="text-[11px] font-extrabold text-[#7A90A6] px-1">
              全員の計測結果（座席 {battle.targetSeatLabel}）
            </div>
            {results.map((entry) => {
              const isMe = entry.studentId === myStudentId;
              const isWinnerRow = entry.studentId === battle.winnerStudentId;
              const entryBadge = getGodRecordBadge(MiniGameType.TIMER_STOP, entry);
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
                    {entry.submitted && entry.elapsedMs != null ? (
                      <>
                        {formatSec(entry.elapsedMs)}
                        <span className="text-[11px] opacity-80 ml-1">
                          ({formatDiff(entry.elapsedMs)})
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
  const isMasked = stage === 'running' && displayMs >= MASK_AFTER_MS;
  const finalMs = mySubmittedChoice?.elapsedMs ?? stoppedMs;
  const myLocalDone = Boolean(mySubmittedChoice) || stage === 'stopped';

  return (
    <div className="bg-white rounded-3xl border-2 border-[#0095FF]/35 p-5 sm:p-6 space-y-5 shadow-[0_8px_24px_rgba(0,149,255,0.12)]">
      {/* Header */}
      <div>
        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#005EA8] bg-[#D6F0FF] px-3 py-1 rounded-full">
          <Timer className="w-3.5 h-3.5" />
          5秒ピッタリ止め！（{contenderCount}名一斉）
        </span>
        <h3 className="font-display text-xl font-extrabold text-[#10243E] mt-2">
          座席 {battle.targetSeatLabel} 争奪戦
        </h3>
      </div>

      {/* Clear rule box */}
      <div className="rounded-2xl bg-[#EAF7FF] px-4 py-3 text-center space-y-0.5">
        <div className="text-sm font-extrabold text-[#10243E]">
          2秒後に隠れるタイマーを、5.00秒ピッタリで止めろ！
        </div>
        <div className="text-[11px] font-semibold text-[#005EA8]">
          誤差±0.10秒以内で「神精度！」バッジ獲得（触れた瞬間に即ストップ）
        </div>
      </div>

      {/* Digital Timer Face */}
      <div
        className={`rounded-2xl p-6 text-center space-y-2 border-2 transition-colors ${
          myLocalDone
            ? 'bg-[#E3FCF4] border-[#00B894]'
            : isMasked
              ? 'bg-[#10243E] border-[#0095FF]'
              : 'bg-[#10243E] border-[#10243E]'
        }`}
      >
        <div
          className={`text-xs font-extrabold ${
            myLocalDone ? 'text-[#006B56]' : isMasked ? 'text-[#FFD000]' : 'text-[#89B4D8]'
          }`}
        >
          {myLocalDone
            ? 'ストップ完了！'
            : isMasked
              ? '表示が隠れました！心の中で5.00秒を数えて…'
              : stage === 'running'
                ? '2.00秒で数字が隠れます！'
                : '目標：5.00秒ピッタリ'}
        </div>

        <div
          className={`font-display text-5xl sm:text-6xl font-extrabold font-mono tracking-tight tabular-nums flex items-center justify-center gap-2 ${
            myLocalDone ? 'text-[#006B56]' : 'text-white'
          }`}
        >
          {myLocalDone && finalMs != null ? (
            formatSec(finalMs)
          ) : isMasked ? (
            <span className="inline-flex items-center gap-2 text-[#FFD000]">
              <EyeOff className="w-8 h-8" />
              ?.??秒
            </span>
          ) : (
            formatSec(displayMs)
          )}
        </div>

        {myLocalDone && finalMs != null && (
          <div className="text-xs font-mono font-extrabold text-[#4A627A]">
            目標との誤差：{formatDiff(finalMs)}
          </div>
        )}
      </div>

      {/* Action Button with instant onPointerDown */}
      {myLocalDone ? (
        <div className="rounded-2xl bg-[#E3FCF4] border-2 border-[#00B894]/45 p-4 text-center space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#006B56]">
            <CheckCircle2 className="w-4 h-4" />
            記録を送信しました！
          </div>
          <p className="text-xs font-semibold text-[#4A627A]">
            全員が止め終わると自動で勝者が発表されます。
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
          className="toy-btn-blue w-full min-h-[68px] px-6 py-4 rounded-2xl font-display text-xl font-extrabold flex items-center justify-center gap-2.5 touch-manipulation select-none"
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
          5.00秒でストップ！！
        </button>
      )}

      {error && (
        <div className="rounded-xl bg-[#FFE5EC] border border-[#FF3B6B]/40 px-3 py-2 text-xs font-bold text-[#A6143C] text-center">
          {error}
        </div>
      )}
    </div>
  );
}
