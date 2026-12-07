import { EVENT_STATUS_LABELS, EventStatus } from '../engine/types';

const STEPS: { status: EventStatus; shortLabel: string }[] = [
  { status: EventStatus.SETUP, shortLabel: '設定' },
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
}

export function PhaseProgressBar({ status }: Props) {
  if (status === EventStatus.CANCELLED) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm font-medium text-red-800">
        現在の状態: {EVENT_STATUS_LABELS[status]}（このイベントは中止されました）
      </div>
    );
  }

  const currentIdx = STEPS.findIndex((s) => s.status === status);

  return (
    <div className="w-full" aria-label={`現在の進行状況: ${EVENT_STATUS_LABELS[status]}`}>
      <div className="flex items-center justify-between text-xs text-slate-600 mb-2">
        <span className="font-semibold text-slate-900">
          進行状況：{EVENT_STATUS_LABELS[status]}
        </span>
        <span className="font-mono tabular-nums text-slate-500">
          {Math.max(1, currentIdx + 1)} / {STEPS.length}
        </span>
      </div>
      <div className="grid grid-cols-8 gap-1">
        {STEPS.map((step, idx) => {
          const isPast = idx < currentIdx;
          const isCurrent = idx === currentIdx;
          return (
            <div key={step.status} className="flex flex-col gap-1">
              <div
                className={`h-1.5 rounded-full transition-colors ${
                  isCurrent
                    ? 'bg-[#143B2E]'
                    : isPast
                      ? 'bg-[#143B2E]/45'
                      : 'bg-slate-200'
                }`}
              />
              <span
                className={`text-[10px] sm:text-xs truncate text-center ${
                  isCurrent
                    ? 'font-bold text-[#143B2E]'
                    : isPast
                      ? 'text-slate-600'
                      : 'text-slate-400'
                }`}
              >
                {step.shortLabel}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
