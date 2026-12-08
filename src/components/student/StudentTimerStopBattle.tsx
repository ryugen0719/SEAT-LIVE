import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, EyeOff, Play, Square, Timer, Trophy } from 'lucide-react';
import {
  BattleChoice,
  BattleStatus,
  SCHEMA_LIMITS,
  SeatBattle,
} from '../../engine/types';
import { CountdownTimer } from '../CountdownTimer';
import { playConfirmSound, playRevealSound, playTapSound } from '../../utils/sound';

interface Props {
  battle: SeatBattle;
  myStudentId: string;
  myChoices: BattleChoice[];
  onSubmitTime: (matchId: string, subRound: number, elapsedMs: number) => Promise<void>;
}

function formatSec(ms: number): string {
  return `${(ms / 1000).toFixed(2)}秒`;
}

function formatSignedDiff(elapsedMs: number): string {
  const delta = elapsedMs - SCHEMA_LIMITS.TIMER_TARGET_MS;
  const sign = delta > 0 ? '+' : delta < 0 ? '-' : '±';
  return `${sign}${(Math.abs(delta) / 1000).toFixed(2)}秒`;
}

export function StudentTimerStopBattle({ battle, myStudentId, myChoices, onSubmitTime }: Props) {
  const prefersReducedMotion = useReducedMotion();
  const [phase, setPhase] = useState<'READY' | 'RUNNING' | 'LOCKED'>('READY');
  const [isMasked, setIsMasked] = useState(false);
  const [localElapsedMs, setLocalElapsedMs] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startPerfRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const displaySpanRef = useRef<HTMLSpanElement | null>(null);
  const maskedRef = useRef(false);

  const activeMatch =
    battle.matches.find((m) => m.matchId === battle.currentMatchId) ?? battle.matches[0] ?? null;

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

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleStart = () => {
    if (phase !== 'READY' || mySubmittedChoice || submitting) return;
    setError(null);
    playTapSound();
    maskedRef.current = false;
    setIsMasked(false);
    setPhase('RUNNING');
    startPerfRef.current = performance.now();

    const tick = () => {
      if (startPerfRef.current === null) return;
      const elapsed = performance.now() - startPerfRef.current;
      if (elapsed >= SCHEMA_LIMITS.TIMER_MASK_AFTER_MS) {
        if (!maskedRef.current) {
          maskedRef.current = true;
          setIsMasked(true);
        }
      } else if (displaySpanRef.current) {
        displaySpanRef.current.textContent = `${(elapsed / 1000).toFixed(2)}`;
      }
      if (elapsed < SCHEMA_LIMITS.TIMER_MAX_MS - 1000) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const handleStop = async () => {
    if (phase !== 'RUNNING' || !activeMatch || startPerfRef.current === null || submitting) return;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const rawMs = Math.round(performance.now() - startPerfRef.current);
    const clampedMs = Math.max(
      SCHEMA_LIMITS.TIMER_MIN_MS,
      Math.min(SCHEMA_LIMITS.TIMER_MAX_MS, rawMs),
    );
    startPerfRef.current = null;
    setLocalElapsedMs(clampedMs);
    setPhase('LOCKED');
    setSubmitting(true);
    setError(null);
    playConfirmSound();
    try {
      await onSubmitTime(activeMatch.matchId, activeMatch.subRound, clampedMs);
      playRevealSound();
    } catch (err) {
      setError(err instanceof Error ? err.message : '記録の送信に失敗しました。');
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
            <Timer className="w-4 h-4" />
            5秒ピッタリ止め（全員一斉勝負）
          </div>
          <h2 className="font-display text-xl font-bold text-[#0F172A] mt-0.5">
            座席 {battle.targetSeatLabel} 争奪戦
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
            希望者 {battle.participantIds.length}名で一斉に計測・最も5.00秒に近い1名が獲得！
          </p>
        </div>

        {activeMatch?.deadlineMs && battle.status !== BattleStatus.COMPLETED && (
          <CountdownTimer deadlineMs={activeMatch.deadlineMs} label="目安" />
        )}
      </div>

      {error && (
        <div className="surface-clay rounded-2xl px-4 py-3 text-sm font-medium">{error}</div>
      )}

      {/* COMPLETED: Winner Banner + Ranked Millisecond Podium */}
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
              {recordedMs != null && (
                <div className="font-mono tabular-nums text-sm text-[#FEF3C7] font-bold">
                  あなたの記録：{formatSec(recordedMs)}（誤差 {formatSignedDiff(recordedMs)}）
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
              <div className="text-xs font-bold text-[#64748B]">全員の記録ランキング（目標 5.00秒）</div>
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
                        {entry.submitted && entry.elapsedMs != null ? (
                          <span>
                            <strong>{formatSec(entry.elapsedMs)}</strong>{' '}
                            <span className="text-xs opacity-75">
                              ({formatSignedDiff(entry.elapsedMs)})
                            </span>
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
                記録を送信しました！（1回限り・変更不可）
              </div>
              {recordedMs != null && (
                <div className="space-y-1">
                  <div className="font-mono tabular-nums text-4xl sm:text-5xl font-black text-[#0F172A]">
                    {formatSec(recordedMs)}
                  </div>
                  <div className="font-mono tabular-nums text-sm font-bold text-[#0F766E]">
                    5.00秒との誤差：{formatSignedDiff(recordedMs)}
                  </div>
                </div>
              )}
              <p className="text-xs text-[#0D524C]/80 leading-relaxed">
                他の参加者が止め終わると、全員のランキングと勝者が自動で発表されます。
              </p>
            </motion.div>
          ) : (
            <div className="space-y-4">
              {/* Stopwatch Stage Display */}
              <div
                className={`rounded-3xl p-6 sm:p-8 text-center space-y-2 transition-colors ${
                  phase === 'RUNNING'
                    ? isMasked
                      ? 'bg-[#0F766E] text-white'
                      : 'bg-[#D9F5EE] text-[#0D524C]'
                    : 'bg-[#F4F6FA] text-[#0F172A]'
                }`}
              >
                <div
                  className={`text-xs font-bold ${
                    phase === 'RUNNING' && isMasked ? 'text-[#FEF3C7]' : 'text-[#64748B]'
                  }`}
                >
                  {phase === 'READY'
                    ? '目標タイム：5.00秒（2秒後に表示が隠れます）'
                    : isMasked
                      ? '表示を隠しました！心の中で5秒を数えてストップ！'
                      : '計測中… 2秒後に数字が隠れます'}
                </div>

                <div className="font-mono tabular-nums text-5xl sm:text-6xl font-black tracking-tight flex items-center justify-center gap-2 min-h-[72px]">
                  {phase === 'READY' ? (
                    <span>0.00<span className="text-2xl ml-1 font-bold">秒</span></span>
                  ) : isMasked ? (
                    <span className="inline-flex items-center gap-2 text-[#FEF3C7]">
                      <EyeOff className="w-8 h-8" />
                      ?.??<span className="text-2xl font-bold">秒</span>
                    </span>
                  ) : (
                    <span>
                      <span ref={displaySpanRef}>0.00</span>
                      <span className="text-2xl ml-1 font-bold">秒</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Giant Tactile Start / Stop Button */}
              {phase === 'READY' ? (
                <button
                  type="button"
                  onClick={handleStart}
                  className="w-full min-h-[72px] rounded-2xl bg-[#0F766E] text-white text-lg sm:text-xl font-bold hover:bg-[#115E59] active:scale-[0.98] transition-all flex items-center justify-center gap-2.5 shadow-[0_6px_18px_rgba(15,118,110,0.2)]"
                >
                  <Play className="w-6 h-6 fill-current" />
                  タイマースタート！
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleStop()}
                  className="w-full min-h-[84px] rounded-2xl bg-[#EA580C] text-white text-xl sm:text-2xl font-black hover:bg-[#C2410C] active:scale-[0.97] transition-all flex items-center justify-center gap-3 shadow-[0_8px_22px_rgba(234,88,12,0.25)]"
                >
                  <Square className="w-6 h-6 fill-current" />
                  5秒でストップ！
                </button>
              )}

              <p className="text-center text-xs text-[#64748B]">
                チャンスは1回だけです。ストップを押すと即座に記録が確定します。
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
