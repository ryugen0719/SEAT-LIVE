import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, Clock, Layers, Sparkles, Trophy } from 'lucide-react';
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

const CARD_META: Record<number, { tag: string; accent: string }> = {
  1: { tag: '5に勝つ！', accent: 'border-rose-300 bg-rose-50/70 text-rose-900' },
  2: { tag: '通常', accent: 'border-slate-200 bg-white text-slate-900' },
  3: { tag: '通常', accent: 'border-slate-200 bg-white text-slate-900' },
  4: { tag: '強い', accent: 'border-slate-200 bg-white text-slate-900' },
  5: { tag: '最強(1に弱)', accent: 'border-amber-300 bg-amber-50/70 text-amber-950' },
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
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4">
      <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-slate-100">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-800">
            <Layers className="w-4 h-4" />
            数字カード心理戦（1は5に勝つ）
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

      {/* Always-visible rule reminder */}
      <div className="rounded-xl bg-[#F6F8F7] border border-slate-200 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
        <span>
          ルール：大きい数字が勝ち！ ただし <strong className="text-rose-700">「1」だけは「5」に勝つ！</strong>
        </span>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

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
          {giantKillingLast && (
            <div className="inline-block rounded-lg bg-amber-400/20 border border-amber-300/50 px-3 py-1 text-xs font-extrabold text-amber-200">
              ジャイアントキリング！ 1が5を撃破！
            </div>
          )}
          {lastMyMatch?.revealedCardA != null && lastMyMatch?.revealedCardB != null && (
            <div className="text-xs text-white/90 font-medium font-mono tabular-nums">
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
        <div className="rounded-2xl border border-slate-200 bg-[#F6F8F7] p-5 text-center space-y-2">
          <div className="text-lg font-extrabold text-slate-900">
            今回は座席 {battle.targetSeatLabel} を獲得できませんでした
          </div>
          {giantKillingLast && (
            <div className="text-xs font-extrabold text-rose-700">
              「1」が「5」を倒す大逆転が発生しました！
            </div>
          )}
          <p className="text-sm text-slate-600 leading-relaxed">
            次の希望受付（または最終ランダム割り当て）で新しい席が決まります。このままお待ちください。
          </p>
          {lastMyMatch?.revealedCardA != null && lastMyMatch?.revealedCardB != null && (
            <div className="pt-1 text-xs text-slate-500 font-mono tabular-nums">
              直前の対戦：{lastMyMatch.playerAName}［{lastMyMatch.revealedCardA}］ vs{' '}
              {lastMyMatch.playerBName}［{lastMyMatch.revealedCardB}］
            </div>
          )}
        </div>
      )}

      {!wonBattle && !lostBattle && !eliminated && !isMyActiveMatch && activeMatch && (
        <div className="rounded-xl border border-slate-200 bg-[#F6F8F7] p-5 text-center space-y-2">
          <Clock className="w-7 h-7 text-[#143B2E] mx-auto" />
          <div className="text-base font-extrabold text-slate-900">あなたの対戦順を待っています</div>
          <p className="text-sm font-semibold text-slate-700">
            現在の試合：{activeMatch.playerAName} vs {activeMatch.playerBName}
          </p>
          <p className="text-xs text-slate-500">
            順番が来ると自動でカード選択画面に切り替わります。
          </p>
        </div>
      )}

      {!wonBattle && !lostBattle && isMyActiveMatch && activeMatch && (
        <div className="space-y-4">
          <div className="rounded-xl bg-[#F6F8F7] border border-slate-200 p-4 text-center space-y-1.5">
            <div className="text-xs font-semibold text-slate-500">
              {activeMatch.bracketRound}回戦 · {activeMatch.subRound}本目
            </div>
            <div className="text-xl font-extrabold text-slate-900">
              <span className="text-xs font-bold text-slate-500 mr-1.5">VS</span>
              {opponentName}
            </div>
            {activeMatch.consecutiveDraws > 0 && activeMatch.revealedCardA != null && (
              <div className="mt-2 rounded-lg bg-amber-100 border border-amber-300 px-3 py-1.5 text-xs font-extrabold text-amber-950">
                引き分け（{activeMatch.consecutiveDraws}回目：お互いに［{activeMatch.revealedCardA}］）！もう一度選んでください
                {activeMatch.consecutiveDraws === 2 ? '（次で同数字は抽選決定）' : ''}
              </div>
            )}
          </div>

          {mySubmittedChoice && typeof mySubmittedChoice.cardNumber === 'number' ? (
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl border-2 border-[#143B2E]/35 bg-[#EDF5F1] p-6 text-center space-y-3"
            >
              <div className="w-16 h-20 rounded-xl bg-white border-2 border-[#143B2E]/30 flex flex-col items-center justify-center mx-auto text-[#143B2E] shadow-xs">
                <span className="font-mono text-3xl font-black tabular-nums">
                  {mySubmittedChoice.cardNumber}
                </span>
              </div>
              <div className="inline-flex items-center gap-1.5 text-base font-extrabold text-[#143B2E]">
                <CheckCircle2 className="w-5 h-5" />
                カード「{mySubmittedChoice.cardNumber}」を伏せて提出しました！
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                対戦相手が選ぶと同時にオープンされます（変更不可）。
              </p>
            </motion.div>
          ) : (
            <div className="space-y-3">
              <div className="text-center text-sm font-extrabold text-slate-800">
                出す数字カードを1枚タップしてください（送信後は変更不可）
              </div>
              <div className="grid grid-cols-5 gap-2 sm:gap-2.5">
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
                      className={`min-h-[112px] sm:min-h-[128px] rounded-2xl border-2 transition-all flex flex-col items-center justify-center gap-1.5 p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] active:scale-[0.95] ${
                        isSending
                          ? 'border-[#143B2E] bg-[#EDF5F1] text-[#143B2E]'
                          : `${meta.accent} hover:border-[#143B2E] disabled:opacity-50`
                      }`}
                    >
                      <span className="font-mono text-3xl sm:text-4xl font-black tabular-nums leading-none">
                        {num}
                      </span>
                      <span className="text-[10px] sm:text-xs font-extrabold leading-tight text-center">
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
