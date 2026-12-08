import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Play, Trophy, Zap } from 'lucide-react';
import {
  BattleChoice,
  BattleStatus,
  SCHEMA_LIMITS,
  SeatBattle,
} from '../../engine/types';
import { CountdownTimer } from '../CountdownTimer';
import { playConfirmSound, playRevealSound, playTapSound, playWinSound } from '../../utils/sound';

interface Props {
  battle: SeatBattle;
  myStudentId: string;
  myChoices: BattleChoice[];
  onSubmitReaction: (matchId: string, subRound: number, elapsedMs: number) => Promise<void>;
}

type DrawPhase = 'READY' | 'WAITING' | 'GO' | 'FOUL_COOLDOWN' | 'LOCKED';

function formatReactionSec(ms: number): string {
  return `${(ms / 1000).toFixed(3)}秒`;
}

export function StudentQuickDrawBattle({
  battle,
  myStudentId,
  myChoices,
  onSubmitReaction,
}: Props) {
  const prefersReducedMotion = useReducedMotion();
  const [phase, setPhase] = useState<DrawPhase>('READY');
  const [foulCount, setFoulCount] = useState(0);
  const [penaltyMs, setPenaltyMs] = useState(0);
  const [localElapsedMs, setLocalElapsedMs] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const waitTimerRef = useRef<number | null>(null);
  const foulTimerRef = useRef<number | null>(null);
  const goPerfRef = useRef<number | null>(null);

  const activeMatch =
    battle.matches.find((m) => m.matchId === battle.currentMatchId) ?? battle.matches[0] ?? null;
  const activeMatchId = activeMatch?.matchId ?? null;
  const activeSubRound = activeMatch?.subRound ?? 1;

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

  const wonBattle =
    battle.status === BattleStatus.COMPLETED && battle.winnerStudentId === myStudentId;
  const lostBattle =
    battle.status === BattleStatus.COMPLETED && battle.winnerStudentId !== myStudentId;

  const clearTimers = () => {
    if (waitTimerRef.current !== null) {
      window.clearTimeout(waitTimerRef.current);
      waitTimerRef.current = null;
    }
    if (foulTimerRef.current !== null) {
      window.clearTimeout(foulTimerRef.current);
      foulTimerRef.current = null;
    }
  };

  useEffect(() => {
    clearTimers();
    goPerfRef.current = null;
    setPhase('READY');
    setFoulCount(0);
    setPenaltyMs(0);
    setLocalElapsedMs(null);
    setError(null);
    return clearTimers;
  }, [battle.battleId, activeMatchId, activeSubRound]);

  const armWaitTimer = () => {
    clearTimers();
    goPerfRef.current = null;
    setPhase('WAITING');
    // Fair random wait between 2.2s and 4.8s
    const delayMs = 2200 + Math.floor(Math.random() * 2600);
    waitTimerRef.current = window.setTimeout(() => {
      waitTimerRef.current = null;
      goPerfRef.current = performance.now();
      playRevealSound();
      setPhase('GO');
    }, delayMs);
  };

  const handleStart = () => {
    if (phase !== 'READY' || mySubmittedChoice || submitting || !activeMatch) return;
    setError(null);
    playTapSound();
    armWaitTimer();
  };

  const handlePadTap = async () => {
    if (!activeMatch || submitting) return;

    if (phase === 'WAITING') {
      // Friendly false-start recovery: never auto-forfeit!
      clearTimers();
      playTapSound();
      const nextFoul = foulCount + 1;
      setFoulCount(nextFoul);
      if (nextFoul >= 3) {
        setPenaltyMs((prev) => prev + SCHEMA_LIMITS.QUICK_DRAW_PENALTY_MS);
      }
      setPhase('FOUL_COOLDOWN');
      foulTimerRef.current = window.setTimeout(() => {
        foulTimerRef.current = null;
        armWaitTimer();
      }, 1000);
      return;
    }

    if (phase !== 'GO' || goPerfRef.current === null) return;
    const rawReaction = Math.round(performance.now() - goPerfRef.current) + penaltyMs;
    const clampedMs = Math.max(
      SCHEMA_LIMITS.TIMER_MIN_MS,
      Math.min(SCHEMA_LIMITS.TIMER_MAX_MS, rawReaction),
    );
    goPerfRef.current = null;
    setLocalElapsedMs(clampedMs);
    setPhase('LOCKED');
    setSubmitting(true);
    setError(null);
    playConfirmSound();
    try {
      await onSubmitReaction(activeMatch.matchId, activeMatch.subRound, clampedMs);
      playWinSound();
    } catch (err) {
      setError(err instanceof Error ? err.message : '反応タイムの送信に失敗しました。');
      setPhase('READY');
    } finally {
      setSubmitting(false);
    }
  };

  const recordedMs = mySubmittedChoice?.elapsedMs ?? localElapsedMs;
  const podium = activeMatch?.revealedGroupResults ?? [];

  return (
    <div className="surface-card rounded-3xl p-5 sm:p-6 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#EA580C]">
            <Zap className="w-4 h-4" />
            はやうち！合図で即タップ（全員一斉・反射勝負）
          </div>
          <h2 className="font-display text-xl font-bold text-[#0F172A] mt-0.5">
            座席 {battle.targetSeatLabel} 争奪戦
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
            希望者 {battle.participantIds.length}名で一斉勝負・最も反応が速い1名が獲得！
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
                最速タップ！座席 {battle.targetSeatLabel} を獲得しました
              </div>
              {recordedMs != null && (
                <div className="font-mono tabular-nums text-sm text-[#FEF3C7] font-bold">
                  あなたの反応速度：{formatReactionSec(recordedMs)}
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
              <div className="text-xs font-bold text-[#64748B]">全員の反応速度ランキング</div>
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
                      <div className="font-mono tabular-nums text-xs sm:text-sm shrink-0">
                        {entry.submitted && entry.elapsedMs != null ? (
                          <strong>{formatReactionSec(entry.elapsedMs)}</strong>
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
      {battle.status !== BattleStatus.COMPLETED && (
        <>
          {mySubmittedChoice || (phase === 'LOCKED' && recordedMs != null) ? (
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="surface-notice rounded-3xl p-6 text-center space-y-3"
            >
              <div className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#0D524C]">
                <CheckCircle2 className="w-5 h-5" />
                反応タイムを送信しました！
              </div>
              {recordedMs != null && (
                <div className="space-y-1">
                  <div className="font-mono tabular-nums text-4xl sm:text-5xl font-black text-[#0F172A]">
                    {formatReactionSec(recordedMs)}
                  </div>
                  {penaltyMs > 0 && (
                    <div className="text-xs font-bold text-[#9F1239]">
                      （フライングペナルティ +{(penaltyMs / 1000).toFixed(2)}秒 含む）
                    </div>
                  )}
                </div>
              )}
              <p className="text-xs text-[#0D524C]/80 leading-relaxed">
                他の参加者がタップし終わると自動でランキングと勝者が発表されます。
              </p>
            </motion.div>
          ) : phase === 'READY' ? (
            <div className="space-y-4">
              <div className="rounded-3xl bg-[#F4F6FA] p-5 text-center space-y-2">
                <div className="font-display text-lg font-bold text-[#0F172A]">
                  合図が出たら一瞬でタップ！
                </div>
                <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
                  スタート後、画面が<strong className="text-[#0F766E]">緑色の「いま！！」</strong>に変わったら即タップしよう。
                  <br />
                  フライングしても2回まではやり直しOK（自動失格なし）！
                </p>
              </div>
              <button
                type="button"
                onClick={handleStart}
                className="touch-manipulation select-none w-full min-h-[72px] rounded-2xl bg-[#0F766E] text-white text-lg sm:text-xl font-bold hover:bg-[#115E59] active:scale-[0.98] transition-all flex items-center justify-center gap-2.5 shadow-[0_6px_18px_rgba(15,118,110,0.2)]"
              >
                <Play className="w-6 h-6 fill-current" />
                かまえる！（スタート）
              </button>
            </div>
          ) : phase === 'FOUL_COOLDOWN' ? (
            <div className="surface-warm rounded-3xl min-h-[180px] p-6 flex flex-col items-center justify-center text-center gap-2.5">
              <AlertTriangle className="w-9 h-9 text-[#EA580C]" />
              <div className="font-display text-xl font-bold text-[#9A3412]">
                フライング！まだ合図が出ていません
              </div>
              <p className="text-xs sm:text-sm font-bold text-[#9A3412]/90">
                {foulCount >= 3
                  ? `3回目以降のフライングのため +${(SCHEMA_LIMITS.QUICK_DRAW_PENALTY_MS / 1000).toFixed(2)}秒加算で再スタートします…`
                  : `もう一度かまえ直します（フライング ${foulCount}回目・失格なし）`}
              </p>
            </div>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handlePadTap()}
              data-testid="quick-draw-pad"
              className={`touch-manipulation select-none w-full min-h-[200px] sm:min-h-[220px] rounded-3xl p-6 flex flex-col items-center justify-center gap-3 transition-all active:scale-[0.98] ${
                phase === 'GO'
                  ? 'bg-[#0F766E] text-white shadow-[0_12px_28px_rgba(15,118,110,0.28)]'
                  : 'bg-[#E2E7EF] text-[#475569]'
              }`}
            >
              {phase === 'GO' ? (
                <>
                  <Zap className="w-12 h-12 text-[#FEF3C7] fill-current" />
                  <span className="font-display text-3xl sm:text-4xl font-black tracking-wide">
                    いま！！タップ！
                  </span>
                  <span className="text-xs sm:text-sm font-bold text-[#FEF3C7]">
                    できるだけ速く画面をタップ！
                  </span>
                </>
              ) : (
                <>
                  <div className="w-4 h-4 rounded-full bg-[#EA580C] animate-pulse" />
                  <span className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A]">
                    かまえて…
                  </span>
                  <span className="text-xs sm:text-sm font-semibold text-[#64748B]">
                    緑色に変わるまで待ってください
                    {penaltyMs > 0 ? `（+0.50秒ペナルティ適用中）` : ''}
                  </span>
                </>
              )}
            </button>
          )}
        </>
      )}
    </div>
  );
}
