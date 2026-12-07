import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, Trophy, Swords, Clock } from 'lucide-react';
import {
  BattleChoice,
  BattleStatus,
  MatchResolution,
  RPS_HAND_LABELS,
  RpsHand,
  SeatBattle,
} from '../../engine/types';
import { CountdownTimer } from '../CountdownTimer';
import { RpsHandIcon } from '../RpsHandIcon';
import { playRevealSound, playTapSound } from '../../utils/sound';

interface Props {
  battle: SeatBattle;
  myStudentId: string;
  myChoices: BattleChoice[];
  onSubmitHand: (matchId: string, subRound: number, hand: RpsHand) => Promise<void>;
}

export function StudentRpsBattle({ battle, myStudentId, myChoices, onSubmitHand }: Props) {
  const prefersReducedMotion = useReducedMotion();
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

  const opponentName =
    activeMatch && isMyActiveMatch
      ? activeMatch.playerAId === myStudentId
        ? activeMatch.playerBName
        : activeMatch.playerAName
      : null;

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
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4">
      <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-slate-100">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-800">
            <Swords className="w-4 h-4" />
            席取りじゃんけん
          </div>
          <h2 className="text-xl font-extrabold text-slate-900 mt-0.5">
            座席 {battle.targetSeatLabel} 争奪戦
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            対象 {battle.participantIds.length}名（
            {battle.participantIds.length > 2 ? 'トーナメント戦' : '1対1対戦'}）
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
          initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          className="rounded-2xl bg-[#143B2E] text-white p-6 text-center space-y-2.5"
        >
          <Trophy className="w-11 h-11 mx-auto text-amber-300" />
          <div className="text-xl font-extrabold">
            勝利！座席 {battle.targetSeatLabel} を獲得しました
          </div>
          {lastMyMatch?.revealedHandA && lastMyMatch?.revealedHandB && (
            <div className="text-xs text-white/90 font-medium">
              {lastMyMatch.playerAName}（{RPS_HAND_LABELS[lastMyMatch.revealedHandA]}） vs{' '}
              {lastMyMatch.playerBName}（{RPS_HAND_LABELS[lastMyMatch.revealedHandB]}）
            </div>
          )}
          <p className="text-xs text-white/80">
            他の争奪戦が終わるまでこのままお待ちください。
          </p>
        </motion.div>
      )}

      {(lostBattle || eliminated) && (
        <div className="rounded-2xl border border-slate-200 bg-[#F6F8F7] p-5 text-center space-y-2">
          <div className="text-lg font-extrabold text-slate-900">
            今回は座席 {battle.targetSeatLabel} を獲得できませんでした
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            次の希望受付（または最終ランダム割り当て）で新しい席が決まります。このままお待ちください。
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
          <Clock className="w-7 h-7 text-[#143B2E] mx-auto" />
          <div className="text-base font-extrabold text-slate-900">あなたの対戦順を待っています</div>
          <p className="text-sm font-semibold text-slate-700">
            現在の試合：{activeMatch.playerAName} vs {activeMatch.playerBName}
          </p>
          <p className="text-xs text-slate-500">
            順番が来ると自動で選択画面に切り替わります。画面を閉じずにお待ちください。
          </p>
        </div>
      )}

      {/* Active Match Interactive Controls */}
      {!wonBattle && !lostBattle && isMyActiveMatch && activeMatch && (
        <div className="space-y-4">
          {/* High-Contrast Opponent Card */}
          <div className="rounded-xl bg-[#F6F8F7] border border-slate-200 p-4 text-center space-y-1.5">
            <div className="text-xs font-semibold text-slate-500">
              {activeMatch.bracketRound}回戦 · {activeMatch.subRound}本目
            </div>
            <div className="text-xl font-extrabold text-slate-900">
              <span className="text-xs font-bold text-slate-500 mr-1.5">VS</span>
              {opponentName}
            </div>
            {activeMatch.consecutiveDraws > 0 && activeMatch.revealedHandA && (
              <div className="mt-2 rounded-lg bg-amber-100 border border-amber-300 px-3 py-1.5 text-xs font-extrabold text-amber-950">
                あいこ（{activeMatch.consecutiveDraws}回目：お互いに
                {RPS_HAND_LABELS[activeMatch.revealedHandA]}）！もう一度選んでください
                {activeMatch.consecutiveDraws === 2 ? '（次であいこは抽選決定）' : ''}
              </div>
            )}
          </div>

          {mySubmittedChoice?.hand ? (
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl border-2 border-[#143B2E]/35 bg-[#EDF5F1] p-6 text-center space-y-3"
            >
              <div className="w-16 h-16 rounded-2xl bg-white border border-[#143B2E]/20 flex items-center justify-center mx-auto text-[#143B2E]">
                <RpsHandIcon hand={mySubmittedChoice.hand} className="w-11 h-11" />
              </div>
              <div className="inline-flex items-center gap-1.5 text-base font-extrabold text-[#143B2E]">
                <CheckCircle2 className="w-5 h-5" />
                「{RPS_HAND_LABELS[mySubmittedChoice.hand]}」で送信完了！
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                対戦相手の選択を待っています。両者が揃うと自動で勝敗が決まります（変更不可）。
              </p>
            </motion.div>
          ) : (
            <div className="space-y-3">
              <div className="text-center text-sm font-extrabold text-slate-800">
                出す手を1つタップしてください（送信後は変更不可）
              </div>
              <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                {([RpsHand.ROCK, RpsHand.SCISSORS, RpsHand.PAPER] as const).map((hand) => {
                  const isSending = submittingHand === hand;
                  return (
                    <button
                      key={hand}
                      type="button"
                      disabled={submittingHand !== null}
                      onClick={() => handlePick(hand)}
                      className={`min-h-[124px] rounded-2xl border-2 transition-all flex flex-col items-center justify-center gap-2.5 p-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] active:scale-[0.95] ${
                        isSending
                          ? 'border-[#143B2E] bg-[#EDF5F1] text-[#143B2E]'
                          : 'border-slate-200 bg-white text-slate-900 hover:border-[#143B2E] hover:bg-[#EDF5F1]/40 disabled:opacity-50'
                      }`}
                    >
                      <RpsHandIcon hand={hand} className="w-12 h-12 text-[#143B2E]" />
                      <span className="text-base sm:text-lg font-extrabold">
                        {isSending ? '送信中' : RPS_HAND_LABELS[hand]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tournament Progress Summary */}
      {battle.matches.length > 1 && (
        <div className="pt-3 border-t border-slate-100 space-y-1.5">
          <div className="text-xs font-bold text-slate-500">トーナメント進行</div>
          {battle.matches.map((m) => (
            <div
              key={m.matchId}
              className="flex items-center justify-between text-xs text-slate-600"
            >
              <span>
                R{m.bracketRound}: {m.playerAName ?? '—'}
                {m.playerBName ? ` vs ${m.playerBName}` : '（不戦勝）'}
              </span>
              <span className="tabular-nums font-medium">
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
