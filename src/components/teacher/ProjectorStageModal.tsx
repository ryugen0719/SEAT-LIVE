import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowRight,
  ArrowUpDown,
  Brain,
  CheckCircle2,
  Clock,
  Columns2,
  Eye,
  EyeOff,
  Layers,
  LayoutGrid,
  Lock,
  Maximize2,
  Minimize2,
  QrCode,
  Shuffle,
  Sparkles,
  Swords,
  Timer,
  Trophy,
  X,
} from 'lucide-react';
import { isGiantKilling } from '../../engine/rps';
import {
  AttendanceStatus,
  BattleStatus,
  EVENT_STATUS_LABELS,
  EventStatus,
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
import { SeatMap } from '../SeatMap';

function MiniGameBadgeIcon({ gameType, className = 'w-4 h-4' }: { gameType: MiniGameType; className?: string }) {
  switch (gameType) {
    case MiniGameType.NUMBER_CARD:
      return <Layers className={className} />;
    case MiniGameType.TIMER_STOP:
      return <Timer className={className} />;
    case MiniGameType.MEMORY_GRID:
      return <Brain className={className} />;
    default:
      return <Swords className={className} />;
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
  const stageScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    stageScrollRef.current?.scrollTo({ top: 0 });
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
  if (!event) return null;

  // Privacy guard: ONLY present participants are ever referenced in Projector Mode (Spec 3-2)
  const presentParticipants = bundle.participants.filter(
    (p) => p.attendance === AttendanceStatus.PRESENT,
  );
  const joinedParticipants = presentParticipants.filter(
    (p) => p.participantStatus === ParticipantStatus.JOINED,
  );
  const assignedIds = new Set(bundle.assignments.map((a) => a.studentId));
  const unassignedPresent = presentParticipants.filter((p) => !assignedIds.has(p.studentId));

  const currentRound = event.round === 2 ? 2 : 1;
  const currentRoundPrefs = bundle.preferences.filter((p) => p.round === currentRound);
  const prefCountBySeat: Record<string, number> = {};
  for (const p of currentRoundPrefs) {
    prefCountBySeat[p.seatId] = (prefCountBySeat[p.seatId] ?? 0) + 1;
  }

  const roundTargetCount =
    event.status === EventStatus.PREFERENCE_2
      ? Math.max(unassignedPresent.length, currentRoundPrefs.length)
      : presentParticipants.length;

  const currentRoundBattles = bundle.battles.filter((b) => b.round === currentRound);
  const incompleteBattles = currentRoundBattles.filter(
    (b) => b.status !== BattleStatus.COMPLETED,
  );
  const contestedSeatIds = new Set(incompleteBattles.map((b) => b.targetSeatId));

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
    event.status === EventStatus.PREFERENCE_1 || event.status === EventStatus.PREFERENCE_2;
  const isBattlePhase =
    event.status === EventStatus.BATTLE_1 || event.status === EventStatus.BATTLE_2;
  const isFinalOrDone =
    event.status === EventStatus.FINAL_REVIEW || event.status === EventStatus.COMPLETED;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#F4F5F2] text-[#1D2622] flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="教室プロジェクター投影モード"
      data-testid="projector-stage-modal"
    >
      {/* Ultra-Slim Borderless Projector Top Bar + Integrated Step Rail */}
      <header className="bg-white/95 backdrop-blur-md shadow-[0_2px_14px_rgba(29,38,34,0.045)] shrink-0">
        <div className="max-w-[1760px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          {/* Left: Classroom Identity & Live Tally */}
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-display text-sm sm:text-base font-bold tracking-tight text-[#1F5E4B] whitespace-nowrap shrink-0">
              SEAT LIVE
            </span>
            <span className="w-1 h-1 rounded-full bg-[#C5CEC9] shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex items-baseline gap-2.5 flex-wrap">
              <span className="font-display text-sm sm:text-base font-bold text-[#1D2622] truncate">
                {event.title.includes(event.className)
                  ? event.title
                  : `${event.className} · ${event.title}`}
              </span>
              <span className="text-xs text-[#6F7D77] tabular-nums whitespace-nowrap">
                コード <strong className="font-mono text-[#1D2622]">{event.joinCode}</strong> · 確定{' '}
                <strong className="font-mono text-[#1F5E4B]">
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
                className="px-3 py-1.5 rounded-xl bg-[#EBEEE9] text-xs font-semibold text-[#1D2622] hover:bg-[#E1E6DE] transition-colors whitespace-nowrap"
              >
                {demoAction.label}
              </button>
            )}

            {isPreferencePhase && (
              <button
                type="button"
                onClick={() => setShowLivePrefCounts((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EBEEE9] text-xs font-semibold text-[#1D2622] hover:bg-[#E1E6DE] transition-colors whitespace-nowrap"
              >
                {showLivePrefCounts ? (
                  <>
                    <Eye className="w-3.5 h-3.5 text-[#2866A8]" />
                    希望数表示中
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5 text-[#6F7D77]" />
                    希望数非表示
                  </>
                )}
              </button>
            )}

            {event.status !== EventStatus.CHECK_IN && (
              <button
                type="button"
                onClick={onToggleFlipView}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EBEEE9] text-xs font-semibold text-[#1D2622] hover:bg-[#E1E6DE] transition-colors whitespace-nowrap"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                {flipView ? '黒板を上へ' : '黒板を反転'}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenQrSpotlight}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E2F0EB] text-xs font-bold text-[#144335] hover:bg-[#D4E8E0] transition-colors whitespace-nowrap"
            >
              <QrCode className="w-3.5 h-3.5" />
              QRを大きく表示
            </button>

            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#EBEEE9] text-xs font-semibold text-[#1D2622] hover:bg-[#E1E6DE] transition-colors whitespace-nowrap"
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
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#2866A8] text-white text-xs sm:text-sm font-bold hover:bg-[#1F548E] disabled:opacity-40 transition-colors whitespace-nowrap"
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
                    ? 'bg-[#2866A8] hover:bg-[#1F548E]'
                    : 'bg-[#1F5E4B] hover:bg-[#184C3C]'
                }`}
              >
                <span>{primaryControl.label}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#EBEEE9] text-xs font-semibold text-[#4C5953] hover:bg-[#E1E6DE] hover:text-[#1D2622] transition-colors whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              管理画面へ戻る
            </button>
          </div>
        </div>

        {/* Integrated Ultra-Slim Phase Step Rail */}
        <div className="bg-[#F4F5F2]/80">
          <div className="max-w-[1760px] mx-auto px-4 sm:px-6 py-1.5">
            <PhaseProgressBar status={event.status} variant="projector-slim" />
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
                  <div className="text-sm font-bold text-[#1F5E4B]">
                    スマートフォンで参加してください
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1D2622]">
                    QRコード読み取り・参加受付中
                  </h2>
                </div>

                <div className="p-5 bg-[#F4F5F2] rounded-3xl">
                  <div className="p-3 bg-white rounded-2xl">
                    <QRCodeSVG
                      value={joinUrl}
                      size={290}
                      level="M"
                      className="w-[225px] h-[225px] xl:w-[270px] xl:h-[270px]"
                    />
                  </div>
                </div>

                <div className="w-full bg-[#F4F5F2] rounded-2xl py-3.5 px-5">
                  <div className="text-xs font-semibold text-[#6F7D77]">参加コード</div>
                  <div className="text-4xl xl:text-5xl font-extrabold font-mono tracking-[0.22em] text-[#1D2622] tabular-nums pl-[0.22em]">
                    {event.joinCode}
                  </div>
                </div>
              </div>

              {/* Live Join Progress Column */}
              <div className="lg:col-span-7 surface-card rounded-3xl p-6 sm:p-7 flex flex-col justify-between space-y-5">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-display text-xl sm:text-2xl font-bold text-[#1D2622]">
                      {isSelfEntry ? '生徒セルフ登録状況' : '参加確認状況'}
                    </h3>
                    <div className="font-mono tabular-nums text-3xl sm:text-4xl font-extrabold text-[#1F5E4B]">
                      {isSelfEntry ? presentParticipants.length : joinedParticipants.length}
                      <span className="text-lg font-semibold text-[#6F7D77]">
                        {isSelfEntry
                          ? ` 名登録済み（有効座席 ${event.availableSeatCount}席）`
                          : ` / ${presentParticipants.length} 名（${joinPercent}%）`}
                      </span>
                    </div>
                  </div>

                  <div className="h-4 w-full bg-[#EBEEE9] rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 rounded-full ${
                        isSelfEntry && presentParticipants.length > event.availableSeatCount
                          ? 'bg-[#B45E43]'
                          : 'bg-[#1F5E4B]'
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
                  <div className="text-xs font-semibold text-[#6F7D77] mb-3">
                    {isSelfEntry
                      ? 'QRコードから出席番号と氏名を入力すると、ここに名前が表示されます'
                      : '参加済みの生徒が緑色に点灯します（欠席者は表示されません）'}
                  </div>
                  {presentParticipants.length === 0 ? (
                    <div className="rounded-2xl bg-[#F4F5F2] py-12 px-6 text-center text-sm text-[#6F7D77]">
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
                                ? 'bg-[#E2F0EB] text-[#144335]'
                                : 'bg-[#F4F5F2] text-[#8C9892]'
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
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-[#1D2622]">
                    席替え準備中 — 教室レイアウト確認
                  </h2>
                  <p className="text-xs sm:text-sm text-[#4C5953] mt-0.5">
                    使用可能な座席 {event.availableSeatCount} 席を確認し、「参加受付を開始する」を押すとQRコード受付が始まります。
                  </p>
                </div>
                <div className="font-mono tabular-nums text-lg font-extrabold text-[#1F5E4B]">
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

          {/* STAGE 3: PREFERENCE_1 / PREFERENCE_2 — Compact Top Callout + Giant Full-Width SeatMap */}
          {isPreferencePhase && (
            <div className="space-y-3.5">
              <div className="surface-card rounded-2xl px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-0.5 flex-1">
                  <div className="text-xs font-extrabold text-[#2866A8] uppercase tracking-wider">
                    {event.status === EventStatus.PREFERENCE_1
                      ? '第1希望 受付中'
                      : '第2希望（再選択）受付中'}
                  </div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-[#1D2622]">
                    希望する空席を1つ選んで送信してください
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-5 shrink-0">
                  <div className="min-w-[220px] space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-bold text-[#4C5953]">提出状況</span>
                      <span className="font-mono tabular-nums text-2xl font-extrabold text-[#1F5E4B]">
                        {currentRoundPrefs.length}
                        <span className="text-sm font-semibold text-[#6F7D77]">
                          {' '}
                          / {roundTargetCount}名
                        </span>
                      </span>
                    </div>
                    <div className="h-3 w-full bg-[#EBEEE9] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#2866A8] transition-all duration-300 rounded-full"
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

          {/* STAGE 4: BATTLE_1 / BATTLE_2 — Dramatic Multi-Game Arena + Switchable Full-Size SeatMap */}
          {isBattlePhase && (
            <div className="space-y-3.5">
              {/* Battle Stage Header with 3-Way Layout Switcher */}
              <div className="surface-card rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#FDF0DA] text-[#7A4707] flex items-center justify-center shrink-0">
                    <Swords className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-[#9A5D0A]">
                      第{currentRound}希望 ミニゲーム争奪戦
                    </div>
                    <h2 className="font-display text-lg sm:text-2xl font-bold text-[#1D2622] leading-tight">
                      {incompleteBattles.length > 0
                        ? `残り ${incompleteBattles.length} 件の争奪戦が進行中`
                        : 'すべての争奪戦が決着しました！'}
                    </h2>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="font-mono tabular-nums text-lg font-extrabold text-[#1F5E4B]">
                    完了 {currentRoundBattles.length - incompleteBattles.length} /{' '}
                    {currentRoundBattles.length}件
                  </div>

                  {/* Layout Switcher: Split / Arena Full / SeatMap Full */}
                  <div
                    className="flex items-center gap-1 p-1 bg-[#EBEEE9] rounded-xl"
                    role="group"
                    aria-label="表示レイアウト切替"
                  >
                    <button
                      type="button"
                      onClick={() => setBattleLayout('split')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                        battleLayout === 'split'
                          ? 'bg-white text-[#1D2622] shadow-xs'
                          : 'text-[#4C5953] hover:text-[#1D2622]'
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
                          ? 'bg-white text-[#1D2622] shadow-xs'
                          : 'text-[#4C5953] hover:text-[#1D2622]'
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
                          ? 'bg-white text-[#1D2622] shadow-xs'
                          : 'text-[#4C5953] hover:text-[#1D2622]'
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      座席表を大きく
                    </button>
                  </div>
                </div>
              </div>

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
                        ? 'xl:col-span-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-3.5'
                        : 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4'
                    }
                  >
                    {currentRoundBattles.map((battle) => {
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
                        ? presentParticipants.find((p) => p.studentId === battle.winnerStudentId)
                            ?.displayName
                        : null;
                      const lastFinished = [...battle.matches]
                        .reverse()
                        .find((m) => m.resolution !== null);
                      const isCompleted = battle.status === BattleStatus.COMPLETED;
                      const groupParticipantIds =
                        activeMatch?.groupParticipantIds ?? battle.participantIds;
                      const groupResults = lastFinished?.revealedGroupResults ?? [];

                      return (
                        <motion.div
                          key={battle.battleId}
                          layout={!prefersReducedMotion}
                          initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.25 }}
                          className={`rounded-3xl p-4 sm:p-5 space-y-3.5 ${
                            isCompleted
                              ? 'surface-card'
                              : 'bg-[#FFFDF8] shadow-[0_6px_26px_rgba(199,122,20,0.12)]'
                          }`}
                        >
                          {/* Battle Card Header */}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`font-mono text-lg sm:text-xl font-extrabold ${
                                  isCompleted ? 'text-[#1F5E4B]' : 'text-[#1D2622]'
                                }`}
                              >
                                座席 {battle.targetSeatLabel}
                              </span>
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#7A4707] bg-[#FDF0DA] rounded-lg px-2.5 py-0.5">
                                <MiniGameBadgeIcon gameType={battle.gameType} className="w-3.5 h-3.5" />
                                {MINI_GAME_SHORT_LABELS[battle.gameType]}
                              </span>
                              <span className="text-xs font-semibold text-[#6F7D77] tabular-nums">
                                {battle.participantIds.length}名
                              </span>
                            </div>
                            {activeMatch?.deadlineMs && !isCompleted && (
                              <CountdownTimer
                                deadlineMs={activeMatch.deadlineMs}
                                label="残り"
                                compact
                                onExpire={() => onResolveBattleTimeout(battle.battleId)}
                              />
                            )}
                          </div>

                          {/* Completed Winner Reveal */}
                          {isCompleted ? (
                            <motion.div
                              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96 }}
                              animate={{ opacity: 1, scale: 1 }}
                              transition={{ duration: 0.3 }}
                              className="rounded-2xl bg-[#1F5E4B] text-white p-4 space-y-3"
                            >
                              <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <Trophy className="w-6 h-6 text-[#F5C26B] shrink-0" />
                                  <div className="min-w-0">
                                    <div className="text-[11px] font-semibold text-white/75">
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
                                  <div className="pt-2.5 bg-white/10 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs text-white/95">
                                    <span className="inline-flex items-center gap-1.5 font-semibold truncate">
                                      <RpsHandIcon
                                        hand={lastFinished.revealedHandA}
                                        className="w-5 h-5 text-[#F5C26B] shrink-0"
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
                                        className="w-5 h-5 text-[#F5C26B] shrink-0"
                                      />
                                    </span>
                                  </div>
                                )}

                              {/* Number Card Final Reveal */}
                              {battle.gameType === MiniGameType.NUMBER_CARD &&
                                lastFinished?.revealedCardA != null &&
                                lastFinished?.revealedCardB != null && (
                                  <div className="bg-white/10 rounded-xl px-3 py-2 space-y-1.5">
                                    {isGiantKilling(
                                      lastFinished.revealedCardA,
                                      lastFinished.revealedCardB,
                                    ) && (
                                      <div className="text-center text-xs font-extrabold text-[#F5C26B]">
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

                              {/* Group Game Ranked Podium (TIMER_STOP & MEMORY_GRID) */}
                              {isGroup && groupResults.length > 0 && (
                                <div className="space-y-1 pt-1">
                                  {groupResults.slice(0, 5).map((entry) => (
                                    <div
                                      key={entry.studentId}
                                      className={`flex items-center justify-between gap-2 text-xs sm:text-sm rounded-xl px-2.5 py-1.5 ${
                                        entry.studentId === battle.winnerStudentId
                                          ? 'bg-white/15 font-extrabold text-[#F5C26B]'
                                          : 'bg-white/5 text-white/85'
                                      }`}
                                    >
                                      <span className="truncate">
                                        <span className="font-mono mr-1.5">
                                          {entry.submitted ? `${entry.rank}位` : '未'}
                                        </span>
                                        {entry.displayName}
                                      </span>
                                      <span className="font-mono tabular-nums shrink-0">
                                        {!entry.submitted
                                          ? '未提出'
                                          : battle.gameType === MiniGameType.TIMER_STOP &&
                                              entry.elapsedMs != null
                                            ? `${(entry.elapsedMs / 1000).toFixed(2)}秒 (${
                                                entry.elapsedMs >= SCHEMA_LIMITS.TIMER_TARGET_MS
                                                  ? '+'
                                                  : '-'
                                              }${(
                                                Math.abs(
                                                  entry.elapsedMs - SCHEMA_LIMITS.TIMER_TARGET_MS,
                                                ) / 1000
                                              ).toFixed(2)}s)`
                                            : `${entry.memoryScore ?? 0}/5問${
                                                entry.elapsedMs != null
                                                  ? ` (${(entry.elapsedMs / 1000).toFixed(1)}s)`
                                                  : ''
                                              }`}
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
                                <div className="rounded-xl bg-[#F4F5F2] px-3.5 py-2 text-xs font-bold text-[#4C5953] flex items-center justify-between gap-2">
                                  <span>
                                    {battle.gameType === MiniGameType.TIMER_STOP
                                      ? '5.00秒ピッタリ止め 全員一斉計測中（結果非公開）'
                                      : '12マス位置記憶（8秒暗記→全5問）全員一斉挑戦中'}
                                  </span>
                                  <span className="font-mono tabular-nums text-[#1F5E4B] shrink-0">
                                    {submittedIds.size}/{groupParticipantIds.length}名完了
                                  </span>
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                  {groupParticipantIds.map((pid) => {
                                    const pName =
                                      presentParticipants.find((p) => p.studentId === pid)
                                        ?.displayName ?? pid;
                                    const done = submittedIds.has(pid);
                                    return (
                                      <div
                                        key={pid}
                                        className={`rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                                          done ? 'bg-[#E2F0EB]' : 'bg-[#F4F5F2]'
                                        }`}
                                      >
                                        <span className="text-sm sm:text-base font-extrabold text-[#1D2622] truncate">
                                          {pName}
                                        </span>
                                        <span
                                          className={`inline-flex items-center gap-1 text-xs font-bold shrink-0 ${
                                            done ? 'text-[#144335]' : 'text-[#9A5D0A]'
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

                                <div className="flex items-center justify-between text-xs text-[#6F7D77] pt-0.5">
                                  <span>全員完了すると自動でランキングを発表します</span>
                                  <button
                                    type="button"
                                    disabled={busyAction !== null}
                                    onClick={() => onResolveBattleTimeout(battle.battleId)}
                                    className="px-3 py-1.5 rounded-xl bg-[#EBEEE9] text-xs font-semibold text-[#1D2622] hover:bg-[#E1E6DE] transition-colors shrink-0"
                                  >
                                    時間切れ判定
                                  </button>
                                </div>
                              </div>
                            ) : (
                              /* 1v1 Head-to-Head VS Showdown (RPS & Number Card) */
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
                                      playerASubmitted ? 'bg-[#E2F0EB]' : 'bg-[#F4F5F2]'
                                    }`}
                                  >
                                    <div
                                      className={`font-extrabold text-[#1D2622] leading-tight break-words w-full ${
                                        battleLayout === 'arena'
                                          ? 'text-xl sm:text-2xl'
                                          : 'text-lg sm:text-xl'
                                      }`}
                                    >
                                      {activeMatch.playerAName}
                                    </div>
                                    <div
                                      className={`inline-flex items-center gap-1 text-xs font-bold ${
                                        playerASubmitted ? 'text-[#144335]' : 'text-[#9A5D0A]'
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
                                    <span className="font-display text-sm sm:text-base font-black text-[#C77A14]">
                                      VS
                                    </span>
                                  </div>

                                  <div
                                    className={`col-span-5 rounded-2xl p-3 text-center flex flex-col items-center justify-center gap-1.5 transition-colors ${
                                      playerBSubmitted ? 'bg-[#E2F0EB]' : 'bg-[#F4F5F2]'
                                    }`}
                                  >
                                    <div
                                      className={`font-extrabold text-[#1D2622] leading-tight break-words w-full ${
                                        battleLayout === 'arena'
                                          ? 'text-xl sm:text-2xl'
                                          : 'text-lg sm:text-xl'
                                      }`}
                                    >
                                      {activeMatch.playerBName}
                                    </div>
                                    <div
                                      className={`inline-flex items-center gap-1 text-xs font-bold ${
                                        playerBSubmitted ? 'text-[#144335]' : 'text-[#9A5D0A]'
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

                                <div className="flex items-center justify-between text-xs text-[#6F7D77] pt-0.5">
                                  <span className="tabular-nums font-medium">
                                    {activeMatch.bracketRound}回戦 · {activeMatch.subRound}本目
                                    {battle.gameType === MiniGameType.NUMBER_CARD
                                      ? ' · 1は5に勝つ'
                                      : ''}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={busyAction !== null}
                                    onClick={() => onResolveBattleTimeout(battle.battleId)}
                                    className="px-3 py-1.5 rounded-xl bg-[#EBEEE9] text-xs font-semibold text-[#1D2622] hover:bg-[#E1E6DE] transition-colors"
                                  >
                                    時間切れ判定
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

                {/* Live Classroom Map (Split OR Full-Screen Maximized) */}
                {battleLayout !== 'arena' && (
                  <div
                    className={`${
                      battleLayout === 'split' ? 'xl:col-span-7' : 'w-full'
                    } surface-card rounded-3xl p-4 sm:p-5 lg:p-6`}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="font-display text-sm sm:text-base font-bold text-[#1D2622]">
                        現在の確定・争奪戦マップ
                      </h3>
                      <span className="font-mono tabular-nums text-xs sm:text-sm font-bold text-[#1F5E4B]">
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
                  className="bg-[#1F5E4B] text-white rounded-2xl px-5 py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5">
                    <Sparkles className="w-6 h-6 text-[#F5C26B] shrink-0" />
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                      <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight">
                        新しい座席表が確定しました！
                      </h2>
                      <span className="text-xs sm:text-sm text-white/85">
                        各自の新しい席を確認してください（生徒端末にも公開済み）
                      </span>
                    </div>
                  </div>
                  <div className="font-mono tabular-nums text-lg sm:text-xl font-extrabold text-[#F5C26B]">
                    確定 {bundle.assignments.length} / {presentParticipants.length} 名
                  </div>
                </motion.div>
              ) : (
                <div className="surface-card rounded-2xl px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Lock className="w-5 h-5 text-[#2866A8] shrink-0" />
                    <div>
                      <h2 className="font-display text-lg sm:text-xl font-bold text-[#1D2622]">
                        {unassignedPresent.length > 0
                          ? `最終割り当て待ち（残り ${unassignedPresent.length} 名）`
                          : '最終座席表の確認（確定前プレビュー）'}
                      </h2>
                    </div>
                  </div>
                  <div className="font-mono tabular-nums text-lg font-extrabold text-[#1F5E4B]">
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
