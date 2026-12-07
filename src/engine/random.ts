/**
 * Cryptographically strong randomness using Web Crypto API (Spec 10-1).
 * Uses rejection sampling to prevent modulo bias and supports deterministic
 * RNG injection for unit testing.
 */

export type RandomIntFn = (maxExclusive: number) => number;

export function secureRandomInt(maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new Error(`maxExclusive must be a positive integer, got ${maxExclusive}`);
  }
  if (maxExclusive === 1) return 0;

  const maxUint32 = 0x100000000;
  const limit = maxUint32 - (maxUint32 % maxExclusive);
  const buffer = new Uint32Array(1);

  while (true) {
    globalThis.crypto.getRandomValues(buffer);
    const value = buffer[0];
    if (value < limit) {
      return value % maxExclusive;
    }
  }
}

export function secureShuffle<T>(items: readonly T[], rng: RandomIntFn = secureRandomInt): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateJoinCode(length = 6, rng: RandomIntFn = secureRandomInt): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += CODE_ALPHABET[rng(CODE_ALPHABET.length)];
  }
  return code;
}

export function createSeededRng(seed: number): RandomIntFn {
  let state = seed >>> 0;
  return (maxExclusive: number) => {
    // Mulberry32 deterministic PRNG for unit tests only
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const u = ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
    return Math.floor(u * maxExclusive);
  };
}
