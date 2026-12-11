import { useEffect, useRef, useState } from 'react';
import { SCHEMA_LIMITS } from '../engine/types';
import { playCountdownBeep } from '../utils/sound';

interface UseReadyAutoStartParams {
  /** True only while waiting on the READY screen before the player taps Start */
  active: boolean;
  /** Unique key per match/sub-round/attempt so countdown resets cleanly */
  resetKey: string;
  /** Seconds before auto-starting (defaults to SCHEMA_LIMITS.READY_AUTO_START_SEC = 10) */
  seconds?: number;
  /** Callback invoked once when countdown reaches 0 */
  onAutoStart: () => void;
  /** Play subtle countdown beep at 3, 2, 1 seconds remaining */
  enableBeep?: boolean;
}

/**
 * Shared 10-second ready-screen auto-start countdown for simultaneous mini-games.
 * Keeps gameplay moving even if a student forgets to tap Start, with zero extra DB writes.
 */
export function useReadyAutoStart({
  active,
  resetKey,
  seconds = SCHEMA_LIMITS.READY_AUTO_START_SEC,
  onAutoStart,
  enableBeep = true,
}: UseReadyAutoStartParams): number {
  const [remainingSec, setRemainingSec] = useState<number>(seconds);
  const callbackRef = useRef(onAutoStart);
  const firedRef = useRef(false);
  const lastBeepSecRef = useRef<number | null>(null);

  useEffect(() => {
    callbackRef.current = onAutoStart;
  }, [onAutoStart]);

  useEffect(() => {
    setRemainingSec(seconds);
    firedRef.current = false;
    lastBeepSecRef.current = null;

    if (!active) return;

    const deadlineMs = Date.now() + seconds * 1000;

    const tick = () => {
      const remMs = deadlineMs - Date.now();
      const remSec = Math.max(0, Math.ceil(remMs / 1000));
      setRemainingSec(remSec);

      if (enableBeep && remSec >= 1 && remSec <= 3 && lastBeepSecRef.current !== remSec) {
        lastBeepSecRef.current = remSec;
        playCountdownBeep(false);
      }

      if (remMs <= 0 && !firedRef.current) {
        firedRef.current = true;
        callbackRef.current();
      }
    };

    const intervalId = window.setInterval(tick, 200);
    return () => window.clearInterval(intervalId);
  }, [active, resetKey, seconds, enableBeep]);

  return remainingSec;
}
