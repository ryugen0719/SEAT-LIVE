import { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Crown,
  RefreshCw,
  Trophy,
} from 'lucide-react';
import {
  BattleChoice,
  BattleStatus,
  getUniqueCardMax,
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
  BattleRivalStrip,
  GodRecordBadgeChip,
  useBattleRevealDrama,
} from './BattleRevealOverlay';

interface Props {
  battle: SeatBattle;
  myStudentId: string;
  myChoices: BattleChoice[];
  participantNames?: Record<string, string>;
  onSubmitCard: (matchId: string, subRound: number, cardNumber: number) => Promise<void>;
}

const TOTAL_LIMIT_MS = SCHEMA_LIMITS.UNIQUE_CARD_TIME_LIMIT_SEC * 1000;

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
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
      {results.map((entry, idx) => {
        const isMe = entry.studentId === myStudentId;
        const isWinner = !isCollisionPreview && entry.studentId === winnerStudentId;
        const isCollided = entry.submitted && entry.cardNumber != null && !entry.isUniqueCard;
        const isForfeit = !entry.submitted;
        return (
          <motion.div
            key={`${entry.studentId}_${entry.cardNumber ?? 'none'}`}
            initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: 0.24,
              delay: prefersReducedMotion ? 0 : idx * 0.06,
            }}
            className={`rounded-xl px-2.5 py-3 flex flex-col items-center justify-center gap-1 ${
              isWinner
                ? 'bg-[#DFF8F0]'
                : isCollided || isForfeit
                  ? 'bg-[#FFE8EE]'
                  : isMe
                    ? 'bg-[#E9F3FA]'
                    : 'bg-[#F5F9FC]'
            }`}
          >
            <div className="flex items-center gap-1">
              {isWinner && <Crown className="w-3.5 h-3.5 text-[#00896E] shrink-0" />}
              <span
                className={`font-display text-2xl sm:text-3xl font-extrabold font-mono leading-none tabular-nums ${
                  isWinner
                    ? 'text-[#006B56]'
                    : isCollided || isForfeit
                      ? 'text-[#D92350]/75'
                      : 'text-[#10243E]'
                }`}
              >
                {entry.submitted && entry.cardNumber != null ? entry.cardNumber : '—'}
              </span>
            </div>

            <div className="text-[11px] font-bold text-[#10243E] truncate max-w-full">
              {entry.displayName}
              {isMe ? '（自分）' : ''}
            </div>

            <div className="text-[11px] font-bold whitespace-nowrap">
              {entry.isGiantKilling ? (
                <span className="text-[#D92350]">下剋上</span>
              ) : isWinner ? (
                <span className="text-[#006B56]">
                  {entry.wonByTiebreak ? '抽選勝利' : '単独勝利'}
                </span>
              ) : isCollided ? (
                <span className="text-[#D92350]">カブリ</span>
              ) : entry.submitted ? (
                <span className="text-[#4A627A]">単独セーフ</span>
              ) : (
                <span className="text-[#D92350]">未提出・失格</span>
              )}
            </div>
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
  participantNames,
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
  const [nowMs, setNowMs] = useState(() => Date.now());

  const groupIds = activeMatch?.groupParticipantIds ?? battle.participantIds;
  const contenderCount = groupIds.length;
  const cardMax = getUniqueCardMax(contenderCount);

  const cards = useMemo(
    () =>
      Array.from(
        { length: cardMax - SCHEMA_LIMITS.UNIQUE_CARD_MIN + 1 },
        (_, idx) => SCHEMA_LIMITS.UNIQUE_CARD_MIN + idx,
      ),
    [cardMax],
  );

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
    setNowMs(Date.now());
  }, [activeMatch?.matchId, activeMatch?.subRound]);

  const deadlineMs = activeMatch?.deadlineMs ?? null;
  useEffect(() => {
    if (
      battle.status !== BattleStatus.IN_PROGRESS ||
      !activeMatch ||
      activeMatch.status !== MatchStatus.IN_PROGRESS ||
      deadlineMs === null
    ) {
      return;
    }
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 100);
    return () => window.clearInterval(id);
  }, [battle.status, activeMatch?.matchId, activeMatch?.subRound, activeMatch?.status, deadlineMs]);

  const remainingMs = deadlineMs !== null ? Math.max(0, deadlineMs - nowMs) : TOTAL_LIMIT_MS;
  const remainingPct = Math.max(0, Math.min(100, (remainingMs / TOTAL_LIMIT_MS) * 100));
  const remainingSecText = (remainingMs / 1000).toFixed(1);
  const isTimedOut = deadlineMs !== null && remainingMs <= 0 && !mySubmittedChoice;
  const isCriticalTime = remainingMs <= 3000;
  const isWarningTime = remainingMs <= 5000 && !isCriticalTime;

  const handleConfirm = async () => {
    if (!activeMatch || selectedCard === null || submitting || mySubmittedChoice || isTimedOut) {
      return;
    }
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
          subtitle="全員の数字カードを開票中"
          onSkip={skipReveal}
        />
      );
    }

    const results = activeMatch?.revealedGroupResults ?? [];
    const hasGiantKilling = results.some((r) => r.isGiantKilling);
    const marginCallout = computeCloseMarginCallout(MiniGameType.UNIQUE_CARD, results);
    const myEntry = results.find((r) => r.studentId === myStudentId);
    const myBadge = myEntry ? getGodRecordBadge(MiniGameType.UNIQUE_CARD, myEntry) : null;
    const myForfeited = Boolean(myEntry && !myEntry.submitted);

    return (
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.2 }}
        className="surface-card rounded-2xl p-4 sm:p-5 text-center space-y-4 overflow-x-hidden"
      >
        <div
          className={`w-11 h-11 mx-auto rounded-xl flex items-center justify-center ${
            iWon ? 'bg-[#007D63] text-white' : 'bg-[#E9F3FA] text-[#4A627A]'
          }`}
        >
          <Trophy className="w-5 h-5" />
        </div>

        <div className="space-y-1">
          <h3 className="font-display text-lg sm:text-xl font-extrabold text-[#10243E]">
            {iWon
              ? `座席 ${battle.targetSeatLabel} を獲得！`
              : myForfeited
                ? '時間切れ（未提出・失格）'
                : battle.winnerStudentId === null
                  ? '今回は勝者なし（空席へ返却）'
                  : 'おしい！今回はあと一歩'}
          </h3>
          {(marginCallout || myBadge) && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5 text-xs font-bold">
              {marginCallout && <span className="text-[#9A3D00]">{marginCallout}</span>}
              {myBadge && <GodRecordBadgeChip badge={myBadge} />}
            </div>
          )}
          <p className="text-xs text-[#4A627A]">
            {hasGiantKilling
              ? '「1」が「6」に勝つ下剋上が決まりました。'
              : activeMatch?.resolution === MatchResolution.DRAW_RANDOM_TIEBREAK
                ? '全員かぶりが続いたため抽選で勝者が決まりました。'
                : activeMatch?.resolution === MatchResolution.FORFEIT_WIN
                  ? '制限時間内に提出した参加者で決着しました。'
                  : '誰とも被らなかった最大数字が勝利しました。'}
          </p>
        </div>

        {results.length > 0 && (
          <div className="pt-2 text-left space-y-2">
            <div className="text-[11px] font-bold text-[#576E85]">
              開票結果 · 座席 {battle.targetSeatLabel}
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
      <div className="surface-card rounded-2xl p-6 text-center">
        <div className="text-sm font-bold text-[#4A627A]">バトル開始を準備しています...</div>
      </div>
    );
  }

  const isTwoPlayer = contenderCount === 2;
  const previousCollision =
    activeMatch.subRound > 1 && (activeMatch.revealedGroupResults?.length ?? 0) > 0;

  return (
    <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3.5 overflow-x-hidden">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4A627A]">
            <Crown className="w-3.5 h-3.5 text-[#10243E] shrink-0" aria-hidden="true" />
            <span>
              かぶるな数字勝負 · {contenderCount}名 · 1〜{cardMax}
            </span>
          </div>
          <h3 className="font-display text-lg sm:text-xl font-bold text-[#10243E] mt-0.5 truncate">
            座席 {battle.targetSeatLabel}
          </h3>
        </div>
        {activeMatch.subRound > 1 && (
          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#D1204E] shrink-0 whitespace-nowrap pt-0.5">
            <RefreshCw className="w-3 h-3" />
            再戦 第{activeMatch.subRound}戦
          </span>
        )}
      </div>

      {/* 15-second Strict Countdown Bar */}
      {deadlineMs !== null && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-bold tabular-nums">
            <span className="inline-flex items-center gap-1 text-[#4A627A]">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              制限時間（未提出は失格）
            </span>
            <span
              className={`font-mono font-extrabold ${
                isTimedOut || isCriticalTime
                  ? 'text-[#D92350]'
                  : isWarningTime
                    ? 'text-[#C24B00]'
                    : 'text-[#005EA8]'
              }`}
            >
              {isTimedOut ? '0.0秒' : `残り ${remainingSecText}秒`}
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#E9F3FA] overflow-hidden">
            <div
              className={`h-full rounded-full transition-[width] duration-100 ease-linear ${
                isTimedOut || isCriticalTime
                  ? 'bg-[#D1204E]'
                  : isWarningTime
                    ? 'bg-[#C94A00]'
                    : 'bg-[#0070C9]'
              }`}
              style={{ width: `${remainingPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Quiet 1-line rule + rival */}
      <div className="space-y-1">
        <p className="text-xs font-semibold text-[#10243E]">
          {isTwoPlayer
            ? '大きい数字が勝ち（ただし「1」は「6」に勝つ）。15秒以内に提出してください。'
            : `誰とも被らずに最大数字（1〜${cardMax}）で勝利。15秒以内に提出してください。`}
        </p>
        <BattleRivalStrip
          participantIds={groupIds}
          myStudentId={myStudentId}
          participantNames={participantNames}
        />
      </div>

      {previousCollision && activeMatch.revealedGroupResults && (
        <div className="pt-2 space-y-2">
          <div className="text-xs font-bold text-[#D92350]">
            全員カブリ！前回の結果を見て再選択（15秒）
          </div>
          <UniqueCardFlipDeck
            results={activeMatch.revealedGroupResults}
            myStudentId={myStudentId}
            winnerStudentId={null}
            isCollisionPreview
          />
        </div>
      )}

      {mySubmittedChoice ? (
        <div className="rounded-xl bg-[#DFF8F0] px-4 py-4 text-center space-y-1">
          <div className="inline-flex items-center gap-1.5 text-sm font-bold text-[#006B56]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            カード［{mySubmittedChoice.cardNumber}］を提出しました
          </div>
          <p className="text-xs text-[#4A627A]">
            全員が提出するか15秒経過すると結果が開票されます。
          </p>
        </div>
      ) : isTimedOut ? (
        <div className="rounded-xl bg-[#FFE0E9] px-4 py-4 text-center space-y-1">
          <div className="inline-flex items-center gap-1.5 text-sm font-bold text-[#A6143C]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            時間切れ（未提出・失格）
          </div>
          <p className="text-xs text-[#4A627A]">集計を待っています…</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className={`grid gap-2 ${cardMax >= 7 ? 'grid-cols-4' : 'grid-cols-3'}`}>
            {cards.map((num) => {
              const isSelected = selectedCard === num;
              const hint = isTwoPlayer
                ? num === 1
                  ? '6に勝つ'
                  : num === 6
                    ? '1に弱い'
                    : ''
                : num === cardMax
                  ? '被り注意'
                  : num === 1
                    ? '安全牌'
                    : '';
              return (
                <button
                  key={num}
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    if (submitting || isTimedOut) return;
                    playTapSound();
                    setSelectedCard(num);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (submitting || isTimedOut) return;
                      playTapSound();
                      setSelectedCard(num);
                    }
                  }}
                  disabled={submitting || isTimedOut}
                  className={`min-h-[60px] sm:min-h-[68px] rounded-xl px-1 py-2 flex flex-col items-center justify-center gap-0.5 transition-colors touch-manipulation select-none ${
                    isSelected
                      ? 'bg-[#10243E] text-white'
                      : 'bg-[#E9F3FA] text-[#10243E] hover:bg-[#D6ECFB]'
                  }`}
                >
                  <span className="font-display text-2xl sm:text-3xl font-extrabold font-mono leading-none tabular-nums">
                    {num}
                  </span>
                  {hint && (
                    <span
                      className={`text-[11px] font-bold leading-none whitespace-nowrap ${
                        isSelected ? 'text-[#B8DDFB]' : 'text-[#4A627A]'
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
            disabled={selectedCard === null || submitting || isTimedOut}
            className={`w-full min-h-[48px] sm:min-h-[52px] px-5 py-3 rounded-xl font-display text-sm sm:text-base font-extrabold flex items-center justify-center transition-colors ${
              selectedCard !== null && !isTimedOut
                ? 'bg-[#007D63] hover:bg-[#00A282] text-white active:scale-[0.99]'
                : 'bg-[#E9F3FA] text-[#576E85] cursor-not-allowed'
            }`}
          >
            {submitting
              ? '提出中...'
              : selectedCard !== null
                ? `カード［${selectedCard}］を提出する`
                : '数字カードを1枚選んでください'}
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-[#FFE0E9] px-3 py-2 text-xs font-bold text-[#A6143C] text-center">
          {error}
        </div>
      )}
    </div>
  );
}
