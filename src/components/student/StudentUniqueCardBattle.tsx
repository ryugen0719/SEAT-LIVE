import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, Crown, RefreshCw, Sparkles, Trophy } from 'lucide-react';
import {
  BattleChoice,
  BattleStatus,
  GroupMatchResultEntry,
  MatchResolution,
  MatchStatus,
  MiniGameType,
  SCHEMA_LIMITS,
  SeatBattle,
} from '../../engine/types';
import { computeCloseMarginCallout, getGodRecordBadge } from '../../utils/battleReveal';
import {
  playCardFlipSound,
  playCollideStampSound,
  playConfirmSound,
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
  onSubmitCard: (matchId: string, subRound: number, cardNumber: number) => Promise<void>;
}

const CARDS = Array.from(
  { length: SCHEMA_LIMITS.UNIQUE_CARD_MAX - SCHEMA_LIMITS.UNIQUE_CARD_MIN + 1 },
  (_, idx) => SCHEMA_LIMITS.UNIQUE_CARD_MIN + idx,
);

/**
 * Playful card-flip reveal grid for Unique Card ("かぶるな！数字勝負"):
 * Cards flip face-up, collided cards get a tilted "カブリ！" stamp,
 * and the winning card gets a bouncing Crown!
 */
function UniqueCardFlipDeck({
  results,
  myStudentId,
  winnerStudentId,
  isCollisionPreview = false,
}: {
  results: GroupMatchResultEntry[];
  myStudentId: string;
  winnerStudentId: string | null;
  isCollisionPreview?: boolean;
}) {
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    const submitted = results.filter((r) => r.submitted && r.cardNumber != null);
    submitted.forEach((entry, idx) => {
      playCardFlipSound(idx * 0.08);
      if (!entry.isUniqueCard) {
        playCollideStampSound(idx * 0.08 + 0.16);
      }
    });
  }, [results]);

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
      {results.map((entry, idx) => {
        const isMe = entry.studentId === myStudentId;
        const isWinner = !isCollisionPreview && entry.studentId === winnerStudentId;
        const isCollided = entry.submitted && entry.cardNumber != null && !entry.isUniqueCard;
        return (
          <motion.div
            key={`${entry.studentId}_${entry.cardNumber ?? 'none'}`}
            initial={
              prefersReducedMotion
                ? false
                : { opacity: 0, rotateY: 160, scale: 0.85 }
            }
            animate={{ opacity: 1, rotateY: 0, scale: 1 }}
            transition={{
              duration: 0.42,
              delay: prefersReducedMotion ? 0 : idx * 0.08,
              type: 'spring',
              stiffness: 240,
              damping: 20,
            }}
            className={`relative rounded-2xl p-3 border-2 flex flex-col items-center justify-center gap-1 overflow-hidden ${
              isWinner
                ? 'bg-[#E3FCF4] border-[#00B894] shadow-[0_6px_16px_rgba(0,184,148,0.22)]'
                : isCollided
                  ? 'bg-[#FFF0F4] border-[#FF3B6B]/45'
                  : isMe
                    ? 'bg-[#EAF7FF] border-[#0095FF]/40'
                    : 'bg-white border-[#DCEBF7]'
            }`}
          >
            {/* Winner bouncing crown */}
            {isWinner && (
              <motion.div
                initial={prefersReducedMotion ? false : { y: -14, scale: 0.5, opacity: 0 }}
                animate={{ y: 0, scale: 1, opacity: 1 }}
                transition={{ delay: prefersReducedMotion ? 0 : idx * 0.08 + 0.25, type: 'spring' }}
                className="w-7 h-7 rounded-full bg-[#FFD000] text-[#10243E] flex items-center justify-center shadow-[0_2px_0_#D99B00]"
              >
                <Crown className="w-4 h-4" />
              </motion.div>
            )}

            {/* Giant Number */}
            <div
              className={`font-display text-3xl font-extrabold font-mono leading-none ${
                isWinner
                  ? 'text-[#006B56]'
                  : isCollided
                    ? 'text-[#D92350]/65'
                    : 'text-[#10243E]'
              }`}
            >
              {entry.submitted && entry.cardNumber != null ? entry.cardNumber : '—'}
            </div>

            {/* Player Name */}
            <div className="text-[11px] font-extrabold text-[#10243E] truncate max-w-full">
              {entry.displayName}
              {isMe ? '（自分）' : ''}
            </div>

            {/* Status label */}
            <div className="text-[10px] font-extrabold">
              {entry.isGiantKilling ? (
                <span className="text-[#D92350]">下剋上！</span>
              ) : isWinner ? (
                <span className="text-[#006B56]">
                  {entry.wonByTiebreak ? '抽選勝利' : '単独勝利！'}
                </span>
              ) : isCollided ? (
                <span className="text-[#D92350]">カブリ…</span>
              ) : entry.submitted ? (
                <span className="text-[#4A627A]">単独セーフ</span>
              ) : (
                <span className="text-[#7A90A6]">未提出</span>
              )}
            </div>

            {/* Tilted "カブリ！" stamp on collided cards */}
            {isCollided && (
              <motion.div
                initial={prefersReducedMotion ? false : { scale: 2.2, opacity: 0, rotate: -18 }}
                animate={{ scale: 1, opacity: 1, rotate: -12 }}
                transition={{
                  delay: prefersReducedMotion ? 0 : idx * 0.08 + 0.22,
                  type: 'spring',
                  stiffness: 380,
                  damping: 22,
                }}
                className="pointer-events-none absolute top-2 right-1.5 px-1.5 py-0.5 rounded-md border-2 border-[#FF3B6B] bg-white/90 text-[#D92350] text-[10px] font-extrabold tracking-tight shadow-xs"
              >
                カブリ！
              </motion.div>
            )}
          </motion.div>
        );
      })}
    </div>
  );
}

export function StudentUniqueCardBattle({
  battle,
  myStudentId,
  myChoices,
  onSubmitCard,
}: Props) {
  const prefersReducedMotion = useReducedMotion();
  const activeMatch =
    battle.matches.find((m) => m.matchId === battle.currentMatchId) ??
    battle.matches[battle.matches.length - 1] ??
    null;

  const [selectedCard, setSelectedCard] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const completedKey =
    battle.status === BattleStatus.COMPLETED && activeMatch
      ? `${battle.battleId}_${activeMatch.matchId}_done`
      : null;
  const iWon = battle.winnerStudentId === myStudentId;
  const { isRevealing, skipReveal } = useBattleRevealDrama(completedKey, iWon);

  useEffect(() => {
    setSelectedCard(null);
    setError(null);
  }, [activeMatch?.matchId, activeMatch?.subRound]);

  const handleConfirm = async () => {
    if (!activeMatch || selectedCard === null || submitting || mySubmittedChoice) return;
    setSubmitting(true);
    setError(null);
    playConfirmSound();
    try {
      await onSubmitCard(activeMatch.matchId, activeMatch.subRound, selectedCard);
    } catch (err) {
      setError(err instanceof Error ? err.message : '送信に失敗しました。もう一度お試しください。');
    } finally {
      setSubmitting(false);
    }
  };

  if (battle.status === BattleStatus.COMPLETED) {
    if (isRevealing) {
      return (
        <BattleRevealCurtain
          seatLabel={battle.targetSeatLabel}
          subtitle="全員の数字カードを一斉オープン！"
          onSkip={skipReveal}
        />
      );
    }

    const results = activeMatch?.revealedGroupResults ?? [];
    const hasGiantKilling = results.some((r) => r.isGiantKilling);
    const marginCallout = computeCloseMarginCallout(MiniGameType.UNIQUE_CARD, results);
    const myEntry = results.find((r) => r.studentId === myStudentId);
    const myBadge = myEntry ? getGodRecordBadge(MiniGameType.UNIQUE_CARD, myEntry) : null;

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
            {hasGiantKilling
              ? 'なんと「1」が「6」を撃破する大逆転（下剋上）が決まりました！'
              : activeMatch?.resolution === MatchResolution.DRAW_RANDOM_TIEBREAK
                ? '全員かぶりが続いたため、公平抽選で勝者が決まりました。'
                : '誰とも被らなかった最大数字のカードが勝利しました！'}
          </p>
        </div>

        {/* Dramatic flipped card reveal deck */}
        {results.length > 0 && (
          <div className="bg-white/80 rounded-2xl border border-[#DCEBF7] p-3 text-left space-y-2.5">
            <div className="text-[11px] font-extrabold text-[#7A90A6] px-1">
              開票カード（座席 {battle.targetSeatLabel}）
            </div>
            <UniqueCardFlipDeck
              results={results}
              myStudentId={myStudentId}
              winnerStudentId={battle.winnerStudentId}
            />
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
  const isTwoPlayer = contenderCount === 2;
  const previousCollision =
    activeMatch.subRound > 1 && (activeMatch.revealedGroupResults?.length ?? 0) > 0;

  return (
    <div className="bg-white rounded-3xl border-2 border-[#FFD000] p-5 sm:p-6 space-y-5 shadow-[0_8px_24px_rgba(255,208,0,0.18)]">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#9A3D00] bg-[#FFF4BF] px-3 py-1 rounded-full">
            <Crown className="w-3.5 h-3.5" />
            かぶるな！数字勝負（{contenderCount}名一斉）
          </span>
          <h3 className="font-display text-xl font-extrabold text-[#10243E] mt-2">
            座席 {battle.targetSeatLabel} 争奪戦
          </h3>
        </div>
        {activeMatch.subRound > 1 && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFE5EC] text-[#D92350] text-xs font-extrabold">
            <RefreshCw className="w-3 h-3" />
            再戦（第{activeMatch.subRound}戦）
          </span>
        )}
      </div>

      {/* Previous collision card-flip preview */}
      {previousCollision && activeMatch.revealedGroupResults && (
        <div className="rounded-2xl bg-[#FFF0F4] border border-[#FF3B6B]/30 p-3.5 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#D92350]">
            <Sparkles className="w-4 h-4 shrink-0" />
            全員カブリ！前回のカードを公開してもう1回勝負！
          </div>
          <UniqueCardFlipDeck
            results={activeMatch.revealedGroupResults}
            myStudentId={myStudentId}
            winnerStudentId={null}
            isCollisionPreview
          />
        </div>
      )}

      {/* Rule Box */}
      <div className="rounded-2xl bg-[#FFF8DC] px-4 py-3 text-center space-y-0.5">
        <div className="text-sm font-extrabold text-[#10243E]">
          {isTwoPlayer
            ? '大きい数字の勝ち！ただし「1」だけは「6」に勝つ！'
            : '誰とも被らずに、いちばん大きい数字を出した1名の勝ち！'}
        </div>
        <div className="text-[11px] font-semibold text-[#7A5400]">
          {isTwoPlayer
            ? '最強の6で押すか、裏をかく1で下剋上を狙うか！？'
            : '6は強力だけど被りやすい！2〜5で抜け駆けするのもアリ！'}
        </div>
      </div>

      {mySubmittedChoice ? (
        <div className="rounded-2xl bg-[#E3FCF4] border-2 border-[#00B894]/40 p-5 text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#006B56]">
            <CheckCircle2 className="w-4 h-4" />
            カード［{mySubmittedChoice.cardNumber}］を伏せて提出しました！
          </div>
          <p className="text-xs font-semibold text-[#4A627A]">
            全員が出しそろうと、カードが一斉にめくられます…！
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2.5">
            {CARDS.map((num) => {
              const isSelected = selectedCard === num;
              const hint = isTwoPlayer
                ? num === 1
                  ? '6に勝つ！'
                  : num === 6
                    ? '最強(1に弱)'
                    : ''
                : num === 6
                  ? '最強/被り注意'
                  : num === 5
                    ? '狙い目'
                    : num === 1
                      ? '超安全'
                      : '';
              return (
                <button
                  key={num}
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    playTapSound();
                    setSelectedCard(num);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      playTapSound();
                      setSelectedCard(num);
                    }
                  }}
                  disabled={submitting}
                  className={`min-h-[82px] rounded-2xl border-2 p-2.5 flex flex-col items-center justify-center gap-1 transition-all touch-manipulation select-none ${
                    isSelected
                      ? 'bg-[#FFD000] border-[#D99B00] text-[#10243E] shadow-[0_5px_0_#D99B00] -translate-y-0.5'
                      : 'bg-white border-[#CFE3F2] text-[#10243E] shadow-[0_3px_0_#CFE3F2] hover:border-[#0095FF] hover:bg-[#EAF7FF]'
                  }`}
                >
                  <span className="font-display text-3xl font-extrabold font-mono leading-none">
                    {num}
                  </span>
                  {hint && (
                    <span
                      className={`text-[10px] font-extrabold leading-tight ${
                        isSelected ? 'text-[#7A3500]' : 'text-[#4A627A]'
                      }`}
                    >
                      {hint}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleConfirm}
            disabled={selectedCard === null || submitting}
            className={`w-full min-h-[58px] px-6 py-3.5 rounded-2xl font-display text-lg font-extrabold flex items-center justify-center gap-2 transition-all ${
              selectedCard !== null
                ? 'toy-btn-mint'
                : 'bg-[#E3EEF7] text-[#7A90A6] cursor-not-allowed'
            }`}
          >
            {submitting
              ? '提出中...'
              : selectedCard !== null
                ? `カード［${selectedCard}］で勝負する！`
                : '数字カードを1枚選んでください'}
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-[#FFE5EC] border border-[#FF3B6B]/40 px-3 py-2 text-xs font-bold text-[#A6143C] text-center">
          {error}
        </div>
      )}
    </div>
  );
}
