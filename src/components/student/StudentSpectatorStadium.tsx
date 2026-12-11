import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  CheckCircle2,
  Flame,
  Heart,
  Radio,
  Sparkles,
  ThumbsUp,
  Trophy,
  Users,
} from 'lucide-react';
import {
  BattleCheer,
  BattleStatus,
  CHEER_OPTIONS,
  CheerType,
  MINI_GAME_SHORT_LABELS,
  RoundNumber,
  SCHEMA_LIMITS,
  SeatBattle,
} from '../../engine/types';
import { getGodRecordBadge } from '../../utils/battleReveal';
import { playCheerPopSound } from '../../utils/sound';
import { GodRecordBadgeChip } from './BattleRevealOverlay';

interface Props {
  battles: SeatBattle[];
  cheers: BattleCheer[];
  participantNames: Record<string, string>;
  myStudentId: string;
  mySeatLabel?: string | null;
  currentRound: RoundNumber;
  onSendCheer: (battleId: string, round: RoundNumber, cheerType: CheerType) => Promise<void>;
}

const CHEER_COOLDOWN_MS = 1500;

function CheerIcon({ type, className = 'w-5 h-5' }: { type: CheerType; className?: string }) {
  if (type === 'CLAP') return <ThumbsUp className={className} />;
  if (type === 'FIRE') return <Flame className={className} />;
  if (type === 'HEART') return <Heart className={className} />;
  return <Sparkles className={className} />;
}

export function StudentSpectatorStadium({
  battles,
  cheers,
  participantNames,
  myStudentId,
  mySeatLabel,
  currentRound,
  onSendCheer,
}: Props) {
  const prefersReducedMotion = useReducedMotion();
  const roundBattles = useMemo(
    () =>
      battles
        .filter((b) => b.round === currentRound)
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === BattleStatus.COMPLETED ? 1 : -1;
          return a.targetSeatLabel.localeCompare(b.targetSeatLabel);
        }),
    [battles, currentRound],
  );

  const [selectedBattleId, setSelectedBattleId] = useState<string | null>(null);
  const [cooldownUntilMs, setCooldownUntilMs] = useState<number>(0);
  const [sending, setSending] = useState(false);
  const [floatingBursts, setFloatingBursts] = useState<Array<{ id: number; type: CheerType; callout: string }>>([]);
  const [cheerError, setCheerError] = useState<string | null>(null);
  const burstSeqRef = useRef(0);

  // Keep selectedBattleId synced to an active battle if available
  const selectedBattle = useMemo(() => {
    if (selectedBattleId) {
      const found = roundBattles.find((b) => b.battleId === selectedBattleId);
      if (found) return found;
    }
    return roundBattles.find((b) => b.status !== BattleStatus.COMPLETED) ?? roundBattles[0] ?? null;
  }, [roundBattles, selectedBattleId]);

  // Tick down cooldown smoothly
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (cooldownUntilMs <= Date.now()) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNowMs(t);
      if (t >= cooldownUntilMs) {
        window.clearInterval(id);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [cooldownUntilMs]);

  const isCooldown = nowMs < cooldownUntilMs;

  const cheerTotalsByBattle = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of cheers) {
      map.set(c.battleId, (map.get(c.battleId) ?? 0) + Math.max(0, c.cheerCount));
    }
    return map;
  }, [cheers]);

  const myCheerForSelected = useMemo(() => {
    if (!selectedBattle) return null;
    return (
      cheers.find(
        (c) => c.battleId === selectedBattle.battleId && c.studentId === myStudentId,
      ) ?? null
    );
  }, [cheers, selectedBattle, myStudentId]);

  const myTotalCheersEvent = useMemo(
    () =>
      cheers
        .filter((c) => c.studentId === myStudentId)
        .reduce((acc, c) => acc + Math.max(0, c.cheerCount), 0),
    [cheers, myStudentId],
  );

  const handleCheerClick = async (type: CheerType, callout: string) => {
    if (!selectedBattle || selectedBattle.status === BattleStatus.COMPLETED) return;
    if (sending || isCooldown) return;
    if ((myCheerForSelected?.cheerCount ?? 0) >= SCHEMA_LIMITS.CHEER_MAX_COUNT) return;

    playCheerPopSound();
    setCheerError(null);
    setSending(true);
    const nextCd = Date.now() + CHEER_COOLDOWN_MS;
    setCooldownUntilMs(nextCd);
    setNowMs(Date.now());

    const burstId = ++burstSeqRef.current;
    setFloatingBursts((prev) => [...prev.slice(-3), { id: burstId, type, callout }]);
    window.setTimeout(() => {
      setFloatingBursts((prev) => prev.filter((item) => item.id !== burstId));
    }, 1100);

    try {
      await onSendCheer(selectedBattle.battleId, selectedBattle.round, type);
    } catch {
      setCheerError('応援の送信に失敗しました。少し待ってからもう一度押してください。');
    } finally {
      setSending(false);
    }
  };

  if (roundBattles.length === 0) {
    return null;
  }

  const activeCount = roundBattles.filter((b) => b.status !== BattleStatus.COMPLETED).length;
  const completedCount = roundBattles.length - activeCount;

  const selectedIsCompleted = selectedBattle?.status === BattleStatus.COMPLETED;
  const selectedFinalMatch = selectedBattle?.matches[selectedBattle.matches.length - 1];
  const selectedResults = selectedFinalMatch?.revealedGroupResults ?? [];
  const selectedWinnerEntry = selectedBattle?.winnerStudentId
    ? selectedResults.find((r) => r.studentId === selectedBattle.winnerStudentId) ?? null
    : null;
  const selectedWinnerBadge =
    selectedBattle && selectedWinnerEntry
      ? getGodRecordBadge(selectedBattle.gameType, selectedWinnerEntry)
      : null;

  const myCountInSelected = myCheerForSelected?.cheerCount ?? 0;
  const reachedCap = myCountInSelected >= SCHEMA_LIMITS.CHEER_MAX_COUNT;
  const totalCheersInSelected = selectedBattle
    ? cheerTotalsByBattle.get(selectedBattle.battleId) ?? 0
    : 0;

  return (
    <div className="surface-card rounded-3xl p-4 sm:p-5 space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#D1204E]">
            <Radio className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>ライブ観戦＆応援</span>
          </div>
          <h2 className="font-display text-base sm:text-lg font-bold text-[#10243E] mt-0.5">
            みんなの争奪戦を応援しよう
          </h2>
          <p className="text-xs text-[#4A627A] mt-0.5">
            {mySeatLabel
              ? `座席 ${mySeatLabel} で仮確定済み · 応援するとプロジェクターに届きます`
              : '応援を送るとクラスの画面にリアルタイムで届きます'}
          </p>
        </div>
        <div className="text-right shrink-0">
          <div className="text-[11px] font-bold text-[#576E85]">決着</div>
          <div className="font-mono text-sm font-extrabold text-[#10243E] tabular-nums">
            {completedCount}/{roundBattles.length}席
          </div>
        </div>
      </div>

      {/* Battle Selector Strip */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {roundBattles.map((b) => {
          const isSelected = selectedBattle?.battleId === b.battleId;
          const isDone = b.status === BattleStatus.COMPLETED;
          const cheerSum = cheerTotalsByBattle.get(b.battleId) ?? 0;
          return (
            <button
              key={b.battleId}
              type="button"
              onClick={() => setSelectedBattleId(b.battleId)}
              className={`shrink-0 min-h-[48px] px-3 py-2 rounded-xl text-left transition-colors touch-manipulation ${
                isSelected
                  ? 'bg-[#D6F0FF] text-[#005EA8]'
                  : isDone
                    ? 'bg-[#F3F8FC] opacity-80 hover:opacity-100'
                    : 'bg-[#E9F3FA] hover:bg-[#D6F0FF]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs sm:text-sm font-extrabold text-[#10243E]">
                  席 {b.targetSeatLabel}
                </span>
                {isDone ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#007D63] shrink-0" />
                ) : (
                  <span className="text-[11px] font-bold text-[#C24B00]">進行中</span>
                )}
              </div>
              <div className="text-[11px] font-semibold text-[#4A627A] mt-0.5 flex items-center gap-1.5">
                <span>{MINI_GAME_SHORT_LABELS[b.gameType]}</span>
                {cheerSum > 0 && (
                  <span className="font-mono text-[#D92350] font-bold">♥{cheerSum}</span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Focused Battle Spotlight + Flat Live Cheer Controls */}
      {selectedBattle && (
        <div className="relative rounded-2xl bg-[#F3F8FC] p-3.5 sm:p-4 space-y-3 overflow-hidden">
          <div className="pointer-events-none absolute top-3 right-1 z-20 flex flex-col items-end gap-1">
            <AnimatePresence>
              {floatingBursts.map((burst) => (
                <motion.div
                  key={burst.id}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: -14 }}
                  exit={{ opacity: 0, y: -28 }}
                  transition={{ duration: 0.55 }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#D1204E] text-white text-xs font-bold"
                >
                  <CheerIcon type={burst.type} className="w-3 h-3" />
                  {burst.callout}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          <div className="flex items-start justify-between gap-2">
            <div className="space-y-0.5 min-w-0">
              <div className="text-xs font-bold text-[#005EA8]">
                座席 {selectedBattle.targetSeatLabel} · {MINI_GAME_SHORT_LABELS[selectedBattle.gameType]}
              </div>
              <div className="flex items-center gap-1.5 text-sm font-bold text-[#10243E] flex-wrap">
                <Users className="w-4 h-4 text-[#10243E] shrink-0" aria-hidden="true" />
                <span>
                  {selectedBattle.participantIds
                    .map((id) => participantNames[id] ?? id)
                    .join(' vs ')}
                </span>
              </div>
            </div>

            <div className="shrink-0 text-right">
              <div className="text-[11px] font-bold text-[#576E85]">届いた応援</div>
              <div className="font-mono text-base font-extrabold text-[#D92350] tabular-nums">
                {totalCheersInSelected}
              </div>
            </div>
          </div>

          {selectedIsCompleted ? (
            <div className="rounded-xl bg-[#E3FCF4] px-3.5 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[#007D63] text-white flex items-center justify-center shrink-0">
                  <Trophy className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[#006B56]">決着しました</div>
                  <div className="font-display text-sm sm:text-base font-extrabold text-[#10243E] truncate">
                    {selectedBattle.winnerStudentId
                      ? `勝者：${participantNames[selectedBattle.winnerStudentId] ?? selectedBattle.winnerStudentId}`
                      : '勝者なし（空席へ返却）'}
                  </div>
                </div>
              </div>
              {selectedWinnerBadge && <GodRecordBadgeChip badge={selectedWinnerBadge} />}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#4A627A]">
                <span>タップして応援を送る</span>
                <span className="font-mono tabular-nums">
                  {myCountInSelected}/{SCHEMA_LIMITS.CHEER_MAX_COUNT}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {CHEER_OPTIONS.map((opt) => {
                  const btnClass =
                    opt.tone === 'blue'
                      ? 'bg-[#0070C9] hover:bg-[#005EA8] text-white'
                      : opt.tone === 'orange'
                        ? 'bg-[#C94A00] hover:bg-[#AE4000] text-white'
                        : opt.tone === 'berry'
                          ? 'bg-[#D1204E] hover:bg-[#E02857] text-white'
                          : 'bg-[#FFD000] hover:bg-[#F0C200] text-[#10243E]';
                  return (
                    <button
                      key={opt.type}
                      type="button"
                      disabled={sending || isCooldown || reachedCap}
                      onClick={() => void handleCheerClick(opt.type, opt.callout)}
                      className={`${btnClass} min-h-[48px] px-3 py-2 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98] touch-manipulation select-none disabled:opacity-45`}
                    >
                      <CheerIcon type={opt.type} className="w-4 h-4 shrink-0" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              {reachedCap && (
                <div className="text-[11px] font-bold text-[#006B56] text-center">
                  この席への応援上限（{SCHEMA_LIMITS.CHEER_MAX_COUNT}回）に達しました。別の席も応援できます。
                </div>
              )}
            </div>
          )}

          {cheerError && (
            <div className="rounded-xl bg-[#FFE5EC] text-[#A6143C] px-3 py-2 text-xs font-bold text-center">
              {cheerError}
            </div>
          )}
        </div>
      )}

      {myTotalCheersEvent > 0 && (
        <div className="text-center text-[11px] font-semibold text-[#576E85] font-mono tabular-nums">
          累計応援：{myTotalCheersEvent}回（最終発表で応援MVPを表彰）
        </div>
      )}
    </div>
  );
}
