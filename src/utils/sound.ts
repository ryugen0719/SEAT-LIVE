/**
 * Subtle Web Audio sound feedback (Spec 15 Phase 5).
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

function playTone(freq: number, durationSec: number, type: OscillatorType = 'sine', gainVal = 0.08) {
  if (!soundEnabled || typeof window === 'undefined') return;
  try {
    const AudioContextCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return;
    if (!audioCtx) {
      audioCtx = new AudioContextCtor();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(gainVal, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + durationSec);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + durationSec);
  } catch {
    // Ignore audio errors cleanly
  }
}

export function playTapSound() {
  playTone(540, 0.07, 'triangle', 0.06);
}

export function playConfirmSound() {
  playTone(523.25, 0.09, 'sine', 0.07);
  setTimeout(() => playTone(659.25, 0.14, 'sine', 0.07), 85);
}

export function playWinSound() {
  playTone(523.25, 0.1, 'triangle', 0.08);
  setTimeout(() => playTone(659.25, 0.1, 'triangle', 0.08), 90);
  setTimeout(() => playTone(783.99, 0.18, 'triangle', 0.09), 180);
}

export function playRevealSound() {
  playTone(440, 0.12, 'sine', 0.07);
}
