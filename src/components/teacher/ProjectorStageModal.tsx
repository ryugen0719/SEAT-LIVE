import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowRight,
  ArrowUpDown,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Maximize2,
  Minimize2,
  QrCode,
  Shuffle,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import {
  AttendanceStatus,
  BattleStatus,
  EVENT_STATUS_LABELS,
  EventStatus,
  MatchResolution,
  ParticipantStatus,
  RPS_HAND_LABELS,
} from '../../engine/types';
import { EventBundle } from '../../services/storeTypes';
import { CountdownTimer } from '../CountdownTimer';
import { PhaseProgressBar } from '../PhaseProgressBar';
import { SeatMap } from '../SeatMap';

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
  const [isFullscreen, setIsFullscreen] = useState(false);
  // Privacy-first default: hide live per-seat preference counts during active preference collection
  // so students cannot game last-second seat selections by looking at the projector.
  const [showLivePrefCounts, setShowLivePrefCounts] = useState(false);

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

  // Round 1 target = all present; Round 2 target = unassigned present students
  const roundTargetCount =
    event.status === EventStatus.PREFERENCE_2
      ? Math.max(unassignedPresent.length, currentRoundPrefs.length)
      : presentParticipants.length;

  const currentRoundBattles = bundle.battles.filter((b) => b.round === currentRound);
  const incompleteBattles = currentRoundBattles.filter(
    (b) => b.status !== BattleStatus.COMPLETED,
  );
  const contestedSeatIds = new Set(incompleteBattles.map((b) => b.targetSeatId));

  const joinPercent =
    presentParticipants.length > 0
      ? Math.min(100, Math.round((joinedParticipants.length / presentParticipants.length) * 100))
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
      className="fixed inset-0 z-50 bg-[#F4F7F5] text-[#11181C] flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="教室プロジェクター投影モード"
      data-testid="projector-stage-modal"
    >
      {/* Top Projector Header & Teacher Progression Bar */}
      <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 shrink-0">
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Left: Classroom Identity & Status */}
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-display text-base font-extrabold tracking-tight text-[#143B2E] whitespace-nowrap shrink-0">
              SEAT LIVE
            </span>
            <span className="text-slate-300 shrink-0" aria-hidden="true">
              |
            </span>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-bold text-slate-900 truncate">
                {event.title.includes(event.className)
                  ? event.title
                  : `${event.className} · ${event.title}`}
              </div>
              <div className="text-xs text-slate-500 tabular-nums truncate">
                現在：{EVENT_STATUS_LABELS[event.status]} · 参加コード{' '}
                <strong className="font-mono text-slate-900">{event.joinCode}</strong> · 確定{' '}
                {bundle.assignments.length}/{presentParticipants.length}名
              </div>
            </div>
          </div>

          {/* Right: Projector Utility Controls + Primary Progression Action */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {demoAction && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={demoAction.onClick}
                className="px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
              >
                {demoAction.label}
              </button>
            )}

            {isPreferencePhase && (
              <button
                type="button"
                onClick={() => setShowLivePrefCounts((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                {showLivePrefCounts ? (
                  <>
                    <Eye className="w-4 h-4 text-[#1D4ED8]" />
                    希望数を表示中
                  </>
                ) : (
                  <>
                    <EyeOff className="w-4 h-4 text-slate-500" />
                    希望数は非表示
                  </>
                )}
              </button>
            )}

            {event.status !== EventStatus.CHECK_IN && (
              <button
                type="button"
                onClick={onToggleFlipView}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <ArrowUpDown className="w-4 h-4" />
                {flipView ? '黒板を上へ' : '黒板を反転'}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenQrSpotlight}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#143B2E]/30 bg-[#EDF5F1] text-xs font-bold text-[#143B2E] hover:bg-[#DFECE6] whitespace-nowrap"
            >
              <QrCode className="w-4 h-4" />
              QRを大きく表示
            </button>

            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              aria-label={isFullscreen ? '全画面表示を終了' : '全画面表示にする'}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-4 h-4" />
                  縮小
                </>
              ) : (
                <>
                  <Maximize2 className="w-4 h-4" />
                  全画面
                </>
              )}
            </button>

            {secondaryControl && (
              <button
                type="button"
                disabled={secondaryControl.disabled}
                onClick={secondaryControl.onClick}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1D4ED8] text-white text-xs sm:text-sm font-bold hover:bg-[#1E40AF] disabled:opacity-40 whitespace-nowrap"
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
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-white text-xs sm:text-sm font-bold disabled:opacity-40 whitespace-nowrap ${
                  primaryControl.tone === 'blue'
                    ? 'bg-[#1D4ED8] hover:bg-[#1E40AF]'
                    : 'bg-[#143B2E] hover:bg-[#1B4F3E]'
                }`}
              >
                <span>{primaryControl.label}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <X className="w-4 h-4" />
              管理画面へ戻る
            </button>
          </div>
        </div>
      </header>

      {/* Main Projector Stage Content */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-5">
        <div className="max-w-[1600px] mx-auto space-y-5">
          {/* Compact Projector Step Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl px-6 py-4">
            <PhaseProgressBar status={event.status} variant="projector" />
          </div>

          {/* STAGE 1: CHECK_IN — Giant QR + Live Check-in Roster */}
          {event.status === EventStatus.CHECK_IN && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Giant QR Column */}
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 flex flex-col items-center justify-center text-center space-y-5">
                <div className="space-y-1">
                  <div className="text-sm font-bold text-[#143B2E]">
                    スマートフォンで参加してください
                  </div>
                  <h2 className="text-2xl font-extrabold text-slate-900">
                    QRコード読み取り・参加受付中
                  </h2>
                </div>

                <div className="p-5 bg-white border-2 border-slate-200 rounded-2xl">
                  <QRCodeSVG
                    value={joinUrl}
                    size={280}
                    level="M"
                    className="w-[220px] h-[220px] xl:w-[270px] xl:h-[270px]"
                  />
                </div>

                <div className="w-full bg-[#F6F8F7] border border-slate-200 rounded-2xl py-3.5 px-5">
                  <div className="text-xs font-semibold text-slate-500">参加コード</div>
                  <div className="text-4xl xl:text-5xl font-extrabold font-mono tracking-[0.22em] text-slate-900 tabular-nums pl-[0.22em]">
                    {event.joinCode}
                  </div>
                </div>
              </div>

              {/* Live Join Progress Column */}
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-xl font-extrabold text-slate-900">参加確認状況</h3>
                    <div className="font-mono tabular-nums text-3xl sm:text-4xl font-extrabold text-[#143B2E]">
                      {joinedParticipants.length}
                      <span className="text-lg font-semibold text-slate-500">
                        {' '}
                        / {presentParticipants.length} 名（{joinPercent}%）
                      </span>
                    </div>
                  </div>

                  <div className="h-4 w-full bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                    <div
                      className="h-full bg-[#143B2E] transition-all duration-300 rounded-full"
                      style={{ width: `${joinPercent}%` }}
                    />
                  </div>
                </div>

                {/* Live Present Roster Check-in Grid (Absent students completely excluded!) */}
                <div className="flex-1">
                  <div className="text-xs font-semibold text-slate-500 mb-3">
                    参加済みの生徒が緑色に点灯します（欠席者は表示されません）
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-4 xl:grid-cols-5 gap-2">
                    {presentParticipants.map((p) => {
                      const joined = p.participantStatus === ParticipantStatus.JOINED;
                      return (
                        <div
                          key={p.studentId}
                          className={`rounded-xl border px-2.5 py-2 text-xs sm:text-sm font-semibold truncate transition-colors flex items-center gap-1.5 ${
                            joined
                              ? 'bg-[#EDF5F1] border-[#143B2E]/35 text-[#143B2E]'
                              : 'bg-slate-50 border-slate-200 text-slate-400'
                          }`}
                        >
                          <span className="font-mono tabular-nums text-[11px] opacity-75 shrink-0">
                            {p.studentNumber}
                          </span>
                          <span className="truncate">{p.displayName}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STAGE 2: SETUP — Classroom Layout Preview */}
          {event.status === EventStatus.SETUP && (
            <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-2xl font-extrabold text-slate-900">
                    席替え準備中 — 教室レイアウト確認
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    使用可能な座席 {event.availableSeatCount} 席を確認し、「参加受付を開始する」を押すとQRコード受付が始まります。
                  </p>
                </div>
                <div className="font-mono tabular-nums text-lg font-bold text-[#143B2E]">
                  参加対象 {presentParticipants.length}名 / 有効 {event.availableSeatCount}席
                </div>
              </div>
              <SeatMap
                rows={event.rows}
                cols={event.cols}
                seats={bundle.seats}
                mode="teacher-live"
                size="projector"
                flipView={flipView}
              />
            </div>
          )}

          {/* STAGE 3: PREFERENCE_1 / PREFERENCE_2 — Big Countdown + Submission Progress + SeatMap */}
          {isPreferencePhase && (
            <div className="space-y-5">
              <div className="bg-white border border-slate-200 rounded-3xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-2 flex-1">
                  <div className="text-sm font-bold text-[#1D4ED8]">
                    {event.status === EventStatus.PREFERENCE_1
                      ? '第1希望 受付中'
                      : '第2希望（再選択）受付中'}
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                    希望する空席を1つ選んで送信してください
                  </h2>
                  <p className="text-sm text-slate-600">
                    締切までは何度でも変更できます。単独希望はそのまま確定し、重複した席のみじゃんけん争奪戦になります。
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-6 shrink-0">
                  <div className="min-w-[220px] space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-bold text-slate-600">提出状況</span>
                      <span className="font-mono tabular-nums text-2xl font-extrabold text-[#143B2E]">
                        {currentRoundPrefs.length}
                        <span className="text-sm font-semibold text-slate-500">
                          {' '}
                          / {roundTargetCount}名
                        </span>
                      </span>
                    </div>
                    <div className="h-3.5 w-full bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                      <div
                        className="h-full bg-[#1D4ED8] transition-all duration-300 rounded-full"
                        style={{ width: `${prefPercent}%` }}
                      />
                    </div>
                  </div>

                  {event.phaseDeadlineMs && (
                    <CountdownTimer deadlineMs={event.phaseDeadlineMs} label="受付目安" />
                  )}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-3xl p-6">
                <SeatMap
                  rows={event.rows}
                  cols={event.cols}
                  seats={bundle.seats}
                  mode="teacher-live"
                  size="projector"
                  flipView={flipView}
                  preferenceCountBySeat={showLivePrefCounts ? prefCountBySeat : undefined}
                />
              </div>
            </div>
          )}

          {/* STAGE 4: BATTLE_1 / BATTLE_2 — Live RPS Arena + SeatMap */}
          {isBattlePhase && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* Live Battle Cards */}
              <div className="xl:col-span-5 space-y-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between gap-3">
                  <div>
                    <div className="inline-flex items-center gap-2 text-sm font-bold text-[#143B2E]">
                      <Swords className="w-4 h-4" />
                      第{currentRound}希望 じゃんけん争奪戦
                    </div>
                    <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1">
                      {incompleteBattles.length > 0
                        ? `残り ${incompleteBattles.length} 件の対戦が進行中`
                        : 'すべての争奪戦が完了しました！'}
                    </h2>
                  </div>
                  <div className="font-mono tabular-nums text-2xl font-extrabold text-[#143B2E]">
                    {currentRoundBattles.length - incompleteBattles.length} /{' '}
                    {currentRoundBattles.length}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-4">
                  {currentRoundBattles.map((battle) => {
                    const activeMatch = battle.matches.find(
                      (m) => m.matchId === battle.currentMatchId,
                    );
                    const submittedCount = activeMatch
                      ? bundle.choices.filter(
                          (c) =>
                            c.battleId === battle.battleId &&
                            c.matchId === activeMatch.matchId &&
                            c.subRound === activeMatch.subRound,
                        ).length
                      : 0;
                    const winnerName = battle.winnerStudentId
                      ? presentParticipants.find((p) => p.studentId === battle.winnerStudentId)
                          ?.displayName
                      : null;
                    const lastFinished = [...battle.matches]
                      .reverse()
                      .find((m) => m.resolution !== null);

                    return (
                      <div
                        key={battle.battleId}
                        className={`rounded-2xl border-2 p-5 space-y-3 bg-white ${
                          battle.status === BattleStatus.COMPLETED
                            ? 'border-[#143B2E]/35'
                            : 'border-amber-400'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-base font-extrabold text-slate-900">
                              座席 {battle.targetSeatLabel}
                            </span>
                            <span className="text-xs text-slate-500 tabular-nums">
                              対象 {battle.participantIds.length}名
                            </span>
                          </div>
                          {activeMatch?.deadlineMs && battle.status !== BattleStatus.COMPLETED && (
                            <CountdownTimer
                              deadlineMs={activeMatch.deadlineMs}
                              label="残り"
                              compact
                              onExpire={() => onResolveBattleTimeout(battle.battleId)}
                            />
                          )}
                        </div>

                        {battle.status === BattleStatus.COMPLETED ? (
                          <div className="rounded-xl bg-[#EDF5F1] px-4 py-3 flex items-center justify-between gap-3">
                            <div className="inline-flex items-center gap-2 text-[#143B2E] font-extrabold text-lg">
                              <Trophy className="w-5 h-5 shrink-0" />
                              {winnerName ? `勝者：${winnerName}` : '勝者なし（空席へ返却）'}
                            </div>
                            {lastFinished?.revealedHandA && lastFinished?.revealedHandB && (
                              <span className="text-xs font-semibold text-slate-600">
                                {RPS_HAND_LABELS[lastFinished.revealedHandA]} vs{' '}
                                {RPS_HAND_LABELS[lastFinished.revealedHandB]}
                              </span>
                            )}
                          </div>
                        ) : activeMatch ? (
                          <div className="rounded-xl bg-[#F6F8F7] border border-slate-200 p-4 space-y-3">
                            <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                              <span>
                                {activeMatch.bracketRound}回戦 · {activeMatch.subRound}本目
                                {activeMatch.consecutiveDraws > 0
                                  ? `（あいこ ${activeMatch.consecutiveDraws}回）`
                                  : ''}
                              </span>
                              <span className="font-mono tabular-nums text-slate-900">
                                提出 {submittedCount} / 2名
                              </span>
                            </div>
                            <div className="grid grid-cols-11 items-center text-center gap-2">
                              <div className="col-span-5 text-lg font-extrabold text-slate-900 truncate">
                                {activeMatch.playerAName}
                              </div>
                              <div className="col-span-1 text-xs font-bold text-slate-400">VS</div>
                              <div className="col-span-5 text-lg font-extrabold text-slate-900 truncate">
                                {activeMatch.playerBName}
                              </div>
                            </div>
                            <div className="flex justify-end">
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => onResolveBattleTimeout(battle.battleId)}
                                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                時間切れ判定
                              </button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right: Live Classroom Map */}
              <div className="xl:col-span-7 bg-white border border-slate-200 rounded-3xl p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-base font-bold text-slate-900">現在の確定・争奪戦マップ</h3>
                  <span className="font-mono tabular-nums text-sm font-bold text-[#143B2E]">
                    確定 {bundle.assignments.length} / {presentParticipants.length}名（{assignedPercent}%）
                  </span>
                </div>
                <SeatMap
                  rows={event.rows}
                  cols={event.cols}
                  seats={bundle.seats}
                  mode="teacher-live"
                  size="projector"
                  flipView={flipView}
                  contestedSeatIds={contestedSeatIds}
                />
              </div>
            </div>
          )}

          {/* STAGE 5: FINAL_REVIEW & COMPLETED — Giant Full-Classroom Seat Map */}
          {isFinalOrDone && (
            <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  {event.status === EventStatus.COMPLETED ? (
                    <CheckCircle2 className="w-8 h-8 text-[#143B2E] shrink-0" />
                  ) : (
                    <Lock className="w-7 h-7 text-[#1D4ED8] shrink-0" />
                  )}
                  <div>
                    <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                      {event.status === EventStatus.COMPLETED
                        ? '新しい座席表が確定しました！'
                        : unassignedPresent.length > 0
                          ? `最終割り当て待ち（残り ${unassignedPresent.length} 名）`
                          : '最終座席表の確認（確定前プレビュー）'}
                    </h2>
                    <p className="text-sm text-slate-600 mt-0.5">
                      {event.status === EventStatus.COMPLETED
                        ? '各自の新しい座席位置を確認してください。生徒のスマートフォンにも結果が表示されています。'
                        : unassignedPresent.length > 0
                          ? '未割り当ての生徒をランダムで残席へ割り当ててから確定してください。'
                          : 'すべての出席生徒の割り当てが完了しています。「座席表を確定する」を押すと確定します。'}
                    </p>
                  </div>
                </div>

                <div className="text-right font-mono tabular-nums">
                  <div className="text-xs text-slate-500">割り当て済み</div>
                  <div className="text-2xl font-extrabold text-[#143B2E]">
                    {bundle.assignments.length} / {presentParticipants.length} 名
                  </div>
                </div>
              </div>

              <SeatMap
                rows={event.rows}
                cols={event.cols}
                seats={bundle.seats}
                mode="teacher-live"
                size="projector"
                flipView={flipView}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
