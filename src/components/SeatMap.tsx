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

function getCellDimensions(size: SeatMapSize, rows: number): string {
  switch (size) {
    case 'projector-full':
      if (rows >= 7) {
        return 'min-h-[70px] lg:min-h-[76px] xl:min-h-[82px] px-2.5 pt-6 pb-2';
      }
      if (rows === 6) {
        return 'min-h-[80px] lg:min-h-[88px] xl:min-h-[96px] px-2.5 pt-6 pb-2';
      }
      return 'min-h-[86px] sm:min-h-[96px] lg:min-h-[106px] xl:min-h-[114px] px-3 pt-7 pb-2.5';
    case 'projector':
      return 'min-h-[76px] lg:min-h-[84px] xl:min-h-[92px] px-2.5 pt-6 pb-2';
    case 'teacher-large':
      return 'min-h-[74px] sm:min-h-[86px] lg:min-h-[96px] xl:min-h-[104px] px-2.5 pt-6 pb-2';
    case 'mobile-touch':
      return 'min-h-[62px] sm:min-h-[72px] px-2 pt-5 pb-2';
    default:
      return 'min-h-[54px] sm:min-h-[68px] px-2 pt-5 pb-2';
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
  const isMobileTouch = size === 'mobile-touch';

  const seatByCoord = new Map<string, EventSeat>();
  for (const s of seats) {
    seatByCoord.set(`${s.row}_${s.column}`, s);
  }

  const rowIndices = Array.from({ length: rows }, (_, i) => (flipView ? rows - 1 - i : i));
  const colIndices = Array.from({ length: cols }, (_, i) => (flipView ? cols - 1 - i : i));

  const nameTypography = getNameTypography(size, cols, rows);
  const cellDimensions = getCellDimensions(size, rows);

  const hasAnyActiveBattle =
    (contestedSeatIds != null && contestedSeatIds.size > 0) ||
    (battleInfoBySeat != null &&
      Object.values(battleInfoBySeat).some((b) => b.status === 'active'));

  const blackboardBlock = (
    <div
      className={`w-full rounded-xl bg-[#0E5A52] text-white px-4 flex items-center justify-between gap-3 ${
        flipView ? 'mt-3' : 'mb-3'
      } ${isProjector ? 'py-2.5' : 'py-2'}`}
    >
      <span
        className={`font-display font-bold tracking-[0.2em] whitespace-nowrap ${
          isProjector ? 'text-sm sm:text-base' : 'text-xs'
        }`}
      >
        黒板{flipView ? '（教卓側からの視点）' : '（教室前方）'}
      </span>
      <span className="text-[11px] font-medium text-white/80 tabular-nums whitespace-nowrap">
        教卓 · {cols}列×{rows}行
      </span>
    </div>
  );

  const needsMobileScroll = !isProjector && cols >= 7;
  const gridMinWidthStyle = needsMobileScroll ? { minWidth: `${cols * 58}px` } : undefined;

  return (
    <div className="w-full" data-testid="classroom-seat-map">
      <div className="rounded-2xl bg-[#E9F3FA] border border-[#10243E]/[0.07] p-2.5 sm:p-4">
        {/* Blackboard at top (student view) */}
        {!flipView && blackboardBlock}

        <div className={needsMobileScroll ? 'overflow-x-auto pb-1 -mx-1 px-1' : ''}>
          <div style={gridMinWidthStyle}>
            {/* Optional column guides */}
            {showColumnGuides && (
              <div
                className="grid w-full mb-1.5 gap-1.5 sm:gap-2"
                style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
                aria-hidden="true"
              >
                {colIndices.map((c) => (
                  <div
                    key={`col-guide-${c}`}
                    className="text-left px-2 tabular-nums text-[11px] font-bold text-[#4A627A]"
                  >
                    {c + 1}列
                  </div>
                ))}
              </div>
            )}

            {/* Classroom Seat Grid */}
            <div
              className="grid w-full gap-1.5 sm:gap-2"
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
                        className={`rounded-xl bg-[#DCE8F2]/60 ${isLargeView ? 'min-h-[76px]' : 'min-h-[54px]'}`}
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

                  // Vivid Pop Classroom Seat States
                  let cellStyle =
                    'bg-white text-[#10243E] hover:bg-[#EAF7FF] shadow-[0_1px_4px_rgba(16,36,62,0.06)]';
                  let statusText = '空き';

                  if (!seat.enabled) {
                    cellStyle = 'bg-[#DCE7F0]/75 text-[#576E85] border border-dashed border-[#A5BCD0]';
                    statusText = '使用不可';
                  } else if (isMyAssignedSeat) {
                    cellStyle =
                      'bg-[#007D63] text-white shadow-[0_6px_16px_rgba(0,125,99,0.26)]';
                    statusText = '自分の席';
                  } else if (isActiveBattle) {
                    cellStyle = isFocused
                      ? 'bg-[#C94A00] text-white shadow-[0_6px_16px_rgba(201,74,0,0.28)] z-10'
                      : 'bg-[#FFE985] text-[#9A3D00] hover:bg-[#FFD95A] shadow-[0_3px_10px_rgba(201,74,0,0.14)]';
                    statusText = battleOverlay
                      ? `バトル中 ${battleOverlay.contenderCount}名`
                      : 'バトル中';
                  } else if (isAssigned) {
                    cellStyle =
                      mode === 'student-select'
                        ? 'bg-[#DFF8F0]/70 text-[#4A627A]'
                        : isFocused
                          ? 'bg-[#0070C9] text-white shadow-[0_6px_16px_rgba(0,112,201,0.25)] z-10'
                          : isCompletedBattle
                            ? 'bg-[#DFF8F0] text-[#10243E] ring-1 ring-inset ring-[#007D63]/35'
                            : 'bg-[#DFF8F0] text-[#10243E]';
                    statusText = isCompletedBattle ? 'バトル勝利で確定' : '確定済み';
                  } else if (isSelected) {
                    cellStyle =
                      'bg-[#0070C9] text-white shadow-[0_6px_16px_rgba(0,112,201,0.25)]';
                    statusText = '選択中';
                  } else if (isSubmitted) {
                    cellStyle =
                      'bg-[#EAF7FF] text-[#005EA8] ring-1.5 ring-inset ring-[#0070C9]';
                    statusText = '希望提出済み';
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

                  const showStudentName =
                    seat.enabled &&
                    (isMyAssignedSeat || (isAssigned && mode !== 'student-select'));

                  const nameLines = showStudentName
                    ? splitStudentName(seat.assignedStudentName ?? (isMyAssignedSeat ? '自分の席' : ''))
                    : null;

                  const shouldAnimateReveal =
                    revealAnimation && !prefersReducedMotion && showStudentName;
                  const staggerDelay = Math.min(0.42, (rOrder * cols + cOrder) * 0.011);

                  const isDarkCell =
                    isMyAssignedSeat ||
                    isSelected ||
                    (isActiveBattle && isFocused) ||
                    (isFocused && isAssigned);

                  const cellContent = (
                    <>
                      {/* Top-left tabular coordinate */}
                      <span
                        className={`absolute top-1.5 left-2 font-mono tabular-nums font-bold leading-none ${
                          size === 'projector-full' ? 'text-[11px] sm:text-xs' : 'text-[11px]'
                        } ${
                          isDarkCell
                            ? 'text-white/80'
                            : isActiveBattle
                              ? 'text-[#9A3D00]/80'
                              : isSubmitted
                                ? 'text-[#0070C9]'
                                : isAssigned
                                  ? 'text-[#006B56]/80'
                                  : 'text-[#576E85]'
                        }`}
                      >
                        {seat.label}
                      </span>

                      {/* Top-right contextual indicator */}
                      {mode === 'teacher-live' && prefCount > 0 && !isAssigned && !isActiveBattle && (
                        <span
                          className={`absolute top-1.5 right-2 font-mono tabular-nums font-bold text-[#0070C9] leading-none ${
                            isLargeView ? 'text-xs' : 'text-[11px]'
                          }`}
                        >
                          {prefCount}名
                        </span>
                      )}

                      {isActiveBattle && battleOverlay && (
                        <span
                          className={`absolute top-1.5 right-1.5 font-mono tabular-nums font-bold leading-none px-1.5 py-0.5 rounded-md text-[11px] ${
                            isFocused
                              ? 'bg-white/20 text-white'
                              : 'bg-white/90 text-[#9A3D00]'
                          }`}
                        >
                          {battleOverlay.submittedCount}/{battleOverlay.totalCount}
                        </span>
                      )}

                      {isCompletedBattle && !isFocused && mode !== 'student-select' && (
                        <span
                          className="absolute top-1.5 right-2 text-[#006B56]"
                          title="バトルで決定"
                          aria-hidden="true"
                        >
                          <Trophy className={isLargeView ? 'w-3.5 h-3.5' : 'w-3 h-3'} />
                        </span>
                      )}

                      {isSelected && (
                        <span className="absolute top-1.5 right-2 text-white" aria-hidden="true">
                          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        </span>
                      )}

                      {isMyAssignedSeat && mode === 'student-result' && (
                        <span className="absolute top-1.5 right-2 text-[11px] font-bold text-[#FFF4BF] leading-none">
                          自分
                        </span>
                      )}

                      {/* Left-aligned content */}
                      <div className="w-full flex flex-col items-start justify-end text-left">
                        {!seat.enabled ? (
                          <span
                            className={`font-medium text-[#576E85] whitespace-nowrap ${
                              isLargeView ? 'text-xs sm:text-sm' : 'text-[11px]'
                            }`}
                          >
                            使用不可
                          </span>
                        ) : isActiveBattle ? (
                          <div className="w-full flex flex-col items-start gap-0.5">
                            <span
                              className={`inline-flex items-center gap-1 font-bold leading-tight ${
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
                              />
                              <span className="whitespace-nowrap">
                                {battleOverlay
                                  ? `${battleOverlay.contenderCount}名`
                                  : '争奪'}
                              </span>
                            </span>
                            {battleOverlay && isLargeView && (
                              <span
                                className={`text-[11px] font-semibold truncate max-w-full leading-tight ${
                                  isFocused ? 'text-white/85' : 'text-[#9A3D00]/80'
                                }`}
                              >
                                {MINI_GAME_SHORT_LABELS[battleOverlay.gameType]}
                              </span>
                            )}
                          </div>
                        ) : showStudentName && nameLines ? (
                          <span
                            className={`block w-full font-bold tracking-tight ${nameTypography} ${
                              isDarkCell ? 'text-white' : 'text-[#10243E]'
                            }`}
                          >
                            <span className="block truncate">{nameLines.primary}</span>
                            {nameLines.secondary && (
                              <span className="block truncate">{nameLines.secondary}</span>
                            )}
                          </span>
                        ) : isAssigned && mode === 'student-select' ? (
                          <span className="text-[11px] sm:text-xs font-medium text-[#4A627A] whitespace-nowrap">
                            確定済
                          </span>
                        ) : isSelected ? (
                          <span className="text-xs sm:text-sm font-bold tracking-tight whitespace-nowrap">
                            選択中
                          </span>
                        ) : isSubmitted ? (
                          <span className="text-[11px] sm:text-xs font-bold text-[#005EA8] whitespace-nowrap">
                            希望済
                          </span>
                        ) : (
                          <span
                            className={`font-medium text-[#576E85] whitespace-nowrap ${
                              isLargeView
                                ? 'text-xs sm:text-sm'
                                : isMobileTouch
                                  ? 'text-[11px]'
                                  : 'text-[11px] sm:text-xs'
                            }`}
                          >
                            {mode === 'teacher-setup'
                              ? '有効'
                              : isMobileTouch && mode === 'student-select'
                                ? '選択可'
                                : isLargeView
                                  ? '空席'
                                  : '選択可'}
                          </span>
                        )}
                      </div>

                      {mode !== 'student-select' &&
                        isAssigned &&
                        seat.assignmentType === AssignmentType.TEACHER_ADJUST && (
                          <span className="sr-only">先生による調整</span>
                        )}
                    </>
                  );

                  const sharedClassName = `relative rounded-xl flex items-end justify-start transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0070C9] ${cellStyle} ${cellDimensions} ${
                    canClick ? 'pressable cursor-pointer' : 'cursor-default'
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
                        initial={{ opacity: 0, transform: 'scale(0.95) translateY(5px)' }}
                        animate={{ opacity: 1, transform: 'scale(1) translateY(0px)' }}
                        transition={{
                          type: 'spring',
                          duration: 0.42,
                          bounce: 0.22,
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

        {/* Blackboard at bottom (teacher lectern view) */}
        {flipView && blackboardBlock}
      </div>

      {/* Classroom Legend */}
      <div
        className={`mt-3 flex flex-wrap items-center justify-start gap-x-5 gap-y-1.5 text-[#4A627A] ${
          isProjector ? 'text-xs sm:text-sm font-medium' : 'text-xs font-medium'
        }`}
      >
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span className="w-3 h-3 rounded-xs bg-white border border-[#10243E]/15 inline-block" />
          {isLargeView ? '空席' : '選択可能'}
        </span>
        {mode === 'student-select' && (
          <>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-3 h-3 rounded-xs bg-[#0070C9] inline-block" />
              選択中
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-3 h-3 rounded-xs bg-[#EAF7FF] border border-[#0070C9] inline-block" />
              希望提出済
            </span>
          </>
        )}
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span className="w-3 h-3 rounded-xs bg-[#DFF8F0] border border-[#007D63]/20 inline-block" />
          確定済み
        </span>
        {hasAnyActiveBattle && (
          <span className="inline-flex items-center gap-1.5 text-[#9A3D00] font-bold whitespace-nowrap">
            <span className="w-3 h-3 rounded-xs bg-[#FFE985] border border-[#C94A00]/30 inline-block" />
            バトル中（タップで注目）
          </span>
        )}
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span className="w-3 h-3 rounded-xs bg-[#DCE7F0] border border-dashed border-[#A5BCD0] inline-block" />
          使用不可
        </span>
        {(mode === 'student-select' || mode === 'student-result') && (
          <span className="inline-flex items-center gap-1.5 text-[#006B56] font-bold whitespace-nowrap">
            <span className="w-3 h-3 rounded-xs bg-[#007D63] inline-block" />
            自分の確定席
          </span>
        )}
      </div>
    </div>
  );
}
