import { motion, useReducedMotion } from 'motion/react';
import { Check, Swords } from 'lucide-react';
import { AssignmentType, EventSeat } from '../engine/types';
import { splitStudentName } from '../utils/seatDisplay';

export type SeatMapSize =
  | 'default'
  | 'teacher-large'
  | 'projector'
  | 'projector-full'
  | 'mobile-touch';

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
  // default (compact editor modals)
  return 'text-[11px] sm:text-xs leading-snug';
}

function getCellDimensions(size: SeatMapSize, rows: number): string {
  switch (size) {
    case 'projector-full':
      if (rows >= 7) {
        return 'min-h-[68px] lg:min-h-[74px] xl:min-h-[78px] px-2 pt-3.5 pb-1.5 rounded-2xl';
      }
      if (rows === 6) {
        return 'min-h-[78px] lg:min-h-[86px] xl:min-h-[94px] px-2 pt-4 pb-1.5 rounded-2xl';
      }
      return 'min-h-[86px] sm:min-h-[96px] lg:min-h-[106px] xl:min-h-[114px] px-2 pt-5 pb-2 rounded-2xl';
    case 'projector':
      return 'min-h-[72px] lg:min-h-[82px] xl:min-h-[88px] px-2 pt-4 pb-1.5 rounded-2xl';
    case 'teacher-large':
      return 'min-h-[72px] sm:min-h-[84px] lg:min-h-[94px] xl:min-h-[102px] px-2 pt-5 pb-2 rounded-2xl';
    case 'mobile-touch':
      return 'min-h-[62px] sm:min-h-[72px] px-1 pt-4 pb-1.5 rounded-2xl';
    default:
      return 'min-h-[52px] sm:min-h-[66px] px-1.5 pt-4 pb-1.5 rounded-xl';
  }
}

function getGridGap(size: SeatMapSize, rows: number): string {
  switch (size) {
    case 'projector-full':
      return rows >= 7 ? 'gap-2 lg:gap-2.5' : 'gap-2.5 lg:gap-3.5';
    case 'projector':
      return 'gap-2.5 xl:gap-3';
    case 'teacher-large':
      return 'gap-2.5 sm:gap-3 lg:gap-3.5';
    case 'mobile-touch':
      return 'gap-2 sm:gap-2.5';
    default:
      return 'gap-2 sm:gap-2.5';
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
  const gridGap = getGridGap(size, rows);

  const blackboardBlock = (
    <div className={`${flipView ? 'mt-4' : 'mb-4'} flex flex-col items-center`}>
      {flipView && (
        <div
          className={`mb-1.5 rounded-lg bg-[#E7DFCE] flex items-center justify-center ${
            isProjector ? 'w-28 h-6' : 'w-22 h-5'
          }`}
        >
          <span className="text-[11px] font-bold text-[#5C4E37]">教 卓</span>
        </div>
      )}
      <div
        className={`w-full bg-[#1F5E4B] text-white rounded-2xl text-center ${
          size === 'projector-full'
            ? 'max-w-2xl py-2.5 px-6'
            : isProjector
              ? 'max-w-xl py-2.5 px-5'
              : 'max-w-md py-2 px-4'
        }`}
      >
        <span
          className={`font-display font-bold tracking-[0.28em] ${
            isProjector ? 'text-sm sm:text-base' : 'text-xs sm:text-sm'
          }`}
        >
          黒 板{flipView ? '（教卓側から見た配置）' : ''}
        </span>
      </div>
      {!flipView && (
        <div
          className={`mt-1.5 rounded-lg bg-[#E7DFCE] flex items-center justify-center ${
            isProjector ? 'w-28 h-6' : 'w-22 h-5'
          }`}
        >
          <span className="text-[11px] font-bold text-[#5C4E37]">教 卓</span>
        </div>
      )}
    </div>
  );

  return (
    <div className="w-full" data-testid="classroom-seat-map">
      <div className="rounded-3xl bg-[#F4F5F2] p-3 sm:p-4 lg:p-5">
        {/* Blackboard & Lectern at top (student view) */}
        {!flipView && blackboardBlock}

        {/* Optional subtle column guides */}
        {showColumnGuides && (
          <div
            className={`grid w-full mb-1.5 ${gridGap}`}
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
            aria-hidden="true"
          >
            {colIndices.map((c) => (
              <div
                key={`col-guide-${c}`}
                className="text-center font-mono tabular-nums text-[11px] font-semibold text-[#87948E]"
              >
                {c + 1}列
              </div>
            ))}
          </div>
        )}

        {/* Seat Grid — Borderless Tonal Desks with Name-First Legibility */}
        <div
          className={`grid w-full ${gridGap}`}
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
                    className={isLargeView ? 'min-h-[76px]' : 'min-h-[52px]'}
                  />
                );
              }

              const isMyAssignedSeat =
                myStudentId != null && seat.assignedStudentId === myStudentId;
              const isAssigned = seat.assignedStudentId !== null;
              const isSelected = selectedSeatId === seat.seatId;
              const isSubmitted = submittedSeatId === seat.seatId;
              const isContested = contestedSeatIds?.has(seat.seatId) ?? false;
              const prefCount = preferenceCountBySeat?.[seat.seatId] ?? 0;

              let canClick = false;
              if (!disabled && onSelectSeat) {
                if (mode === 'teacher-setup') {
                  canClick = true;
                } else if (mode === 'student-select') {
                  canClick = seat.enabled && !isAssigned;
                } else if (mode === 'teacher-adjust') {
                  canClick = seat.enabled && !isAssigned;
                }
              }

              // Borderless tonal visual states (depth via warm fill + gentle ambient lift)
              let cellStyle =
                'bg-white text-[#1D2622] shadow-[0_1px_4px_rgba(29,38,34,0.055)] hover:bg-[#E2F0EB]/65';
              let statusText = '空き';

              if (!seat.enabled) {
                cellStyle = 'bg-[#E5E8E3] text-[#8A9690]';
                statusText = '使用不可';
              } else if (isMyAssignedSeat) {
                cellStyle =
                  'bg-[#1F5E4B] text-white shadow-[0_6px_18px_rgba(31,94,75,0.28)]';
                statusText = '自分の席';
              } else if (isAssigned) {
                cellStyle =
                  mode === 'student-select'
                    ? 'bg-[#E7EAE5] text-[#8A9690]'
                    : 'bg-[#E2F0EB] text-[#1D2622]';
                statusText = '確定済み';
              } else if (isSelected) {
                cellStyle =
                  'bg-[#2866A8] text-white shadow-[0_6px_16px_rgba(40,102,168,0.28)]';
                statusText = '選択中';
              } else if (isSubmitted) {
                cellStyle = 'bg-[#E6F0FA] text-[#1A4677]';
                statusText = '希望提出済み';
              } else if (isContested) {
                cellStyle = 'bg-[#FDF0DA] text-[#7A4707]';
                statusText = '争奪戦中';
              }

              const ariaParts = [`座席 ${seat.label}`, statusText];
              if (isAssigned && seat.assignedStudentName && mode !== 'student-select') {
                ariaParts.push(seat.assignedStudentName);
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
              const staggerDelay = Math.min(0.45, (rOrder * cols + cOrder) * 0.012);

              const cellContent = (
                <>
                  {/* Quiet corner coordinate label */}
                  <span
                    className={`absolute top-1.5 left-2 font-mono tabular-nums font-semibold leading-none ${
                      size === 'projector-full'
                        ? 'text-[11px] sm:text-xs'
                        : isLargeView
                          ? 'text-[10px] sm:text-[11px]'
                          : 'text-[9px] sm:text-[10px]'
                    } ${
                      isMyAssignedSeat || isSelected
                        ? 'text-white/75'
                        : isSubmitted
                          ? 'text-[#2866A8]/85'
                          : isContested
                            ? 'text-[#C77A14]/90'
                            : isAssigned && mode !== 'student-select'
                              ? 'text-[#1F5E4B]/70'
                              : 'text-[#8A9690]'
                    }`}
                  >
                    {seat.label}
                  </span>

                  {/* Top-right micro cue */}
                  {mode === 'teacher-live' && prefCount > 0 && !isAssigned && (
                    <span
                      className={`absolute top-1.5 right-2 font-mono tabular-nums font-bold text-[#2866A8] leading-none ${
                        isLargeView ? 'text-xs' : 'text-[10px]'
                      }`}
                    >
                      {prefCount}名
                    </span>
                  )}
                  {isSelected && (
                    <span className="absolute top-1.5 right-2 text-white" aria-hidden="true">
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </span>
                  )}
                  {isMyAssignedSeat && mode === 'student-result' && (
                    <span className="absolute top-1.5 right-2 text-[9px] font-bold text-[#FDE68A] leading-none">
                      自分
                    </span>
                  )}

                  {/* Centerpiece: Huge Student Name OR clear minimalist state */}
                  <div className="w-full flex flex-col items-center justify-center text-center">
                    {!seat.enabled ? (
                      <span
                        className={`font-medium text-[#8A9690] ${
                          isLargeView ? 'text-xs sm:text-sm' : 'text-[10px]'
                        }`}
                      >
                        使用不可
                      </span>
                    ) : showStudentName && nameLines ? (
                      <span
                        className={`block w-full font-extrabold tracking-tight ${nameTypography} ${
                          isMyAssignedSeat ? 'text-white' : 'text-[#1D2622]'
                        }`}
                      >
                        <span className="block truncate">{nameLines.primary}</span>
                        {nameLines.secondary && (
                          <span className="block truncate">{nameLines.secondary}</span>
                        )}
                      </span>
                    ) : isAssigned && mode === 'student-select' ? (
                      <span className="text-[10px] sm:text-xs font-semibold text-[#8A9690]">
                        確定済
                      </span>
                    ) : isSelected ? (
                      <span className="text-xs sm:text-sm font-extrabold tracking-tight">
                        選択中
                      </span>
                    ) : isSubmitted ? (
                      <span className="text-[11px] sm:text-xs font-extrabold text-[#2866A8]">
                        希望済
                      </span>
                    ) : isContested ? (
                      <span
                        className={`inline-flex items-center justify-center gap-1 font-extrabold text-[#7A4707] ${
                          isLargeView ? 'text-sm sm:text-base' : 'text-[10px] sm:text-xs'
                        }`}
                      >
                        <Swords className={isLargeView ? 'w-4 h-4 shrink-0' : 'w-3 h-3 shrink-0'} />
                        <span>争奪戦</span>
                      </span>
                    ) : (
                      <span
                        className={`font-medium text-[#8A9690] ${
                          isLargeView
                            ? 'text-xs sm:text-sm'
                            : isMobileTouch
                              ? 'text-[11px] text-[#6F7D77]'
                              : 'text-[10px] sm:text-xs'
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

              const sharedClassName = `relative flex items-center justify-center transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2866A8] ${cellStyle} ${cellDimensions} ${
                canClick ? 'cursor-pointer active:scale-[0.96]' : 'cursor-default'
              }`;

              if (shouldAnimateReveal) {
                return (
                  <motion.button
                    key={seat.seatId}
                    type="button"
                    disabled={!canClick}
                    onClick={() => canClick && onSelectSeat?.(seat)}
                    aria-label={ariaParts.join(' ')}
                    aria-pressed={isSelected || undefined}
                    initial={{ opacity: 0, scale: 0.92, y: 6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    transition={{
                      duration: 0.28,
                      delay: staggerDelay,
                      ease: [0.22, 1, 0.36, 1],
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
                  onClick={() => canClick && onSelectSeat?.(seat)}
                  aria-label={ariaParts.join(' ')}
                  aria-pressed={isSelected || undefined}
                  className={sharedClassName}
                >
                  {cellContent}
                </button>
              );
            }),
          )}
        </div>

        {/* Blackboard & Lectern at bottom (teacher lectern view) */}
        {flipView && blackboardBlock}
      </div>

      {/* Legend (clean borderless color swatches + explicit text) */}
      <div
        className={`mt-3.5 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-[#4C5953] ${
          isProjector ? 'text-xs sm:text-sm font-medium' : 'text-xs'
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded-md bg-white shadow-[0_1px_3px_rgba(29,38,34,0.14)] inline-block" />
          {isLargeView ? '空席' : '選択可能'}
        </span>
        {mode === 'student-select' && (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-md bg-[#2866A8] inline-block" />
              選択中
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-md bg-[#E6F0FA] inline-block" />
              希望提出済
            </span>
          </>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded-md bg-[#E2F0EB] inline-block" />
          確定済み
        </span>
        {contestedSeatIds && contestedSeatIds.size > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded-md bg-[#FDF0DA] inline-block" />
            ミニゲーム争奪戦
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded-md bg-[#E5E8E3] inline-block" />
          使用不可
        </span>
        {(mode === 'student-select' || mode === 'student-result') && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded-md bg-[#1F5E4B] inline-block" />
            自分の確定席
          </span>
        )}
      </div>
    </div>
  );
}
