import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Sparkles, Trophy } from 'lucide-react';
import {
  playCloseLossSound,
  playDrumrollRevealSound,
  playFanfareSound,
} from '../../utils/sound';
import { GodRecordBadge } from '../../utils/battleReveal';

const REVEAL_DURATION_MS = 1450;

/**
 * Manages the 1.5-second dramatic result reveal beat ("結果発表…！") whenever a live battle
 * finishes, then fires victory fanfare or close-loss chime.
 * Automatically skips animation when prefers-reduced-motion is enabled or if the battle
 * was already completed on initial mount.
 */
export function useBattleRevealDrama(completedKey: string | null, isWinner: boolean) {
  const prefersReducedMotion = useReducedMotion();
  const initialCompletedRef = useRef<string | null>(completedKey);
  const lastRevealedKeyRef = useRef<string | null>(completedKey);
  const [isRevealing, setIsRevealing] = useState(false);

  useEffect(() => {
    if (!completedKey) return;
    // Skip drama if already completed when component first mounted (e.g. page reload/history)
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

/**
 * Full-card 1.5s suspense reveal curtain shown right before the winner & podium appear.
 */
export function BattleRevealCurtain({
  seatLabel,
  subtitle = '全員の記録が出そろった！',
  onSkip,
}: {
  seatLabel: string;
  subtitle?: string;
  onSkip?: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.2 }}
      onPointerDown={onSkip}
      className="rounded-3xl bg-gradient-to-br from-[#10243E] via-[#1B3A63] to-[#005EA8] text-white p-8 text-center space-y-5 shadow-[0_12px_30px_rgba(16,36,62,0.28)] cursor-pointer select-none"
    >
      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-[#FFD000] text-xs font-extrabold">
        <Sparkles className="w-3.5 h-3.5" />
        座席 {seatLabel} 争奪戦
      </div>

      <motion.div
        animate={{ scale: [1, 1.12, 1], rotate: [-4, 4, -4] }}
        transition={{ duration: 0.45, repeat: Infinity }}
        className="w-16 h-16 mx-auto rounded-2xl bg-[#FFD000] text-[#10243E] flex items-center justify-center shadow-[0_6px_0_#D99B00]"
      >
        <Trophy className="w-9 h-9" />
      </motion.div>

      <div className="space-y-1.5">
        <div className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
          勝者はだれだ…！？
        </div>
        <div className="text-xs sm:text-sm font-bold text-[#B8DDFB]">{subtitle}</div>
      </div>

      {/* Snappy 1.4s progress bar */}
      <div className="w-full max-w-xs mx-auto h-3 rounded-full bg-white/15 overflow-hidden">
        <motion.div
          initial={{ width: '0%' }}
          animate={{ width: '100%' }}
          transition={{ duration: 1.35, ease: 'easeInOut' }}
          className="h-full rounded-full bg-gradient-to-r from-[#FFD000] via-[#FF6B00] to-[#00D6A3]"
        />
      </div>
    </motion.div>
  );
}

/**
 * Compact celebratory badge for God Records (神ストップ！ / 神精度！ / 神速！ / 下剋上！ / ミスなし！).
 */
export function GodRecordBadgeChip({ badge }: { badge: GodRecordBadge }) {
  const toneClass =
    badge.tone === 'gold'
      ? 'bg-[#FFD000] text-[#10243E] shadow-[0_2px_0_#D99B00]'
      : badge.tone === 'mint'
        ? 'bg-[#00B894] text-white shadow-[0_2px_0_#00896E]'
        : badge.tone === 'berry'
          ? 'bg-[#FF3B6B] text-white shadow-[0_2px_0_#C81D4E]'
          : 'bg-[#0095FF] text-white shadow-[0_2px_0_#006EC2]';

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-extrabold tracking-tight shrink-0 ${toneClass}`}
    >
      <Sparkles className="w-2.5 h-2.5" />
      {badge.label}
    </span>
  );
}
