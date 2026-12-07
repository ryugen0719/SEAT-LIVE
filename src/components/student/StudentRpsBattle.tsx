import { useState } from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, Trophy, Swords } from 'lucide-react';
import {
  BattleChoice,
  BattleStatus,
  MatchResolution,
  RPS_HAND_LABELS,
  RpsHand,
  SeatBattle,
} from '../../engine/types';
import { CountdownTimer } from '../CountdownTimer';
import { playRevealSound, playTapSound } from '../../utils/sound';

interface Props {
  battle: SeatBattle;
  myStudentId: string;
  myChoices: BattleChoice[];
  onSubmitHand: (matchId: string, subRound: number, hand: RpsHand) => Promise<void>;
}

function HandSvg({ hand, className = 'w-10 h-10' }: { hand: RpsHand; className?: string }) {
  if (hand === RpsHand.ROCK) {
    return (
      <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
        <rect x="11" y="16" width="26" height="22" rx="10" stroke="currentColor" strokeWidth="3" />
        <path d="M17 16v-2a3 3 0 0 1 6 0v2M23 16v-3a3 3 0 0 1 6 0v3M29 17v-2a3 3 0 0 1 6 0v4" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <path d="M13 26c3-2 7-2 10 0" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  }
  if (hand === RpsHand.SCISSORS) {
    return (
      <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
        <path d="M18 24V10a3 3 0 0 1 6 0v14M25 24l4-13a3 3 0 1 1 5.7 1.8L31 25" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="12" y="23" width="24" height="16" rx="8" stroke="currentColor" strokeWidth="3" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <path d="M14 25V13a2.5 2.5 0 0 1 5 0v10M19 23V9a2.5 2.5 0 0 1 5 0v14M24 23V10a2.5 2.5 0 0 1 5 0v13M29 24V14a2.5 2.5 0 0 1 5 0v12" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <path d="M14 25v6a10 10 0 0 0 20 0v-5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function StudentRpsBattle({ battle, myStudentId, myChoices, onSubmitHand }: Props) {
  const [submittingHand, setSubmittingHand] = useState<RpsHand | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeMatch = battle.matches.find((m) => m.matchId === battle.currentMatchId) ?? null;
  const isMyActiveMatch =
    activeMatch !== null &&
    (activeMatch.playerAId === myStudentId || activeMatch.playerBId === myStudentId);

  const mySubmittedChoice = activeMatch
    ? myChoices.find(
        (c) =>
          c.battleId === battle.battleId &&
          c.matchId === activeMatch.matchId &&
          c.subRound === activeMatch.subRound &&
          c.studentId === myStudentId,
      )
    : undefined;

  // Check if student already won or lost in an earlier match of this tournament
  const myCompletedMatches = battle.matches.filter(
    (m) =>
      (m.playerAId === myStudentId || m.playerBId === myStudentId) &&
      m.resolution !== null,
  );
  const lastMyMatch = myCompletedMatches[myCompletedMatches.length - 1] ?? null;
  const eliminated =
    battle.status !== BattleStatus.COMPLETED &&
    !isMyActiveMatch &&
    lastMyMatch !== null &&
    lastMyMatch.winnerId !== myStudentId;

  const wonBattle =
    battle.status === BattleStatus.COMPLETED && battle.winnerStudentId === myStudentId;
  const lostBattle =
    battle.status === BattleStatus.COMPLETED && battle.winnerStudentId !== myStudentId;

  const handlePick = async (hand: RpsHand) => {
    if (!activeMatch || mySubmittedChoice || submittingHand) return;
    setError(null);
    playTapSound();
    setSubmittingHand(hand);
    try {
      await onSubmitHand(activeMatch.matchId, activeMatch.subRound, hand);
      playRevealSound();
    } catch (err) {
      setError(err instanceof Error ? err.message : '送信に失敗しました。再度お試しください。');
    } finally {
      setSubmittingHand(null);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#143B2E]">
            <Swords className="w-4 h-4" />
            席取りじゃんけん
          </div>
          <h2 className="text-xl font-bold text-slate-900 mt-1">
            座席 {battle.targetSeatLabel} 争奪戦
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            対象 {battle.participantIds.length}名（{battle.participantIds.length > 2 ? 'トーナメント形式' : '1対1対戦'}）
          </p>
        </div>

        {activeMatch?.deadlineMs && isMyActiveMatch && (
          <CountdownTimer deadlineMs={activeMatch.deadlineMs} label="残り" />
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Outcome Banner when Battle Finished */}
      {wonBattle && (
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          className="rounded-2xl bg-[#143B2E] text-white p-6 text-center space-y-2"
        >
          <Trophy className="w-10 h-10 mx-auto text-amber-300" />
          <div className="text-xl font-bold">勝利！座席 {battle.targetSeatLabel} を獲得しました</div>
          <p className="text-xs text-white/80">
            他の争奪戦が終わるまでこのままお待ちください。
          </p>
        </motion.div>
      )}

      {(lostBattle || eliminated) && (
        <div className="rounded-2xl border border-slate-200 bg-[#F6F8F7] p-6 text-center space-y-2">
          <div className="text-lg font-bold text-slate-900">
            今回は座席 {battle.targetSeatLabel} を獲得できませんでした
          </div>
          <p className="text-sm text-slate-600">
            未割り当て状態に戻りました。次の希望受付または最終ランダム割り当てをお待ちください。
          </p>
          {lastMyMatch?.revealedHandA && lastMyMatch?.revealedHandB && (
            <div className="pt-2 text-xs text-slate-500">
              直前の対戦：{lastMyMatch.playerAName}（{RPS_HAND_LABELS[lastMyMatch.revealedHandA]}） vs{' '}
              {lastMyMatch.playerBName}（{RPS_HAND_LABELS[lastMyMatch.revealedHandB]}）
            </div>
          )}
        </div>
      )}

      {/* Waiting for own turn in 3+ player tournament */}
      {!wonBattle && !lostBattle && !eliminated && !isMyActiveMatch && activeMatch && (
        <div className="rounded-xl border border-slate-200 bg-[#F6F8F7] p-5 text-center space-y-2">
          <div className="text-sm font-bold text-slate-900">あなたの対戦順を待っています</div>
          <p className="text-xs text-slate-600">
            現在の試合：{activeMatch.playerAName} vs {activeMatch.playerBName}
          </p>
          <p className="text-xs text-slate-500">
            順番が来ると自動的に選択画面に切り替わります。画面を閉じずにお待ちください。
          </p>
        </div>
      )}

      {/* Active Match Interactive Controls */}
      {!wonBattle && !lostBattle && isMyActiveMatch && activeMatch && (
        <div className="space-y-5">
          {/* Opponent Header */}
          <div className="rounded-xl bg-[#F6F8F7] border border-slate-200 p-4 text-center">
            <div className="text-xs text-slate-500">
              {activeMatch.bracketRound}回戦 · {activeMatch.subRound}本目
            </div>
            <div className="mt-1 text-lg font-bold text-slate-900">
              対戦相手：
              {activeMatch.playerAId === myStudentId
                ? activeMatch.playerBName
                : activeMatch.playerAName}
            </div>
            {activeMatch.consecutiveDraws > 0 && activeMatch.revealedHandA && (
              <div className="mt-2 text-xs font-semibold text-amber-800">
                あいこ（{activeMatch.consecutiveDraws}回目：お互いに
                {RPS_HAND_LABELS[activeMatch.revealedHandA]}）！もう一度選んでください
                {activeMatch.consecutiveDraws === 2 ? '（次であいこの場合は抽選決定）' : ''}
              </div>
            )}
          </div>

          {mySubmittedChoice ? (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl border border-[#143B2E]/30 bg-[#EDF5F1] p-6 text-center space-y-3"
            >
              <CheckCircle2 className="w-8 h-8 text-[#143B2E] mx-auto" />
              <div className="text-base font-bold text-[#143B2E]">
                「{RPS_HAND_LABELS[mySubmittedChoice.hand]}」で選択を確定しました
              </div>
              <p className="text-xs text-slate-600">
                対戦相手の選択を待っています。全員が提出すると一斉に公開されます（送信後の変更はできません）。
              </p>
            </motion.div>
          ) : (
            <div className="space-y-3">
              <div className="text-center text-sm font-semibold text-slate-800">
                出す手を1つ選んでください（確定後は変更不可）
              </div>
              <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                {([RpsHand.ROCK, RpsHand.SCISSORS, RpsHand.PAPER] as const).map((hand) => (
                  <button
                    key={hand}
                    type="button"
                    disabled={submittingHand !== null}
                    onClick={() => handlePick(hand)}
                    className="min-h-[108px] rounded-2xl border-2 border-slate-200 bg-white hover:border-[#143B2E] hover:bg-[#EDF5F1]/40 active:scale-[0.97] transition-all flex flex-col items-center justify-center gap-2 p-3 text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] disabled:opacity-50"
                  >
                    <HandSvg hand={hand} className="w-10 h-10 text-[#143B2E]" />
                    <span className="text-base font-bold">{RPS_HAND_LABELS[hand]}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tournament Progress Summary */}
      {battle.matches.length > 1 && (
        <div className="pt-3 border-t border-slate-100 space-y-1.5">
          <div className="text-xs font-semibold text-slate-500">トーナメント進行</div>
          {battle.matches.map((m) => (
            <div key={m.matchId} className="flex items-center justify-between text-xs text-slate-600">
              <span>
                R{m.bracketRound}: {m.playerAName ?? '—'}
                {m.playerBName ? ` vs ${m.playerBName}` : '（不戦勝）'}
              </span>
              <span className="tabular-nums">
                {m.resolution === MatchResolution.BYE
                  ? '不戦勝'
                  : m.winnerId
                    ? `勝: ${m.winnerId === m.playerAId ? m.playerAName : m.playerBName}`
                    : m.matchId === battle.currentMatchId
                      ? '進行中'
                      : '待機'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
