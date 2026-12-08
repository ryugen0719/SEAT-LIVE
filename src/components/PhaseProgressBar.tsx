import { Check } from 'lucide-react';
import { EVENT_STATUS_LABELS, EventStatus, RoundNumber } from '../engine/types';

export interface PhaseStepDef {
  status: EventStatus;
  shortLabel: string;
}

export function getPhaseSteps(maxRounds: RoundNumber = 3, currentStatus?: EventStatus): PhaseStepDef[] {
  const effectiveRounds: RoundNumber =
    currentStatus === EventStatus.PREFERENCE_3 || currentStatus === EventStatus.BATTLE_3
      ? 3
      : currentStatus === EventStatus.PREFERENCE_2 || currentStatus === EventStatus.BATTLE_2
        ? (Math.max(2, maxRounds) as RoundNumber)
        : maxRounds;

  const steps: PhaseStepDef[] = [
    { status: EventStatus.SETUP, shortLabel: '準備' },
    { status: EventStatus.CHECK_IN, shortLabel: '参加受付' },
    { status: EventStatus.PREFERENCE_1, shortLabel: '第1希望' },
    { status: EventStatus.BATTLE_1, shortLabel: '争奪戦1' },
  ];
  if (effectiveRounds >= 2) {
    steps.push(
      { status: EventStatus.PREFERENCE_2, shortLabel: '第2希望' },
      { status: EventStatus.BATTLE_2, shortLabel: '争奪戦2' },
    );
  }
  if (effectiveRounds >= 3) {
    steps.push(
      { status: EventStatus.PREFERENCE_3, shortLabel: '第3希望' },
      { status: EventStatus.BATTLE_3, shortLabel: '争奪戦3' },
    );
  }
  steps.push(
    { status: EventStatus.FINAL_REVIEW, shortLabel: '最終確認' },
    { status: EventStatus.COMPLETED, shortLabel: '確定' },
  );
  return steps;
}

export const PHASE_STEPS: PhaseStepDef[] = getPhaseSteps(3);

export function getPhaseStepIndex(
  status: EventStatus,
  steps: PhaseStepDef[] = PHASE_STEPS,
): number {
  return Math.max(
    0,
    steps.findIndex((s) => s.status === status),
  );
}

function getGridColsClass(count: number): string {
  if (count === 6) return 'grid-cols-6';
  if (count === 8) return 'grid-cols-8';
  return 'grid-cols-10';
}

interface Props {
  status: EventStatus;
  maxRounds?: RoundNumber;
  variant?: 'default' | 'compact' | 'projector-slim' | 'mobile';
}

export function PhaseProgressBar({ status, maxRounds = 3, variant = 'default' }: Props) {
  if (status === EventStatus.CANCELLED) {
    return (
      <div className="surface-clay rounded-2xl px-4 py-2.5 text-sm font-bold">
        現在の状態：{EVENT_STATUS_LABELS[status]}（このイベントは中止されました）
      </div>
    );
  }

  const steps = getPhaseSteps(maxRounds, status);
  const currentIdx = getPhaseStepIndex(status, steps);
  const progressPct = Math.round(((currentIdx + 1) / steps.length) * 100);
  const gridColsClass = getGridColsClass(steps.length);

  if (variant === 'mobile') {
    return (
      <div className="w-full space-y-1.5" aria-label={`現在の進行状況: ${EVENT_STATUS_LABELS[status]}`}>
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-[#0F766E]">
            ステップ {currentIdx + 1}/{steps.length}：{EVENT_STATUS_LABELS[status]}
          </span>
          <span className="font-mono tabular-nums text-[11px] font-semibold text-[#64748B]">
            {progressPct}%
          </span>
        </div>
        <div className={`grid ${gridColsClass} gap-1`} aria-hidden="true">
          {steps.map((step, idx) => {
            const isPast = idx < currentIdx;
            const isCurrent = idx === currentIdx;
            return (
              <div
                key={step.status}
                className={`h-2 rounded-full transition-colors ${
                  isCurrent
                    ? 'bg-[#0F766E]'
                    : isPast
                      ? 'bg-[#0F766E]/45'
                      : 'bg-[#DCE4F0]'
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
        <div className={`grid ${gridColsClass} gap-1.5 flex-1 min-w-0`}>
          {steps.map((step, idx) => {
            const isPast = idx < currentIdx;
            const isCurrent = idx === currentIdx;
            return (
              <div key={step.status} className="flex flex-col gap-1 min-w-0">
                <div
                  className={`h-2 rounded-full transition-colors ${
                    isCurrent
                      ? 'bg-[#0F766E]'
                      : isPast
                        ? 'bg-[#0F766E]/45'
                        : 'bg-[#DCE4F0]'
                  }`}
                />
                <span
                  className={`text-[10px] sm:text-[11px] text-center truncate leading-none ${
                    isCurrent
                      ? 'font-extrabold text-[#0F766E]'
                      : isPast
                        ? 'font-medium text-[#475569]'
                        : 'text-[#64748B]'
                  }`}
                >
                  {step.shortLabel}
                </span>
              </div>
            );
          })}
        </div>
        <span className="font-mono tabular-nums text-xs font-bold text-[#64748B] shrink-0">
          {currentIdx + 1}/{steps.length}
        </span>
      </div>
    );
  }

  const isCompact = variant === 'compact';

  return (
    <div className="w-full" aria-label={`現在の進行状況: ${EVENT_STATUS_LABELS[status]}`}>
      {!isCompact && (
        <div className="flex items-center justify-between mb-2 text-xs">
          <span className="font-bold text-[#0F172A]">
            進行フェーズ：{EVENT_STATUS_LABELS[status]}
          </span>
          <span className="font-mono tabular-nums font-semibold text-[#64748B]">
            STEP {currentIdx + 1} / {steps.length}
          </span>
        </div>
      )}

      <div className={`grid ${gridColsClass} gap-1 sm:gap-1.5`}>
        {steps.map((step, idx) => {
          const isPast = idx < currentIdx;
          const isCurrent = idx === currentIdx;
          return (
            <div key={step.status} className="flex flex-col gap-1.5 min-w-0">
              <div
                className={`rounded-full transition-colors ${isCompact ? 'h-2' : 'h-2.5'} ${
                  isCurrent
                    ? 'bg-[#0F766E]'
                    : isPast
                      ? 'bg-[#0F766E]/45'
                      : 'bg-[#DCE4F0]'
                }`}
              />
              <div
                className={`flex items-center justify-center gap-0.5 truncate text-center ${
                  isCompact ? 'text-[10px]' : 'text-[10px] sm:text-xs'
                } ${
                  isCurrent
                    ? 'font-bold text-[#0F766E]'
                    : isPast
                      ? 'font-medium text-[#475569]'
                      : 'text-[#64748B]'
                }`}
              >
                {isPast && <Check className="w-3 h-3 shrink-0 hidden md:inline" />}
                <span className="truncate">{step.shortLabel}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
