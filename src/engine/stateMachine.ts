import {
  EventStatus,
  getCurrentRoundNumber,
  isBattleStatus,
  isPreferenceStatus,
  RegistrationMode,
  RoundNumber,
  SCHEMA_LIMITS,
} from './types';

export interface TransitionContext {
  presentCount: number;
  availableSeatCount: number;
  incompleteBattleCount: number;
  unassignedPresentCount: number;
  integrityValid: boolean;
  registrationMode?: RegistrationMode;
  currentRound?: number;
}

export interface TransitionCheckResult {
  allowed: boolean;
  reason?: string;
}

/**
 * Strict Event State Machine (up to 5 flexible preference/battle rounds).
 * Teachers can inspect settlement progress after each round and decide on the spot
 * whether to run another preference round (up to Round 5) or jump to FINAL_REVIEW.
 * Teachers can also launch one additional round from FINAL_REVIEW if unassigned students remain.
 */
export const ALLOWED_TRANSITIONS: Record<EventStatus, EventStatus[]> = {
  [EventStatus.SETUP]: [EventStatus.CHECK_IN, EventStatus.CANCELLED],
  [EventStatus.CHECK_IN]: [EventStatus.PREFERENCE_1, EventStatus.CANCELLED],
  [EventStatus.PREFERENCE_1]: [
    EventStatus.BATTLE_1,
    EventStatus.PREFERENCE_2,
    EventStatus.FINAL_REVIEW,
    EventStatus.CANCELLED,
  ],
  [EventStatus.BATTLE_1]: [
    EventStatus.PREFERENCE_2,
    EventStatus.FINAL_REVIEW,
    EventStatus.CANCELLED,
  ],
  [EventStatus.PREFERENCE_2]: [
    EventStatus.BATTLE_2,
    EventStatus.PREFERENCE_3,
    EventStatus.FINAL_REVIEW,
    EventStatus.CANCELLED,
  ],
  [EventStatus.BATTLE_2]: [
    EventStatus.PREFERENCE_3,
    EventStatus.FINAL_REVIEW,
    EventStatus.CANCELLED,
  ],
  [EventStatus.PREFERENCE_3]: [
    EventStatus.BATTLE_3,
    EventStatus.PREFERENCE_4,
    EventStatus.FINAL_REVIEW,
    EventStatus.CANCELLED,
  ],
  [EventStatus.BATTLE_3]: [
    EventStatus.PREFERENCE_4,
    EventStatus.FINAL_REVIEW,
    EventStatus.CANCELLED,
  ],
  [EventStatus.PREFERENCE_4]: [
    EventStatus.BATTLE_4,
    EventStatus.PREFERENCE_5,
    EventStatus.FINAL_REVIEW,
    EventStatus.CANCELLED,
  ],
  [EventStatus.BATTLE_4]: [
    EventStatus.PREFERENCE_5,
    EventStatus.FINAL_REVIEW,
    EventStatus.CANCELLED,
  ],
  [EventStatus.PREFERENCE_5]: [
    EventStatus.BATTLE_5,
    EventStatus.FINAL_REVIEW,
    EventStatus.CANCELLED,
  ],
  [EventStatus.BATTLE_5]: [EventStatus.FINAL_REVIEW, EventStatus.CANCELLED],
  [EventStatus.FINAL_REVIEW]: [
    EventStatus.PREFERENCE_2,
    EventStatus.PREFERENCE_3,
    EventStatus.PREFERENCE_4,
    EventStatus.PREFERENCE_5,
    EventStatus.COMPLETED,
    EventStatus.CANCELLED,
  ],
  [EventStatus.COMPLETED]: [],
  [EventStatus.CANCELLED]: [],
};

export function isAttendanceEditable(status: EventStatus): boolean {
  return status === EventStatus.SETUP;
}

export function isEventReadOnly(status: EventStatus): boolean {
  return status === EventStatus.COMPLETED || status === EventStatus.CANCELLED;
}

export function isEventJoinable(status: EventStatus): boolean {
  return status !== EventStatus.SETUP && status !== EventStatus.CANCELLED;
}

export function canTransition(
  from: EventStatus,
  to: EventStatus,
  ctx: TransitionContext,
): TransitionCheckResult {
  if (from === to) {
    return { allowed: false, reason: '同じ状態への遷移はできません。' };
  }

  if (isEventReadOnly(from)) {
    return {
      allowed: false,
      reason:
        from === EventStatus.COMPLETED
          ? '確定済みのイベントは変更できません。'
          : '中止済みのイベントは変更できません。',
    };
  }

  const allowedTargets = ALLOWED_TRANSITIONS[from];
  if (!allowedTargets.includes(to)) {
    return {
      allowed: false,
      reason: `現在の状態（${from}）から（${to}）へは遷移できません。`,
    };
  }

  // Always allow teacher to cancel before completion
  if (to === EventStatus.CANCELLED) {
    return { allowed: true };
  }

  // SETUP -> CHECK_IN capacity validation
  if (from === EventStatus.SETUP && to === EventStatus.CHECK_IN) {
    if (ctx.registrationMode === RegistrationMode.SELF_ENTRY) {
      if (ctx.availableSeatCount <= 0) {
        return { allowed: false, reason: '使用可能な座席が1席以上必要です。' };
      }
    } else {
      if (ctx.presentCount <= 0) {
        return { allowed: false, reason: '出席者が1名以上必要です。' };
      }
      if (ctx.availableSeatCount < ctx.presentCount) {
        return {
          allowed: false,
          reason: `使用可能な座席数（${ctx.availableSeatCount}席）が出席者数（${ctx.presentCount}名）より少ないため開始できません。`,
        };
      }
    }
  }

  // CHECK_IN -> PREFERENCE_1 capacity validation (critical for SELF_ENTRY attendance lock!)
  if (from === EventStatus.CHECK_IN && to === EventStatus.PREFERENCE_1) {
    if (ctx.presentCount <= 0) {
      return {
        allowed: false,
        reason:
          ctx.registrationMode === RegistrationMode.SELF_ENTRY
            ? '参加登録した生徒がまだ0名です。1名以上が参加してから開始してください。'
            : '出席者が1名以上必要です。',
      };
    }
    if (ctx.availableSeatCount < ctx.presentCount) {
      return {
        allowed: false,
        reason: `登録人数（${ctx.presentCount}名）が使用可能な座席数（${ctx.availableSeatCount}席）を超えています。名簿タブで不要な登録を削除してください。`,
      };
    }
  }

  // Guard: Cannot leave BATTLE_1..5 while any battle is incomplete
  if (isBattleStatus(from) && ctx.incompleteBattleCount > 0) {
    return {
      allowed: false,
      reason: `未完了のミニゲーム争奪戦が ${ctx.incompleteBattleCount} 件残っています。`,
    };
  }

  // Guard: Cannot skip BATTLE_1..5 if battles exist
  if (isPreferenceStatus(from) && (isPreferenceStatus(to) || to === EventStatus.FINAL_REVIEW)) {
    if (ctx.incompleteBattleCount > 0) {
      return {
        allowed: false,
        reason: '希望重複による争奪戦が発生しているため、ミニゲームを実施してください。',
      };
    }
  }

  // Guard: Cannot start PREFERENCE_2..5 if everyone already has a seat
  if (to !== EventStatus.PREFERENCE_1 && isPreferenceStatus(to)) {
    if (ctx.unassignedPresentCount <= 0) {
      return {
        allowed: false,
        reason: 'すでに全員の座席が決まっているため、最終確認へ進んでください。',
      };
    }
    // Guard when launching an extra round from FINAL_REVIEW: must advance strictly past currentRound
    if (from === EventStatus.FINAL_REVIEW && typeof ctx.currentRound === 'number') {
      const targetRound = getCurrentRoundNumber(to);
      if (targetRound <= ctx.currentRound) {
        return {
          allowed: false,
          reason: `第${targetRound}希望はすでに実施済みです。第${ctx.currentRound + 1}希望を開始してください。`,
        };
      }
    }
  }

  // Guard: FINAL_REVIEW -> COMPLETED strictly requires ALL 5 data integrity invariants
  if (from === EventStatus.FINAL_REVIEW && to === EventStatus.COMPLETED) {
    if (!ctx.integrityValid) {
      return {
        allowed: false,
        reason: 'データ整合性チェックをすべて満たしていないため、座席表を確定できません。',
      };
    }
  }

  return { allowed: true };
}

export type RoundRecommendationAction =
  | 'COMPLETE'
  | 'ANOTHER_ROUND'
  | 'EITHER'
  | 'FINAL_RANDOM';

export interface RoundDecisionAdvice {
  assignedCount: number;
  presentCount: number;
  unassignedCount: number;
  remainingSeatsCount: number;
  assignedPercent: number;
  canAddAnotherRound: boolean;
  nextRound: RoundNumber | null;
  recommendedAction: RoundRecommendationAction;
  badge: string;
  headline: string;
  detail: string;
}

/**
 * Evaluates live seat-settlement progress after a round and returns clear,
 * actionable guidance so teachers can decide on the spot whether to run another
 * preference round or finish with random assignment.
 */
export function getRoundDecisionAdvice(input: {
  currentRound: number;
  assignedCount: number;
  presentCount: number;
  remainingSeatsCount: number;
}): RoundDecisionAdvice {
  const presentCount = Math.max(0, input.presentCount);
  const assignedCount = Math.min(presentCount, Math.max(0, input.assignedCount));
  const unassignedCount = Math.max(0, presentCount - assignedCount);
  const remainingSeatsCount = Math.max(0, input.remainingSeatsCount);
  const assignedPercent =
    presentCount > 0 ? Math.round((assignedCount / presentCount) * 100) : 0;
  const maxSupported = SCHEMA_LIMITS.MAX_SUPPORTED_ROUNDS;
  const canAddAnotherRound = unassignedCount > 0 && input.currentRound < maxSupported;
  const nextRound = canAddAnotherRound
    ? ((input.currentRound + 1) as RoundNumber)
    : null;

  if (unassignedCount === 0) {
    return {
      assignedCount,
      presentCount,
      unassignedCount,
      remainingSeatsCount,
      assignedPercent: 100,
      canAddAnotherRound: false,
      nextRound: null,
      recommendedAction: 'COMPLETE',
      badge: '全員決定',
      headline: '全員の座席が決まりました！',
      detail: '最終確認へ進んで座席表を確定できます。',
    };
  }

  if (!canAddAnotherRound) {
    return {
      assignedCount,
      presentCount,
      unassignedCount,
      remainingSeatsCount,
      assignedPercent,
      canAddAnotherRound: false,
      nextRound: null,
      recommendedAction: 'FINAL_RANDOM',
      badge: 'ランダム推奨',
      headline: `第${input.currentRound}ラウンド完了・残りはランダム割当へ`,
      detail: `残り ${unassignedCount}名は最終確認のランダム割り当て（ルーレット演出）で決めましょう。`,
    };
  }

  if (assignedPercent >= 85 || unassignedCount <= 3) {
    return {
      assignedCount,
      presentCount,
      unassignedCount,
      remainingSeatsCount,
      assignedPercent,
      canAddAnotherRound: true,
      nextRound,
      recommendedAction: 'FINAL_RANDOM',
      badge: 'ランダム割当がおすすめ',
      headline: `ほとんど決まりました（確定率 ${assignedPercent}%・残り ${unassignedCount}名）`,
      detail: `残り ${unassignedCount}名はルーレット演出のランダム割り当てでテンポよく仕上げるのがおすすめです。希望を続けたい場合は第${nextRound}希望へ進めます。`,
    };
  }

  if (assignedPercent < 70 && unassignedCount >= 6) {
    return {
      assignedCount,
      presentCount,
      unassignedCount,
      remainingSeatsCount,
      assignedPercent,
      canAddAnotherRound: true,
      nextRound,
      recommendedAction: 'ANOTHER_ROUND',
      badge: 'もう1ラウンドがおすすめ',
      headline: `未決定がまだ ${unassignedCount}名 残っています（確定率 ${assignedPercent}%）`,
      detail: `空き席が ${remainingSeatsCount}席 あります。第${nextRound}希望を行うと希望通りに座れる生徒が増えます。`,
    };
  }

  return {
    assignedCount,
    presentCount,
    unassignedCount,
    remainingSeatsCount,
    assignedPercent,
    canAddAnotherRound: true,
    nextRound,
    recommendedAction: 'EITHER',
    badge: '時間に応じて選択OK',
    headline: `順調に決まっています（確定率 ${assignedPercent}%・残り ${unassignedCount}名）`,
    detail: `時間に余裕があれば第${nextRound}希望へ、チャイムが近い場合はランダム割り当てで一気に仕上げられます。`,
  };
}
