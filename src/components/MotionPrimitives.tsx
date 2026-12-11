import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { playConfirmSound, playTapSound } from '../utils/sound';

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

/**
 * Blur-bridged state morph label (Emil Kowalski's blur(2px) crossfade pattern).
 * Masks the seam between two button states (e.g., Copy URL -> Copied, Sync -> Syncing)
 * so the eye perceives a single seamless transformation instead of overlapping swaps.
 */
export function MorphStateLabel({
  stateKey,
  children,
  className = '',
}: {
  stateKey: string;
  children: React.ReactNode;
  className?: string;
}) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <span className={`relative inline-flex items-center justify-center ${className}`}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={stateKey}
          initial={
            prefersReducedMotion
              ? { opacity: 0 }
              : { opacity: 0, filter: 'blur(2px)', transform: 'scale(0.96)' }
          }
          animate={
            prefersReducedMotion
              ? { opacity: 1 }
              : { opacity: 1, filter: 'blur(0px)', transform: 'scale(1)' }
          }
          exit={
            prefersReducedMotion
              ? { opacity: 0 }
              : { opacity: 0, filter: 'blur(2px)', transform: 'scale(0.96)' }
          }
          transition={{ duration: 0.16, ease: EASE_OUT }}
          className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export interface ClipTabItem<T extends string | number> {
  value: T;
  label: React.ReactNode;
  ariaLabel?: string;
}

/**
 * Seamless clip-path sliding tab bar (Emil Kowalski's duplicated active layer technique).
 * Clips an active-styled copy of the tab row to the active item's exact bounds and
 * animates `clip-path` with strong ease-in-out (220ms) so background and text colors
 * transition in perfect sync without JS layout thrashing.
 */
export function ClipSlideTabs<T extends string | number>({
  items,
  value,
  onChange,
  role = 'tablist',
  itemRole = 'tab',
  ariaLabel,
  containerClassName = 'bg-white border border-[#10243E]/[0.07] rounded-xl p-1',
  inactiveClassName = 'text-[#4A627A] hover:text-[#10243E]',
  activeOverlayClassName = 'bg-[#10243E] text-white',
  itemClassName = 'min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold',
  clipRadiusPx = 8,
  scrollable = false,
}: {
  items: ReadonlyArray<ClipTabItem<T>>;
  value: T;
  onChange: (next: T) => void;
  role?: 'tablist' | 'radiogroup';
  itemRole?: 'tab' | 'radio';
  ariaLabel: string;
  containerClassName?: string;
  inactiveClassName?: string;
  activeOverlayClassName?: string;
  itemClassName?: string;
  clipRadiusPx?: number;
  scrollable?: boolean;
}) {
  const prefersReducedMotion = useReducedMotion();
  const trackRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [clipInset, setClipInset] = useState<string>('inset(0 100% 0 0)');
  const [hasMeasured, setHasMeasured] = useState(false);

  const activeIndex = Math.max(
    0,
    items.findIndex((item) => item.value === value),
  );

  const measureActiveClip = useCallback(() => {
    const track = trackRef.current;
    const activeBtn = buttonRefs.current[activeIndex];
    if (!track || !activeBtn) return;

    const trackWidth = track.scrollWidth;
    const trackHeight = track.scrollHeight;
    if (trackWidth <= 0 || trackHeight <= 0) return;

    const leftPx = activeBtn.offsetLeft;
    const rightPx = Math.max(0, trackWidth - (activeBtn.offsetLeft + activeBtn.offsetWidth));
    const topPx = activeBtn.offsetTop;
    const bottomPx = Math.max(0, trackHeight - (activeBtn.offsetTop + activeBtn.offsetHeight));

    setClipInset(
      `inset(${topPx}px ${rightPx}px ${bottomPx}px ${leftPx}px round ${clipRadiusPx}px)`,
    );
    setHasMeasured(true);
  }, [activeIndex, clipRadiusPx]);

  useLayoutEffect(() => {
    measureActiveClip();
  }, [measureActiveClip, items.length]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => measureActiveClip());
    observer.observe(track);
    return () => observer.disconnect();
  }, [measureActiveClip]);

  const wrapperScrollClass = scrollable
    ? 'overflow-x-auto max-w-full'
    : 'inline-flex max-w-full';

  return (
    <div className={wrapperScrollClass}>
      <div
        ref={trackRef}
        role={role}
        aria-label={ariaLabel}
        className={`relative inline-flex items-center gap-1 select-none ${containerClassName}`}
      >
        {/* Base interactive layer */}
        {items.map((item, idx) => {
          const isSelected = item.value === value;
          return (
            <button
              key={String(item.value)}
              ref={(el) => {
                buttonRefs.current[idx] = el;
              }}
              type="button"
              role={itemRole}
              aria-selected={itemRole === 'tab' ? isSelected : undefined}
              aria-checked={itemRole === 'radio' ? isSelected : undefined}
              aria-label={item.ariaLabel}
              onClick={() => {
                if (item.value === value) return;
                playTapSound();
                onChange(item.value);
              }}
              className={`pressable relative z-10 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${itemClassName} ${
                isSelected && !hasMeasured
                  ? activeOverlayClassName
                  : inactiveClassName
              }`}
            >
              {item.label}
            </button>
          );
        })}

        {/* Clipped active-styled overlay (pure GPU clip-path transition, pointer-events-none) */}
        {hasMeasured && (
          <div
            aria-hidden="true"
            style={{
              clipPath: clipInset,
              transition: prefersReducedMotion
                ? 'none'
                : 'clip-path 220ms var(--ease-in-out)',
            }}
            className={`pointer-events-none absolute inset-0 z-20 flex items-center gap-1 ${containerClassName
              .split(' ')
              .filter((c) => c.startsWith('p-') || c.startsWith('px-') || c.startsWith('py-'))
              .join(' ')} ${activeOverlayClassName}`}
          >
            {items.map((item) => (
              <div
                key={`clip-${String(item.value)}`}
                className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${itemClassName}`}
              >
                {item.label}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Hold-to-confirm safety button (Emil Kowalski's asymmetric clip-path pattern).
 * Press & hold: linear 1.2s clip-path gauge reveals left-to-right.
 * Early release: snappy 200ms ease-out snap-back.
 * Supports pointer capture, multi-touch guard, and Space/Enter keyboard hold.
 */
export function HoldConfirmButton({
  label,
  holdingLabel = 'そのまま長押し…',
  busyLabel = '処理中...',
  holdDurationMs = 1200,
  disabled = false,
  busy = false,
  onConfirm,
  className = '',
  testId,
}: {
  label: string;
  holdingLabel?: string;
  busyLabel?: string;
  holdDurationMs?: number;
  disabled?: boolean;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  className?: string;
  testId?: string;
}) {
  const prefersReducedMotion = useReducedMotion();
  const [holding, setHolding] = useState(false);
  const timerRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const triggeredRef = useRef(false);

  const effectiveDuration = prefersReducedMotion ? 550 : holdDurationMs;

  const cancelHold = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    activePointerIdRef.current = null;
    setHolding(false);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const startHold = useCallback(() => {
    if (disabled || busy || holding) return;
    triggeredRef.current = false;
    setHolding(true);
    playTapSound();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      triggeredRef.current = true;
      activePointerIdRef.current = null;
      setHolding(false);
      playConfirmSound();
      void onConfirm();
    }, effectiveDuration);
  }, [busy, disabled, effectiveDuration, holding, onConfirm]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled || busy) return;
    if (activePointerIdRef.current !== null) return; // Multi-touch guard
    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without pointer capture
    }
    startHold();
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    if (!triggeredRef.current) {
      cancelHold();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.repeat) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      startHold();
    }
  };

  const handleKeyUp = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (!triggeredRef.current) {
        cancelHold();
      }
    }
  };

  return (
    <button
      type="button"
      data-testid={testId}
      disabled={disabled || busy}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      onBlur={cancelHold}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      aria-label={`${label}（約1秒長押しで実行）`}
      className={`relative overflow-hidden select-none touch-manipulation min-h-[44px] px-5 rounded-xl bg-[#FFE0E9] text-[#A6143C] text-sm font-bold disabled:opacity-50 transition-transform duration-150 ${
        holding ? 'scale-[0.97]' : ''
      } ${className}`}
    >
      {/* Base resting label */}
      <span className="relative z-10 inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
        {busy ? busyLabel : label}
      </span>

      {/* Clip-path progress overlay: slow deliberate linear fill, snappy 200ms ease-out snap-back */}
      <span
        aria-hidden="true"
        style={{
          clipPath: holding ? 'inset(0 0% 0 0)' : 'inset(0 100% 0 0)',
          transition: holding
            ? `clip-path ${effectiveDuration}ms linear`
            : 'clip-path 200ms var(--ease-out)',
        }}
        className="pointer-events-none absolute inset-0 z-20 bg-[#D1204E] text-white flex items-center justify-center gap-1.5 whitespace-nowrap font-bold"
      >
        {holding ? holdingLabel : label}
      </span>
    </button>
  );
}
