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
    <div className="bg-[#FFFFFF] border border-[#E4E4E7] p-5 sm:p-6 space-y-5">
      <div className="flex items-start justify-between gap-3 border-b border-[#E4E4E7] pb-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#52525B]">
            <Swords className="w-3.5 h-3.5 text-[#111111]" />
            席取りじゃんけん
          </div>
          <h2 className="text-xl font-bold text-[#111111] tracking-[-0.02em]">
            座席 {battle.targetSeatLabel} 争奪戦
          </h2>
          <p className="text-xs text-[#52525B] tabular-nums">
            対象 {battle.participantIds.length}名（
            {battle.participantIds.length > 2 ? 'トーナメント戦' : '1対1対戦'}）
          </p>
        </div>

        {activeMatch?.deadlineMs && isMyActiveMatch && (
          <CountdownTimer deadlineMs={activeMatch.deadlineMs} label="残り" />
        )}
      </div>

      {error && (
        <div className="surface-clay px-4 py-3 text-sm font-medium">{error}</div>
      )}

      {wonBattle && (
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-[#002FA7] text-white p-6 space-y-2.5"
        >
          <div className="inline-flex items-center gap-2 text-xs font-bold text-white/80">
            <Trophy className="w-4 h-4 text-white" />
            獲得決定
          </div>
          <div className="text-xl font-bold tracking-[-0.02em]">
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
        <div className="bg-[#F7F7F8] border border-[#E4E4E7] p-5 space-y-2">
          <div className="text-lg font-bold text-[#111111]">
            今回は座席 {battle.targetSeatLabel} を獲得できませんでした
          </div>
          <p className="text-sm text-[#52525B] leading-relaxed">
            次の希望受付（または最終ランダム割り当て）で新しい席が決まります。このままお待ちください。
          </p>
          {lastMyMatch?.revealedHandA && lastMyMatch?.revealedHandB && (
            <div className="pt-1 text-xs text-[#52525B]">
              直前の対戦：{lastMyMatch.playerAName}（{RPS_HAND_LABELS[lastMyMatch.revealedHandA]}） vs{' '}
              {lastMyMatch.playerBName}（{RPS_HAND_LABELS[lastMyMatch.revealedHandB]}）
            </div>
          )}
        </div>
      )}

      {!wonBattle && !lostBattle && !eliminated && !isMyActiveMatch && activeMatch && (
        <div className="bg-[#F7F7F8] border border-[#E4E4E7] p-5 space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#52525B]">
            <Clock className="w-4 h-4 text-[#111111]" />
            順番待ち
          </div>
          <div className="text-base font-bold text-[#111111]">
            あなたの対戦順を待っています
          </div>
          <p className="text-sm font-bold text-[#111111]">
            現在の試合：{activeMatch.playerAName} vs {activeMatch.playerBName}
          </p>
          <p className="text-xs text-[#52525B]">
            順番が来ると自動で選択画面に切り替わります。画面を閉じずにお待ちください。
          </p>
        </div>
      )}

      {!wonBattle && !lostBattle && isMyActiveMatch && activeMatch && (
        <div className="space-y-4">
          <div className="bg-[#F7F7F8] border border-[#E4E4E7] p-4 space-y-1.5">
            <div className="text-xs font-bold text-[#52525B] tabular-nums">
              {activeMatch.bracketRound}回戦 · {activeMatch.subRound}本目
            </div>
            <div className="text-xl font-bold text-[#111111] tracking-[-0.02em]">
              <span className="text-xs font-bold text-[#52525B] mr-2">VS</span>
              {opponentName}
            </div>
            {activeMatch.consecutiveDraws > 0 && activeMatch.revealedHandA && (
              <div className="mt-2 border-l-2 border-[#111111] bg-[#FFFFFF] px-3 py-2 text-xs font-bold text-[#111111]">
                あいこ（{activeMatch.consecutiveDraws}回目：お互いに
                {RPS_HAND_LABELS[activeMatch.revealedHandA]}）。もう一度選んでください
                {activeMatch.consecutiveDraws === 2 ? '（次であいこは抽選決定）' : ''}
              </div>
            )}
          </div>

          {mySubmittedChoice?.hand ? (
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="border border-[#002FA7] bg-[#EEF2FB] p-5"
            >
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 border border-[#002FA7] bg-[#FFFFFF] flex items-center justify-center text-[#002FA7] shrink-0">
                  <RpsHandIcon hand={mySubmittedChoice.hand} className="w-9 h-9" />
                </div>
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-base font-bold text-[#002FA7]">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    「{RPS_HAND_LABELS[mySubmittedChoice.hand]}」で送信完了
                  </div>
                  <p className="text-xs text-[#111111] leading-relaxed">
                    対戦相手の選択を待っています。両者が揃うと自動で勝敗が決まります（変更不可）。
                  </p>
                </div>
              </div>
            </motion.div>
          ) : (
            <div className="space-y-3">
              <div className="text-sm font-bold text-[#111111]">
                出す手を1つ選んでください（送信後は変更不可）
              </div>
              <div className="grid grid-cols-3 gap-px bg-[#E4E4E7] border border-[#E4E4E7]">
                {([RpsHand.ROCK, RpsHand.SCISSORS, RpsHand.PAPER] as const).map((hand) => {
                  const isSending = submittingHand === hand;
                  return (
                    <button
                      key={hand}
                      type="button"
                      disabled={submittingHand !== null}
                      onClick={() => handlePick(hand)}
                      className={`min-h-[120px] transition-colors flex flex-col items-center justify-center gap-2.5 p-3 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#002FA7] ${
                        isSending
                          ? 'bg-[#002FA7] text-white'
                          : 'bg-[#FFFFFF] text-[#111111] hover:bg-[#002FA7] hover:text-white disabled:opacity-50'
                      }`}
                    >
                      <RpsHandIcon hand={hand} className="w-11 h-11" />
                      <span className="text-base font-bold whitespace-nowrap">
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

      {battle.matches.length > 1 && (
        <div className="border-t border-[#E4E4E7] pt-4 space-y-2">
          <div className="text-xs font-bold text-[#52525B]">トーナメント進行</div>
          <div className="divide-y divide-[#E4E4E7] border border-[#E4E4E7] bg-[#FFFFFF]">
            {battle.matches.map((m) => (
              <div
                key={m.matchId}
                className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-[#111111]"
              >
                <span className="truncate">
                  <span className="tabular-nums font-bold text-[#52525B] mr-1.5">R{m.bracketRound}</span>
                  {m.playerAName ?? '—'}
                  {m.playerBName ? ` vs ${m.playerBName}` : '（不戦勝）'}
                </span>
                <span className="tabular-nums font-bold shrink-0 whitespace-nowrap text-[#52525B]">
                  {m.resolution === MatchResolution.BYE
                    ? '不戦勝'
                    : m.winnerId
                      ? `勝：${m.winnerId === m.playerAId ? m.playerAName : m.playerBName}`
                      : m.matchId === battle.currentMatchId
                        ? '進行中'
                        : '待機'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
