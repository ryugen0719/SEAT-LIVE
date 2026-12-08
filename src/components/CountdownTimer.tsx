import { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';

interface Props {
  deadlineMs: number | null;
  label?: string;
  onExpire?: () => void;
  compact?: boolean;
}

export function CountdownTimer({ deadlineMs, label = '残り時間', onExpire, compact = false }: Props) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const firedRef = useRef<number | null>(null);

  useEffect(() => {
    if (!deadlineMs) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(id);
  }, [deadlineMs]);

  const remainingSec = deadlineMs ? Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000)) : 0;

  useEffect(() => {
    if (!deadlineMs || !onExpire) return;
    if (remainingSec === 0 && firedRef.current !== deadlineMs) {
      firedRef.current = deadlineMs;
      onExpire();
    }
  }, [deadlineMs, remainingSec, onExpire]);

  if (!deadlineMs) return null;

  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const formatted =
    mins > 0 ? `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}` : `${secs}秒`;
  const urgent = remainingSec <= 5;

  return (
    <div
      className={`inline-flex items-center gap-1.5 font-mono tabular-nums whitespace-nowrap shrink-0 ${
        compact ? 'text-sm' : 'text-base'
      } ${urgent ? 'text-[#FF6B00] font-bold' : 'text-[#10243E] font-semibold'}`}
      aria-live="polite"
    >
      <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span className="text-xs font-sans font-medium text-[#7A90A6] whitespace-nowrap">{label}</span>
      <span className="whitespace-nowrap">{remainingSec === 0 ? '時間終了' : formatted}</span>
    </div>
  );
}
