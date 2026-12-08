import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, Flame, Play, Square, Trophy } from 'lucide-react';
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
  onSubmitChicken: (matchId: string, subRound: number, chickenTenths: number) => Promise<void>;
}

const CLIFF_DURATION_MS = 3500; // Reaches 100.0% cliff at ~3.5 seconds

function formatPercent(tenths: number): string {
  return `${(tenths / 10).toFixed(1)}%`;
}

export function StudentChickenStopBattle({
  battle,
  myStudentId,
  myChoices,
  onSubmitChicken,
}: Props) {
  const prefersReducedMotion = useReducedMotion();
  const [phase, setPhase] = useState<'READY' | 'RUNNING' | 'LOCKED'>('READY');
  const [localTenths, setLocalTenths] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startPerfRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const currentTenthsRef = useRef<number>(0);
  const barFillRef = useRef<HTMLDivElement | null>(null);
  const percentTextRef = useRef<HTMLSpanElement | null>(null);
  const statusTextRef = useRef<HTMLDivElement | null>(null);
  const autoStoppedRef = useRef(false);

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
          typeof c.chickenTenths === 'number',
      )
    : undefined;

  const wonBattle =
    battle.status === BattleStatus.COMPLETED && battle.winnerStudentId === myStudentId;
  const lostBattle =
    battle.status === BattleStatus.COMPLETED && battle.winnerStudentId !== myStudentId;

  // Reset local state only when matchId/subRound actually changes (never on unrelated snapshots)
  useEffect(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    startPerfRef.current = null;
    currentTenthsRef.current = 0;
    autoStoppedRef.current = false;
    setPhase('READY');
    setLocalTenths(null);
    setError(null);
  }, [battle.battleId, activeMatchId, activeSubRound]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const commitTenths = async (tenths: number) => {
    if (!activeMatch || submitting) return;
    const clamped = Math.max(0, Math.min(SCHEMA_LIMITS.CHICKEN_MAX_TENTHS, Math.round(tenths)));
    setLocalTenths(clamped);
    setPhase('LOCKED');
    setSubmitting(true);
    setError(null);
    playConfirmSound();
    try {
      await onSubmitChicken(activeMatch.matchId, activeMatch.subRound, clamped);
      playRevealSound();
    } catch (err) {
      setError(err instanceof Error ? err.message : '記録の送信に失敗しました。');
      setPhase('READY');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStart = () => {
    if (phase !== 'READY' || mySubmittedChoice || submitting || !activeMatch) return;
    setError(null);
    playTapSound();
    currentTenthsRef.current = 0;
    autoStoppedRef.current = false;
    startPerfRef.current = performance.now();
    setPhase('RUNNING');

    const tick = () => {
      if (startPerfRef.current === null) return;
      const elapsed = performance.now() - startPerfRef.current;
      // Gentle acceleration curve: 100.0% (1000) at 3.5s, 130.0% (1300) at ~4.42s
      const ratio = Math.max(0, elapsed / CLIFF_DURATION_MS);
      const tenths = Math.min(
        SCHEMA_LIMITS.CHICKEN_MAX_TENTHS,
        Math.round(SCHEMA_LIMITS.CHICKEN_TARGET_TENTHS * Math.pow(ratio, 1.12)),
      );
      currentTenthsRef.current = tenths;

      if (percentTextRef.current) {
        percentTextRef.current.textContent = formatPercent(tenths);
      }
      if (barFillRef.current) {
        const widthPct = Math.min(100, (tenths / SCHEMA_LIMITS.CHICKEN_MAX_TENTHS) * 100);
        barFillRef.current.style.width = `${widthPct}%`;
        if (tenths > SCHEMA_LIMITS.CHICKEN_TARGET_TENTHS) {
          barFillRef.current.style.backgroundColor = '#BE123C';
        } else if (tenths >= 800) {
          barFillRef.current.style.backgroundColor = '#EA580C';
        } else {
          barFillRef.current.style.backgroundColor = '#0F766E';
        }
      }
      if (statusTextRef.current) {
        if (tenths > SCHEMA_LIMITS.CHICKEN_TARGET_TENTHS) {
          statusTextRef.current.textContent = 'ドボン！100.0%を超えました！';
        } else if (tenths >= 850) {
          statusTextRef.current.textContent = 'ギリギリ！今すぐストップ！';
        } else {
          statusTextRef.current.textContent = '100.0%の崖手前でストップしよう！';
        }
      }

      if (tenths >= SCHEMA_LIMITS.CHICKEN_MAX_TENTHS) {
        rafRef.current = null;
        startPerfRef.current = null;
        if (!autoStoppedRef.current) {
          autoStoppedRef.current = true;
          void commitTenths(SCHEMA_LIMITS.CHICKEN_MAX_TENTHS);
        }
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const handleStop = () => {
    if (phase !== 'RUNNING' || startPerfRef.current === null || submitting) return;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const elapsed = performance.now() - startPerfRef.current;
    startPerfRef.current = null;
    const ratio = Math.max(0, elapsed / CLIFF_DURATION_MS);
    const tenths = Math.min(
      SCHEMA_LIMITS.CHICKEN_MAX_TENTHS,
      Math.round(SCHEMA_LIMITS.CHICKEN_TARGET_TENTHS * Math.pow(ratio, 1.12)),
    );
    void commitTenths(tenths);
  };

  const recordedTenths = mySubmittedChoice?.chickenTenths ?? localTenths;
  const isMyBurst =
    recordedTenths !== null && recordedTenths > SCHEMA_LIMITS.CHICKEN_TARGET_TENTHS;
  const podium = activeMatch?.revealedGroupResults ?? [];
  const cliffMarkerLeftPct = (SCHEMA_LIMITS.CHICKEN_TARGET_TENTHS / SCHEMA_LIMITS.CHICKEN_MAX_TENTHS) * 100;

  return (
    <div className="surface-card rounded-3xl p-5 sm:p-6 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#EA580C]">
            <Flame className="w-4 h-4" />
            ギリギリチキン止め（全員一斉・度胸勝負）
          </div>
          <h2 className="font-display text-xl font-bold text-[#0F172A] mt-0.5">
            座席 {battle.targetSeatLabel} 争奪戦
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
            希望者 {battle.participantIds.length}名で一斉挑戦・100.0%を超えずに最も近い1名が獲得！
          </p>
        </div>

        {activeMatch?.deadlineMs && battle.status !== BattleStatus.COMPLETED && (
          <CountdownTimer deadlineMs={activeMatch.deadlineMs} label="目安" />
        )}
      </div>

      {error && (
        <div className="surface-clay rounded-2xl px-4 py-3 text-sm font-medium">{error}</div>
      )}

      {/* COMPLETED: Winner Banner + Ranked Podium */}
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
              {recordedTenths != null && (
                <div className="font-mono tabular-nums text-sm text-[#FEF3C7] font-bold">
                  あなたの記録：{formatPercent(recordedTenths)}
                  {isMyBurst ? '（全員ドボン最小オーバー勝ち）' : '（崖ギリギリ成功！）'}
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
              <div className="text-xs font-bold text-[#64748B]">
                全員のチキン止め結果（崖ライン 100.0%）
              </div>
              <div className="space-y-1.5">
                {podium.map((entry) => {
                  const isMe = entry.studentId === myStudentId;
                  const isWinner = entry.studentId === battle.winnerStudentId;
                  const burst = Boolean(entry.isBurst);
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
                      <div className="font-mono tabular-nums text-xs sm:text-sm shrink-0 text-right flex items-center gap-1.5">
                        {entry.submitted && entry.chickenTenths != null ? (
                          <>
                            <strong>{formatPercent(entry.chickenTenths)}</strong>
                            {burst ? (
                              <span className="rounded-md bg-[#FECDD3] text-[#9F1239] px-1.5 py-0.5 text-[10px] font-extrabold">
                                ドボン
                              </span>
                            ) : (
                              <span className="rounded-md bg-[#D9F5EE] text-[#0D524C] px-1.5 py-0.5 text-[10px] font-extrabold">
                                セーフ
                              </span>
                            )}
                          </>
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
          {mySubmittedChoice || (phase === 'LOCKED' && recordedTenths != null) ? (
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className={`${isMyBurst ? 'surface-clay' : 'surface-notice'} rounded-3xl p-6 text-center space-y-3`}
            >
              <div className="inline-flex items-center gap-1.5 text-sm font-extrabold">
                <CheckCircle2 className="w-5 h-5" />
                {isMyBurst ? 'ドボン！100.0%を超えました（記録送信済み）' : 'セーフ！記録を送信しました'}
              </div>
              {recordedTenths != null && (
                <div className="space-y-1">
                  <div className="font-mono tabular-nums text-4xl sm:text-5xl font-black text-[#0F172A]">
                    {formatPercent(recordedTenths)}
                  </div>
                  <div className="text-xs font-bold opacity-85">
                    {isMyBurst
                      ? '全員がドボンだった場合は、最も超過が小さい人が勝利します'
                      : `崖（100.0%）まであと ${((SCHEMA_LIMITS.CHICKEN_TARGET_TENTHS - recordedTenths) / 10).toFixed(1)}%！`}
                  </div>
                </div>
              )}
              <p className="text-xs opacity-80 leading-relaxed">
                他の参加者が止め終わると自動で勝者が発表されます（時間切れによる自動失格はありません）。
              </p>
            </motion.div>
          ) : (
            <div className="space-y-4">
              {/* Chicken Gauge Stage */}
              <div className="rounded-3xl bg-[#F4F6FA] p-5 sm:p-6 space-y-4">
                <div
                  ref={statusTextRef}
                  className="text-center text-xs sm:text-sm font-bold text-[#475569]"
                >
                  {phase === 'READY'
                    ? 'スタートを押すとゲージが伸びます。100.0%の崖手前で止めよう！'
                    : '100.0%の崖手前でストップしよう！'}
                </div>

                <div className="text-center font-mono tabular-nums text-5xl sm:text-6xl font-black text-[#0F172A] tracking-tight">
                  <span ref={percentTextRef}>0.0%</span>
                </div>

                {/* Horizontal Gauge with 100.0% Cliff Line */}
                <div className="space-y-1.5">
                  <div className="relative h-9 rounded-2xl bg-[#E2E7EF] overflow-hidden">
                    {/* Overshoot danger tint beyond 100% */}
                    <div
                      className="absolute top-0 bottom-0 right-0 bg-[#FECDD3]/80"
                      style={{ left: `${cliffMarkerLeftPct}%` }}
                    />
                    {/* Animated gauge fill */}
                    <div
                      ref={barFillRef}
                      className="absolute top-0 bottom-0 left-0 rounded-r-xl transition-colors duration-75"
                      style={{ width: '0%', backgroundColor: '#0F766E' }}
                    />
                    {/* 100.0% Cliff Marker */}
                    <div
                      className="absolute top-0 bottom-0 w-1 bg-[#0F172A]"
                      style={{ left: `${cliffMarkerLeftPct}%` }}
                    />
                  </div>
                  <div className="relative h-5 text-[11px] font-mono tabular-nums font-bold text-[#64748B]">
                    <span className="absolute left-0">0%</span>
                    <span
                      className="absolute -translate-x-1/2 text-[#0F172A] font-extrabold"
                      style={{ left: `${cliffMarkerLeftPct}%` }}
                    >
                      100.0% 崖
                    </span>
                    <span className="absolute right-0 text-[#9F1239]">ドボン</span>
                  </div>
                </div>
              </div>

              {phase === 'READY' ? (
                <button
                  type="button"
                  onClick={handleStart}
                  className="touch-manipulation select-none w-full min-h-[72px] rounded-2xl bg-[#0F766E] text-white text-lg sm:text-xl font-bold hover:bg-[#115E59] active:scale-[0.98] transition-all flex items-center justify-center gap-2.5 shadow-[0_6px_18px_rgba(15,118,110,0.2)]"
                >
                  <Play className="w-6 h-6 fill-current" />
                  ゲージスタート！
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleStop}
                  className="touch-manipulation select-none w-full min-h-[88px] rounded-2xl bg-[#EA580C] text-white text-xl sm:text-2xl font-black hover:bg-[#C2410C] active:scale-[0.97] transition-all flex items-center justify-center gap-3 shadow-[0_8px_22px_rgba(234,88,12,0.25)]"
                >
                  <Square className="w-6 h-6 fill-current" />
                  ストップ！！
                </button>
              )}

              <p className="text-center text-xs text-[#64748B]">
                チャンスは1回だけ。100.0%を0.1%でも超えるとドボンになります。
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
