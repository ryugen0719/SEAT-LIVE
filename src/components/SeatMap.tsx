import { AssignmentType, EventSeat } from '../engine/types';

export interface SeatMapProps {
  rows: number;
  cols: number;
  seats: EventSeat[];
  mode: 'student-select' | 'student-result' | 'teacher-setup' | 'teacher-live' | 'teacher-adjust';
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
  selectedSeatId,
  submittedSeatId,
  myStudentId,
  contestedSeatIds,
  preferenceCountBySeat,
  onSelectSeat,
  disabled = false,
}: SeatMapProps) {
  const seatByCoord = new Map<string, EventSeat>();
  for (const s of seats) {
    seatByCoord.set(`${s.row}_${s.column}`, s);
  }

  return (
    <div className="w-full" data-testid="classroom-seat-map">
      {/* Blackboard & Lectern at top of classroom (Spec 4-1) */}
      <div className="mb-4 flex flex-col items-center">
        <div className="w-full max-w-md bg-[#143B2E] text-white rounded-lg py-2 px-4 text-center shadow-xs">
          <span className="text-xs sm:text-sm font-semibold tracking-widest">黒 板</span>
        </div>
        <div className="mt-1.5 w-24 h-6 rounded border border-slate-300 bg-[#ECE7DC] flex items-center justify-center">
          <span className="text-[11px] font-medium text-slate-700">教 卓</span>
        </div>
      </div>

      {/* Seat Grid — fits smartphone width without horizontal scrolling */}
      <div
        className="grid gap-1.5 sm:gap-2.5 w-full"
        style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        role="grid"
        aria-label="教室座席表"
      >
        {Array.from({ length: rows }).map((_, r) =>
          Array.from({ length: cols }).map((__, c) => {
            const seat = seatByCoord.get(`${r}_${c}`);
            if (!seat) {
              return <div key={`${r}_${c}`} className="min-h-[48px]" />;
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
              cellStyle =
                'bg-slate-100 border-dashed border-slate-300 text-slate-400';
              statusText = '使用不可';
            } else if (isMyAssignedSeat) {
              cellStyle =
                'bg-[#143B2E] border-[#143B2E] text-white shadow-sm';
              statusText = '自分の席';
            } else if (isAssigned) {
              cellStyle =
                mode === 'student-select'
                  ? 'bg-slate-200/80 border-slate-300 text-slate-500'
                  : 'bg-[#EDF5F1] border-[#143B2E]/25 text-slate-900';
              statusText = '確定済み';
            } else if (isSelected) {
              cellStyle =
                'bg-[#1D4ED8] border-[#1D4ED8] text-white ring-2 ring-[#1D4ED8]/30';
              statusText = '選択中';
            } else if (isSubmitted) {
              cellStyle =
                'bg-[#EFF6FF] border-[#1D4ED8] text-[#1E3A8A] ring-1 ring-[#1D4ED8]/40';
              statusText = '提出済み';
            } else if (isContested) {
              cellStyle = 'bg-amber-50 border-amber-400 text-amber-950';
              statusText = '争奪戦中';
            }

            const ariaParts = [`座席 ${seat.label}`, statusText];
            if (isAssigned && seat.assignedStudentName && mode !== 'student-select') {
              ariaParts.push(seat.assignedStudentName);
            }
            if (mode === 'teacher-setup') {
              ariaParts.push(seat.enabled ? 'クリックで使用不可にする' : 'クリックで使用可能にする');
            }

            return (
              <button
                key={seat.seatId}
                type="button"
                disabled={!canClick}
                onClick={() => canClick && onSelectSeat?.(seat)}
                aria-label={ariaParts.join(' ')}
                aria-pressed={isSelected || undefined}
                className={`relative min-h-[52px] sm:min-h-[68px] p-1 sm:p-2 rounded-lg border text-left flex flex-col justify-between transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] ${cellStyle} ${
                  canClick ? 'cursor-pointer active:scale-[0.98]' : 'cursor-default'
                }`}
              >
                <div className="flex items-center justify-between gap-1 w-full">
                  <span
                    className={`font-mono tabular-nums text-[10px] sm:text-xs font-semibold ${
                      isMyAssignedSeat || isSelected ? 'text-white/90' : 'text-slate-500'
                    }`}
                  >
                    {seat.label}
                  </span>
                  {mode === 'teacher-live' && prefCount > 0 && !isAssigned && (
                    <span className="font-mono tabular-nums text-[10px] font-bold text-[#1D4ED8]">
                      {prefCount}名
                    </span>
                  )}
                </div>

                <div className="mt-0.5 w-full truncate">
                  {!seat.enabled ? (
                    <span className="block text-[10px] sm:text-xs font-medium text-slate-400">
                      使用不可
                    </span>
                  ) : isMyAssignedSeat ? (
                    <span className="block text-[11px] sm:text-xs font-bold leading-tight truncate">
                      {seat.assignedStudentName ?? 'あなたの席'}
                    </span>
                  ) : isAssigned ? (
                    mode === 'student-select' ? (
                      <span className="block text-[10px] sm:text-xs font-medium text-slate-500">
                        確定済
                      </span>
                    ) : (
                      <span className="block text-[11px] sm:text-xs font-semibold leading-tight truncate">
                        {seat.assignedStudentName}
                      </span>
                    )
                  ) : isSelected ? (
                    <span className="block text-[10px] sm:text-xs font-bold">選択中</span>
                  ) : isSubmitted ? (
                    <span className="block text-[10px] sm:text-xs font-bold">希望済</span>
                  ) : isContested ? (
                    <span className="block text-[10px] sm:text-xs font-semibold text-amber-800">
                      じゃんけん
                    </span>
                  ) : (
                    <span className="block text-[10px] sm:text-xs text-slate-400">
                      {mode === 'teacher-setup' ? '有効' : '選択可'}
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

      {/* Legend (clean unboxed items with color swatch + explicit text — never color alone) */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded border border-slate-300 bg-white inline-block" />
          選択可能
        </span>
        {mode === 'student-select' && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded bg-[#1D4ED8] inline-block" />
            選択中
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded border border-dashed border-slate-300 bg-slate-100 inline-block" />
          使用不可
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded border border-[#143B2E]/30 bg-[#EDF5F1] inline-block" />
          確定済み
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
