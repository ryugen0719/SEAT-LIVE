import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, MapPin, Shuffle, Sparkles, X } from 'lucide-react';
import { playFanfareSound, playRouletteTickSound, playTapSound } from '../../utils/sound';
import { useModalDialog } from '../../hooks/useModalDialog';

export interface RandomRevealItem {
  studentId: string;
  displayName: string;
  seatLabel: string;
}

interface Props {
  items: RandomRevealItem[];
  onClose: () => void;
}

export function FinalRandomRouletteModal({ items, onClose }: Props) {
  const prefersReducedMotion = useReducedMotion();
  const [revealed, setRevealed] = useState(Boolean(prefersReducedMotion) || items.length === 0);
  const [spinStep, setSpinStep] = useState(0);

  useEffect(() => {
    if (revealed || items.length === 0) return;

    const totalTicks = 24;
    let tick = 0;
    let timerId: number | null = null;
    let cancelled = false;

    const scheduleNext = () => {
      if (cancelled) return;
      tick += 1;
      setSpinStep(tick);
      playRouletteTickSound(tick);

      if (tick >= totalTicks) {
        timerId = window.setTimeout(() => {
          if (cancelled) return;
          setRevealed(true);
          playFanfareSound();
        }, 320);
        return;
      }

      // Smooth slot-machine deceleration (~3.6s total)
      const delay = tick < 10 ? 75 : tick < 16 ? 115 : tick < 20 ? 175 : 245;
      timerId = window.setTimeout(scheduleNext, delay);
    };

    timerId = window.setTimeout(scheduleNext, 90);
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [revealed, items.length]);

  const dialogRef = useRef<HTMLDivElement>(null);

  useModalDialog({
    open: items.length > 0,
    onClose,
    containerRef: dialogRef,
  });

  if (items.length === 0) return null;

  const spotlightIndex = spinStep % items.length;
  const seatSpinIndex = (spinStep * 3 + 1) % items.length;
  const spotlightItem = items[spotlightIndex];
  const spinningSeat = items[seatSpinIndex];

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="fixed inset-0 z-[70] bg-[#10243E]/70 backdrop-blur-sm flex items-center justify-center pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] px-[max(1rem,env(safe-area-inset-left))] sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="final-roulette-title"
    >
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-3xl bg-[#F3F8FC] shadow-[0_24px_64px_rgba(16,36,62,0.32)] overflow-hidden"
      >
        {/* Top Banner */}
        <div
          className={`px-5 sm:px-6 py-4 flex items-center justify-between gap-3 ${
            revealed ? 'bg-[#007D63] text-white' : 'bg-[#0070C9] text-white'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
              {revealed ? (
                <Sparkles className="w-5 h-5 text-[#FFD000]" />
              ) : (
                <Shuffle className="w-5 h-5 animate-spin" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold tracking-wide text-white/85">
                ランダム座席抽選
              </div>
              <h2 id="final-roulette-title" className="font-display text-lg sm:text-2xl font-bold truncate">
                {revealed
                  ? `運命のランダム座席 確定！（${items.length}名）`
                  : `運命のルーレット抽選中…（残り ${items.length}名）`}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {!revealed ? (
            <div className="py-6 sm:py-10 flex flex-col items-center justify-center gap-6 text-center">
              <div className="text-xs sm:text-sm font-extrabold text-[#4A627A]">
                残りの空席へ一気にシャッフル中！どこになるかな？
              </div>

              {/* Slot Machine Window */}
              <div className="w-full max-w-xl rounded-3xl bg-white p-6 sm:p-8 shadow-[0_12px_32px_rgba(0,149,255,0.14)] grid grid-cols-1 sm:grid-cols-11 items-center gap-4">
                <div className="sm:col-span-6 rounded-2xl bg-[#EAF7FF] px-4 py-5">
                  <div className="text-[11px] font-extrabold text-[#005EA8] mb-1">生徒</div>
                  <div className="font-display text-2xl sm:text-3xl font-extrabold text-[#10243E] truncate">
                    {spotlightItem.displayName}
                  </div>
                </div>
                <div className="sm:col-span-1 font-display text-xl font-black text-[#C94A00]">→</div>
                <div className="sm:col-span-4 rounded-2xl bg-[#FFF4BF] px-4 py-5">
                  <div className="text-[11px] font-extrabold text-[#9A3D00] mb-1">座席</div>
                  <div className="font-mono text-3xl sm:text-4xl font-extrabold text-[#10243E] tabular-nums">
                    {spinningSeat.seatLabel}
                  </div>
                </div>
              </div>

              <div className="w-full max-w-md space-y-2">
                <div className="h-2.5 w-full rounded-full bg-[#DCEEFF] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#0070C9] transition-all duration-150"
                    style={{ width: `${Math.min(100, Math.round((spinStep / 24) * 100))}%` }}
                  />
                </div>
                <div className="text-xs font-bold text-[#576E85] tabular-nums">
                  まもなく全員の結果を発表します…
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-2xl bg-[#D2FAEE] px-4 py-3 flex items-center gap-2.5 text-[#006B56]">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span className="text-xs sm:text-sm font-extrabold">
                  未割り当てだった {items.length} 名の座席がランダムで決まりました！
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                {items.map((item, idx) => (
                  <motion.div
                    key={item.studentId}
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 10, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.22, delay: Math.min(idx * 0.04, 0.5) }}
                    className="rounded-2xl bg-white px-4 py-3 flex items-center justify-between gap-2 shadow-[0_3px_12px_rgba(16,36,62,0.05)]"
                  >
                    <span className="font-display text-base font-extrabold text-[#10243E] truncate">
                      {item.displayName}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#007D63] text-white font-mono text-sm font-extrabold tabular-nums shrink-0">
                      <MapPin className="w-3.5 h-3.5" />
                      {item.seatLabel}
                    </span>
                  </motion.div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 sm:px-6 py-4 bg-white shadow-[0_-4px_16px_rgba(16,36,62,0.04)] flex items-center justify-end gap-3">
          {!revealed ? (
            <button
              type="button"
              onClick={() => {
                playTapSound();
                setRevealed(true);
                playFanfareSound();
              }}
              className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-[#E9F3FA] text-[#005EA8] text-sm font-extrabold hover:bg-[#D6F0FF] transition-colors"
            >
              スキップして一覧を見る
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                playTapSound();
                onClose();
              }}
              className="min-h-[44px] px-6 py-2.5 rounded-2xl bg-[#007D63] text-white text-sm font-extrabold hover:bg-[#006852] transition-colors shadow-[0_4px_14px_rgba(0,184,148,0.22)]"
            >
              座席表を確認する
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
