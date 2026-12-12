import { motion, useReducedMotion } from 'motion/react';
import { Check, Swords, Trophy } from 'lucide-react';
import {
  AssignmentType,
  EventSeat,
  MINI_GAME_SHORT_LABELS,
  MiniGameType,
} from '../engine/types';
import { splitStudentName } from '../utils/seatDisplay';

export type SeatMapSize =
  | 'default'
  | 'teacher-large'
  | 'projector'
  | 'projector-full'
  | 'mobile-touch';

export interface SeatBattleOverlay {
  battleId: string;
  gameType: MiniGameType;
  contenderCount: number;
  submittedCount: number;
  totalCount: number;
  status: 'active' | 'completed';
  winnerName?: string | null;
}

export interface SeatMapProps {
  rows: number;
  cols: number;
  seats: EventSeat[];
  mode: 'student-select' | 'student-result' | 'teacher-setup' | 'teacher-live' | 'teacher-adjust';
  size?: SeatMapSize;
  flipView?: boolean;
  showColumnGuides?: boolean;
  revealAnimation?: boolean;
  selectedSeatId?: string | null;
  submittedSeatId?: string | null;
  myStudentId?: string | null;
  contestedSeatIds?: Set<string>;
  battleInfoBySeat?: Record<string, SeatBattleOverlay>;
  focusedSeatId?: string | null;
  onFocusSeat?: (seatId: string) => void;
  preferenceCountBySeat?: Record<string, number>;
  onSelectSeat?: (seat: EventSeat) => void;
  disabled?: boolean;
}

function getNameTypography(size: SeatMapSize, cols: number, rows: number): string {
  if (size === 'projector-full') {
    if (cols <= 4) return 'text-2xl sm:text-3xl xl:text-4xl leading-[1.1]';
    if (cols === 5) return 'text-xl sm:text-2xl xl:text-3xl leading-[1.12]';
    if (cols === 6) {
      return rows >= 7
        ? 'text-lg sm:text-xl lg:text-[22px] xl:text-[25px] leading-[1.1]'
        : 'text-lg sm:text-xl lg:text-2xl xl:text-[28px] leading-[1.12]';
    }
    return 'text-base sm:text-lg xl:text-2xl leading-[1.12]';
  }
  if (size === 'projector') {
    if (cols <= 5) return 'text-base sm:text-lg xl:text-2xl leading-[1.15]';
    if (cols === 6) return 'text-sm sm:text-base lg:text-lg xl:text-[21px] leading-[1.15]';
    return 'text-xs sm:text-sm xl:text-lg leading-[1.15]';
  }
  if (size === 'teacher-large') {
    if (cols <= 4) return 'text-lg sm:text-xl lg:text-2xl xl:text-[26px] leading-[1.15]';
    if (cols === 5) return 'text-base sm:text-lg lg:text-xl xl:text-2xl leading-[1.15]';
    if (cols === 6) return 'text-sm sm:text-base lg:text-lg xl:text-[22px] leading-[1.15]';
    return 'text-xs sm:text-sm lg:text-base xl:text-lg leading-[1.15]';
  }
  if (size === 'mobile-touch') {
    if (cols <= 5) return 'text-xs sm:text-sm leading-[1.18]';
    return 'text-[11px] sm:text-xs leading-[1.16]';
  }
  return 'text-[11px] sm:text-xs leading-snug';
}

function getOpenCoordTypography(size: SeatMapSize, cols: number): string {
  if (size === 'projector-full') {
    return cols >= 7 ? 'text-base sm:text-lg xl:text-xl' : 'text-lg sm:text-xl xl:text-2xl';
  }
  if (size === 'projector' || size === 'teacher-large') {
    return cols >= 7 ? 'text-sm sm:text-base' : 'text-base sm:text-lg';
  }
  if (size === 'mobile-touch') {
    return cols >= 6 ? 'text-xs sm:text-sm' : 'text-sm sm:text-base';
  }
  return 'text-xs sm:text-sm';
}

function getCellHeight(size: SeatMapSize, rows: number): string {
  switch (size) {
    case 'projector-full':
      if (rows >= 7) return 'min-h-[70px] lg:min-h-[76px] xl:min-h-[82px]';
      if (rows === 6) return 'min-h-[80px] lg:min-h-[88px] xl:min-h-[96px]';
      return 'min-h-[86px] sm:min-h-[96px] lg:min-h-[106px] xl:min-h-[114px]';
    case 'projector':
      return 'min-h-[76px] lg:min-h-[84px] xl:min-h-[92px]';
    case 'teacher-large':
      return 'min-h-[74px] sm:min-h-[86px] lg:min-h-[96px] xl:min-h-[104px]';
    case 'mobile-touch':
      return 'min-h-[62px] sm:min-h-[70px]';
    default:
      return 'min-h-[56px] sm:min-h-[66px]';
  }
}

export function SeatMap({
  rows,
  cols,
  seats,
  mode,
  size = 'default',
  flipView = false,
  showColumnGuides = false,
  revealAnimation = false,
  selectedSeatId,
  submittedSeatId,
  myStudentId,
  contestedSeatIds,
  battleInfoBySeat,
  focusedSeatId,
  onFocusSeat,
  preferenceCountBySeat,
  onSelectSeat,
  disabled = false,
}: SeatMapProps) {
  const prefersReducedMotion = useReducedMotion();
  const isProjector = size === 'projector' || size === 'projector-full';
  const isLargeView = isProjector || size === 'teacher-large';

  const seatByCoord = new Map<string, EventSeat>();
  for (const s of seats) {
    seatByCoord.set(`${s.row}_${s.column}`, s);
  }

  const rowIndices = Array.from({ length: rows }, (_, i) => (flipView ? rows - 1 - i : i));
  const colIndices = Array.from({ length: cols }, (_, i) => (flipView ? cols - 1 - i : i));

  const nameTypography = getNameTypography(size, cols, rows);
  const openCoordTypography = getOpenCoordTypography(size, cols);
  const cellHeight = getCellHeight(size, rows);

  const hasAnyActiveBattle =
    (contestedSeatIds != null && contestedSeatIds.size > 0) ||
    (battleInfoBySeat != null &&
      Object.values(battleInfoBySeat).some((b) => b.status === 'active'));
  const hasAnyDisabledSeat = seats.some((s) => !s.enabled);
  const hasAnyAssignedSeat = seats.some((s) => s.enabled && s.assignedStudentId !== null);

  const stageAccentLine = (
    <div className="h-[3px] w-full bg-[#7CD4FD]" aria-hidden="true" />
  );

  const blackboardBlock = (
    <div
      className={`w-full rounded-2xl bg-[#0070C9] text-white overflow-hidden shadow-[0_2px_0_#00559E] ${
        flipView ? 'mt-3.5' : 'mb-3.5'
      }`}
    >
      {flipView && stageAccentLine}
      <div
        className={`px-4 flex items-center justify-between gap-3 ${
          isProjector ? 'py-2.5' : 'py-2'
        }`}
      >
        <span
          className={`inline-flex items-center gap-2 font-display font-bold tracking-[0.2em] whitespace-nowrap ${
            isProjector ? 'text-sm sm:text-base' : 'text-xs'
          }`}
        >
          <span className="w-2 h-2 rounded-full bg-[#7CD4FD] shrink-0" aria-hidden="true" />
          黒板{flipView ? '（教卓からの視点）' : '（教室前方）'}
        </span>
        <span className="font-mono text-[11px] font-semibold text-white/85 tabular-nums whitespace-nowrap">
          教卓 · {cols}列×{rows}行
        </span>
      </div>
      {!flipView && stageAccentLine}
    </div>
  );

  const needsMobileScroll = !isProjector && cols >= 7;
  const gridMinWidthStyle = needsMobileScroll ? { minWidth: `${cols * 56}px` } : undefined;

  return (
    <div className="w-full" data-testid="classroom-seat-map">
      {/* Double-Framed Architectural Board Harmonized with SEAT LIVE Sky · Ink · Berry · Gold */}
      <div className="rounded-[28px] bg-white p-1.5 sm:p-2 border-2 border-[#CBE1F6] shadow-[0_8px_24px_rgba(0,112,201,0.06)]">
        <div className="seat-board-dots rounded-[20px] p-2.5 sm:p-4 border border-[#DEECF9]">
          {/* Front stage at top (student view) */}
          {!flipView && blackboardBlock}

          <div className={needsMobileScroll ? 'overflow-x-auto pb-1.5 -mx-1 px-1' : ''}>
            <div style={gridMinWidthStyle}>
              {/* Optional centered column guides */}
              {showColumnGuides && (
                <div
                  className="grid w-full mb-1.5 gap-2 sm:gap-2.5"
                  style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
                  aria-hidden="true"
                >
                  {colIndices.map((c) => (
                    <div
                      key={`col-guide-${c}`}
                      className="text-center font-mono tabular-nums text-[11px] font-bold text-[#4A627A]"
                    >
                      {c + 1}列
                    </div>
                  ))}
                </div>
              )}

              {/* Crisp Framed Seat Grid */}
              <div
                className="grid w-full gap-2 sm:gap-2.5"
                style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
                role="grid"
                aria-label="教室座席表"
              >
                {rowIndices.map((r, rOrder) =>
                  colIndices.map((c, cOrder) => {
                    const seat = seatByCoord.get(`${r}_${c}`);
                    if (!seat) {
                      return (
                        <div
                          key={`${r}_${c}`}
                          className={`rounded-2xl border-[1.5px] border-dashed border-[#BED6EC] bg-white/45 ${cellHeight}`}
                        />
                      );
                    }

                  const isMyAssignedSeat =
                    myStudentId != null && seat.assignedStudentId === myStudentId;
                  const isAssigned = seat.assignedStudentId !== null;
                  const isSelected = selectedSeatId === seat.seatId;
                  const isSubmitted = submittedSeatId === seat.seatId;
                  const battleOverlay = battleInfoBySeat?.[seat.seatId];
                  const isActiveBattle =
                    battleOverlay?.status === 'active' ||
                    (!isAssigned && (contestedSeatIds?.has(seat.seatId) ?? false));
                  const isCompletedBattle = battleOverlay?.status === 'completed' && isAssigned;
                  const isFocused = focusedSeatId === seat.seatId;
                  const prefCount = preferenceCountBySeat?.[seat.seatId] ?? 0;
                  const hasLivePrefs =
                    mode === 'teacher-live' && prefCount > 0 && !isAssigned && !isActiveBattle;

                  let canClick = false;
                  let clickHandler: (() => void) | undefined;

                  if (!disabled && onSelectSeat) {
                    if (mode === 'teacher-setup') {
                      canClick = true;
                      clickHandler = () => onSelectSeat(seat);
                    } else if (mode === 'student-select') {
                      if (seat.enabled && !isAssigned) {
                        canClick = true;
                        clickHandler = () => onSelectSeat(seat);
                      }
                    } else if (mode === 'teacher-adjust') {
                      if (seat.enabled && !isAssigned) {
                        canClick = true;
                        clickHandler = () => onSelectSeat(seat);
                      }
                    }
                  }

                  if (!canClick && !disabled && onFocusSeat && (isActiveBattle || isCompletedBattle)) {
                    canClick = true;
                    clickHandler = () => onFocusSeat(seat.seatId);
                  }

                  const showStudentName =
                    seat.enabled &&
                    (isMyAssignedSeat || (isAssigned && mode !== 'student-select'));

                  const isStudentLockedTaken =
                    seat.enabled && isAssigned && !isMyAssignedSeat && mode === 'student-select';

                  const isOpenTile =
                    seat.enabled &&
                    !isMyAssignedSeat &&
                    !isActiveBattle &&
                    !isAssigned &&
                    !isSelected &&
                    !isSubmitted;

                  // App-Harmonized Tile Fills (Cerulean Sky · Berry · Sun Gold · Marine Ink, Zero Green)
                  let tileStyle =
                    'bg-white text-[#284766] border-[1.5px] border-[#CCE0F5] shadow-[0_2px_0_#CCE0F5] hover:bg-[#F7FBFF] hover:border-[#6EB5F2] hover:shadow-[0_2px_0_#92C8F8]';
                  let statusText = '空き';

                  if (!seat.enabled) {
                    tileStyle =
                      'bg-white/50 text-[#7D95AD] border-[1.5px] border-dashed border-[#BED6EC]';
                    statusText = '使用不可';
                  } else if (isMyAssignedSeat) {
                    tileStyle =
                      'bg-[#D1204E] text-white border-[1.5px] border-[#A8173D] shadow-[0_2px_0_#911233]';
                    statusText = '自分の席';
                  } else if (isActiveBattle) {
                    tileStyle = isFocused
                      ? 'bg-[#C94A00] text-white border-[1.5px] border-[#A13B00] shadow-[0_2px_0_#8A3200] z-10'
                      : 'bg-[#FFE875] text-[#9A3D00] border-[1.5px] border-[#F0B90B] shadow-[0_2px_0_#DDA400] hover:bg-[#FFE052]';
                    statusText = battleOverlay
                      ? `バトル中 ${battleOverlay.contenderCount}名`
                      : 'バトル中';
                  } else if (isStudentLockedTaken) {
                    tileStyle =
                      'bg-[#E6F3FE]/85 text-[#0068BD]/75 border-[1.5px] border-[#B8D7F4]';
                    statusText = '確定済み';
                  } else if (isAssigned) {
                    tileStyle = isFocused
                      ? 'bg-[#10243E] text-white border-[1.5px] border-[#081526] shadow-[0_2px_0_#050E1A] z-10'
                      : 'bg-[#DEF0FF] text-[#10243E] border-[1.5px] border-[#92C8F8] shadow-[0_2px_0_#92C8F8]';
                    statusText = isCompletedBattle ? 'バトル勝利で確定' : '確定済み';
                  } else if (isSelected) {
                    tileStyle =
                      'bg-[#0070C9] text-white border-[1.5px] border-[#00559E] shadow-[0_2px_0_#004785] z-10';
                    statusText = '選択中';
                  } else if (isSubmitted) {
                    tileStyle =
                      'bg-[#EAF6FF] text-[#005EA8] border-2 border-[#0070C9] shadow-[0_2px_0_#8DC6F7]';
                    statusText = '希望提出済み';
                  } else if (hasLivePrefs) {
                    tileStyle =
                      'bg-[#EDF7FF] text-[#005EA8] border-[1.5px] border-[#8DC6F7] shadow-[0_2px_0_#8DC6F7]';
                    statusText = `希望 ${prefCount}名`;
                  }

                  const ariaParts = [`座席 ${seat.label}`, statusText];
                  if (isAssigned && seat.assignedStudentName && mode !== 'student-select') {
                    ariaParts.push(seat.assignedStudentName);
                  }
                  if (isActiveBattle && battleOverlay) {
                    ariaParts.push(
                      MINI_GAME_SHORT_LABELS[battleOverlay.gameType],
                      `${battleOverlay.submittedCount}/${battleOverlay.totalCount}完了`,
                    );
                  }
                  if (mode === 'teacher-setup') {
                    ariaParts.push(
                      seat.enabled ? 'クリックで使用不可にする' : 'クリックで使用可能にする',
                    );
                  }

                  const nameLines = showStudentName
                    ? splitStudentName(seat.assignedStudentName ?? '')
                    : null;

                  const shouldAnimateReveal =
                    revealAnimation && !prefersReducedMotion && showStudentName;
                  const staggerDelay = Math.min(0.42, (rOrder * cols + cOrder) * 0.011);

                  const isDarkCell =
                    isMyAssignedSeat ||
                    isSelected ||
                    (isActiveBattle && isFocused) ||
                    (isFocused && isAssigned);

                  const battleProgressPct =
                    isActiveBattle && battleOverlay && battleOverlay.totalCount > 0
                      ? Math.min(
                          100,
                          Math.round((battleOverlay.submittedCount / battleOverlay.totalCount) * 100),
                        )
                      : 0;

                  // Layout mode: Centered single block for empty/selected tiles; structured top-bar + centered body for names & battles
                  const isCenteredLayout =
                    !seat.enabled || isOpenTile || isStudentLockedTaken || isSelected || isSubmitted;

                  const paddingClass = isCenteredLayout
                    ? 'px-1.5 py-2 items-center justify-center text-center'
                    : isProjector
                      ? 'px-2.5 pt-2 pb-2.5 flex-col items-center justify-between text-center'
                      : 'px-1.5 sm:px-2 pt-1.5 pb-2 flex-col items-center justify-between text-center';

                  const cellContent = (
                    <>
                      {/* 1. Disabled Cutout: airy dashed architectural slot */}
                      {!seat.enabled && (
                        <>
                          {mode === 'teacher-setup' && (
                            <span className="absolute top-1.5 left-2 font-mono tabular-nums text-[10px] font-bold text-[#7D95AD] leading-none">
                              {seat.label}
                            </span>
                          )}
                          <span
                            className="font-mono text-sm sm:text-base font-bold text-[#95AEC6] select-none"
                            aria-hidden="true"
                          >
                            —
                          </span>
                        </>
                      )}

                      {/* 2. Open / Empty Tile: zero noisy text — only crisp centered seat number */}
                      {isOpenTile && (
                        <>
                          {hasLivePrefs && (
                            <span
                              className={`absolute top-1.5 right-2 font-mono tabular-nums font-extrabold text-[#0070C9] leading-none ${
                                isLargeView ? 'text-xs' : 'text-[11px]'
                              }`}
                            >
                              {prefCount}名
                            </span>
                          )}
                          <span
                            className={`font-mono tabular-nums font-extrabold tracking-tight leading-none ${openCoordTypography} ${
                              hasLivePrefs ? 'text-[#005EA8]' : 'text-[#284766]'
                            }`}
                          >
                            {seat.label}
                          </span>
                        </>
                      )}

                      {/* 3. Student Select — Already Taken Seat: calm quiet slot without repeated text */}
                      {isStudentLockedTaken && (
                        <div className="flex flex-col items-center justify-center gap-0.5">
                          <span className="font-mono tabular-nums text-[11px] font-bold text-[#0068BD]/70 leading-none">
                            {seat.label}
                          </span>
                          <Check
                            className="w-3.5 h-3.5 text-[#0068BD]/80 stroke-[2.5]"
                            aria-hidden="true"
                          />
                        </div>
                      )}

                      {/* 4. Selected Seat (Student Tap): crisp app sky-blue piece */}
                      {isSelected && (
                        <>
                          <span className="absolute top-1.5 right-1.5 text-white" aria-hidden="true">
                            <Check className="w-3.5 h-3.5 stroke-[2.75]" />
                          </span>
                          <div className="flex flex-col items-center justify-center gap-0.5">
                            <span className="font-mono tabular-nums text-xs sm:text-sm font-extrabold text-white leading-none">
                              {seat.label}
                            </span>
                            <span className="text-[10px] sm:text-[11px] font-bold text-white/95 leading-none whitespace-nowrap">
                              選択中
                            </span>
                          </div>
                        </>
                      )}

                      {/* 5. Submitted Preference Seat: crisp sky-highlighted slot */}
                      {isSubmitted && (
                        <div className="flex flex-col items-center justify-center gap-0.5">
                          <span className="font-mono tabular-nums text-xs sm:text-sm font-extrabold text-[#005EA8] leading-none">
                            {seat.label}
                          </span>
                          <span className="text-[10px] sm:text-[11px] font-bold text-[#0070C9] leading-none whitespace-nowrap">
                            希望済
                          </span>
                        </div>
                      )}

                      {/* 6. Active Battle Tile: App Sun-Gold & Warm-Orange Showdown */}
                      {isActiveBattle && (
                        <>
                          <div className="w-full flex items-center justify-between gap-1 shrink-0">
                            <span
                              className={`font-mono tabular-nums font-bold leading-none ${
                                size === 'projector-full'
                                  ? 'text-[11px] sm:text-xs'
                                  : 'text-[10px] sm:text-[11px]'
                              } ${isFocused ? 'text-white/90' : 'text-[#9A3D00]/80'}`}
                            >
                              {seat.label}
                            </span>

                            {battleOverlay && (
                              <span
                                className={`font-mono tabular-nums font-extrabold leading-none text-[10px] sm:text-[11px] ${
                                  isFocused ? 'text-white' : 'text-[#9A3D00]'
                                }`}
                              >
                                {battleOverlay.submittedCount}/{battleOverlay.totalCount}
                              </span>
                            )}
                          </div>

                          <div className="flex-1 w-full min-w-0 flex flex-col items-center justify-center gap-0.5 py-0.5">
                            <span
                              className={`inline-flex items-center justify-center gap-1 font-extrabold leading-tight ${
                                isFocused ? 'text-white' : 'text-[#9A3D00]'
                              } ${
                                size === 'projector-full'
                                  ? 'text-sm sm:text-base xl:text-lg'
                                  : isLargeView
                                    ? 'text-xs sm:text-sm xl:text-base'
                                    : 'text-[11px] sm:text-xs'
                              }`}
                            >
                              <Swords
                                className={
                                  isLargeView ? 'w-4 h-4 shrink-0' : 'w-3 h-3 shrink-0'
                                }
                                aria-hidden="true"
                              />
                              <span className="whitespace-nowrap">
                                {battleOverlay ? `${battleOverlay.contenderCount}名` : '争奪戦'}
                              </span>
                            </span>
                            {battleOverlay && isLargeView && (
                              <span
                                className={`text-[11px] font-bold truncate max-w-full leading-tight ${
                                  isFocused ? 'text-white/90' : 'text-[#9A3D00]/85'
                                }`}
                              >
                                {MINI_GAME_SHORT_LABELS[battleOverlay.gameType]}
                              </span>
                            )}
                          </div>

                          {battleOverlay && (
                            <div
                              className={`absolute bottom-0 left-0 right-0 h-1.5 overflow-hidden ${
                                isFocused ? 'bg-black/20' : 'bg-[#9A3D00]/15'
                              }`}
                              aria-hidden="true"
                            >
                              <div
                                className={`h-full transition-[width] duration-200 ease-out ${
                                  isFocused ? 'bg-[#FFD000]' : 'bg-[#C94A00]'
                                }`}
                                style={{ width: `${battleProgressPct}%` }}
                              />
                            </div>
                          )}
                        </>
                      )}

                      {/* 7. Assigned Student Name Tile (Centered Nameplate, No '自分' Label) */}
                      {showStudentName && nameLines && (
                        <>
                          <div className="w-full flex items-center justify-between gap-1 shrink-0">
                            <span
                              className={`font-mono tabular-nums font-bold leading-none ${
                                size === 'projector-full'
                                  ? 'text-[11px] sm:text-xs'
                                  : 'text-[10px] sm:text-[11px]'
                              } ${isDarkCell ? 'text-white/80' : 'text-[#0068BD]/80'}`}
                            >
                              {seat.label}
                            </span>

                            {isCompletedBattle && !isFocused && !isMyAssignedSeat && (
                              <span
                                className="text-[#0070C9] shrink-0"
                                title="バトルで決定"
                                aria-hidden="true"
                              >
                                <Trophy className={isLargeView ? 'w-3.5 h-3.5' : 'w-3 h-3'} />
                              </span>
                            )}
                          </div>

                          <div className="flex-1 w-full min-w-0 flex flex-col items-center justify-center text-center pt-0.5">
                            <span
                              className={`block w-full font-extrabold tracking-tight ${nameTypography} ${
                                isDarkCell ? 'text-white' : 'text-[#10243E]'
                              }`}
                            >
                              <span className="block truncate">{nameLines.primary}</span>
                              {nameLines.secondary && (
                                <span
                                  className={`block truncate mt-0.5 ${
                                    isLargeView
                                      ? 'font-bold opacity-95'
                                      : 'text-[0.92em] font-bold opacity-90'
                                  }`}
                                >
                                  {nameLines.secondary}
                                </span>
                              )}
                            </span>
                          </div>
                        </>
                      )}

                      {mode !== 'student-select' &&
                        isAssigned &&
                        seat.assignmentType === AssignmentType.TEACHER_ADJUST && (
                          <span className="sr-only">先生による調整</span>
                        )}
                    </>
                  );

                  const sharedClassName = `relative overflow-hidden rounded-2xl flex focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070C9] ${cellHeight} ${paddingClass} ${tileStyle} ${
                    canClick ? 'seat-tile-press cursor-pointer' : 'cursor-default'
                  }`;

                  if (shouldAnimateReveal) {
                    return (
                      <motion.button
                        key={seat.seatId}
                        type="button"
                        disabled={!canClick}
                        onClick={() => canClick && clickHandler?.()}
                        aria-label={ariaParts.join(' ')}
                        aria-pressed={isSelected || isFocused || undefined}
                        initial={{ opacity: 0, transform: 'scale(0.94) translateY(6px)' }}
                        animate={{ opacity: 1, transform: 'scale(1) translateY(0px)' }}
                        transition={{
                          type: 'spring',
                          duration: 0.42,
                          bounce: 0.24,
                          delay: staggerDelay,
                        }}
                        className={sharedClassName}
                      >
                        {cellContent}
                      </motion.button>
                    );
                  }

                  return (
                    <button
                      key={seat.seatId}
                      type="button"
                      disabled={!canClick}
                      onClick={() => canClick && clickHandler?.()}
                      aria-label={ariaParts.join(' ')}
                      aria-pressed={isSelected || isFocused || undefined}
                      className={sharedClassName}
                    >
                      {cellContent}
                    </button>
                  );
                }),
              )}
            </div>
          </div>
        </div>

          {/* Front stage at bottom (teacher lectern view) */}
          {flipView && blackboardBlock}
        </div>
      </div>

      {/* Contextual Unboxed Legend (only shows relevant states) */}
      <div
        className={`mt-3 flex flex-wrap items-center justify-start gap-x-5 gap-y-1.5 text-[#4A627A] ${
          isProjector ? 'text-xs sm:text-sm font-medium' : 'text-xs font-medium'
        }`}
      >
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span className="w-3.5 h-3.5 rounded-sm bg-white border border-[#CCE0F5] shadow-[0_1.5px_0_#CCE0F5] inline-block" />
          {mode === 'student-select' ? '選べる空席' : '空席'}
        </span>

        {mode === 'student-select' && (
          <>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-3.5 h-3.5 rounded-sm bg-[#0070C9] border border-[#00559E] inline-block" />
              選択中
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-3.5 h-3.5 rounded-sm bg-[#EAF6FF] border-[1.5px] border-[#0070C9] inline-block" />
              希望済
            </span>
          </>
        )}

        {(hasAnyAssignedSeat || mode !== 'teacher-setup') && (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-3.5 h-3.5 rounded-sm bg-[#DEF0FF] border border-[#92C8F8] inline-block" />
            確定済み
          </span>
        )}

        {hasAnyActiveBattle && (
          <span className="inline-flex items-center gap-1.5 text-[#9A3D00] font-bold whitespace-nowrap">
            <span className="w-3.5 h-3.5 rounded-sm bg-[#FFE875] border border-[#F0B90B] inline-block" />
            バトル中（タップで注目）
          </span>
        )}

        {(hasAnyDisabledSeat || mode === 'teacher-setup') && (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="w-3.5 h-3.5 rounded-sm bg-white/60 border border-dashed border-[#BED6EC] inline-block" />
            使用不可
          </span>
        )}

        {(mode === 'student-select' || mode === 'student-result') && (
          <span className="inline-flex items-center gap-1.5 text-[#D1204E] font-bold whitespace-nowrap">
            <span className="w-3.5 h-3.5 rounded-sm bg-[#D1204E] border border-[#A8173D] inline-block" />
            自分の席
          </span>
        )}
      </div>
    </div>
  );
}
