import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Play,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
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
import {
  playBurstSound,
  playConfirmSound,
  playGoSignalSound,
  playTapSound,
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
  onSubmitReaction: (matchId: string, subRound: number, elapsedMs: number) => Promise<void>;
}

function formatSec3(ms: number): string {
  return `${(ms / 1000).toFixed(3)}秒`;
}

export function StudentQuickDrawBattle({
  battle,
  myStudentId,
  myChoices,
  onSubmitReaction,
}: Props) {
  const prefersReducedMotion = useReducedMotion();
  const activeMatch =
    battle.matches.find((m) => m.matchId === battle.currentMatchId) ??
    battle.matches[battle.matches.length - 1] ??
    null;

  const [stage, setStage] = useState<'ready' | 'waiting' | 'go' | 'done' | 'false_start'>('ready');
  const [reactionMs, setReactionMs] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const timerRef = useRef<number | null>(null);
  const goAtRef = useRef<number | null>(null);
  const lockRef = useRef(false);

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
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    goAtRef.current = null;
    lockRef.current = false;
    setStage('ready');
    setReactionMs(null);
    setError(null);
  }, [activeMatch?.matchId, activeMatch?.subRound]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const scheduleGoSignal = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    goAtRef.current = null;
    setStage('waiting');
    // Unpredictable 1.8s .. 4.3s tension wait
    const waitMs = 1800 + Math.floor(Math.random() * 2500);
    timerRef.current = window.setTimeout(() => {
      goAtRef.current = performance.now();
      setStage('go');
      playGoSignalSound();
    }, waitMs);
  };

  const handleStart = () => {
    if (stage !== 'ready' || submitting || mySubmittedChoice) return;
    playTapSound();
    setError(null);
    lockRef.current = false;
    scheduleGoSignal();
  };

  const handleArenaPress = async () => {
    if (!activeMatch || lockRef.current || submitting || mySubmittedChoice) return;

    // FALSE START => Immediate failure!
    if (stage === 'waiting') {
      lockRef.current = true;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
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

    // VALID HIT AFTER GO SIGNAL!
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
          subtitle="反射神経勝負！ 0.001秒単位でタイムを比較中…"
          onSkip={skipReveal}
        />
      );
    }

    const results = activeMatch?.revealedGroupResults ?? [];
    const marginCallout = computeCloseMarginCallout(MiniGameType.QUICK_DRAW, results);
    const myEntry = results.find((r) => r.studentId === myStudentId);
    const myBadge = myEntry ? getGodRecordBadge(MiniGameType.QUICK_DRAW, myEntry) : null;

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
              ? '同タイム（または全員フライング）のため公平抽選で決着しました。'
              : '合図のあとに最速でタップした1名が勝利！'}
          </p>
        </div>

        {results.length > 0 && (
          <div className="bg-white/95 rounded-2xl border border-[#DCEBF7] p-3 text-left space-y-1.5">
            <div className="text-[11px] font-extrabold text-[#7A90A6] px-1">
              反応タイム順位（座席 {battle.targetSeatLabel}）
            </div>
            {results.map((entry) => {
              const isMe = entry.studentId === myStudentId;
              const isWinnerRow = entry.studentId === battle.winnerStudentId;
              const isFalseStart =
                Boolean(entry.isBurst) ||
                (entry.elapsedMs != null && entry.elapsedMs >= SCHEMA_LIMITS.QUICK_DRAW_FALSE_START_MS);
              const entryBadge = getGodRecordBadge(MiniGameType.QUICK_DRAW, entry);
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
                      isFalseStart ? (
                        <span className="text-[#D92350]">
                          フライング失敗{entry.wonByTiebreak ? ' · 抽選勝' : ''}
                        </span>
                      ) : (
                        <span>
                          {formatSec3(entry.elapsedMs)}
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
  const effectiveElapsed = mySubmittedChoice?.elapsedMs ?? reactionMs;
  const isMyFalseStart =
    stage === 'false_start' ||
    (effectiveElapsed != null && effectiveElapsed >= SCHEMA_LIMITS.QUICK_DRAW_FALSE_START_MS);
  const myLocalDone = Boolean(mySubmittedChoice) || stage === 'done' || stage === 'false_start';

  return (
    <div className="bg-white rounded-3xl border-2 border-[#FF3B6B]/35 p-5 sm:p-6 space-y-5 shadow-[0_8px_24px_rgba(255,59,107,0.12)]">
      {/* Header */}
      <div>
        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#A6143C] bg-[#FFE0E9] px-3 py-1 rounded-full">
          <Zap className="w-3.5 h-3.5" />
          反射神経勝負！（{contenderCount}名一斉）
        </span>
        <h3 className="font-display text-xl font-extrabold text-[#10243E] mt-2">
          座席 {battle.targetSeatLabel} 争奪戦
        </h3>
      </div>

      {/* Clear 3-level rule box */}
      <div className="rounded-2xl bg-[#FFF0F4] px-4 py-3 text-center space-y-0.5">
        <div className="text-sm font-extrabold text-[#10243E]">
          「いま！」の合図が出た瞬間に即タップ！
        </div>
        <div className="text-[11px] font-bold text-[#A6143C]">
          注意：合図の前に押すと一発で「フライング失敗」になります！
        </div>
      </div>

      {myLocalDone ? (
        <motion.div
          initial={prefersReducedMotion ? false : { scale: 0.94, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className={`rounded-2xl border-2 p-6 text-center space-y-2 ${
            isMyFalseStart
              ? 'bg-[#FFE5EC] border-[#FF3B6B]'
              : 'bg-[#E3FCF4] border-[#00B894]'
          }`}
        >
          <div
            className={`inline-flex items-center gap-1.5 text-sm font-extrabold ${
              isMyFalseStart ? 'text-[#D92350]' : 'text-[#006B56]'
            }`}
          >
            {isMyFalseStart ? (
              <AlertTriangle className="w-5 h-5" />
            ) : (
              <CheckCircle2 className="w-5 h-5" />
            )}
            {isMyFalseStart ? 'フライング失敗…！' : '反応タイムを送信しました！'}
          </div>
          {!isMyFalseStart && effectiveElapsed != null && (
            <div className="font-display text-4xl font-extrabold font-mono text-[#006B56] tabular-nums">
              {formatSec3(effectiveElapsed)}
            </div>
          )}
          <p className="text-xs font-semibold text-[#4A627A]">
            {isMyFalseStart
              ? '合図より早く押してしまった！全員の結果が出そろうのを待っています…'
              : '全員が押し終わると自動で勝者が発表されます！'}
          </p>
        </motion.div>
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
          className="toy-btn-berry w-full min-h-[76px] px-6 py-4 rounded-2xl font-display text-xl font-extrabold flex items-center justify-center gap-2.5 touch-manipulation select-none"
        >
          <Play className="w-6 h-6 fill-current" />
          かまえる（スタート）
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
          className="relative w-full min-h-[196px] rounded-3xl bg-[#10243E] text-white border-4 border-[#2B4C74] flex flex-col items-center justify-center gap-3 p-6 overflow-hidden touch-manipulation select-none cursor-pointer"
        >
          {/* Subtle shrinking focus ring for rising anticipation */}
          {!prefersReducedMotion && (
            <motion.div
              animate={{ scale: [1.35, 0.85, 1.35], opacity: [0.22, 0.55, 0.22] }}
              transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute w-36 h-36 rounded-full border-4 border-[#FFD000]/50"
            />
          )}
          <div className="relative z-10 w-12 h-12 rounded-2xl bg-white/10 border-2 border-white/25 flex items-center justify-center">
            <span className="font-display text-2xl font-extrabold text-[#FFD000]">…</span>
          </div>
          <div className="relative z-10 font-display text-3xl font-extrabold tracking-tight">
            かまえて…
          </div>
          <div className="relative z-10 text-xs font-extrabold text-[#FF9AB2]">
            まだ押すな！（今押すとフライング失敗！）
          </div>
        </button>
      ) : (
        /* High-contrast shape + color + flash GO signal! */
        <motion.button
          type="button"
          initial={prefersReducedMotion ? false : { scale: 0.9 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 520, damping: 22 }}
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
          className="relative w-full min-h-[204px] rounded-3xl bg-gradient-to-br from-[#00D6A3] via-[#00B894] to-[#FFD000] text-[#10243E] border-4 border-white shadow-[0_10px_0_#00896E,0_14px_32px_rgba(0,184,148,0.42)] flex flex-col items-center justify-center gap-2 p-6 overflow-hidden touch-manipulation select-none cursor-pointer"
        >
          {!prefersReducedMotion && (
            <motion.div
              initial={{ scale: 0.4, opacity: 0.9 }}
              animate={{ scale: 2.2, opacity: 0 }}
              transition={{ duration: 0.5 }}
              className="pointer-events-none absolute w-40 h-40 rounded-full border-8 border-white"
            />
          )}
          <div className="relative z-10 w-16 h-16 rounded-2xl bg-white text-[#FF6B00] flex items-center justify-center shadow-[0_4px_0_rgba(16,36,62,0.18)] rotate-6">
            <Zap className="w-10 h-10 fill-current" />
          </div>
          <div className="relative z-10 font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-white drop-shadow-[0_3px_0_rgba(16,36,62,0.35)]">
            いま！タップ！！
          </div>
        </motion.button>
      )}

      {error && (
        <div className="rounded-xl bg-[#FFE5EC] border border-[#FF3B6B]/40 px-3 py-2 text-xs font-bold text-[#A6143C] text-center">
          {error}
        </div>
      )}
    </div>
  );
}
