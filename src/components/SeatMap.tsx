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
        return 'min-h-[68px] lg:min-h-[74px] xl:min-h-[78px] px-2 pt-3.5 pb-1.5 border-2 rounded-xl';
      }
      if (rows === 6) {
        return 'min-h-[78px] lg:min-h-[86px] xl:min-h-[94px] px-2 pt-4 pb-1.5 border-2 rounded-2xl';
      }
      return 'min-h-[86px] sm:min-h-[96px] lg:min-h-[106px] xl:min-h-[114px] px-2 pt-5 pb-2 border-2 rounded-2xl';
    case 'projector':
      return 'min-h-[72px] lg:min-h-[82px] xl:min-h-[88px] px-2 pt-4 pb-1.5 border-2 rounded-xl';
    case 'teacher-large':
      return 'min-h-[72px] sm:min-h-[84px] lg:min-h-[94px] xl:min-h-[102px] px-2 pt-5 pb-2 border-[1.5px] rounded-xl';
    case 'mobile-touch':
      return 'min-h-[60px] sm:min-h-[72px] px-1 pt-4 pb-1.5 border-[1.5px] rounded-xl';
    default:
      return 'min-h-[52px] sm:min-h-[66px] px-1.5 pt-4 pb-1.5 border rounded-xl';
  }
}

function getGridGap(size: SeatMapSize, rows: number): string {
  switch (size) {
    case 'projector-full':
      return rows >= 7 ? 'gap-1.5 lg:gap-2' : 'gap-2.5 lg:gap-3';
    case 'projector':
      return 'gap-2 xl:gap-2.5';
    case 'teacher-large':
      return 'gap-2 sm:gap-2.5 lg:gap-3';
    case 'mobile-touch':
      return 'gap-1.5 sm:gap-2';
    default:
      return 'gap-1.5 sm:gap-2';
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
    <div className={`${flipView ? 'mt-3.5' : 'mb-3.5'} flex flex-col items-center`}>
      {flipView && (
        <div
          className={`mb-1 rounded border border-slate-300 bg-[#ECE7DC] flex items-center justify-center ${
            isProjector ? 'w-28 h-6' : 'w-22 h-5'
          }`}
        >
          <span className="text-[11px] font-semibold text-slate-700">教 卓</span>
        </div>
      )}
      <div
        className={`w-full bg-[#143B2E] text-white rounded-xl text-center shadow-xs ${
          size === 'projector-full'
            ? 'max-w-2xl py-2 px-6'
            : isProjector
              ? 'max-w-xl py-2 px-5'
              : 'max-w-md py-1.5 px-4'
        }`}
      >
        <span
          className={`font-bold tracking-[0.25em] ${
            isProjector ? 'text-sm sm:text-base' : 'text-xs sm:text-sm'
          }`}
        >
          黒 板{flipView ? '（教卓側から見た配置）' : ''}
        </span>
      </div>
      {!flipView && (
        <div
          className={`mt-1 rounded border border-slate-300 bg-[#ECE7DC] flex items-center justify-center ${
            isProjector ? 'w-28 h-6' : 'w-22 h-5'
          }`}
        >
          <span className="text-[11px] font-semibold text-slate-700">教 卓</span>
        </div>
      )}
    </div>
  );

  return (
    <div className="w-full" data-testid="classroom-seat-map">
      {/* Blackboard & Lectern at top (student view) */}
      {!flipView && blackboardBlock}

      {/* Optional subtle column guides (helps students & teachers orient left-to-right instantly) */}
      {showColumnGuides && (
        <div
          className={`grid w-full mb-1.5 ${gridGap}`}
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          aria-hidden="true"
        >
          {colIndices.map((c) => (
            <div
              key={`col-guide-${c}`}
              className="text-center font-mono tabular-nums text-[11px] font-semibold text-slate-400"
            >
              {c + 1}列
            </div>
          ))}
        </div>
      )}

      {/* Seat Grid — Name-first maximal legibility */}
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

            // Visual state classification
            let cellStyle =
              'bg-white border-slate-300 text-slate-900 hover:border-[#143B2E] hover:bg-[#F8FBF9]';
            let statusText = '空き';

            if (!seat.enabled) {
              cellStyle = 'bg-slate-100/90 border-dashed border-slate-300 text-slate-400';
              statusText = '使用不可';
            } else if (isMyAssignedSeat) {
              cellStyle =
                'bg-[#143B2E] border-[#143B2E] text-white shadow-md ring-2 ring-[#143B2E]/25';
              statusText = '自分の席';
            } else if (isAssigned) {
              cellStyle =
                mode === 'student-select'
                  ? 'bg-slate-100 border-slate-200 text-slate-400'
                  : 'bg-[#EDF5F1] border-[#143B2E]/35 text-slate-950';
              statusText = '確定済み';
            } else if (isSelected) {
              cellStyle =
                'bg-[#1D4ED8] border-[#1D4ED8] text-white shadow-sm ring-2 ring-[#1D4ED8]/30';
              statusText = '選択中';
            } else if (isSubmitted) {
              cellStyle =
                'bg-[#EFF6FF] border-[#1D4ED8] text-[#1E3A8A] ring-1 ring-[#1D4ED8]/35';
              statusText = '希望提出済み';
            } else if (isContested) {
              cellStyle = 'bg-amber-50 border-amber-400 text-amber-950 ring-1 ring-amber-300/60';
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
                {/* Quiet corner coordinate label — never competes with the huge student name */}
                <span
                  className={`absolute top-1 left-1.5 font-mono tabular-nums font-semibold leading-none ${
                    size === 'projector-full'
                      ? 'text-[11px] sm:text-xs'
                      : isLargeView
                        ? 'text-[10px] sm:text-[11px]'
                        : 'text-[9px] sm:text-[10px]'
                  } ${
                    isMyAssignedSeat || isSelected
                      ? 'text-white/75'
                      : isSubmitted
                        ? 'text-[#1D4ED8]/80'
                        : isContested
                          ? 'text-amber-700/80'
                          : 'text-slate-400'
                  }`}
                >
                  {seat.label}
                </span>

                {/* Top-right micro cue (live preference count for teacher, or check/my-seat mark) */}
                {mode === 'teacher-live' && prefCount > 0 && !isAssigned && (
                  <span
                    className={`absolute top-1 right-1.5 font-mono tabular-nums font-bold text-[#1D4ED8] leading-none ${
                      isLargeView ? 'text-xs' : 'text-[10px]'
                    }`}
                  >
                    {prefCount}名
                  </span>
                )}
                {isSelected && (
                  <span className="absolute top-1 right-1.5 text-white" aria-hidden="true">
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </span>
                )}
                {isMyAssignedSeat && mode === 'student-result' && (
                  <span className="absolute top-1 right-1.5 text-[9px] font-bold text-amber-200 leading-none">
                    自分
                  </span>
                )}

                {/* Centerpiece: Huge Student Name OR clear minimalist state */}
                <div className="w-full flex flex-col items-center justify-center text-center">
                  {!seat.enabled ? (
                    <span
                      className={`font-medium text-slate-400 ${
                        isLargeView ? 'text-xs sm:text-sm' : 'text-[10px]'
                      }`}
                    >
                      使用不可
                    </span>
                  ) : showStudentName && nameLines ? (
                    <span
                      className={`block w-full font-extrabold tracking-tight ${nameTypography} ${
                        isMyAssignedSeat ? 'text-white' : 'text-slate-950'
                      }`}
                    >
                      <span className="block truncate">{nameLines.primary}</span>
                      {nameLines.secondary && (
                        <span className="block truncate">{nameLines.secondary}</span>
                      )}
                    </span>
                  ) : isAssigned && mode === 'student-select' ? (
                    <span className="text-[10px] sm:text-xs font-semibold text-slate-400">
                      確定済
                    </span>
                  ) : isSelected ? (
                    <span className="text-xs sm:text-sm font-extrabold tracking-tight">
                      選択中
                    </span>
                  ) : isSubmitted ? (
                    <span className="text-[11px] sm:text-xs font-extrabold text-[#1D4ED8]">
                      希望済
                    </span>
                  ) : isContested ? (
                    <span
                      className={`inline-flex items-center justify-center gap-1 font-extrabold text-amber-900 ${
                        isLargeView ? 'text-sm sm:text-base' : 'text-[10px] sm:text-xs'
                      }`}
                    >
                      <Swords className={isLargeView ? 'w-4 h-4 shrink-0' : 'w-3 h-3 shrink-0'} />
                      <span>争奪戦</span>
                    </span>
                  ) : (
                    <span
                      className={`font-medium text-slate-400 ${
                        isLargeView
                          ? 'text-xs sm:text-sm'
                          : isMobileTouch
                            ? 'text-[11px] text-slate-500'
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

            const sharedClassName = `relative flex items-center justify-center transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] ${cellStyle} ${cellDimensions} ${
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

      {/* Legend (clean unboxed items with color swatch + explicit text — never color alone) */}
      <div
        className={`mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-slate-600 ${
          isProjector ? 'text-xs sm:text-sm font-medium' : 'text-xs'
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded border border-slate-300 bg-white inline-block" />
          {isLargeView ? '空席' : '選択可能'}
        </span>
        {mode === 'student-select' && (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-[#1D4ED8] inline-block" />
              選択中
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded border border-[#1D4ED8] bg-[#EFF6FF] inline-block" />
              希望提出済
            </span>
          </>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded border border-[#143B2E]/35 bg-[#EDF5F1] inline-block" />
          確定済み
        </span>
        {contestedSeatIds && contestedSeatIds.size > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded border border-amber-400 bg-amber-50 inline-block" />
            じゃんけん争奪戦
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded border border-dashed border-slate-300 bg-slate-100 inline-block" />
          使用不可
        </span>
        {(mode === 'student-select' || mode === 'student-result') && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-[#143B2E] inline-block" />
            自分の確定席
          </span>
        )}
      </div>
    </div>
  );
}
