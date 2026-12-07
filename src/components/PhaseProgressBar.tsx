import { Check } from 'lucide-react';
import { EVENT_STATUS_LABELS, EventStatus } from '../engine/types';

export const PHASE_STEPS: { status: EventStatus; shortLabel: string }[] = [
  { status: EventStatus.SETUP, shortLabel: '準備' },
  { status: EventStatus.CHECK_IN, shortLabel: '参加受付' },
  { status: EventStatus.PREFERENCE_1, shortLabel: '第1希望' },
  { status: EventStatus.BATTLE_1, shortLabel: '争奪戦1' },
  { status: EventStatus.PREFERENCE_2, shortLabel: '第2希望' },
  { status: EventStatus.BATTLE_2, shortLabel: '争奪戦2' },
  { status: EventStatus.FINAL_REVIEW, shortLabel: '最終確認' },
  { status: EventStatus.COMPLETED, shortLabel: '確定' },
];

export function getPhaseStepIndex(status: EventStatus): number {
  return Math.max(
    0,
    PHASE_STEPS.findIndex((s) => s.status === status),
  );
}

interface Props {
  status: EventStatus;
  variant?: 'default' | 'compact' | 'projector-slim' | 'mobile';
}

export function PhaseProgressBar({ status, variant = 'default' }: Props) {
  if (status === EventStatus.CANCELLED) {
    return (
      <div className="surface-clay rounded-2xl px-4 py-2.5 text-sm font-bold">
        現在の状態：{EVENT_STATUS_LABELS[status]}（このイベントは中止されました）
      </div>
    );
  }

  const currentIdx = getPhaseStepIndex(status);
  const progressPct = Math.round(((currentIdx + 1) / PHASE_STEPS.length) * 100);

  if (variant === 'mobile') {
    return (
      <div className="w-full space-y-1.5" aria-label={`現在の進行状況: ${EVENT_STATUS_LABELS[status]}`}>
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-[#1F5E4B]">
            ステップ {currentIdx + 1}/{PHASE_STEPS.length}：{EVENT_STATUS_LABELS[status]}
          </span>
          <span className="font-mono tabular-nums text-[11px] font-semibold text-[#6F7D77]">
            {progressPct}%
          </span>
        </div>
        <div className="grid grid-cols-8 gap-1.5" aria-hidden="true">
          {PHASE_STEPS.map((step, idx) => {
            const isPast = idx < currentIdx;
            const isCurrent = idx === currentIdx;
            return (
              <div
                key={step.status}
                className={`h-2 rounded-full transition-colors ${
                  isCurrent
                    ? 'bg-[#1F5E4B]'
                    : isPast
                      ? 'bg-[#1F5E4B]/45'
                      : 'bg-[#E1E6DE]'
                }`}
              />
            );
          })}
        </div>
      </div>
    );
  }

  if (variant === 'projector-slim') {
    return (
      <div
        className="w-full flex items-center gap-3"
        aria-label={`現在の進行状況: ${EVENT_STATUS_LABELS[status]}`}
      >
        <div className="grid grid-cols-8 gap-1.5 flex-1 min-w-0">
          {PHASE_STEPS.map((step, idx) => {
            const isPast = idx < currentIdx;
            const isCurrent = idx === currentIdx;
            return (
              <div key={step.status} className="flex flex-col gap-1 min-w-0">
                <div
                  className={`h-2 rounded-full transition-colors ${
                    isCurrent
                      ? 'bg-[#1F5E4B]'
                      : isPast
                        ? 'bg-[#1F5E4B]/45'
                        : 'bg-[#E1E6DE]'
                  }`}
                />
                <span
                  className={`text-[11px] text-center truncate leading-none ${
                    isCurrent
                      ? 'font-extrabold text-[#1F5E4B]'
                      : isPast
                        ? 'font-medium text-[#4C5953]'
                        : 'text-[#8A9690]'
                  }`}
                >
                  {step.shortLabel}
                </span>
              </div>
            );
          })}
        </div>
        <span className="font-mono tabular-nums text-xs font-bold text-[#6F7D77] shrink-0">
          {currentIdx + 1}/{PHASE_STEPS.length}
        </span>
      </div>
    );
  }

  const isCompact = variant === 'compact';

  return (
    <div className="w-full" aria-label={`現在の進行状況: ${EVENT_STATUS_LABELS[status]}`}>
      {!isCompact && (
        <div className="flex items-center justify-between mb-2 text-xs">
          <span className="font-bold text-[#1D2622]">
            進行フェーズ：{EVENT_STATUS_LABELS[status]}
          </span>
          <span className="font-mono tabular-nums font-semibold text-[#6F7D77]">
            STEP {currentIdx + 1} / {PHASE_STEPS.length}
          </span>
        </div>
      )}

      <div className="grid grid-cols-8 gap-1.5 sm:gap-2">
        {PHASE_STEPS.map((step, idx) => {
          const isPast = idx < currentIdx;
          const isCurrent = idx === currentIdx;
          return (
            <div key={step.status} className="flex flex-col gap-1.5 min-w-0">
              <div
                className={`rounded-full transition-colors ${isCompact ? 'h-2' : 'h-2.5'} ${
                  isCurrent
                    ? 'bg-[#1F5E4B]'
                    : isPast
                      ? 'bg-[#1F5E4B]/45'
                      : 'bg-[#E1E6DE]'
                }`}
              />
              <div
                className={`flex items-center justify-center gap-0.5 truncate text-center ${
                  isCompact ? 'text-[10px] sm:text-[11px]' : 'text-[10px] sm:text-xs'
                } ${
                  isCurrent
                    ? 'font-bold text-[#1F5E4B]'
                    : isPast
                      ? 'font-medium text-[#4C5953]'
                      : 'text-[#8A9690]'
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
