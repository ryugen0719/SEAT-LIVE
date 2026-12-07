import { AssignmentType, EventSeat } from '../engine/types';

export interface SeatMapProps {
  rows: number;
  cols: number;
  seats: EventSeat[];
  mode: 'student-select' | 'student-result' | 'teacher-setup' | 'teacher-live' | 'teacher-adjust';
  size?: 'default' | 'projector';
  flipView?: boolean;
  selectedSeatId?: string | null;
  submittedSeatId?: string | null;
  myStudentId?: string | null;
  contestedSeatIds?: Set<string>;
  preferenceCountBySeat?: Record<string, number>;
  onSelectSeat?: (seat: EventSeat) => void;
  disabled?: boolean;
}

export function SeatMap({
  rows,
  cols,
  seats,
  mode,
  size = 'default',
  flipView = false,
  selectedSeatId,
  submittedSeatId,
  myStudentId,
  contestedSeatIds,
  preferenceCountBySeat,
  onSelectSeat,
  disabled = false,
}: SeatMapProps) {
  const isProjector = size === 'projector';

  const seatByCoord = new Map<string, EventSeat>();
  for (const s of seats) {
    seatByCoord.set(`${s.row}_${s.column}`, s);
  }

  const rowIndices = Array.from({ length: rows }, (_, i) => (flipView ? rows - 1 - i : i));
  const colIndices = Array.from({ length: cols }, (_, i) => (flipView ? cols - 1 - i : i));

  const blackboardBlock = (
    <div className={`${flipView ? 'mt-4' : 'mb-4'} flex flex-col items-center`}>
      {flipView && (
        <div
          className={`mb-1.5 rounded border border-slate-300 bg-[#ECE7DC] flex items-center justify-center ${
            isProjector ? 'w-32 h-7' : 'w-24 h-6'
          }`}
        >
          <span className={`${isProjector ? 'text-xs' : 'text-[11px]'} font-semibold text-slate-700`}>
            教 卓
          </span>
        </div>
      )}
      <div
        className={`w-full bg-[#143B2E] text-white rounded-xl text-center shadow-xs ${
          isProjector ? 'max-w-xl py-2.5 px-6' : 'max-w-md py-2 px-4'
        }`}
      >
        <span
          className={`font-bold tracking-[0.25em] ${
            isProjector ? 'text-base sm:text-lg' : 'text-xs sm:text-sm'
          }`}
        >
          黒 板{flipView ? '（教卓側から見た配置）' : ''}
        </span>
      </div>
      {!flipView && (
        <div
          className={`mt-1.5 rounded border border-slate-300 bg-[#ECE7DC] flex items-center justify-center ${
            isProjector ? 'w-32 h-7' : 'w-24 h-6'
          }`}
        >
          <span className={`${isProjector ? 'text-xs' : 'text-[11px]'} font-semibold text-slate-700`}>
            教 卓
          </span>
        </div>
      )}
    </div>
  );

  return (
    <div className="w-full" data-testid="classroom-seat-map">
      {/* Blackboard & Lectern at top (student view) */}
      {!flipView && blackboardBlock}

      {/* Seat Grid — fits smartphone width & expands legibly in projector view */}
      <div
        className={`grid w-full ${isProjector ? 'gap-2.5 xl:gap-3' : 'gap-1.5 sm:gap-2.5'}`}
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        role="grid"
        aria-label="教室座席表"
      >
        {rowIndices.map((r) =>
          colIndices.map((c) => {
            const seat = seatByCoord.get(`${r}_${c}`);
            if (!seat) {
              return (
                <div
                  key={`${r}_${c}`}
                  className={isProjector ? 'min-h-[76px]' : 'min-h-[48px]'}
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

            // Visual state classification (Spec 4-1)
            let cellStyle = 'bg-white border-slate-300 text-slate-900 hover:border-[#143B2E]';
            let statusText = '空き';

            if (!seat.enabled) {
              cellStyle = 'bg-slate-100 border-dashed border-slate-300 text-slate-400';
              statusText = '使用不可';
            } else if (isMyAssignedSeat) {
              cellStyle = 'bg-[#143B2E] border-[#143B2E] text-white shadow-sm';
              statusText = '自分の席';
            } else if (isAssigned) {
              cellStyle =
                mode === 'student-select'
                  ? 'bg-slate-200/80 border-slate-300 text-slate-500'
                  : 'bg-[#EDF5F1] border-[#143B2E]/35 text-slate-900';
              statusText = '確定済み';
            } else if (isSelected) {
              cellStyle = 'bg-[#1D4ED8] border-[#1D4ED8] text-white ring-2 ring-[#1D4ED8]/30';
              statusText = '選択中';
            } else if (isSubmitted) {
              cellStyle =
                'bg-[#EFF6FF] border-[#1D4ED8] text-[#1E3A8A] ring-1 ring-[#1D4ED8]/40';
              statusText = '提出済み';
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

            return (
              <button
                key={seat.seatId}
                type="button"
                disabled={!canClick}
                onClick={() => canClick && onSelectSeat?.(seat)}
                aria-label={ariaParts.join(' ')}
                aria-pressed={isSelected || undefined}
                className={`relative rounded-xl border text-left flex flex-col justify-between transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] ${cellStyle} ${
                  isProjector
                    ? 'min-h-[72px] lg:min-h-[84px] xl:min-h-[92px] p-2.5 sm:p-3 border-2'
                    : 'min-h-[52px] sm:min-h-[68px] p-1 sm:p-2'
                } ${canClick ? 'cursor-pointer active:scale-[0.98]' : 'cursor-default'}`}
              >
                <div className="flex items-center justify-between gap-1 w-full">
                  <span
                    className={`font-mono tabular-nums font-bold ${
                      isProjector ? 'text-xs sm:text-sm' : 'text-[10px] sm:text-xs'
                    } ${isMyAssignedSeat || isSelected ? 'text-white/90' : 'text-slate-500'}`}
                  >
                    {seat.label}
                  </span>
                  {mode === 'teacher-live' && prefCount > 0 && !isAssigned && (
                    <span
                      className={`font-mono tabular-nums font-bold text-[#1D4ED8] ${
                        isProjector ? 'text-xs sm:text-sm' : 'text-[10px]'
                      }`}
                    >
                      {prefCount}名
                    </span>
                  )}
                </div>

                <div className="mt-1 w-full">
                  {!seat.enabled ? (
                    <span
                      className={`block font-medium text-slate-400 truncate ${
                        isProjector ? 'text-xs sm:text-sm' : 'text-[10px] sm:text-xs'
                      }`}
                    >
                      使用不可
                    </span>
                  ) : isMyAssignedSeat ? (
                    <span
                      className={`block font-bold leading-snug line-clamp-2 break-words ${
                        isProjector
                          ? cols >= 6
                            ? 'text-xs sm:text-sm xl:text-[15px]'
                            : 'text-sm sm:text-base xl:text-lg'
                          : 'text-[11px] sm:text-xs'
                      }`}
                    >
                      {seat.assignedStudentName ?? 'あなたの席'}
                    </span>
                  ) : isAssigned ? (
                    mode === 'student-select' ? (
                      <span className="block text-[10px] sm:text-xs font-medium text-slate-500">
                        確定済
                      </span>
                    ) : (
                      <span
                        className={`block font-bold leading-snug line-clamp-2 break-words text-slate-900 ${
                          isProjector
                            ? cols >= 6
                              ? 'text-xs sm:text-sm xl:text-[15px]'
                              : 'text-sm sm:text-base xl:text-lg'
                            : 'text-[11px] sm:text-xs font-semibold'
                        }`}
                      >
                        {seat.assignedStudentName}
                      </span>
                    )
                  ) : isSelected ? (
                    <span className="block text-[10px] sm:text-xs font-bold">選択中</span>
                  ) : isSubmitted ? (
                    <span className="block text-[10px] sm:text-xs font-bold">希望済</span>
                  ) : isContested ? (
                    <span
                      className={`block font-bold text-amber-900 truncate ${
                        isProjector ? 'text-xs sm:text-sm' : 'text-[10px] sm:text-xs'
                      }`}
                    >
                      争奪戦中
                    </span>
                  ) : (
                    <span
                      className={`block text-slate-400 truncate ${
                        isProjector ? 'text-xs sm:text-sm' : 'text-[10px] sm:text-xs'
                      }`}
                    >
                      {mode === 'teacher-setup' ? '有効' : isProjector ? '空席' : '選択可'}
                    </span>
                  )}
                </div>

                {mode !== 'student-select' &&
                  isAssigned &&
                  seat.assignmentType === AssignmentType.TEACHER_ADJUST && (
                    <span className="sr-only">先生による調整</span>
                  )}
              </button>
            );
          }),
        )}
      </div>

      {/* Blackboard & Lectern at bottom (teacher lectern view) */}
      {flipView && blackboardBlock}

      {/* Legend (clean unboxed items with color swatch + explicit text — never color alone) */}
      <div
        className={`mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-slate-600 ${
          isProjector ? 'text-sm font-medium' : 'text-xs'
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded border border-slate-300 bg-white inline-block" />
          {isProjector ? '空席' : '選択可能'}
        </span>
        {mode === 'student-select' && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded bg-[#1D4ED8] inline-block" />
            選択中
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded border border-[#143B2E]/35 bg-[#EDF5F1] inline-block" />
          確定済み
        </span>
        {contestedSeatIds && contestedSeatIds.size > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded border border-amber-400 bg-amber-50 inline-block" />
            じゃんけん争奪戦
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded border border-dashed border-slate-300 bg-slate-100 inline-block" />
          使用不可
        </span>
        {(mode === 'student-select' || mode === 'student-result') && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded bg-[#143B2E] inline-block" />
            自分の確定席
          </span>
        )}
      </div>
    </div>
  );
}
