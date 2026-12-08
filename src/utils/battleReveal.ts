import {
  GroupMatchResultEntry,
  MiniGameType,
  SCHEMA_LIMITS,
} from '../engine/types';

export interface ChickenSpeedProfile {
  /** Time in ms for gauge to hit 100.0% (fair & shared by all contenders in the same match) */
  durationToTargetMs: number;
  /** Exponent controlling how steeply the gauge accelerates near the cliff */
  spurtExponent: number;
  /** Extra acceleration multiplier applied once past 80.0% */
  dangerZoneBoost: number;
  /** Playful speed badge shown before launch so students know every battle has fresh pacing */
  speedLabel: string;
}

/**
 * Deterministic 32-bit FNV-1a hash so every contender in the same seat battle
 * experiences the exact same Chicken Stop speed curve without requiring extra DB fields.
 */
function hashSeed(seedKey: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seedKey.length; i++) {
    h ^= seedKey.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function computeChickenSpeedProfile(seedKey: string): ChickenSpeedProfile {
  const h1 = hashSeed(seedKey);
  const h2 = hashSeed(`${seedKey}_curve`);
  // Duration between 2800ms (thrilling fast) and 4050ms (suspenseful slow)
  const durationToTargetMs = 2800 + (h1 % 1251);
  const spurtExponent = 1.12 + ((h2 % 20) / 100); // 1.12 .. 1.31
  const dangerZoneBoost = 1.14 + (((h1 >>> 8) % 14) / 100); // 1.14 .. 1.27

  let speedLabel = '標準スピード';
  if (durationToTargetMs <= 3120) {
    speedLabel = 'スリル高速！';
  } else if (durationToTargetMs <= 3450) {
    speedLabel = 'ちょい速ペース';
  } else if (durationToTargetMs >= 3750) {
    speedLabel = 'じわじわ加速';
  }

  return {
    durationToTargetMs,
    spurtExponent,
    dangerZoneBoost,
    speedLabel,
  };
}

/**
 * Evaluates current Chicken Stop gauge tenths (0..1300) at elapsedMs.
 * Hits 1000 (100.0%) cleanly at durationToTargetMs, with a punchy acceleration feel past 80.0%.
 */
export function evaluateChickenTenths(elapsedMs: number, profile: ChickenSpeedProfile): number {
  if (elapsedMs <= 0) return 0;
  const ratio = elapsedMs / profile.durationToTargetMs;
  if (ratio <= 1) {
    const basePct = Math.pow(ratio, profile.spurtExponent);
    return Math.min(
      SCHEMA_LIMITS.CHICKEN_TARGET_TENTHS,
      Math.round(basePct * SCHEMA_LIMITS.CHICKEN_TARGET_TENTHS),
    );
  }
  // Overshoot past 100.0% accelerates noticeably so late reactions burst cleanly
  const overshootRatio = ratio - 1;
  const overshootTenths = Math.round(
    overshootRatio * SCHEMA_LIMITS.CHICKEN_TARGET_TENTHS * profile.dangerZoneBoost,
  );
  return Math.min(
    SCHEMA_LIMITS.CHICKEN_MAX_TENTHS,
    SCHEMA_LIMITS.CHICKEN_TARGET_TENTHS + Math.max(1, overshootTenths),
  );
}

export interface GodRecordBadge {
  label: string;
  tone: 'gold' | 'mint' | 'berry' | 'blue';
}

/**
 * Awards a memorable "God Record" badge for standout performances in any of the 5 mini-games.
 */
export function getGodRecordBadge(
  gameType: MiniGameType,
  entry: GroupMatchResultEntry,
  options?: { localMistakeCount?: number },
): GodRecordBadge | null {
  if (!entry.submitted) return null;

  if (gameType === MiniGameType.CHICKEN_STOP) {
    if (!entry.isBurst && entry.chickenTenths != null) {
      if (entry.chickenTenths >= 980) return { label: '伝説の寸止め！', tone: 'gold' };
      if (entry.chickenTenths >= 950) return { label: '神ストップ！', tone: 'gold' };
      if (entry.chickenTenths >= 900) return { label: '度胸バツグン', tone: 'mint' };
    }
    return null;
  }

  if (gameType === MiniGameType.UNIQUE_CARD) {
    if (entry.isGiantKilling) return { label: '下剋上！', tone: 'berry' };
    if (entry.rank === 1 && entry.isUniqueCard && !entry.wonByTiebreak) {
      return { label: '読み勝ち！', tone: 'gold' };
    }
    return null;
  }

  if (gameType === MiniGameType.TIMER_STOP) {
    if (entry.diffMs != null) {
      if (entry.diffMs <= 50) return { label: '伝説の体内時計！', tone: 'gold' };
      if (entry.diffMs <= 100) return { label: '神精度！', tone: 'gold' };
      if (entry.diffMs <= 220) return { label: 'ニアピン！', tone: 'blue' };
    }
    return null;
  }

  if (gameType === MiniGameType.QUICK_DRAW) {
    if (!entry.isBurst && entry.elapsedMs != null && entry.elapsedMs < SCHEMA_LIMITS.QUICK_DRAW_FALSE_START_MS) {
      if (entry.elapsedMs <= 230) return { label: '神速！', tone: 'gold' };
      if (entry.elapsedMs <= 300) return { label: '電光石火！', tone: 'berry' };
    }
    return null;
  }

  if (gameType === MiniGameType.ODD_ONE_OUT) {
    if (entry.memoryScore === SCHEMA_LIMITS.ODD_ONE_OUT_QUESTION_COUNT) {
      if (options?.localMistakeCount === 0 && entry.elapsedMs != null && entry.elapsedMs <= 5000) {
        return { label: 'ミスなし神眼！', tone: 'gold' };
      }
      if (options?.localMistakeCount === 0) {
        return { label: 'ミスなし！', tone: 'mint' };
      }
      if (entry.elapsedMs != null && entry.elapsedMs <= 4200) {
        return { label: '神スピード！', tone: 'gold' };
      }
    }
    return null;
  }

  return null;
}

/**
 * Generates an exciting one-line callout highlighting how close 1st and 2nd place were
 * (or the dramatic finish condition).
 */
export function computeCloseMarginCallout(
  gameType: MiniGameType,
  results: GroupMatchResultEntry[],
): string | null {
  const submitted = results.filter((r) => r.submitted);
  if (submitted.length < 2) return null;

  const first = submitted[0];
  const second = submitted[1];

  if (gameType === MiniGameType.CHICKEN_STOP) {
    if (first.isBurst && second.isBurst) {
      return '全員ドボン！最も100%に近かった記録で決着！';
    }
    if (!first.isBurst && second.isBurst) {
      return 'ライバルがドボン！見事な度胸勝ち！';
    }
    if (first.chickenTenths != null && second.chickenTenths != null) {
      const diffTenths = Math.abs(first.chickenTenths - second.chickenTenths);
      if (diffTenths === 0) return '完全同記録！運命の抽選で決着！';
      if (diffTenths <= 15) return `わずか ${(diffTenths / 10).toFixed(1)}%差の超接戦！`;
      return `2位と ${(diffTenths / 10).toFixed(1)}%差で勝利！`;
    }
    return null;
  }

  if (gameType === MiniGameType.UNIQUE_CARD) {
    if (first.isGiantKilling) return '「1」が「6」を撃破する大金星（下剋上）！';
    if (first.wonByTiebreak) return '全員カブリ続出！運命の抽選で決着！';
    if (first.isUniqueCard && first.cardNumber != null) {
      return `単独カード［${first.cardNumber}］で読み合い完全勝利！`;
    }
    return null;
  }

  if (gameType === MiniGameType.TIMER_STOP) {
    if (first.diffMs != null && second.diffMs != null) {
      const marginMs = Math.abs(second.diffMs - first.diffMs);
      if (marginMs === 0) return '誤差まで完全一致！運命の抽選で決着！';
      if (marginMs <= 80) return `わずか ${(marginMs / 1000).toFixed(2)}秒差の超接戦！`;
      return `2位より ${(marginMs / 1000).toFixed(2)}秒ピッタリに近く勝利！`;
    }
    return null;
  }

  if (gameType === MiniGameType.QUICK_DRAW) {
    if (first.isBurst && second.isBurst) {
      return '全員フライング失敗！運命の抽選で決着！';
    }
    if (!first.isBurst && second.isBurst) {
      return 'ライバルがフライング失敗！冷静な反応で勝利！';
    }
    if (first.elapsedMs != null && second.elapsedMs != null) {
      const marginMs = Math.abs(second.elapsedMs - first.elapsedMs);
      if (marginMs === 0) return '0.001秒まで同着！運命の抽選で決着！';
      if (marginMs <= 45) return `わずか ${(marginMs / 1000).toFixed(3)}秒差の超接戦！`;
      return `2位に ${(marginMs / 1000).toFixed(3)}秒差をつけて勝利！`;
    }
    return null;
  }

  if (gameType === MiniGameType.ODD_ONE_OUT) {
    if (
      first.memoryScore === second.memoryScore &&
      first.elapsedMs != null &&
      second.elapsedMs != null
    ) {
      const marginMs = Math.abs(second.elapsedMs - first.elapsedMs);
      if (marginMs === 0) return 'タイム完全一致！運命の抽選で決着！';
      if (marginMs <= 350) return `わずか ${(marginMs / 1000).toFixed(2)}秒差の超接戦！`;
      return `2位より ${(marginMs / 1000).toFixed(2)}秒速くクリア！`;
    }
    return null;
  }

  return null;
}
