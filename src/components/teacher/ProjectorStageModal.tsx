import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowRight,
  ArrowUpDown,
  Brain,
  CheckCircle2,
  Clock,
  Columns2,
  Crown,
  Eye,
  EyeOff,
  Flame,
  Layers,
  LayoutGrid,
  Lock,
  MapPin,
  Maximize2,
  Minimize2,
  QrCode,
  Shuffle,
  Sparkles,
  Swords,
  Timer,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { isGiantKilling } from '../../engine/rps';
import {
  AttendanceStatus,
  BattleStatus,
  EventStatus,
  getCurrentRoundNumber,
  GroupMatchResultEntry,
  isGroupMiniGame,
  MINI_GAME_SHORT_LABELS,
  MiniGameType,
  ParticipantStatus,
  RegistrationMode,
  RPS_HAND_LABELS,
  SCHEMA_LIMITS,
} from '../../engine/types';
import { EventBundle } from '../../services/storeTypes';
import { CountdownTimer } from '../CountdownTimer';
import { PhaseProgressBar } from '../PhaseProgressBar';
import { RpsHandIcon } from '../RpsHandIcon';
import { SeatBattleOverlay, SeatMap } from '../SeatMap';

function MiniGameBadgeIcon({ gameType, className = 'w-4 h-4' }: { gameType: MiniGameType; className?: string }) {
  switch (gameType) {
    case MiniGameType.CHICKEN_STOP:
      return <Flame className={className} />;
    case MiniGameType.UNIQUE_CARD:
      return <Crown className={className} />;
    case MiniGameType.TIMER_STOP:
      return <Timer className={className} />;
    case MiniGameType.QUICK_DRAW:
      return <Zap className={className} />;
    case MiniGameType.ODD_ONE_OUT:
      return <Eye className={className} />;
    case MiniGameType.NUMBER_CARD:
      return <Layers className={className} />;
    case MiniGameType.MEMORY_GRID:
      return <Brain className={className} />;
    default:
      return <Swords className={className} />;
  }
}

function formatProjectorGroupScore(gameType: MiniGameType, entry: GroupMatchResultEntry): string {
  if (!entry.submitted) return '未提出';
  if (gameType === MiniGameType.CHICKEN_STOP && entry.chickenTenths != null) {
    const pct = `${(entry.chickenTenths / 10).toFixed(1)}%`;
    return entry.isBurst ? `ドボン ${pct}` : `${pct} セーフ`;
  }
  if (gameType === MiniGameType.UNIQUE_CARD && entry.cardNumber != null) {
    const tag = entry.isGiantKilling
      ? '下剋上!'
      : entry.wonByTiebreak
        ? '抽選'
        : entry.isUniqueCard
          ? '単独'
          : '被り';
    return `[${entry.cardNumber}] ${tag}`;
  }
  if (gameType === MiniGameType.TIMER_STOP && entry.elapsedMs != null) {
    const sign = entry.elapsedMs >= SCHEMA_LIMITS.TIMER_TARGET_MS ? '+' : '-';
    const diff = (Math.abs(entry.elapsedMs - SCHEMA_LIMITS.TIMER_TARGET_MS) / 1000).toFixed(2);
    return `${(entry.elapsedMs / 1000).toFixed(2)}秒 (${sign}${diff}s)`;
  }
  if (gameType === MiniGameType.QUICK_DRAW && entry.elapsedMs != null) {
    return `${(entry.elapsedMs / 1000).toFixed(3)}秒`;
  }
  if (gameType === MiniGameType.ODD_ONE_OUT) {
    return `${entry.memoryScore ?? 0}/${SCHEMA_LIMITS.ODD_ONE_OUT_QUESTION_COUNT}問${
      entry.elapsedMs != null ? ` (${(entry.elapsedMs / 1000).toFixed(2)}s)` : ''
    }`;
  }
  return `${entry.memoryScore ?? 0}/5問${
    entry.elapsedMs != null ? ` (${(entry.elapsedMs / 1000).toFixed(1)}s)` : ''
  }`;
}

function getGroupStatusSubtitle(gameType: MiniGameType, subRound: number): string {
  switch (gameType) {
    case MiniGameType.CHICKEN_STOP:
      return '100.0% ギリギリチキン止め 全員一斉挑戦中！';
    case MiniGameType.UNIQUE_CARD:
      return `かぶるな！お宝カード心理戦（第${subRound}戦・結果非公開）`;
    case MiniGameType.TIMER_STOP:
      return '5.00秒ピッタリ止め 全員一斉計測中（結果非公開）';
    case MiniGameType.QUICK_DRAW:
      return 'はやうち！合図で即タップ 全員一斉挑戦中！';
    case MiniGameType.ODD_ONE_OUT:
      return 'まぎれこみ探し！スピード3問 全員一斉挑戦中！';
    default:
      return '12マス位置記憶（8秒暗記→全5問）全員一斉挑戦中';
  }
}

interface PrimaryControl {
  label: string;
  tone: 'emerald' | 'blue';
  disabled?: boolean;
  onClick: () => void;
}

interface SecondaryControl {
  label: string;
  icon?: 'shuffle';
  disabled?: boolean;
  onClick: () => void;
}

interface Props {
  bundle: EventBundle;
  joinUrl: string;
  flipView: boolean;
  onToggleFlipView: () => void;
  onOpenQrSpotlight: () => void;
  onClose: () => void;
  primaryControl: PrimaryControl | null;
  secondaryControl?: SecondaryControl | null;
  onResolveBattleTimeout: (battleId: string) => void;
  busyAction: string | null;
  demoAction?: {
    label: string;
    onClick: () => void;
  } | null;
}

type BattleLayoutMode = 'split' | 'arena' | 'map';

export function ProjectorStageModal({
  bundle,
  joinUrl,
  flipView,
  onToggleFlipView,
  onOpenQrSpotlight,
  onClose,
  primaryControl,
  secondaryControl,
  onResolveBattleTimeout,
  busyAction,
  demoAction,
}: Props) {
  const prefersReducedMotion = useReducedMotion();
  const [isFullscreen, setIsFullscreen] = useState(false);
  // Privacy-first default: hide live per-seat preference counts during active preference collection
  const [showLivePrefCounts, setShowLivePrefCounts] = useState(false);
  const [battleLayout, setBattleLayout] = useState<BattleLayoutMode>('split');
  const [focusedSeatId, setFocusedSeatId] = useState<string | null>(null);
  const [showActiveOnly, setShowActiveOnly] = useState(false);
  const stageScrollRef = useRef<HTMLDivElement | null>(null);
  const battleCardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    stageScrollRef.current?.scrollTo({ top: 0 });
    setFocusedSeatId(null);
    setShowActiveOnly(false);
  }, [bundle.event?.status, battleLayout]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        onClose();
      } else if ((e.key === 'q' || e.key === 'Q') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        onOpenQrSpotlight();
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose, onOpenQrSpotlight]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen API may be restricted in iframe environments; fixed overlay still fills viewport cleanly.
    }
  };

  const event = bundle.event;

  // Privacy guard: ONLY present participants are ever referenced in Projector Mode (Spec 3-2)
  const presentParticipants = useMemo(
    () => bundle.participants.filter((p) => p.attendance === AttendanceStatus.PRESENT),
    [bundle.participants],
  );
  const participantNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of presentParticipants) {
      map[p.studentId] = p.displayName;
    }
    return map;
  }, [presentParticipants]);

  const currentRound = event ? getCurrentRoundNumber(event.status) : 1;
  const currentRoundBattles = useMemo(
    () => bundle.battles.filter((b) => b.round === currentRound),
    [bundle.battles, currentRound],
  );

  // Build rich live battle overlay for every seat in the current round so SeatMap shows exact active battles
  const battleInfoBySeat = useMemo(() => {
    const map: Record<string, SeatBattleOverlay> = {};
    for (const battle of currentRoundBattles) {
      const isCompleted = battle.status === BattleStatus.COMPLETED;
      const activeMatch = battle.matches.find((m) => m.matchId === battle.currentMatchId);
      const isGroup = isGroupMiniGame(battle.gameType);
      const totalCount = activeMatch
        ? isGroup
          ? (activeMatch.groupParticipantIds?.length ?? battle.participantIds.length)
          : [activeMatch.playerAId, activeMatch.playerBId].filter(Boolean).length
        : battle.participantIds.length;
      const submittedCount = activeMatch
        ? new Set(
            bundle.choices
              .filter(
                (c) =>
                  c.battleId === battle.battleId &&
                  c.matchId === activeMatch.matchId &&
                  c.subRound === activeMatch.subRound,
              )
              .map((c) => c.studentId),
          ).size
        : 0;
      map[battle.targetSeatId] = {
        battleId: battle.battleId,
        gameType: battle.gameType,
        contenderCount: battle.participantIds.length,
        submittedCount,
        totalCount,
        status: isCompleted ? 'completed' : 'active',
        winnerName: battle.winnerStudentId ? participantNameById[battle.winnerStudentId] ?? null : null,
      };
    }
    return map;
  }, [currentRoundBattles, bundle.choices, participantNameById]);

  if (!event) return null;

  const joinedParticipants = presentParticipants.filter(
    (p) => p.participantStatus === ParticipantStatus.JOINED,
  );
  const assignedIds = new Set(bundle.assignments.map((a) => a.studentId));
  const unassignedPresent = presentParticipants.filter((p) => !assignedIds.has(p.studentId));

  const currentRoundPrefs = bundle.preferences.filter((p) => p.round === currentRound);
  const prefCountBySeat: Record<string, number> = {};
  for (const p of currentRoundPrefs) {
    prefCountBySeat[p.seatId] = (prefCountBySeat[p.seatId] ?? 0) + 1;
  }

  const roundTargetCount =
    event.status === EventStatus.PREFERENCE_2 || event.status === EventStatus.PREFERENCE_3
      ? Math.max(unassignedPresent.length, currentRoundPrefs.length)
      : presentParticipants.length;

  const incompleteBattles = currentRoundBattles.filter(
    (b) => b.status !== BattleStatus.COMPLETED,
  );
  const completedBattles = currentRoundBattles.filter(
    (b) => b.status === BattleStatus.COMPLETED,
  );
  const contestedSeatIds = new Set(incompleteBattles.map((b) => b.targetSeatId));

  // Keep active battles first so remaining live showdowns are always at the top
  const sortedBattles = [...incompleteBattles, ...completedBattles];
  const visibleBattles = showActiveOnly && incompleteBattles.length > 0
    ? incompleteBattles
    : sortedBattles;

  const handleFocusSeat = (seatId: string) => {
    setFocusedSeatId((prev) => {
      const next = prev === seatId ? null : seatId;
      if (next) {
        // If user clicked a completed seat while filtering active-only, show all so the card is visible
        if (showActiveOnly && battleInfoBySeat[next]?.status === 'completed') {
          setShowActiveOnly(false);
        }
        requestAnimationFrame(() => {
          battleCardRefs.current[next]?.scrollIntoView({
            behavior: prefersReducedMotion ? 'auto' : 'smooth',
            block: 'nearest',
          });
        });
      }
      return next;
    });
  };

  const focusedBattle = focusedSeatId
    ? currentRoundBattles.find((b) => b.targetSeatId === focusedSeatId) ?? null
    : null;

  const isSelfEntry = event.registrationMode === RegistrationMode.SELF_ENTRY;
  const checkInDenominator = isSelfEntry ? event.availableSeatCount : presentParticipants.length;
  const joinPercent =
    checkInDenominator > 0
      ? Math.min(100, Math.round((joinedParticipants.length / checkInDenominator) * 100))
      : 0;
  const prefPercent =
    roundTargetCount > 0
      ? Math.min(100, Math.round((currentRoundPrefs.length / roundTargetCount) * 100))
      : 0;
  const assignedPercent =
    presentParticipants.length > 0
      ? Math.min(100, Math.round((bundle.assignments.length / presentParticipants.length) * 100))
      : 0;

  const isPreferencePhase =
    event.status === EventStatus.PREFERENCE_1 ||
    event.status === EventStatus.PREFERENCE_2 ||
    event.status === EventStatus.PREFERENCE_3;
  const isBattlePhase =
    event.status === EventStatus.BATTLE_1 ||
    event.status === EventStatus.BATTLE_2 ||
    event.status === EventStatus.BATTLE_3;
  const isFinalOrDone =
    event.status === EventStatus.FINAL_REVIEW || event.status === EventStatus.COMPLETED;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#F4F6FA] text-[#0F172A] flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="教室プロジェクター投影モード"
      data-testid="projector-stage-modal"
    >
      {/* Ultra-Slim Projector Top Bar + Integrated Step Rail */}
      <header className="bg-white/95 backdrop-blur-md shadow-[0_2px_14px_rgba(15,23,42,0.06)] shrink-0">
        <div className="max-w-[1760px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          {/* Left: Classroom Identity & Live Tally */}
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-display text-sm sm:text-base font-bold tracking-tight text-[#0F766E] whitespace-nowrap shrink-0">
              SEAT LIVE
            </span>
            <span className="w-1 h-1 rounded-full bg-[#94A3B8] shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex items-baseline gap-2.5 flex-wrap">
              <span className="font-display text-sm sm:text-base font-bold text-[#0F172A] truncate">
                {event.title.includes(event.className)
                  ? event.title
                  : `${event.className} · ${event.title}`}
              </span>
              <span className="text-xs text-[#64748B] tabular-nums whitespace-nowrap">
                コード <strong className="font-mono text-[#0F172A]">{event.joinCode}</strong> · 確定{' '}
                <strong className="font-mono text-[#0F766E]">
                  {bundle.assignments.length}/{presentParticipants.length}名
                </strong>
              </span>
            </div>
          </div>

          {/* Right: Streamlined Projector Controls + Dominant Progression Action */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
            {demoAction && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={demoAction.onClick}
                className="px-3 py-1.5 rounded-xl bg-[#E9EEF5] text-xs font-semibold text-[#0F172A] hover:bg-[#DCE4F0] transition-colors whitespace-nowrap"
              >
                {demoAction.label}
              </button>
            )}

            {isPreferencePhase && (
              <button
                type="button"
                onClick={() => setShowLivePrefCounts((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E9EEF5] text-xs font-semibold text-[#0F172A] hover:bg-[#DCE4F0] transition-colors whitespace-nowrap"
              >
                {showLivePrefCounts ? (
                  <>
                    <Eye className="w-3.5 h-3.5 text-[#2563EB]" />
                    希望数表示中
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5 text-[#64748B]" />
                    希望数非表示
                  </>
                )}
              </button>
            )}

            {event.status !== EventStatus.CHECK_IN && (
              <button
                type="button"
                onClick={onToggleFlipView}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E9EEF5] text-xs font-semibold text-[#0F172A] hover:bg-[#DCE4F0] transition-colors whitespace-nowrap"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                {flipView ? '黒板を上へ' : '黒板を反転'}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenQrSpotlight}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#D9F5EE] text-xs font-bold text-[#0D524C] hover:bg-[#C2ECE2] transition-colors whitespace-nowrap"
            >
              <QrCode className="w-3.5 h-3.5" />
              QRを大きく表示
            </button>

            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#E9EEF5] text-xs font-semibold text-[#0F172A] hover:bg-[#DCE4F0] transition-colors whitespace-nowrap"
              aria-label={isFullscreen ? '全画面表示を終了' : '全画面表示にする'}
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{isFullscreen ? '縮小' : '全画面'}</span>
            </button>

            {secondaryControl && (
              <button
                type="button"
                disabled={secondaryControl.disabled}
                onClick={secondaryControl.onClick}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#2563EB] text-white text-xs sm:text-sm font-bold hover:bg-[#1D4ED8] disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                {secondaryControl.icon === 'shuffle' && <Shuffle className="w-4 h-4" />}
                {secondaryControl.label}
              </button>
            )}

            {primaryControl && (
              <button
                type="button"
                disabled={primaryControl.disabled}
                onClick={primaryControl.onClick}
                className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-white text-xs sm:text-sm font-bold disabled:opacity-40 transition-colors whitespace-nowrap ${
                  primaryControl.tone === 'blue'
                    ? 'bg-[#2563EB] hover:bg-[#1D4ED8]'
                    : 'bg-[#0F766E] hover:bg-[#115E59]'
                }`}
              >
                <span>{primaryControl.label}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#E9EEF5] text-xs font-semibold text-[#475569] hover:bg-[#DCE4F0] hover:text-[#0F172A] transition-colors whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              管理画面へ戻る
            </button>
          </div>
        </div>

        {/* Integrated Ultra-Slim Phase Step Rail */}
        <div className="bg-[#F4F6FA]/85">
          <div className="max-w-[1760px] mx-auto px-4 sm:px-6 py-1.5">
            <PhaseProgressBar
              status={event.status}
              maxRounds={event.maxRounds}
              variant="projector-slim"
            />
          </div>
        </div>
      </header>

      {/* Main Edge-to-Edge Projector Stage Content */}
      <div ref={stageScrollRef} className="flex-1 overflow-y-auto px-4 sm:px-6 py-3 sm:py-4">
        <div className="max-w-[1760px] mx-auto space-y-3">
          {/* STAGE 1: CHECK_IN — Giant QR + Live Check-in Roster */}
          {event.status === EventStatus.CHECK_IN && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* Giant QR Column */}
              <div className="lg:col-span-5 surface-card rounded-3xl p-6 sm:p-7 flex flex-col items-center justify-center text-center space-y-5">
                <div className="space-y-1">
                  <div className="text-sm font-bold text-[#0F766E]">
                    スマートフォンで参加してください
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A]">
                    QRコード読み取り・参加受付中
                  </h2>
                </div>

                <div className="p-5 bg-[#EEF2F7] rounded-3xl">
                  <div className="p-3 bg-white rounded-2xl">
                    <QRCodeSVG
                      value={joinUrl}
                      size={290}
                      level="M"
                      className="w-[225px] h-[225px] xl:w-[270px] xl:h-[270px]"
                    />
                  </div>
                </div>

                <div className="w-full bg-[#EEF2F7] rounded-2xl py-3.5 px-5">
                  <div className="text-xs font-semibold text-[#64748B]">参加コード</div>
                  <div className="text-4xl xl:text-5xl font-extrabold font-mono tracking-[0.22em] text-[#0F172A] tabular-nums pl-[0.22em]">
                    {event.joinCode}
                  </div>
                </div>
              </div>

              {/* Live Join Progress Column */}
              <div className="lg:col-span-7 surface-card rounded-3xl p-6 sm:p-7 flex flex-col justify-between space-y-5">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-display text-xl sm:text-2xl font-bold text-[#0F172A]">
                      {isSelfEntry ? '生徒セルフ登録状況' : '参加確認状況'}
                    </h3>
                    <div className="font-mono tabular-nums text-3xl sm:text-4xl font-extrabold text-[#0F766E]">
                      {isSelfEntry ? presentParticipants.length : joinedParticipants.length}
                      <span className="text-lg font-semibold text-[#64748B]">
                        {isSelfEntry
                          ? ` 名登録済み（有効座席 ${event.availableSeatCount}席）`
                          : ` / ${presentParticipants.length} 名（${joinPercent}%）`}
                      </span>
                    </div>
                  </div>

                  <div className="h-4 w-full bg-[#E9EEF5] rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 rounded-full ${
                        isSelfEntry && presentParticipants.length > event.availableSeatCount
                          ? 'bg-[#BE123C]'
                          : 'bg-[#0F766E]'
                      }`}
                      style={{
                        width: `${
                          isSelfEntry
                            ? event.availableSeatCount > 0
                              ? Math.min(
                                  100,
                                  Math.round(
                                    (presentParticipants.length / event.availableSeatCount) * 100,
                                  ),
                                )
                              : 0
                            : joinPercent
                        }%`,
                      }}
                    />
                  </div>
                </div>

                {/* Live Present Roster Check-in Grid (Absent students completely excluded!) */}
                <div className="flex-1">
                  <div className="text-xs font-semibold text-[#64748B] mb-3">
                    {isSelfEntry
                      ? 'QRコードから出席番号と氏名を入力すると、ここに名前が表示されます'
                      : '参加済みの生徒がティール色に点灯します（欠席者は表示されません）'}
                  </div>
                  {presentParticipants.length === 0 ? (
                    <div className="rounded-2xl bg-[#EEF2F7] py-12 px-6 text-center text-sm text-[#64748B]">
                      まだ登録者がいません。QRコードを読み取って「出席番号」と「氏名」を入力してください。
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 xl:grid-cols-5 gap-2">
                      {presentParticipants.map((p) => {
                        const joined = p.participantStatus === ParticipantStatus.JOINED;
                        return (
                          <div
                            key={p.studentId}
                            className={`rounded-xl px-3 py-2.5 text-sm font-bold truncate transition-colors flex items-center gap-1.5 ${
                              joined
                                ? 'bg-[#D9F5EE] text-[#0D524C]'
                                : 'bg-[#EEF2F7] text-[#64748B]'
                            }`}
                          >
                            <span className="font-mono tabular-nums text-xs opacity-75 shrink-0">
                              {p.studentNumber}
                            </span>
                            <span className="truncate">{p.displayName}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STAGE 2: SETUP — Full-Screen Classroom Layout Preview */}
          {event.status === EventStatus.SETUP && (
            <div className="surface-card rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-[#0F172A]">
                    席替え準備中 — 教室レイアウト確認
                  </h2>
                  <p className="text-xs sm:text-sm text-[#475569] mt-0.5">
                    使用可能な座席 {event.availableSeatCount} 席を確認し、「参加受付を開始する」を押すとQRコード受付が始まります。
                  </p>
                </div>
                <div className="font-mono tabular-nums text-lg font-extrabold text-[#0F766E]">
                  {isSelfEntry
                    ? `生徒セルフ入力方式 / 有効 ${event.availableSeatCount}席`
                    : `参加対象 ${presentParticipants.length}名 / 有効 ${event.availableSeatCount}席`}
                </div>
              </div>
              <SeatMap
                rows={event.rows}
                cols={event.cols}
                seats={bundle.seats}
                mode="teacher-live"
                size="projector-full"
                flipView={flipView}
                showColumnGuides
              />
            </div>
          )}

          {/* STAGE 3: PREFERENCE_1 / PREFERENCE_2 / PREFERENCE_3 — Compact Callout + Giant SeatMap */}
          {isPreferencePhase && (
            <div className="space-y-3.5">
              <div className="surface-card rounded-2xl px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-0.5 flex-1">
                  <div className="text-xs font-extrabold text-[#2563EB] tracking-wide">
                    {event.status === EventStatus.PREFERENCE_1
                      ? '第1希望 受付中'
                      : event.status === EventStatus.PREFERENCE_2
                        ? '第2希望（再選択）受付中'
                        : '第3希望（ラストチャンス）受付中'}
                  </div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-[#0F172A]">
                    希望する空席を1つ選んで送信してください
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-5 shrink-0">
                  <div className="min-w-[220px] space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-bold text-[#475569]">提出状況</span>
                      <span className="font-mono tabular-nums text-2xl font-extrabold text-[#0F766E]">
                        {currentRoundPrefs.length}
                        <span className="text-sm font-semibold text-[#64748B]">
                          {' '}
                          / {roundTargetCount}名
                        </span>
                      </span>
                    </div>
                    <div className="h-3 w-full bg-[#E9EEF5] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#2563EB] transition-all duration-300 rounded-full"
                        style={{ width: `${prefPercent}%` }}
                      />
                    </div>
                  </div>

                  {event.phaseDeadlineMs && (
                    <CountdownTimer deadlineMs={event.phaseDeadlineMs} label="受付目安" />
                  )}
                </div>
              </div>

              <div className="surface-card rounded-3xl p-4 sm:p-5 lg:p-6">
                <SeatMap
                  rows={event.rows}
                  cols={event.cols}
                  seats={bundle.seats}
                  mode="teacher-live"
                  size="projector-full"
                  flipView={flipView}
                  showColumnGuides
                  preferenceCountBySeat={showLivePrefCounts ? prefCountBySeat : undefined}
                />
              </div>
            </div>
          )}

          {/* STAGE 4: BATTLE_1 / BATTLE_2 / BATTLE_3 — High-Visibility Classroom Battle Map + Synced Arena */}
          {isBattlePhase && (
            <div className="space-y-3">
              {/* Battle Stage Header with 3-Way Layout Switcher */}
              <div className="surface-card rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#EA580C] text-white flex items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(234,88,12,0.3)]">
                    <Swords className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-extrabold text-[#C2410C]">
                      第{currentRound}希望 ミニゲーム争奪戦
                    </div>
                    <h2 className="font-display text-lg sm:text-2xl font-bold text-[#0F172A] leading-tight">
                      {incompleteBattles.length > 0
                        ? `現在 ${incompleteBattles.length} 席でバトル進行中`
                        : 'すべての争奪戦が決着しました！'}
                    </h2>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="font-mono tabular-nums text-base sm:text-lg font-extrabold text-[#0F766E]">
                    決着 {completedBattles.length} / {currentRoundBattles.length}席
                  </div>

                  {/* Layout Switcher: Split / Arena Full / SeatMap Full */}
                  <div
                    className="flex items-center gap-1 p-1 bg-[#E9EEF5] rounded-xl"
                    role="group"
                    aria-label="表示レイアウト切替"
                  >
                    <button
                      type="button"
                      onClick={() => setBattleLayout('split')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                        battleLayout === 'split'
                          ? 'bg-white text-[#0F172A] shadow-xs'
                          : 'text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      <Columns2 className="w-3.5 h-3.5" />
                      対戦＋座席表
                    </button>
                    <button
                      type="button"
                      onClick={() => setBattleLayout('arena')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                        battleLayout === 'arena'
                          ? 'bg-white text-[#0F172A] shadow-xs'
                          : 'text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      <Swords className="w-3.5 h-3.5" />
                      対戦を大きく
                    </button>
                    <button
                      type="button"
                      onClick={() => setBattleLayout('map')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                        battleLayout === 'map'
                          ? 'bg-white text-[#0F172A] shadow-xs'
                          : 'text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      座席表を大きく
                    </button>
                  </div>
                </div>
              </div>

              {/* Battle Seat Quick-Focus Strip — Instantly Shows EVERY Battling Seat & Syncs with SeatMap */}
              {currentRoundBattles.length > 0 && (
                <div
                  className="surface-card rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
                  data-testid="projector-battle-seat-strip"
                >
                  <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
                    <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#475569] mr-1 whitespace-nowrap">
                      <MapPin className="w-3.5 h-3.5 text-[#EA580C]" />
                      争奪中の座席
                    </span>
                    {sortedBattles.map((battle) => {
                      const info = battleInfoBySeat[battle.targetSeatId];
                      const isDone = battle.status === BattleStatus.COMPLETED;
                      const isFocused = focusedSeatId === battle.targetSeatId;
                      return (
                        <button
                          key={battle.battleId}
                          type="button"
                          onClick={() => handleFocusSeat(battle.targetSeatId)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap tabular-nums ${
                            isFocused
                              ? isDone
                                ? 'bg-[#0F766E] text-white ring-2 ring-[#5EEAD4]'
                                : 'bg-[#EA580C] text-white ring-2 ring-[#FDBA74] shadow-[0_3px_10px_rgba(234,88,12,0.3)]'
                              : isDone
                                ? 'bg-[#D9F5EE] text-[#0D524C] hover:bg-[#C2ECE2]'
                                : 'bg-[#FFEDD5] text-[#9A3412] ring-1 ring-[#EA580C]/60 hover:bg-[#FED7AA]'
                          }`}
                        >
                          {isDone ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <Swords className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span className="font-mono font-extrabold">{battle.targetSeatLabel}</span>
                          <span className="opacity-85">
                            {isDone
                              ? info?.winnerName ?? '空席'
                              : `${battle.participantIds.length}名 (${info?.submittedCount ?? 0}/${info?.totalCount ?? battle.participantIds.length})`}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {incompleteBattles.length > 0 && completedBattles.length > 0 && (
                    <div className="flex items-center gap-1 p-0.5 bg-[#E9EEF5] rounded-xl shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowActiveOnly(false)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                          !showActiveOnly
                            ? 'bg-white text-[#0F172A] shadow-xs'
                            : 'text-[#475569] hover:text-[#0F172A]'
                        }`}
                      >
                        すべて ({currentRoundBattles.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowActiveOnly(true)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                          showActiveOnly
                            ? 'bg-[#EA580C] text-white shadow-xs'
                            : 'text-[#475569] hover:text-[#0F172A]'
                        }`}
                      >
                        進行中のみ ({incompleteBattles.length})
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Map-Only Mode: Focused Seat Quick Inspection Card right above Full SeatMap */}
              {battleLayout === 'map' && focusedBattle && (
                <div className="surface-card rounded-2xl px-5 py-3.5 ring-2 ring-[#EA580C]/70 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3 min-w-0">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#EA580C] text-white font-mono text-sm font-extrabold">
                      <Swords className="w-4 h-4" />
                      座席 {focusedBattle.targetSeatLabel}
                    </span>
                    <span className="text-sm font-bold text-[#0F172A]">
                      {MINI_GAME_SHORT_LABELS[focusedBattle.gameType]}
                    </span>
                    <span className="text-xs sm:text-sm text-[#475569] font-semibold">
                      参加者:{' '}
                      {focusedBattle.participantIds
                        .map((pid) => participantNameById[pid] ?? pid)
                        .join(' · ')}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {focusedBattle.status !== BattleStatus.COMPLETED && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => onResolveBattleTimeout(focusedBattle.battleId)}
                        className="px-3 py-1.5 rounded-xl bg-[#FFE4E6] text-xs font-bold text-[#9F1239] hover:bg-[#FECDD3] transition-colors whitespace-nowrap"
                      >
                        未提出を締切・判定
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setFocusedSeatId(null)}
                      className="px-2.5 py-1.5 rounded-xl bg-[#E9EEF5] text-xs font-bold text-[#475569] hover:bg-[#DCE4F0] transition-colors whitespace-nowrap"
                    >
                      注目解除
                    </button>
                  </div>
                </div>
              )}

              {/* Battle Layout Grid */}
              <div
                className={
                  battleLayout === 'split'
                    ? 'grid grid-cols-1 xl:grid-cols-12 gap-4 items-start'
                    : 'space-y-4'
                }
              >
                {/* Live Multi-Game Arena Cards */}
                {battleLayout !== 'map' && (
                  <div
                    className={
                      battleLayout === 'split'
                        ? 'xl:col-span-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-3'
                        : 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4'
                    }
                  >
                    {visibleBattles.map((battle) => {
                      const activeMatch = battle.matches.find(
                        (m) => m.matchId === battle.currentMatchId,
                      );
                      const isGroup = isGroupMiniGame(battle.gameType);
                      const matchChoices = activeMatch
                        ? bundle.choices.filter(
                            (c) =>
                              c.battleId === battle.battleId &&
                              c.matchId === activeMatch.matchId &&
                              c.subRound === activeMatch.subRound,
                          )
                        : [];
                      const submittedIds = new Set(matchChoices.map((c) => c.studentId));
                      const playerASubmitted = Boolean(
                        activeMatch?.playerAId && submittedIds.has(activeMatch.playerAId),
                      );
                      const playerBSubmitted = Boolean(
                        activeMatch?.playerBId && submittedIds.has(activeMatch.playerBId),
                      );
                      const winnerName = battle.winnerStudentId
                        ? participantNameById[battle.winnerStudentId] ?? null
                        : null;
                      const lastFinished = [...battle.matches]
                        .reverse()
                        .find((m) => m.resolution !== null);
                      const isCompleted = battle.status === BattleStatus.COMPLETED;
                      const isFocused = focusedSeatId === battle.targetSeatId;
                      const groupParticipantIds =
                        activeMatch?.groupParticipantIds ?? battle.participantIds;
                      const groupResults = lastFinished?.revealedGroupResults ?? [];

                      return (
                        <motion.div
                          key={battle.battleId}
                          ref={(el) => {
                            battleCardRefs.current[battle.targetSeatId] = el;
                          }}
                          layout={!prefersReducedMotion}
                          initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.22 }}
                          onClick={() => handleFocusSeat(battle.targetSeatId)}
                          className={`rounded-3xl p-4 sm:p-5 space-y-3 cursor-pointer transition-all ${
                            isFocused
                              ? isCompleted
                                ? 'bg-white ring-2 ring-[#0F766E] shadow-[0_8px_28px_rgba(15,118,110,0.18)]'
                                : 'bg-[#FFF7ED] ring-2 ring-[#EA580C] shadow-[0_8px_28px_rgba(234,88,12,0.22)]'
                              : isCompleted
                                ? 'surface-card hover:bg-[#F8FAFD]'
                                : 'bg-white ring-1 ring-[#FDBA74] shadow-[0_4px_18px_rgba(234,88,12,0.10)] hover:ring-[#EA580C]'
                          }`}
                        >
                          {/* Battle Card Header */}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1.5 font-mono text-base sm:text-lg font-extrabold px-2.5 py-0.5 rounded-xl ${
                                  isCompleted
                                    ? 'bg-[#D9F5EE] text-[#0D524C]'
                                    : isFocused
                                      ? 'bg-[#EA580C] text-white'
                                      : 'bg-[#FFEDD5] text-[#9A3412]'
                                }`}
                              >
                                <MapPin className="w-3.5 h-3.5 shrink-0" />
                                座席 {battle.targetSeatLabel}
                              </span>
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#475569]">
                                <MiniGameBadgeIcon gameType={battle.gameType} className="w-3.5 h-3.5 text-[#EA580C]" />
                                {MINI_GAME_SHORT_LABELS[battle.gameType]}
                              </span>
                              <span className="text-xs font-semibold text-[#64748B] tabular-nums">
                                · {battle.participantIds.length}名
                              </span>
                            </div>
                            {activeMatch?.deadlineMs && !isCompleted && (
                              <CountdownTimer
                                deadlineMs={activeMatch.deadlineMs}
                                label="目安"
                                compact
                              />
                            )}
                          </div>

                          {/* Completed Winner Reveal */}
                          {isCompleted ? (
                            <motion.div
                              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96 }}
                              animate={{ opacity: 1, scale: 1 }}
                              transition={{ duration: 0.28 }}
                              className="rounded-2xl bg-[#0F766E] text-white p-4 space-y-3"
                            >
                              <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <Trophy className="w-6 h-6 text-[#FBBF24] shrink-0" />
                                  <div className="min-w-0">
                                    <div className="text-[11px] font-semibold text-white/80">
                                      座席 {battle.targetSeatLabel} 獲得！
                                    </div>
                                    <div className="font-display text-xl sm:text-2xl font-bold truncate">
                                      {winnerName ?? '勝者なし（空席へ返却）'}
                                    </div>
                                  </div>
                                </div>
                              </div>

                              {/* RPS Final Reveal */}
                              {battle.gameType === MiniGameType.RPS &&
                                lastFinished?.revealedHandA &&
                                lastFinished?.revealedHandB && (
                                  <div className="pt-2.5 bg-white/12 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs text-white/95">
                                    <span className="inline-flex items-center gap-1.5 font-semibold truncate">
                                      <RpsHandIcon
                                        hand={lastFinished.revealedHandA}
                                        className="w-5 h-5 text-[#FBBF24] shrink-0"
                                      />
                                      <span className="truncate">
                                        {lastFinished.playerAName}（{RPS_HAND_LABELS[lastFinished.revealedHandA]}）
                                      </span>
                                    </span>
                                    <span className="text-white/55 font-bold shrink-0">vs</span>
                                    <span className="inline-flex items-center gap-1.5 font-semibold truncate">
                                      <span className="truncate">
                                        {lastFinished.playerBName}（{RPS_HAND_LABELS[lastFinished.revealedHandB]}）
                                      </span>
                                      <RpsHandIcon
                                        hand={lastFinished.revealedHandB}
                                        className="w-5 h-5 text-[#FBBF24] shrink-0"
                                      />
                                    </span>
                                  </div>
                                )}

                              {/* Number Card Final Reveal */}
                              {battle.gameType === MiniGameType.NUMBER_CARD &&
                                lastFinished?.revealedCardA != null &&
                                lastFinished?.revealedCardB != null && (
                                  <div className="bg-white/12 rounded-xl px-3 py-2 space-y-1.5">
                                    {isGiantKilling(
                                      lastFinished.revealedCardA,
                                      lastFinished.revealedCardB,
                                    ) && (
                                      <div className="text-center text-xs font-extrabold text-[#FBBF24]">
                                        ジャイアントキリング！ 1が5を撃破！
                                      </div>
                                    )}
                                    <div className="flex items-center justify-between gap-2 text-xs sm:text-sm text-white/95 font-mono tabular-nums">
                                      <span className="font-bold truncate">
                                        {lastFinished.playerAName}［{lastFinished.revealedCardA}］
                                      </span>
                                      <span className="text-white/55 shrink-0">vs</span>
                                      <span className="font-bold truncate">
                                        {lastFinished.playerBName}［{lastFinished.revealedCardB}］
                                      </span>
                                    </div>
                                  </div>
                                )}

                              {/* Group Game Ranked Podium */}
                              {isGroup && groupResults.length > 0 && (
                                <div className="space-y-1 pt-1">
                                  {groupResults.slice(0, 5).map((entry) => (
                                    <div
                                      key={entry.studentId}
                                      className={`flex items-center justify-between gap-2 text-xs sm:text-sm rounded-xl px-2.5 py-1.5 ${
                                        entry.studentId === battle.winnerStudentId
                                          ? 'bg-white/16 font-extrabold text-[#FDE68A]'
                                          : 'bg-white/6 text-white/90'
                                      }`}
                                    >
                                      <span className="truncate">
                                        <span className="font-mono mr-1.5">
                                          {entry.submitted ? `${entry.rank}位` : '未'}
                                        </span>
                                        {entry.displayName}
                                      </span>
                                      <span className="font-mono tabular-nums shrink-0">
                                        {formatProjectorGroupScore(battle.gameType, entry)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </motion.div>
                          ) : activeMatch ? (
                            isGroup ? (
                              /* Simultaneous Group Showdown Progress */
                              <div className="space-y-3">
                                <div className="rounded-xl bg-[#EEF2F7] px-3.5 py-2 text-xs font-bold text-[#475569] flex items-center justify-between gap-2">
                                  <span className="truncate">
                                    {getGroupStatusSubtitle(battle.gameType, activeMatch.subRound)}
                                  </span>
                                  <span className="font-mono tabular-nums text-[#0F766E] shrink-0">
                                    {submittedIds.size}/{groupParticipantIds.length}名完了
                                  </span>
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                  {groupParticipantIds.map((pid) => {
                                    const pName = participantNameById[pid] ?? pid;
                                    const done = submittedIds.has(pid);
                                    return (
                                      <div
                                        key={pid}
                                        className={`rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                                          done ? 'bg-[#D9F5EE]' : 'bg-[#EEF2F7]'
                                        }`}
                                      >
                                        <span className="text-sm sm:text-base font-extrabold text-[#0F172A] truncate">
                                          {pName}
                                        </span>
                                        <span
                                          className={`inline-flex items-center gap-1 text-xs font-bold shrink-0 ${
                                            done ? 'text-[#0D524C]' : 'text-[#C2410C]'
                                          }`}
                                        >
                                          {done ? (
                                            <>
                                              <CheckCircle2 className="w-3.5 h-3.5" />
                                              完了！
                                            </>
                                          ) : (
                                            <>
                                              <Clock className="w-3.5 h-3.5" />
                                              挑戦中
                                            </>
                                          )}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>

                                <div className="flex items-center justify-between text-xs text-[#64748B] pt-0.5">
                                  <span>全員完了で自動決着（自動失格なし）</span>
                                  <button
                                    type="button"
                                    disabled={busyAction !== null}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onResolveBattleTimeout(battle.battleId);
                                    }}
                                    className="px-3 py-1.5 rounded-xl bg-[#FFE4E6] text-xs font-bold text-[#9F1239] hover:bg-[#FECDD3] transition-colors shrink-0"
                                  >
                                    未提出を締切・判定
                                  </button>
                                </div>
                              </div>
                            ) : (
                              /* 1v1 Head-to-Head VS Showdown (Legacy RPS & Number Card) */
                              <div className="space-y-3">
                                {activeMatch.consecutiveDraws > 0 && (
                                  <div className="surface-warm rounded-xl px-3.5 py-2 flex items-center justify-between gap-2">
                                    <span className="text-xs sm:text-sm font-extrabold">
                                      {battle.gameType === MiniGameType.NUMBER_CARD
                                        ? `引き分け ${activeMatch.consecutiveDraws}回目！もう一回！`
                                        : `あいこ ${activeMatch.consecutiveDraws}回目！もう一回！`}
                                    </span>
                                    {battle.gameType === MiniGameType.RPS &&
                                      activeMatch.revealedHandA && (
                                        <span className="inline-flex items-center gap-1 text-xs font-bold">
                                          <RpsHandIcon
                                            hand={activeMatch.revealedHandA}
                                            className="w-4 h-4"
                                          />
                                          お互い{RPS_HAND_LABELS[activeMatch.revealedHandA]}
                                        </span>
                                      )}
                                    {battle.gameType === MiniGameType.NUMBER_CARD &&
                                      activeMatch.revealedCardA != null && (
                                        <span className="font-mono text-xs font-bold">
                                          お互い［{activeMatch.revealedCardA}］
                                        </span>
                                      )}
                                  </div>
                                )}

                                <div className="grid grid-cols-11 items-stretch gap-2">
                                  <div
                                    className={`col-span-5 rounded-2xl p-3 text-center flex flex-col items-center justify-center gap-1.5 transition-colors ${
                                      playerASubmitted ? 'bg-[#D9F5EE]' : 'bg-[#EEF2F7]'
                                    }`}
                                  >
                                    <div
                                      className={`font-extrabold text-[#0F172A] leading-tight break-words w-full ${
                                        battleLayout === 'arena'
                                          ? 'text-xl sm:text-2xl'
                                          : 'text-lg sm:text-xl'
                                      }`}
                                    >
                                      {activeMatch.playerAName}
                                    </div>
                                    <div
                                      className={`inline-flex items-center gap-1 text-xs font-bold ${
                                        playerASubmitted ? 'text-[#0D524C]' : 'text-[#C2410C]'
                                      }`}
                                    >
                                      {playerASubmitted ? (
                                        <>
                                          <CheckCircle2 className="w-3.5 h-3.5" />
                                          準備完了！
                                        </>
                                      ) : (
                                        <>
                                          <Clock className="w-3.5 h-3.5" />
                                          選択中...
                                        </>
                                      )}
                                    </div>
                                  </div>

                                  <div className="col-span-1 flex items-center justify-center">
                                    <span className="font-display text-sm sm:text-base font-black text-[#EA580C]">
                                      VS
                                    </span>
                                  </div>

                                  <div
                                    className={`col-span-5 rounded-2xl p-3 text-center flex flex-col items-center justify-center gap-1.5 transition-colors ${
                                      playerBSubmitted ? 'bg-[#D9F5EE]' : 'bg-[#EEF2F7]'
                                    }`}
                                  >
                                    <div
                                      className={`font-extrabold text-[#0F172A] leading-tight break-words w-full ${
                                        battleLayout === 'arena'
                                          ? 'text-xl sm:text-2xl'
                                          : 'text-lg sm:text-xl'
                                      }`}
                                    >
                                      {activeMatch.playerBName}
                                    </div>
                                    <div
                                      className={`inline-flex items-center gap-1 text-xs font-bold ${
                                        playerBSubmitted ? 'text-[#0D524C]' : 'text-[#C2410C]'
                                      }`}
                                    >
                                      {playerBSubmitted ? (
                                        <>
                                          <CheckCircle2 className="w-3.5 h-3.5" />
                                          準備完了！
                                        </>
                                      ) : (
                                        <>
                                          <Clock className="w-3.5 h-3.5" />
                                          選択中...
                                        </>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center justify-between text-xs text-[#64748B] pt-0.5">
                                  <span className="tabular-nums font-medium">
                                    {activeMatch.bracketRound}回戦 · {activeMatch.subRound}本目
                                    {battle.gameType === MiniGameType.NUMBER_CARD
                                      ? ' · 1は5に勝つ'
                                      : ''}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={busyAction !== null}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onResolveBattleTimeout(battle.battleId);
                                    }}
                                    className="px-3 py-1.5 rounded-xl bg-[#FFE4E6] text-xs font-bold text-[#9F1239] hover:bg-[#FECDD3] transition-colors"
                                  >
                                    未提出を締切・判定
                                  </button>
                                </div>
                              </div>
                            )
                          ) : null}
                        </motion.div>
                      );
                    })}
                  </div>
                )}

                {/* Sticky Live Classroom Map (Always Shows Which Desks Are In Battle!) */}
                {battleLayout !== 'arena' && (
                  <div
                    className={`${
                      battleLayout === 'split' ? 'xl:col-span-7 xl:sticky xl:top-2' : 'w-full'
                    } surface-card rounded-3xl p-4 sm:p-5 lg:p-6`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-sm sm:text-base font-bold text-[#0F172A]">
                          バトル中の座席マップ
                        </h3>
                        {incompleteBattles.length > 0 && (
                          <span className="text-xs font-bold text-[#C2410C]">
                            オレンジ枠の席をタップで詳細へ注目
                          </span>
                        )}
                      </div>
                      <span className="font-mono tabular-nums text-xs sm:text-sm font-bold text-[#0F766E]">
                        確定 {bundle.assignments.length} / {presentParticipants.length}名（{assignedPercent}%）
                      </span>
                    </div>
                    <SeatMap
                      rows={event.rows}
                      cols={event.cols}
                      seats={bundle.seats}
                      mode="teacher-live"
                      size={battleLayout === 'map' ? 'projector-full' : 'projector'}
                      flipView={flipView}
                      showColumnGuides
                      contestedSeatIds={contestedSeatIds}
                      battleInfoBySeat={battleInfoBySeat}
                      focusedSeatId={focusedSeatId}
                      onFocusSeat={handleFocusSeat}
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STAGE 5: FINAL_REVIEW & COMPLETED — Celebratory Banner + Edge-to-Edge Giant SeatMap */}
          {isFinalOrDone && (
            <div className="space-y-3">
              {event.status === EventStatus.COMPLETED ? (
                <motion.div
                  initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3 }}
                  className="bg-[#0F766E] text-white rounded-2xl px-5 py-3 flex flex-wrap items-center justify-between gap-3 shadow-[0_6px_22px_rgba(15,118,110,0.25)]"
                >
                  <div className="flex items-center gap-2.5">
                    <Sparkles className="w-6 h-6 text-[#FBBF24] shrink-0" />
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                      <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight">
                        新しい座席表が確定しました！
                      </h2>
                      <span className="text-xs sm:text-sm text-white/85">
                        各自の新しい席を確認してください（生徒端末にも公開済み）
                      </span>
                    </div>
                  </div>
                  <div className="font-mono tabular-nums text-lg sm:text-xl font-extrabold text-[#FDE68A]">
                    確定 {bundle.assignments.length} / {presentParticipants.length} 名
                  </div>
                </motion.div>
              ) : (
                <div className="surface-card rounded-2xl px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Lock className="w-5 h-5 text-[#2563EB] shrink-0" />
                    <div>
                      <h2 className="font-display text-lg sm:text-xl font-bold text-[#0F172A]">
                        {unassignedPresent.length > 0
                          ? `最終割り当て待ち（残り ${unassignedPresent.length} 名）`
                          : '最終座席表の確認（確定前プレビュー）'}
                      </h2>
                    </div>
                  </div>
                  <div className="font-mono tabular-nums text-lg font-extrabold text-[#0F766E]">
                    {bundle.assignments.length} / {presentParticipants.length} 名
                  </div>
                </div>
              )}

              <div className="surface-card rounded-3xl p-3 sm:p-4">
                <SeatMap
                  rows={event.rows}
                  cols={event.cols}
                  seats={bundle.seats}
                  mode="teacher-live"
                  size="projector-full"
                  flipView={flipView}
                  showColumnGuides
                  revealAnimation={event.status === EventStatus.COMPLETED}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
