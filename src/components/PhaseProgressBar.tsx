import { Check } from 'lucide-react';
import { EVENT_STATUS_LABELS, EventStatus } from '../engine/types';

const STEPS: { status: EventStatus; shortLabel: string }[] = [
  { status: EventStatus.SETUP, shortLabel: '準備' },
  { status: EventStatus.CHECK_IN, shortLabel: '参加受付' },
  { status: EventStatus.PREFERENCE_1, shortLabel: '第1希望' },
  { status: EventStatus.BATTLE_1, shortLabel: '争奪戦1' },
  { status: EventStatus.PREFERENCE_2, shortLabel: '第2希望' },
  { status: EventStatus.BATTLE_2, shortLabel: '争奪戦2' },
  { status: EventStatus.FINAL_REVIEW, shortLabel: '最終確認' },
  { status: EventStatus.COMPLETED, shortLabel: '確定' },
];

interface Props {
  status: EventStatus;
  variant?: 'default' | 'projector';
}

export function PhaseProgressBar({ status, variant = 'default' }: Props) {
  const isProjector = variant === 'projector';

  if (status === EventStatus.CANCELLED) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm font-semibold text-red-800">
        現在の状態：{EVENT_STATUS_LABELS[status]}（このイベントは中止されました）
      </div>
    );
  }

  const currentIdx = Math.max(
    0,
    STEPS.findIndex((s) => s.status === status),
  );

  return (
    <div className="w-full" aria-label={`現在の進行状況: ${EVENT_STATUS_LABELS[status]}`}>
      <div
        className={`flex items-center justify-between mb-2.5 ${
          isProjector ? 'text-sm sm:text-base' : 'text-xs'
        }`}
      >
        <div className="flex items-center gap-2 text-slate-600">
          <span className="font-bold text-slate-900">
            進行フェーズ：{EVENT_STATUS_LABELS[status]}
          </span>
        </div>
        <span className="font-mono tabular-nums font-semibold text-slate-500">
          STEP {currentIdx + 1} / {STEPS.length}
        </span>
      </div>

      <div className={`grid grid-cols-8 ${isProjector ? 'gap-2' : 'gap-1 sm:gap-1.5'}`}>
        {STEPS.map((step, idx) => {
          const isPast = idx < currentIdx;
          const isCurrent = idx === currentIdx;
          return (
            <div key={step.status} className="flex flex-col gap-1.5 min-w-0">
              <div
                className={`rounded-full transition-colors ${isProjector ? 'h-2.5' : 'h-2'} ${
                  isCurrent
                    ? 'bg-[#143B2E]'
                    : isPast
                      ? 'bg-[#143B2E]/50'
                      : 'bg-slate-200'
                }`}
              />
              <div
                className={`flex items-center justify-center gap-0.5 truncate text-center ${
                  isProjector ? 'text-xs sm:text-sm' : 'text-[10px] sm:text-xs'
                } ${
                  isCurrent
                    ? 'font-bold text-[#143B2E]'
                    : isPast
                      ? 'font-medium text-slate-600'
                      : 'text-slate-400'
                }`}
              >
                {isPast && <Check className="w-3 h-3 shrink-0 hidden sm:inline" />}
                <span className="truncate">{step.shortLabel}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
