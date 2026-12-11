import { Check } from 'lucide-react';
import {
  EVENT_STATUS_LABELS,
  EventStatus,
  getCurrentRoundNumber,
  isBattleStatus,
  isPreferenceStatus,
  RoundNumber,
} from '../engine/types';

export interface PhaseStepDef {
  status: EventStatus;
  shortLabel: string;
}

export function getPhaseSteps(
  maxRounds: RoundNumber = 3,
  currentStatus?: EventStatus,
): PhaseStepDef[] {
  const activeRound: RoundNumber =
    currentStatus && (isPreferenceStatus(currentStatus) || isBattleStatus(currentStatus))
      ? getCurrentRoundNumber(currentStatus)
      : 1;
  const effectiveRounds = Math.max(maxRounds, activeRound) as RoundNumber;

  const steps: PhaseStepDef[] = [
    { status: EventStatus.SETUP, shortLabel: '準備' },
    { status: EventStatus.CHECK_IN, shortLabel: '受付' },
    { status: EventStatus.PREFERENCE_1, shortLabel: '第1希望' },
    { status: EventStatus.BATTLE_1, shortLabel: '争奪1' },
  ];
  if (effectiveRounds >= 2) {
    steps.push(
      { status: EventStatus.PREFERENCE_2, shortLabel: '第2希望' },
      { status: EventStatus.BATTLE_2, shortLabel: '争奪2' },
    );
  }
  if (effectiveRounds >= 3) {
    steps.push(
      { status: EventStatus.PREFERENCE_3, shortLabel: '第3希望' },
      { status: EventStatus.BATTLE_3, shortLabel: '争奪3' },
    );
  }
  if (effectiveRounds >= 4) {
    steps.push(
      { status: EventStatus.PREFERENCE_4, shortLabel: '第4希望' },
      { status: EventStatus.BATTLE_4, shortLabel: '争奪4' },
    );
  }
  if (effectiveRounds >= 5) {
    steps.push(
      { status: EventStatus.PREFERENCE_5, shortLabel: '第5希望' },
      { status: EventStatus.BATTLE_5, shortLabel: '争奪5' },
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
  const gridStyle = { gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` };

  if (variant === 'mobile') {
    return (
      <div
        className="w-full space-y-1.5"
        aria-label={`現在の進行状況: ${EVENT_STATUS_LABELS[status]}`}
      >
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-[#007D63]">
            ステップ {currentIdx + 1}/{steps.length}：{EVENT_STATUS_LABELS[status]}
          </span>
          <span className="font-mono tabular-nums text-[11px] font-semibold text-[#576E85]">
            {progressPct}%
          </span>
        </div>
        <div className="grid gap-1" style={gridStyle} aria-hidden="true">
          {steps.map((step, idx) => {
            const isPast = idx < currentIdx;
            const isCurrent = idx === currentIdx;
            return (
              <div
                key={step.status}
                className={`h-2 rounded-full transition-colors ${
                  isCurrent
                    ? 'bg-[#007D63]'
                    : isPast
                      ? 'bg-[#007D63]/45'
                      : 'bg-[#D6F0FF]'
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
        <div className="grid gap-1.5 flex-1 min-w-0" style={gridStyle}>
          {steps.map((step, idx) => {
            const isPast = idx < currentIdx;
            const isCurrent = idx === currentIdx;
            return (
              <div key={step.status} className="flex flex-col gap-1 min-w-0">
                <div
                  className={`h-2 rounded-full transition-colors ${
                    isCurrent
                      ? 'bg-[#007D63]'
                      : isPast
                        ? 'bg-[#007D63]/45'
                        : 'bg-[#D6F0FF]'
                  }`}
                />
                <span
                  className={`text-[11px] text-center truncate leading-none ${
                    isCurrent
                      ? 'font-extrabold text-[#007D63]'
                      : isPast
                        ? 'font-medium text-[#4A627A]'
                        : 'text-[#576E85]'
                  }`}
                >
                  {step.shortLabel}
                </span>
              </div>
            );
          })}
        </div>
        <span className="font-mono tabular-nums text-xs font-bold text-[#576E85] shrink-0">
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
          <span className="font-bold text-[#10243E]">
            進行フェーズ：{EVENT_STATUS_LABELS[status]}
          </span>
          <span className="font-mono tabular-nums font-semibold text-[#576E85] whitespace-nowrap">
            ステップ {currentIdx + 1} / {steps.length}
          </span>
        </div>
      )}

      <div className="grid gap-1 sm:gap-1.5" style={gridStyle}>
        {steps.map((step, idx) => {
          const isPast = idx < currentIdx;
          const isCurrent = idx === currentIdx;
          return (
            <div key={step.status} className="flex flex-col gap-1.5 min-w-0">
              <div
                className={`rounded-full transition-colors ${isCompact ? 'h-2' : 'h-2.5'} ${
                  isCurrent
                    ? 'bg-[#007D63]'
                    : isPast
                      ? 'bg-[#007D63]/45'
                      : 'bg-[#D6F0FF]'
                }`}
              />
              <div
                className={`flex items-center justify-center gap-0.5 truncate text-center ${
                  isCompact ? 'text-[11px]' : 'text-[11px] sm:text-xs'
                } ${
                  isCurrent
                    ? 'font-bold text-[#007D63]'
                    : isPast
                      ? 'font-medium text-[#4A627A]'
                      : 'text-[#576E85]'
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
