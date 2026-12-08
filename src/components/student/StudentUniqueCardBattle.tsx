import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, Crown, RefreshCw, Sparkles, Trophy } from 'lucide-react';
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
  onSubmitCard: (matchId: string, subRound: number, cardNumber: number) => Promise<void>;
}

const CARDS = [1, 2, 3, 4, 5, 6] as const;

export function StudentUniqueCardBattle({
  battle,
  myStudentId,
  myChoices,
  onSubmitCard,
}: Props) {
  const prefersReducedMotion = useReducedMotion();
  const [selectedCard, setSelectedCard] = useState<number | null>(null);
  const [localSubmittedCard, setLocalSubmittedCard] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeMatch =
    battle.matches.find((m) => m.matchId === battle.currentMatchId) ?? battle.matches[0] ?? null;
  const activeMatchId = activeMatch?.matchId ?? null;
  const activeSubRound = activeMatch?.subRound ?? 1;
  const isDuel = battle.participantIds.length === 2;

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

  const wonBattle =
    battle.status === BattleStatus.COMPLETED && battle.winnerStudentId === myStudentId;
  const lostBattle =
    battle.status === BattleStatus.COMPLETED && battle.winnerStudentId !== myStudentId;

  // Reset local selection cleanly whenever a rematch subRound starts
  useEffect(() => {
    setSelectedCard(null);
    setLocalSubmittedCard(null);
    setError(null);
  }, [battle.battleId, activeMatchId, activeSubRound]);

  const handleConfirm = async () => {
    if (!activeMatch || selectedCard === null || submitting || mySubmittedChoice) return;
    setSubmitting(true);
    setError(null);
    playConfirmSound();
    try {
      await onSubmitCard(activeMatch.matchId, activeMatch.subRound, selectedCard);
      setLocalSubmittedCard(selectedCard);
      playRevealSound();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'カードの送信に失敗しました。');
    } finally {
      setSubmitting(false);
    }
  };

  const submittedCard = mySubmittedChoice?.cardNumber ?? localSubmittedCard;
  const podium = activeMatch?.revealedGroupResults ?? [];
  const isRematch = battle.status !== BattleStatus.COMPLETED && activeSubRound > 1;

  return (
    <div className="surface-card rounded-3xl p-5 sm:p-6 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#FF6B00]">
            <Crown className="w-4 h-4" />
            かぶるな！数字勝負
          </div>
          <h2 className="font-display text-xl font-bold text-[#10243E] mt-0.5">
            座席 {battle.targetSeatLabel} 争奪戦
          </h2>
          <p className="text-xs text-[#7A90A6] mt-0.5 tabular-nums">
            希望者 {battle.participantIds.length}名 · 第 {activeSubRound} 戦
          </p>
        </div>

        {activeMatch?.deadlineMs && battle.status !== BattleStatus.COMPLETED && (
          <CountdownTimer deadlineMs={activeMatch.deadlineMs} label="目安" />
        )}
      </div>

      {/* Clear Auto-Switched Rule Banner */}
      <div className="rounded-2xl bg-[#D6F0FF] px-4 py-3 text-xs sm:text-sm text-[#005EA8] font-bold leading-relaxed flex items-start gap-2">
        <Sparkles className="w-4 h-4 shrink-0 mt-0.5 text-[#0095FF]" />
        <span>
          {isDuel
            ? '2人対決ルール：大きい数字が勝ち！ただし「1」だけは「6」に勝つ下剋上あり！'
            : `3人以上ルール：誰とも被らなかった中で「一番大きい数字」の1名が勝ち！（同じ数字はドボン）`}
        </span>
      </div>

      {isRematch && (
        <div className="surface-warm rounded-2xl px-4 py-3 text-xs sm:text-sm font-bold text-[#9A3D00] flex items-center gap-2">
          <RefreshCw className="w-4 h-4 shrink-0" />
          <span>
            前の戦いは全員被り（引き分け）！もう一度カードを選び直そう！（第 {activeSubRound} 戦）
          </span>
        </div>
      )}

      {error && (
        <div className="surface-clay rounded-2xl px-4 py-3 text-sm font-medium">{error}</div>
      )}

      {/* COMPLETED: Winner Banner + Card Reveal */}
      {battle.status === BattleStatus.COMPLETED && (
        <div className="space-y-4">
          {wonBattle ? (
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              className="rounded-3xl bg-[#00B894] text-white p-6 text-center space-y-2 shadow-[0_8px_24px_rgba(0,184,148,0.2)]"
            >
              <Trophy className="w-10 h-10 mx-auto text-[#FFF4BF]" />
              <div className="font-display text-xl font-bold">
                読み勝ち！座席 {battle.targetSeatLabel} を獲得しました
              </div>
              {submittedCard != null && (
                <div className="font-mono tabular-nums text-sm text-[#FFF4BF] font-bold">
                  あなたの選んだカード：【 {submittedCard} 】
                </div>
              )}
            </motion.div>
          ) : lostBattle ? (
            <div className="rounded-3xl bg-[#FAFDFE] p-5 text-center space-y-1.5">
              <div className="font-display text-lg font-bold text-[#10243E]">
                今回は座席 {battle.targetSeatLabel} を獲得できませんでした
              </div>
              <p className="text-xs sm:text-sm text-[#4A627A]">
                次の希望受付（または最終ランダム割り当て）で新しい席が決まります。
              </p>
            </div>
          ) : null}

          {podium.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-[#7A90A6]">全員のオープン結果</div>
              <div className="space-y-1.5">
                {podium.map((entry) => {
                  const isMe = entry.studentId === myStudentId;
                  const isWinner = entry.studentId === battle.winnerStudentId;
                  return (
                    <div
                      key={entry.studentId}
                      className={`rounded-2xl px-4 py-3 flex items-center justify-between gap-2 text-sm ${
                        isWinner
                          ? 'bg-[#D2FAEE] font-extrabold text-[#006B56]'
                          : isMe
                            ? 'bg-[#D6F0FF] font-bold text-[#005EA8]'
                            : 'bg-[#FAFDFE] text-[#4A627A]'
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
                      <div className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums">
                        {entry.submitted && entry.cardNumber != null ? (
                          <>
                            <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-white/90 text-[#10243E] text-base font-black">
                              {entry.cardNumber}
                            </span>
                            {entry.isGiantKilling ? (
                              <span className="rounded-md bg-[#FFF4BF] text-[#9A3D00] px-1.5 py-0.5 text-[10px] font-extrabold">
                                下剋上！
                              </span>
                            ) : entry.wonByTiebreak ? (
                              <span className="rounded-md bg-[#D6F0FF] text-[#005EA8] px-1.5 py-0.5 text-[10px] font-extrabold">
                                抽選勝利
                              </span>
                            ) : entry.isUniqueCard ? (
                              <span className="rounded-md bg-[#D2FAEE] text-[#006B56] px-1.5 py-0.5 text-[10px] font-extrabold">
                                {isWinner ? '単独トップ' : 'かぶりなし'}
                              </span>
                            ) : (
                              <span className="rounded-md bg-[#FFC2D4] text-[#A6143C] px-1.5 py-0.5 text-[10px] font-extrabold">
                                被り
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-xs text-[#7A90A6]">未提出</span>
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
          {submittedCard != null ? (
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="surface-notice rounded-3xl p-6 text-center space-y-3"
            >
              <div className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#006B56]">
                <CheckCircle2 className="w-5 h-5" />
                カード【 {submittedCard} 】を伏せて提出しました！
              </div>
              <div className="mx-auto w-20 h-24 rounded-2xl bg-[#00B894] text-white flex flex-col items-center justify-center shadow-[0_8px_20px_rgba(0,184,148,0.22)]">
                <span className="text-[10px] font-bold text-[#FFF4BF]">お宝カード</span>
                <span className="font-mono tabular-nums text-4xl font-black">{submittedCard}</span>
              </div>
              <p className="text-xs text-[#006B56]/80 leading-relaxed">
                全員が選び終わると一斉オープンして結果が決まります（時間切れ自動失格はありません）。
              </p>
            </motion.div>
          ) : (
            <div className="space-y-4">
              <div
                className="grid grid-cols-3 gap-2.5 sm:gap-3"
                role="radiogroup"
                aria-label="お宝カードを選択"
              >
                {CARDS.map((card) => {
                  const isSelected = selectedCard === card;
                  const subLabel = isDuel
                    ? card === 1
                      ? '6に勝つ！'
                      : card === 6
                        ? '最強(1に弱い)'
                        : 'カード'
                    : card === SCHEMA_LIMITS.UNIQUE_CARD_MAX
                      ? '最強・人気'
                      : card === 1
                        ? '穴場カード'
                        : 'お宝';
                  return (
                    <button
                      key={card}
                      type="button"
                      onClick={() => {
                        playTapSound();
                        setSelectedCard(card);
                      }}
                      className={`touch-manipulation select-none rounded-2xl min-h-[86px] sm:min-h-[96px] p-3 flex flex-col items-center justify-center gap-1 transition-all active:scale-[0.96] ${
                        isSelected
                          ? 'bg-[#00B894] text-white shadow-[0_8px_20px_rgba(0,184,148,0.22)] scale-[1.02]'
                          : 'bg-[#FAFDFE] text-[#10243E] hover:bg-[#D6F0FF]'
                      }`}
                    >
                      <span className="font-mono tabular-nums text-3xl sm:text-4xl font-black leading-none">
                        {card}
                      </span>
                      <span
                        className={`text-[10px] sm:text-[11px] font-bold ${
                          isSelected ? 'text-[#FFF4BF]' : 'text-[#7A90A6]'
                        }`}
                      >
                        {subLabel}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={selectedCard === null || submitting}
                onClick={() => void handleConfirm()}
                className="toy-btn-blue touch-manipulation select-none w-full min-h-[64px] rounded-2xl text-lg font-extrabold disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {submitting
                  ? '送信中...'
                  : selectedCard !== null
                    ? `カード【 ${selectedCard} 】で勝負する！`
                    : '1〜6のカードをタップして選択'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
