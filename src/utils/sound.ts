/**
 * Web Audio Toy-Party sound feedback engine.
 * Completely optional and fail-safe — never blocks game logic or throws if audio is muted/blocked.
 */

let audioCtx: AudioContext | null = null;
let soundEnabled = true;

export function isSoundEnabled(): boolean {
  return soundEnabled;
}

export function setSoundEnabled(enabled: boolean): void {
  soundEnabled = enabled;
}

function getAudioContext(): AudioContext | null {
  if (!soundEnabled || typeof window === 'undefined') return null;
  try {
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return null;
    if (!audioCtx) {
      audioCtx = new AudioContextCtor();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  gainVal = 0.08,
  delaySec = 0,
  endFreq?: number,
) {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const startAt = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startAt);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), startAt + durationSec);
    }
    gain.gain.setValueAtTime(gainVal, startAt);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startAt);
    osc.stop(startAt + durationSec);
  } catch {
    // Ignore audio errors cleanly
  }
}

export function playTapSound() {
  playTone(580, 0.06, 'triangle', 0.065, 0, 720);
}

export function playConfirmSound() {
  playTone(523.25, 0.085, 'sine', 0.075, 0);
  playTone(659.25, 0.14, 'sine', 0.08, 0.075);
}

export function playWinSound() {
  playTone(523.25, 0.1, 'triangle', 0.085, 0);
  playTone(659.25, 0.1, 'triangle', 0.085, 0.085);
  playTone(783.99, 0.2, 'triangle', 0.095, 0.17);
}

export function playFanfareSound() {
  playTone(523.25, 0.11, 'triangle', 0.085, 0);
  playTone(659.25, 0.11, 'triangle', 0.085, 0.08);
  playTone(783.99, 0.12, 'triangle', 0.09, 0.16);
  playTone(1046.5, 0.34, 'triangle', 0.1, 0.24);
  playTone(523.25, 0.32, 'sine', 0.05, 0.24);
}

export function playCloseLossSound() {
  playTone(440, 0.14, 'sine', 0.065, 0, 392);
  playTone(349.23, 0.22, 'sine', 0.06, 0.14, 311.13);
}

export function playRevealSound() {
  playTone(460, 0.1, 'sine', 0.07, 0, 620);
}

/** Rising suspense tick for Chicken Stop danger zone (intensity 0..1) */
export function playHeartbeatTick(intensity = 0.5) {
  const clamped = Math.max(0, Math.min(1, intensity));
  const freq = 340 + clamped * 460;
  playTone(freq, 0.055, 'triangle', 0.055 + clamped * 0.04, 0, freq * 1.15);
}

/** Dramatic buzzer for Chicken Stop burst & Quick Draw false start */
export function playBurstSound() {
  playTone(230, 0.18, 'sawtooth', 0.09, 0, 95);
  playTone(165, 0.28, 'square', 0.06, 0.08, 72);
}

/** Crisp bright GO signal chime for Quick Draw */
export function playGoSignalSound() {
  playTone(880, 0.09, 'triangle', 0.1, 0);
  playTone(1318.5, 0.18, 'sine', 0.09, 0.045);
}

/** Snappy card flip sound for Unique Card reveal */
export function playCardFlipSound(delaySec = 0) {
  playTone(420, 0.055, 'triangle', 0.06, delaySec, 840);
}

/** Comical thud for Unique Card collision ("カブリ！") stamp */
export function playCollideStampSound(delaySec = 0) {
  playTone(185, 0.14, 'square', 0.065, delaySec, 110);
}

/** Rising marimba-like pop for Odd One Out correct hits (step 1..3) */
export function playCorrectPopSound(step = 1) {
  const baseFreq = step === 1 ? 587.33 : step === 2 ? 698.46 : 880;
  playTone(baseFreq, 0.08, 'triangle', 0.08, 0);
  playTone(baseFreq * 1.25, 0.13, 'sine', 0.085, 0.06);
}

/** Snappy low buzz for Odd One Out wrong tap (+0.5s penalty) */
export function playWrongBuzzSound() {
  playTone(190, 0.13, 'sawtooth', 0.075, 0, 140);
}

/** 1.2s playful drumroll build-up before winner spotlight */
export function playDrumrollRevealSound() {
  const steps = [0, 0.14, 0.27, 0.39, 0.5, 0.6, 0.69, 0.77, 0.85, 0.92, 0.99, 1.06];
  steps.forEach((delay, idx) => {
    const pitch = 290 + idx * 34;
    playTone(pitch, 0.05, 'triangle', 0.045 + idx * 0.003, delay);
  });
}

/** Crisp 1-second metronome tick for Timer Stop's 0-2s visible pacing phase */
export function playMetronomeTick(step = 1) {
  const freq = step >= 2 ? 740 : 620;
  playTone(freq, 0.06, 'sine', 0.075, 0, freq * 1.05);
}

/** Playful descending wobble for Quick Draw decoy feint ("おっと…まだ！") */
export function playFeintSound() {
  playTone(540, 0.08, 'triangle', 0.07, 0, 390);
  playTone(460, 0.11, 'sine', 0.06, 0.07, 320);
}

/** Light joyful bubble pop when sending a live spectator cheer */
export function playCheerPopSound() {
  playTone(660, 0.065, 'sine', 0.065, 0, 980);
}

/** Crisp 3-2-1-GO countdown beep */
export function playCountdownBeep(isGo = false) {
  if (isGo) {
    playTone(880, 0.14, 'triangle', 0.095, 0, 1174.66);
  } else {
    playTone(523.25, 0.07, 'triangle', 0.07, 0);
  }
}

/** Slot-machine tick for Final Random Assignment roulette reveal */
export function playRouletteTickSound(step = 0) {
  const freq = 420 + (step % 6) * 55;
  playTone(freq, 0.045, 'triangle', 0.055, 0, freq * 1.1);
}
