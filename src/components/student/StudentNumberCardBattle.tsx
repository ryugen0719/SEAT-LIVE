import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, Clock, Layers, Trophy } from 'lucide-react';
import { isGiantKilling } from '../../engine/rps';
import {
  BattleChoice,
  BattleStatus,
  MatchResolution,
  SeatBattle,
} from '../../engine/types';
import { CountdownTimer } from '../CountdownTimer';
import { playRevealSound, playTapSound } from '../../utils/sound';

interface Props {
  battle: SeatBattle;
  myStudentId: string;
  myChoices: BattleChoice[];
  onSubmitCard: (matchId: string, subRound: number, cardNumber: number) => Promise<void>;
}

const CARD_META: Record<number, { tag: string; isSpecial: boolean }> = {
  1: { tag: '5に勝つ', isSpecial: true },
  2: { tag: '通常', isSpecial: false },
  3: { tag: '通常', isSpecial: false },
  4: { tag: '強い', isSpecial: false },
  5: { tag: '1に弱い', isSpecial: true },
};

export function StudentNumberCardBattle({ battle, myStudentId, myChoices, onSubmitCard }: Props) {
  const prefersReducedMotion = useReducedMotion();
  const [submittingCard, setSubmittingCard] = useState<number | null>(null);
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
          c.studentId === myStudentId &&
          typeof c.cardNumber === 'number',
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

  const handlePick = async (cardNumber: number) => {
    if (!activeMatch || mySubmittedChoice || submittingCard !== null) return;
    setError(null);
    playTapSound();
    setSubmittingCard(cardNumber);
    try {
      await onSubmitCard(activeMatch.matchId, activeMatch.subRound, cardNumber);
      playRevealSound();
    } catch (err) {
      setError(err instanceof Error ? err.message : '送信に失敗しました。再度お試しください。');
    } finally {
      setSubmittingCard(null);
    }
  };

  const giantKillingLast = isGiantKilling(lastMyMatch?.revealedCardA, lastMyMatch?.revealedCardB);

  return (
    <div className="bg-[#FFFFFF] border border-[#E4E4E7] p-5 sm:p-6 space-y-5">
      <div className="flex items-start justify-between gap-3 border-b border-[#E4E4E7] pb-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#52525B]">
            <Layers className="w-3.5 h-3.5 text-[#111111]" />
            数字カード心理戦（1は5に勝つ）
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

      <div className="border-l-2 border-[#002FA7] bg-[#F7F7F8] px-4 py-3 text-xs sm:text-sm font-medium text-[#111111]">
        大きい数字が勝ち。ただし <strong className="text-[#002FA7]">「1」だけは「5」に勝つ</strong> ルールです。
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
          {giantKillingLast && (
            <div className="inline-block border border-white/40 px-2.5 py-1 text-xs font-bold text-white">
              ジャイアントキリング（1が5を撃破）
            </div>
          )}
          {lastMyMatch?.revealedCardA != null && lastMyMatch?.revealedCardB != null && (
            <div className="text-xs text-white/90 font-medium tabular-nums">
              {lastMyMatch.playerAName}［{lastMyMatch.revealedCardA}］ vs{' '}
              {lastMyMatch.playerBName}［{lastMyMatch.revealedCardB}］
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
          {giantKillingLast && (
            <div className="text-xs font-bold text-[#002FA7]">
              「1」が「5」を倒す逆転が発生しました。
            </div>
          )}
          <p className="text-sm text-[#52525B] leading-relaxed">
            次の希望受付（または最終ランダム割り当て）で新しい席が決まります。このままお待ちください。
          </p>
          {lastMyMatch?.revealedCardA != null && lastMyMatch?.revealedCardB != null && (
            <div className="pt-1 text-xs text-[#52525B] tabular-nums">
              直前の対戦：{lastMyMatch.playerAName}［{lastMyMatch.revealedCardA}］ vs{' '}
              {lastMyMatch.playerBName}［{lastMyMatch.revealedCardB}］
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
            順番が来ると自動でカード選択画面に切り替わります。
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
            {activeMatch.consecutiveDraws > 0 && activeMatch.revealedCardA != null && (
              <div className="mt-2 border-l-2 border-[#111111] bg-[#FFFFFF] px-3 py-2 text-xs font-bold text-[#111111]">
                引き分け（{activeMatch.consecutiveDraws}回目：お互いに［{activeMatch.revealedCardA}］）。もう一度選んでください
                {activeMatch.consecutiveDraws === 2 ? '（次で同数字は抽選決定）' : ''}
              </div>
            )}
          </div>

          {mySubmittedChoice && typeof mySubmittedChoice.cardNumber === 'number' ? (
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="border border-[#002FA7] bg-[#EEF2FB] p-5 space-y-3"
            >
              <div className="flex items-center gap-4">
                <div className="w-14 h-16 border border-[#002FA7] bg-[#FFFFFF] flex items-center justify-center text-[#002FA7] shrink-0">
                  <span className="text-3xl font-bold tabular-nums leading-none">
                    {mySubmittedChoice.cardNumber}
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-base font-bold text-[#002FA7]">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    カード「{mySubmittedChoice.cardNumber}」を伏せて提出しました
                  </div>
                  <p className="text-xs text-[#111111] leading-relaxed">
                    対戦相手が選ぶと同時に公開されます（変更不可）。
                  </p>
                </div>
              </div>
            </motion.div>
          ) : (
            <div className="space-y-3">
              <div className="text-sm font-bold text-[#111111]">
                出す数字カードを1枚選んでください（送信後は変更不可）
              </div>
              <div className="grid grid-cols-5 gap-px bg-[#E4E4E7] border border-[#E4E4E7]">
                {[1, 2, 3, 4, 5].map((num) => {
                  const meta = CARD_META[num];
                  const isSending = submittingCard === num;
                  return (
                    <button
                      key={num}
                      type="button"
                      disabled={submittingCard !== null}
                      onClick={() => handlePick(num)}
                      aria-label={`数字カード ${num}（${meta.tag}）を出す`}
                      className={`min-h-[112px] sm:min-h-[124px] transition-colors flex flex-col items-center justify-center gap-1.5 p-2 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#002FA7] ${
                        isSending
                          ? 'bg-[#002FA7] text-white'
                          : meta.isSpecial
                            ? 'bg-[#F7F7F8] hover:bg-[#002FA7] hover:text-white text-[#111111] disabled:opacity-50'
                            : 'bg-[#FFFFFF] hover:bg-[#002FA7] hover:text-white text-[#111111] disabled:opacity-50'
                      }`}
                    >
                      <span className="text-3xl sm:text-4xl font-bold tabular-nums leading-none">
                        {num}
                      </span>
                      <span
                        className={`text-xs font-bold leading-tight whitespace-nowrap ${
                          isSending ? 'text-white/90' : meta.isSpecial ? 'text-[#002FA7] group-hover:text-white' : 'text-[#52525B]'
                        }`}
                      >
                        {isSending ? '送信中' : meta.tag}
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
