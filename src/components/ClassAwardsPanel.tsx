import { motion, useReducedMotion } from 'motion/react';
import { Clock, Crown, Eye, Flame, Sparkles, Trophy, Zap } from 'lucide-react';
import { ClassAward } from '../utils/battleReveal';

interface Props {
  awards: ClassAward[];
  highlightStudentId?: string;
  variant?: 'student' | 'projector';
}

function AwardIcon({ icon, className = 'w-5 h-5' }: { icon: ClassAward['icon']; className?: string }) {
  switch (icon) {
    case 'flame':
      return <Flame className={className} />;
    case 'clock':
      return <Clock className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'eye':
      return <Eye className={className} />;
    case 'crown':
      return <Crown className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    default:
      return <Trophy className={className} />;
  }
}

export function ClassAwardsPanel({ awards, highlightStudentId, variant = 'student' }: Props) {
  const prefersReducedMotion = useReducedMotion();
  if (awards.length === 0) return null;

  const isProjector = variant === 'projector';

  return (
    <div
      className={`rounded-3xl ${
        isProjector
          ? 'surface-elevated p-6 space-y-5'
          : 'surface-card p-4 sm:p-5 space-y-3.5'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`${
              isProjector ? 'w-11 h-11' : 'w-9 h-9'
            } rounded-2xl bg-[#FFD000] text-[#10243E] flex items-center justify-center shrink-0`}
          >
            <Trophy className={isProjector ? 'w-6 h-6' : 'w-5 h-5'} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-[#007D63]">
              今日のハイライト
            </div>
            <h2
              className={`font-display font-bold text-[#10243E] leading-tight ${
                isProjector ? 'text-2xl' : 'text-base sm:text-lg'
              }`}
            >
              クラス表彰式・名場面アワード
            </h2>
          </div>
        </div>
        <span className="font-mono text-xs font-bold text-[#576E85] tabular-nums whitespace-nowrap shrink-0">
          {awards.length}部門
        </span>
      </div>

      <div
        className={`grid gap-3 ${
          isProjector ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'
        }`}
      >
        {awards.map((award, idx) => {
          const isMe = highlightStudentId && award.winnerStudentId === highlightStudentId;

          return (
            <motion.div
              key={award.id}
              initial={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, transform: 'scale(0.96) translateY(6px)' }
              }
              animate={{ opacity: 1, transform: 'scale(1) translateY(0px)' }}
              transition={
                prefersReducedMotion
                  ? { duration: 0.16 }
                  : {
                      type: 'spring',
                      duration: 0.42,
                      bounce: 0.18,
                      delay: Math.min(0.32, idx * 0.05),
                    }
              }
              className={`rounded-2xl p-4 border transition-colors ${
                isMe
                  ? 'bg-[#DFF8F0] border-[#007D63]/25 shadow-[0_6px_16px_rgba(0,125,99,0.12)]'
                  : 'bg-[#F3F8FC] border-[#10243E]/[0.06]'
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`${
                    isProjector ? 'w-11 h-11' : 'w-9 h-9'
                  } rounded-xl flex items-center justify-center shrink-0 ${
                    isMe
                      ? 'bg-[#007D63] text-white'
                      : 'bg-white text-[#10243E] border border-[#10243E]/[0.07]'
                  }`}
                >
                  <AwardIcon icon={award.icon} className={isProjector ? 'w-5 h-5' : 'w-4 h-4'} />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-xs font-bold text-[#4A627A]">{award.title}</div>
                  <div
                    className={`font-display font-bold text-[#10243E] truncate ${
                      isProjector ? 'text-xl' : 'text-base'
                    }`}
                  >
                    {award.winnerName}
                    {isMe && (
                      <span className="ml-1.5 text-xs font-bold text-[#007D63]">（あなた！）</span>
                    )}
                  </div>
                  <div
                    className={`font-mono font-bold tabular-nums ${
                      isProjector ? 'text-sm' : 'text-xs'
                    } ${isMe ? 'text-[#006B56]' : 'text-[#0070C9]'}`}
                  >
                    {award.metricLabel}
                  </div>
                  <p className="text-[11px] font-medium text-[#4A627A] leading-relaxed">
                    {award.detail}
                  </p>
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
