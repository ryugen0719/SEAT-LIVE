import {
  BattleCheer,
  BattleStatus,
  EventParticipant,
  getMatchTimerTargetMs,
  GroupMatchResultEntry,
  MiniGameType,
  SCHEMA_LIMITS,
  SeatAssignment,
  SeatBattle,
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
  options?: { localMistakeCount?: number; totalQuestions?: number },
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
    const targetQ = options?.totalQuestions ?? SCHEMA_LIMITS.ODD_ONE_OUT_QUESTION_COUNT;
    const godNoMistakeMs = targetQ >= 5 ? 9500 : 5000;
    const godSpeedMs = targetQ >= 5 ? 8000 : 4200;
    if (entry.memoryScore === targetQ) {
      if (options?.localMistakeCount === 0 && entry.elapsedMs != null && entry.elapsedMs <= godNoMistakeMs) {
        return { label: 'ミスなし神眼！', tone: 'gold' };
      }
      if (options?.localMistakeCount === 0) {
        return { label: 'ミスなし！', tone: 'mint' };
      }
      if (entry.elapsedMs != null && entry.elapsedMs <= godSpeedMs) {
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

export interface QuickDrawProfile {
  /** Whether a playful fake-out warning flashes before the real GO signal */
  hasFeint: boolean;
  /** Delay from READY to feint flash (only used when hasFeint is true) */
  feintDelayMs: number;
  /** Total delay from READY to real GO signal */
  goDelayMs: number;
  /** Playful Japanese decoy callout shown briefly during the feint */
  feintLabel: string;
}

const FEINT_LABELS = ['おっと…まだ！', 'フェイント！待って！', 'まだ早いよ！'] as const;

/**
 * Deterministic Quick Draw timing curve seeded by battle+match+round,
 * with small anti-peeking local jitter so neighbors cannot simply sync taps.
 */
export function computeQuickDrawProfile(seedKey: string, localJitterMs = 0): QuickDrawProfile {
  const h1 = hashSeed(seedKey);
  const h2 = hashSeed(`${seedKey}_qd`);
  const hasFeint = h1 % 3 !== 0; // ~66% of matches include 1 tense decoy flash!
  const safeJitter = Math.max(-220, Math.min(220, Math.round(localJitterMs)));

  if (hasFeint) {
    const feintDelayMs = 1350 + (h1 % 1050) + Math.round(safeJitter * 0.5);
    const gapAfterFeintMs = 1050 + (h2 % 1150);
    return {
      hasFeint: true,
      feintDelayMs,
      goDelayMs: feintDelayMs + gapAfterFeintMs,
      feintLabel: FEINT_LABELS[h2 % FEINT_LABELS.length],
    };
  }

  return {
    hasFeint: false,
    feintDelayMs: 0,
    goDelayMs: 1750 + (h1 % 2050) + safeJitter,
    feintLabel: FEINT_LABELS[0],
  };
}

export interface SeatZoneInsight {
  zoneLabel: string;
  hint: string;
  badgeTone: 'blue' | 'mint' | 'sun' | 'orange';
}

/**
 * Returns an intuitive classroom zone description for a seat so students
 * can make more strategic seat picks without exposing rivals' live choices.
 */
export function getSeatZoneInsight(
  row: number,
  col: number,
  rows: number,
  cols: number,
): SeatZoneInsight {
  const rowBand =
    row === 0
      ? '最前列・黒板ちかく'
      : row >= rows - 1
        ? '最後列・人気ゾーン'
        : row < Math.ceil(rows / 2)
          ? '前方エリア'
          : '後方エリア';

  const colBand =
    col === 0 ? '左サイド' : col >= cols - 1 ? '右サイド' : '中央列';

  if (row >= rows - 1) {
    return {
      zoneLabel: `${rowBand}・${colBand}`,
      hint: '人気が集まりやすい激戦エリア！争奪戦の覚悟で狙おう',
      badgeTone: 'orange',
    };
  }
  if (row === 0) {
    return {
      zoneLabel: `${rowBand}・${colBand}`,
      hint: '黒板が見やすく、ライバルとかぶりにくい狙い目席！',
      badgeTone: 'mint',
    };
  }
  if (col === 0 || col >= cols - 1) {
    return {
      zoneLabel: `${rowBand}・${colBand}`,
      hint: '端の席は開放感があって人気が出やすいエリア',
      badgeTone: 'sun',
    };
  }
  return {
    zoneLabel: `${rowBand}・${colBand}`,
    hint: 'バランスが良く、一発確定も狙える安定ゾーン',
    badgeTone: 'blue',
  };
}

export interface ClassAward {
  id: string;
  title: string;
  winnerStudentId: string;
  winnerName: string;
  metricLabel: string;
  detail: string;
  tone: 'gold' | 'mint' | 'blue' | 'berry' | 'orange';
  icon: 'trophy' | 'flame' | 'clock' | 'zap' | 'eye' | 'crown' | 'sparkles';
}

/**
 * Aggregates standout performances across all completed battles and spectator cheers
 * to produce a joyful Class Awards Ceremony without winner-prediction features.
 */
export function computeClassAwards(params: {
  battles: SeatBattle[];
  assignments?: SeatAssignment[];
  cheers?: BattleCheer[];
  participants: EventParticipant[];
}): ClassAward[] {
  const { battles, cheers = [], participants } = params;
  const nameById = new Map(participants.map((p) => [p.studentId, p.displayName]));
  const awards: ClassAward[] = [];

  const completedBattles = battles.filter((b) => b.status === BattleStatus.COMPLETED);

  // 1. 伝説のギリギリ王 (CHICKEN_STOP highest safe %)
  let bestChicken: { studentId: string; name: string; tenths: number; seatLabel: string } | null = null;
  // 2. 神体内時計マスター (TIMER_STOP smallest diffMs)
  let bestTimer: { studentId: string; name: string; diffMs: number; elapsedMs: number; targetMs: number; seatLabel: string } | null = null;
  // 3. 電光石火スプリンター (QUICK_DRAW fastest valid ms)
  let bestQuickDraw: { studentId: string; name: string; elapsedMs: number; seatLabel: string } | null = null;
  // 4. 下剋上ヒーロー / 読み勝ち策士賞 (UNIQUE_CARD)
  let bestGiantKilling: { studentId: string; name: string; seatLabel: string } | null = null;
  let bestUniqueTactician: { studentId: string; name: string; contenders: number; cardNumber: number; seatLabel: string } | null = null;
  // 5. 神眼スピード王 (ODD_ONE_OUT fastest full-score clear)
  let bestOddOneOut: { studentId: string; name: string; elapsedMs: number; totalQ: number; seatLabel: string } | null = null;
  // 6. 激戦区サバイバー (won battle with largest participantIds >= 3)
  let bestSurvivor: { studentId: string; name: string; contenders: number; seatLabel: string } | null = null;

  for (const battle of completedBattles) {
    const finalMatch = battle.matches[battle.matches.length - 1];
    const results = finalMatch?.revealedGroupResults ?? [];

    if (battle.winnerStudentId && battle.participantIds.length >= 3) {
      if (!bestSurvivor || battle.participantIds.length > bestSurvivor.contenders) {
        bestSurvivor = {
          studentId: battle.winnerStudentId,
          name: nameById.get(battle.winnerStudentId) ?? battle.winnerStudentId,
          contenders: battle.participantIds.length,
          seatLabel: battle.targetSeatLabel,
        };
      }
    }

    for (const r of results) {
      if (!r.submitted) continue;
      const displayName = nameById.get(r.studentId) ?? r.displayName;

      if (battle.gameType === MiniGameType.CHICKEN_STOP && !r.isBurst && r.chickenTenths != null) {
        if (!bestChicken || r.chickenTenths > bestChicken.tenths) {
          bestChicken = {
            studentId: r.studentId,
            name: displayName,
            tenths: r.chickenTenths,
            seatLabel: battle.targetSeatLabel,
          };
        }
      }

      if (battle.gameType === MiniGameType.TIMER_STOP && r.diffMs != null && r.elapsedMs != null) {
        if (!bestTimer || r.diffMs < bestTimer.diffMs) {
          bestTimer = {
            studentId: r.studentId,
            name: displayName,
            diffMs: r.diffMs,
            elapsedMs: r.elapsedMs,
            targetMs: getMatchTimerTargetMs(finalMatch),
            seatLabel: battle.targetSeatLabel,
          };
        }
      }

      if (
        battle.gameType === MiniGameType.QUICK_DRAW &&
        !r.isBurst &&
        r.elapsedMs != null &&
        r.elapsedMs < SCHEMA_LIMITS.QUICK_DRAW_FALSE_START_MS
      ) {
        if (!bestQuickDraw || r.elapsedMs < bestQuickDraw.elapsedMs) {
          bestQuickDraw = {
            studentId: r.studentId,
            name: displayName,
            elapsedMs: r.elapsedMs,
            seatLabel: battle.targetSeatLabel,
          };
        }
      }

      if (battle.gameType === MiniGameType.UNIQUE_CARD) {
        if (r.isGiantKilling && !bestGiantKilling) {
          bestGiantKilling = {
            studentId: r.studentId,
            name: displayName,
            seatLabel: battle.targetSeatLabel,
          };
        }
        if (r.rank === 1 && r.isUniqueCard && !r.wonByTiebreak && r.cardNumber != null) {
          if (
            !bestUniqueTactician ||
            battle.participantIds.length > bestUniqueTactician.contenders
          ) {
            bestUniqueTactician = {
              studentId: r.studentId,
              name: displayName,
              contenders: battle.participantIds.length,
              cardNumber: r.cardNumber,
              seatLabel: battle.targetSeatLabel,
            };
          }
        }
      }

      const oddTotalQ =
        finalMatch?.oddOneOutPuzzle?.questions.length ?? SCHEMA_LIMITS.ODD_ONE_OUT_QUESTION_COUNT;
      if (
        battle.gameType === MiniGameType.ODD_ONE_OUT &&
        r.memoryScore === oddTotalQ &&
        r.elapsedMs != null
      ) {
        if (!bestOddOneOut || r.elapsedMs < bestOddOneOut.elapsedMs) {
          bestOddOneOut = {
            studentId: r.studentId,
            name: displayName,
            elapsedMs: r.elapsedMs,
            totalQ: oddTotalQ,
            seatLabel: battle.targetSeatLabel,
          };
        }
      }
    }
  }

  if (bestChicken) {
    awards.push({
      id: 'award_chicken',
      title: '伝説のギリギリ王',
      winnerStudentId: bestChicken.studentId,
      winnerName: bestChicken.name,
      metricLabel: `${(bestChicken.tenths / 10).toFixed(1)}%`,
      detail: `座席 ${bestChicken.seatLabel} のチキン止めで崖ギリギリを記録`,
      tone: 'orange',
      icon: 'flame',
    });
  }

  if (bestTimer) {
    awards.push({
      id: 'award_timer',
      title: '神体内時計マスター',
      winnerStudentId: bestTimer.studentId,
      winnerName: bestTimer.name,
      metricLabel: `誤差 ±${(bestTimer.diffMs / 1000).toFixed(2)}秒`,
      detail: `座席 ${bestTimer.seatLabel} で目標 ${(bestTimer.targetMs / 1000).toFixed(0)}秒に ${(bestTimer.elapsedMs / 1000).toFixed(2)}秒ストップ`,
      tone: 'blue',
      icon: 'clock',
    });
  }

  if (bestQuickDraw) {
    awards.push({
      id: 'award_quickdraw',
      title: '電光石火スプリンター',
      winnerStudentId: bestQuickDraw.studentId,
      winnerName: bestQuickDraw.name,
      metricLabel: `${(bestQuickDraw.elapsedMs / 1000).toFixed(3)}秒`,
      detail: `座席 ${bestQuickDraw.seatLabel} の反射神経勝負でクラス最速`,
      tone: 'berry',
      icon: 'zap',
    });
  }

  if (bestGiantKilling) {
    awards.push({
      id: 'award_unique_giant',
      title: '下剋上ヒーロー',
      winnerStudentId: bestGiantKilling.studentId,
      winnerName: bestGiantKilling.name,
      metricLabel: '1 が 6 を撃破！',
      detail: `座席 ${bestGiantKilling.seatLabel} の数字勝負で大逆転勝利`,
      tone: 'gold',
      icon: 'crown',
    });
  } else if (bestUniqueTactician) {
    awards.push({
      id: 'award_unique_tactician',
      title: '読み勝ち策士賞',
      winnerStudentId: bestUniqueTactician.studentId,
      winnerName: bestUniqueTactician.name,
      metricLabel: `単独カード [${bestUniqueTactician.cardNumber}]`,
      detail: `座席 ${bestUniqueTactician.seatLabel}（${bestUniqueTactician.contenders}人勝負）を読み切り勝利`,
      tone: 'gold',
      icon: 'crown',
    });
  }

  if (bestOddOneOut) {
    awards.push({
      id: 'award_oddoneout',
      title: '神眼スピード王',
      winnerStudentId: bestOddOneOut.studentId,
      winnerName: bestOddOneOut.name,
      metricLabel: `${bestOddOneOut.totalQ}/${bestOddOneOut.totalQ}問 ${(bestOddOneOut.elapsedMs / 1000).toFixed(2)}秒`,
      detail: `座席 ${bestOddOneOut.seatLabel} の違うもの探しで最速パーフェクト`,
      tone: 'mint',
      icon: 'eye',
    });
  }

  if (bestSurvivor) {
    awards.push({
      id: 'award_survivor',
      title: '激戦区サバイバー',
      winnerStudentId: bestSurvivor.studentId,
      winnerName: bestSurvivor.name,
      metricLabel: `${bestSurvivor.contenders}人の争奪戦制覇`,
      detail: `一番人気だった座席 ${bestSurvivor.seatLabel} を勝ち取った！`,
      tone: 'gold',
      icon: 'trophy',
    });
  }

  // 7. 応援MVP (highest total cheerCount across the event)
  const cheerTotals = new Map<string, number>();
  for (const c of cheers) {
    cheerTotals.set(c.studentId, (cheerTotals.get(c.studentId) ?? 0) + Math.max(0, c.cheerCount));
  }
  let topCheerer: { studentId: string; total: number } | null = null;
  for (const [studentId, total] of cheerTotals.entries()) {
    if (total > 0 && (!topCheerer || total > topCheerer.total)) {
      topCheerer = { studentId, total };
    }
  }
  if (topCheerer) {
    awards.push({
      id: 'award_cheer_mvp',
      title: '応援MVP',
      winnerStudentId: topCheerer.studentId,
      winnerName: nameById.get(topCheerer.studentId) ?? topCheerer.studentId,
      metricLabel: `応援 ${topCheerer.total}回`,
      detail: 'クラスの争奪戦を誰よりも熱く盛り上げてくれた！',
      tone: 'berry',
      icon: 'sparkles',
    });
  }

  return awards;
}
