import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Trophy } from 'lucide-react';
import {
  playCloseLossSound,
  playDrumrollRevealSound,
  playFanfareSound,
} from '../../utils/sound';
import { GodRecordBadge } from '../../utils/battleReveal';

const REVEAL_DURATION_MS = 1450;

export function useBattleRevealDrama(completedKey: string | null, isWinner: boolean) {
  const prefersReducedMotion = useReducedMotion();
  const initialCompletedRef = useRef<string | null>(completedKey);
  const lastRevealedKeyRef = useRef<string | null>(completedKey);
  const [isRevealing, setIsRevealing] = useState(false);

  useEffect(() => {
    if (!completedKey) return;
    if (completedKey === initialCompletedRef.current && lastRevealedKeyRef.current === completedKey) {
      return;
    }
    if (lastRevealedKeyRef.current === completedKey) return;
    lastRevealedKeyRef.current = completedKey;

    if (prefersReducedMotion) {
      if (isWinner) playFanfareSound();
      else playCloseLossSound();
      return;
    }

    setIsRevealing(true);
    playDrumrollRevealSound();

    const timer = window.setTimeout(() => {
      setIsRevealing(false);
      if (isWinner) playFanfareSound();
      else playCloseLossSound();
    }, REVEAL_DURATION_MS);

    return () => window.clearTimeout(timer);
  }, [completedKey, isWinner, prefersReducedMotion]);

  const skipReveal = () => {
    if (!isRevealing) return;
    setIsRevealing(false);
    if (isWinner) playFanfareSound();
    else playCloseLossSound();
  };

  return { isRevealing, skipReveal };
}

export function BattleRevealCurtain({
  seatLabel,
  subtitle = '全員の記録が出そろいました',
  onSkip,
}: {
  seatLabel: string;
  subtitle?: string;
  onSkip?: () => void;
}) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      role="status"
      aria-live="polite"
      initial={
        prefersReducedMotion
          ? { opacity: 0 }
          : { opacity: 0, transform: 'scale(0.96) translateY(4px)' }
      }
      animate={{ opacity: 1, transform: 'scale(1) translateY(0px)' }}
      transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
      onPointerDown={onSkip}
      className="rounded-3xl bg-[#10243E] text-white p-6 sm:p-8 text-left space-y-5 cursor-pointer select-none overflow-hidden shadow-[0_14px_34px_rgba(16,36,62,0.22)]"
    >
      <div className="flex items-center justify-between gap-2 text-xs font-bold text-white/75">
        <span>座席 {seatLabel} 争奪戦</span>
        <motion.span
          initial={prefersReducedMotion ? false : { transform: 'scale(0.82) rotate(-8deg)' }}
          animate={{ transform: 'scale(1) rotate(0deg)' }}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : { type: 'spring', duration: 0.5, bounce: 0.28 }
          }
          className="inline-flex items-center justify-center w-7 h-7 rounded-xl bg-[#FFD000] text-[#10243E] shrink-0"
          aria-hidden="true"
        >
          <Trophy className="w-4 h-4" />
        </motion.span>
      </div>

      <div className="space-y-1.5">
        <div className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
          結果発表
        </div>
        <div className="text-xs sm:text-sm text-white/80">{subtitle}</div>
      </div>

      <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
        <motion.div
          initial={prefersReducedMotion ? false : { transform: 'scaleX(0)' }}
          animate={{ transform: 'scaleX(1)' }}
          transition={{ duration: 1.35, ease: [0.77, 0, 0.175, 1] }}
          style={{ transformOrigin: '0% 50%' }}
          className="h-full w-full rounded-full bg-[#FFD000]"
        />
      </div>
    </motion.div>
  );
}

export function GodRecordBadgeChip({ badge }: { badge: GodRecordBadge }) {
  const toneClass =
    badge.tone === 'gold'
      ? 'bg-[#10243E] text-[#FFD000]'
      : 'bg-[#10243E]/[0.08] text-[#10243E]';

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold leading-tight tracking-tight shrink-0 whitespace-nowrap ${toneClass}`}
    >
      {badge.label}
    </span>
  );
}

export function BattleRivalStrip({
  participantIds,
  myStudentId,
  participantNames,
  suffix = '',
}: {
  participantIds: string[];
  myStudentId: string;
  participantNames?: Record<string, string>;
  suffix?: string;
}) {
  const rivals = participantIds
    .filter((id) => id !== myStudentId)
    .map((id) => participantNames?.[id] ?? id);

  if (rivals.length === 0) return null;

  const shown = rivals.slice(0, 4);
  const rest = rivals.length - shown.length;

  return (
    <div className="flex items-baseline gap-1.5 text-xs text-[#4A627A] min-w-0 text-left">
      <span className="font-bold text-[#576E85] shrink-0">対戦：</span>
      <span className="font-bold text-[#10243E] min-w-0 break-words">
        {shown.join('・')}
        {rest > 0 ? ` ほか${rest}名` : ''}
        {suffix ? <span className="text-[#576E85] font-normal ml-1">{suffix}</span> : null}
      </span>
    </div>
  );
}
