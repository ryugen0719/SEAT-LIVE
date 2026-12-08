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
        return 'min-h-[70px] lg:min-h-[76px] xl:min-h-[82px] px-2 pt-4 pb-1.5 rounded-2xl';
      }
      if (rows === 6) {
        return 'min-h-[80px] lg:min-h-[88px] xl:min-h-[96px] px-2 pt-4 pb-1.5 rounded-2xl';
      }
      return 'min-h-[86px] sm:min-h-[96px] lg:min-h-[106px] xl:min-h-[114px] px-2 pt-5 pb-2 rounded-2xl';
    case 'projector':
      return 'min-h-[76px] lg:min-h-[84px] xl:min-h-[92px] px-2 pt-4 pb-1.5 rounded-2xl';
    case 'teacher-large':
      return 'min-h-[74px] sm:min-h-[86px] lg:min-h-[96px] xl:min-h-[104px] px-2 pt-5 pb-2 rounded-2xl';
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
  const gridGap = getGridGap(size, rows);

  const hasAnyActiveBattle =
    (contestedSeatIds != null && contestedSeatIds.size > 0) ||
    (battleInfoBySeat != null &&
      Object.values(battleInfoBySeat).some((b) => b.status === 'active'));

  const blackboardBlock = (
    <div className={`${flipView ? 'mt-4' : 'mb-4'} flex flex-col items-center`}>
      {flipView && (
        <div
          className={`mb-1.5 rounded-lg bg-[#F3E6CE] flex items-center justify-center ${
            isProjector ? 'w-28 h-6' : 'w-22 h-5'
          }`}
        >
          <span className="text-[11px] font-bold text-[#785A34]">教 卓</span>
        </div>
      )}
      <div
        className={`w-full bg-[#0E5A52] text-white rounded-2xl text-center shadow-[0_4px_14px_rgba(15,76,70,0.22)] ${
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
          className={`mt-1.5 rounded-lg bg-[#F3E6CE] flex items-center justify-center ${
            isProjector ? 'w-28 h-6' : 'w-22 h-5'
          }`}
        >
          <span className="text-[11px] font-bold text-[#785A34]">教 卓</span>
        </div>
      )}
    </div>
  );

  return (
    <div className="w-full" data-testid="classroom-seat-map">
      <div className="rounded-3xl bg-[#EAF7FF] p-3 sm:p-4 lg:p-5">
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
                className="text-center font-mono tabular-nums text-[11px] font-bold text-[#7A90A6]"
              >
                {c + 1}列
              </div>
            ))}
          </div>
        )}

        {/* Seat Grid — High-Contrast Classroom Desks with Unmistakable Battle Spotlights */}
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

              // Allow clicking battling or recently decided battle seats to focus/inspect them on projector/teacher map
              if (!canClick && !disabled && onFocusSeat && (isActiveBattle || isCompletedBattle)) {
                canClick = true;
                clickHandler = () => onFocusSeat(seat.seatId);
              }

              // Soda Pop Toy Party tactile desk tiles (color + bottom lip + icon/text dual coding)
              let cellStyle =
                'bg-white text-[#10243E] shadow-[0_3px_0_#CFE3F2,0_2px_6px_rgba(16,36,62,0.05)] hover:bg-[#F4FAFF]';
              let statusText = '空き';

              if (!seat.enabled) {
                cellStyle = 'bg-[#E4EEF5] text-[#7A90A6]';
                statusText = '使用不可';
              } else if (isMyAssignedSeat) {
                cellStyle =
                  'bg-[#00B894] text-white shadow-[0_4px_0_#008A6E,0_8px_18px_rgba(0,184,148,0.28)]';
                statusText = '自分の席';
              } else if (isActiveBattle) {
                cellStyle = isFocused
                  ? 'bg-[#FF6B00] text-white ring-4 ring-[#FFD000] shadow-[0_5px_0_#CC5200,0_10px_24px_rgba(255,107,0,0.42)] z-10'
                  : 'bg-[#FFF4BF] text-[#9A3D00] ring-2 ring-[#FF6B00] shadow-[0_4px_0_#FF6B00,0_6px_14px_rgba(255,107,0,0.18)] hover:bg-[#FFE875]';
                statusText = battleOverlay
                  ? `バトル中 ${battleOverlay.contenderCount}名`
                  : 'バトル中';
              } else if (isAssigned) {
                cellStyle =
                  mode === 'student-select'
                    ? 'bg-[#E4EEF5] text-[#7A90A6]'
                    : isFocused
                      ? 'bg-[#00B894] text-white ring-4 ring-[#6FF5D8] shadow-[0_4px_0_#008A6E,0_8px_20px_rgba(0,184,148,0.34)] z-10'
                      : isCompletedBattle
                        ? 'bg-[#D2FAEE] text-[#10243E] ring-2 ring-[#00B894] shadow-[0_3px_0_#7AEAD0]'
                        : 'bg-[#D2FAEE] text-[#10243E] shadow-[0_2px_0_#A3EEDB]';
                statusText = isCompletedBattle ? 'バトル勝利で確定' : '確定済み';
              } else if (isSelected) {
                cellStyle =
                  'bg-[#0095FF] text-white shadow-[0_4px_0_#006BC2,0_8px_18px_rgba(0,149,255,0.32)]';
                statusText = '選択中';
              } else if (isSubmitted) {
                cellStyle =
                  'bg-[#D6F0FF] text-[#005EA8] ring-2 ring-[#0095FF] shadow-[0_3px_0_#7CC8FF]';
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
              const staggerDelay = Math.min(0.45, (rOrder * cols + cOrder) * 0.012);

              const cellContent = (
                <>
                  {/* Top-left coordinate label */}
                  <span
                    className={`absolute top-1.5 left-2 font-mono tabular-nums font-bold leading-none ${
                      size === 'projector-full'
                        ? 'text-[11px] sm:text-xs'
                        : isLargeView
                          ? 'text-[10px] sm:text-[11px]'
                          : 'text-[9px] sm:text-[10px]'
                    } ${
                      isMyAssignedSeat || isSelected || (isFocused && (isActiveBattle || isAssigned))
                        ? 'text-white/85'
                        : isSubmitted
                          ? 'text-[#005EA8]'
                          : isActiveBattle
                            ? 'text-[#9A3D00]'
                            : isAssigned && mode !== 'student-select'
                              ? 'text-[#006B56]/80'
                              : 'text-[#7A90A6]'
                    }`}
                  >
                    {seat.label}
                  </span>

                  {/* Top-right contextual cue */}
                  {mode === 'teacher-live' && prefCount > 0 && !isAssigned && !isActiveBattle && (
                    <span
                      className={`absolute top-1.5 right-2 font-mono tabular-nums font-extrabold text-[#0095FF] leading-none ${
                        isLargeView ? 'text-xs' : 'text-[10px]'
                      }`}
                    >
                      {prefCount}名
                    </span>
                  )}

                  {isActiveBattle && battleOverlay && (
                    <span
                      className={`absolute top-1.5 right-1.5 font-mono tabular-nums font-extrabold leading-none rounded-md px-1 py-0.5 ${
                        isLargeView ? 'text-[10px] sm:text-[11px]' : 'text-[9px]'
                      } ${
                        isFocused
                          ? 'bg-white/20 text-white'
                          : 'bg-[#FF6B00] text-white'
                      }`}
                    >
                      {battleOverlay.submittedCount}/{battleOverlay.totalCount}
                    </span>
                  )}

                  {isCompletedBattle && !isFocused && mode !== 'student-select' && (
                    <span
                      className="absolute top-1.5 right-1.5 text-[#00B894]"
                      title="バトルで決定"
                      aria-hidden="true"
                    >
                      <Trophy className={isLargeView ? 'w-3.5 h-3.5' : 'w-3 h-3'} />
                    </span>
                  )}

                  {isSelected && (
                    <span className="absolute top-1.5 right-2 text-white" aria-hidden="true">
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </span>
                  )}

                  {isMyAssignedSeat && mode === 'student-result' && (
                    <span className="absolute top-1.5 right-2 text-[9px] font-bold text-[#FFD000] leading-none">
                      自分
                    </span>
                  )}

                  {/* Centerpiece: Huge Student Name OR High-Visibility Battle Callout */}
                  <div className="w-full flex flex-col items-center justify-center text-center">
                    {!seat.enabled ? (
                      <span
                        className={`font-semibold text-[#7A90A6] ${
                          isLargeView ? 'text-xs sm:text-sm' : 'text-[10px]'
                        }`}
                      >
                        使用不可
                      </span>
                    ) : isActiveBattle ? (
                      <div className="w-full flex flex-col items-center justify-center gap-0.5">
                        <span
                          className={`inline-flex items-center justify-center gap-1 font-extrabold leading-tight ${
                            isFocused ? 'text-white' : 'text-[#9A3D00]'
                          } ${
                            size === 'projector-full'
                              ? 'text-sm sm:text-base xl:text-lg'
                              : isLargeView
                                ? 'text-xs sm:text-sm xl:text-base'
                                : 'text-[10px] sm:text-xs'
                          }`}
                        >
                          <Swords
                            className={
                              isLargeView ? 'w-4 h-4 shrink-0' : 'w-3 h-3 shrink-0'
                            }
                          />
                          <span className="whitespace-nowrap">
                            {battleOverlay
                              ? `${battleOverlay.contenderCount}名バトル`
                              : 'バトル中'}
                          </span>
                        </span>
                        {battleOverlay && isLargeView && (
                          <span
                            className={`text-[10px] sm:text-[11px] font-bold truncate max-w-full leading-tight ${
                              isFocused ? 'text-white/90' : 'text-[#D95800]'
                            }`}
                          >
                            {MINI_GAME_SHORT_LABELS[battleOverlay.gameType]}
                          </span>
                        )}
                      </div>
                    ) : showStudentName && nameLines ? (
                      <span
                        className={`block w-full font-extrabold tracking-tight ${nameTypography} ${
                          isMyAssignedSeat || isFocused ? 'text-white' : 'text-[#10243E]'
                        }`}
                      >
                        <span className="block truncate">{nameLines.primary}</span>
                        {nameLines.secondary && (
                          <span className="block truncate">{nameLines.secondary}</span>
                        )}
                      </span>
                    ) : isAssigned && mode === 'student-select' ? (
                      <span className="text-[10px] sm:text-xs font-semibold text-[#7A90A6]">
                        確定済
                      </span>
                    ) : isSelected ? (
                      <span className="text-xs sm:text-sm font-extrabold tracking-tight">
                        選択中
                      </span>
                    ) : isSubmitted ? (
                      <span className="text-[11px] sm:text-xs font-extrabold text-[#005EA8]">
                        希望済
                      </span>
                    ) : (
                      <span
                        className={`font-medium text-[#7A90A6] ${
                          isLargeView
                            ? 'text-xs sm:text-sm'
                            : isMobileTouch
                              ? 'text-[11px] text-[#4A627A]'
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

              const sharedClassName = `relative flex items-center justify-center transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0095FF] ${cellStyle} ${cellDimensions} ${
                canClick ? 'cursor-pointer active:scale-[0.96]' : 'cursor-default'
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

        {/* Blackboard & Lectern at bottom (teacher lectern view) */}
        {flipView && blackboardBlock}
      </div>

      {/* Legend (high-contrast swatches + explicit text labels) */}
      <div
        className={`mt-3.5 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-[#4A627A] ${
          isProjector ? 'text-xs sm:text-sm font-semibold' : 'text-xs font-medium'
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded-md bg-white shadow-[0_1px_3px_rgba(16,36,62,0.18)] inline-block" />
          {isLargeView ? '空席' : '選択可能'}
        </span>
        {mode === 'student-select' && (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-md bg-[#0095FF] inline-block" />
              選択中
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-md bg-[#D6F0FF] ring-1 ring-[#0095FF]/60 inline-block" />
              希望提出済
            </span>
          </>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded-md bg-[#D2FAEE] inline-block" />
          確定済み
        </span>
        {hasAnyActiveBattle && (
          <span className="inline-flex items-center gap-1.5 text-[#9A3D00] font-bold">
            <span className="w-3.5 h-3.5 rounded-md bg-[#FFF4BF] ring-2 ring-[#FF6B00] inline-block" />
            バトル中（タップで注目）
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded-md bg-[#E4EEF5] inline-block" />
          使用不可
        </span>
        {(mode === 'student-select' || mode === 'student-result') && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded-md bg-[#00B894] inline-block" />
            自分の確定席
          </span>
        )}
      </div>
    </div>
  );
}
