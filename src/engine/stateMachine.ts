import { EventStatus, RegistrationMode } from './types';

export interface TransitionContext {
  presentCount: number;
  availableSeatCount: number;
  incompleteBattleCount: number;
  unassignedPresentCount: number;
  integrityValid: boolean;
  registrationMode?: RegistrationMode;
}

export interface TransitionCheckResult {
  allowed: boolean;
  reason?: string;
}

/**
 * Strict Event State Machine (Spec 9).
 * Prevents invalid jumps, skipping battles, or modifying completed/cancelled events.
 */
export const ALLOWED_TRANSITIONS: Record<EventStatus, EventStatus[]> = {
  [EventStatus.SETUP]: [EventStatus.CHECK_IN, EventStatus.CANCELLED],
  [EventStatus.CHECK_IN]: [EventStatus.PREFERENCE_1, EventStatus.CANCELLED],
  [EventStatus.PREFERENCE_1]: [
    EventStatus.BATTLE_1,
    EventStatus.PREFERENCE_2, // Allowed ONLY when 0 battles were generated in Round 1
    EventStatus.FINAL_REVIEW, // Allowed ONLY when 0 battles AND 0 unassigned remain
    EventStatus.CANCELLED,
  ],
  [EventStatus.BATTLE_1]: [
    EventStatus.PREFERENCE_2,
    EventStatus.FINAL_REVIEW, // Allowed ONLY when all battles finished AND 0 unassigned remain
    EventStatus.CANCELLED,
  ],
  [EventStatus.PREFERENCE_2]: [
    EventStatus.BATTLE_2,
    EventStatus.FINAL_REVIEW, // Allowed ONLY when 0 battles were generated in Round 2
    EventStatus.CANCELLED,
  ],
  [EventStatus.BATTLE_2]: [EventStatus.FINAL_REVIEW, EventStatus.CANCELLED],
  [EventStatus.FINAL_REVIEW]: [EventStatus.COMPLETED, EventStatus.CANCELLED],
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

  // SETUP -> CHECK_IN capacity validation (Spec 3-3)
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

  // Guard: Cannot leave BATTLE_1 or BATTLE_2 while any battle is incomplete
  if (
    (from === EventStatus.BATTLE_1 || from === EventStatus.BATTLE_2) &&
    ctx.incompleteBattleCount > 0
  ) {
    return {
      allowed: false,
      reason: `未完了のミニゲーム争奪戦が ${ctx.incompleteBattleCount} 件残っています。`,
    };
  }

  // Guard: Cannot skip BATTLE_1 or BATTLE_2 if battles exist
  if (
    (from === EventStatus.PREFERENCE_1 && (to === EventStatus.PREFERENCE_2 || to === EventStatus.FINAL_REVIEW)) ||
    (from === EventStatus.PREFERENCE_2 && to === EventStatus.FINAL_REVIEW)
  ) {
    if (ctx.incompleteBattleCount > 0) {
      return {
        allowed: false,
        reason: '希望重複による争奪戦が発生しているため、ミニゲームを実施してください。',
      };
    }
  }

  // Guard: From PREFERENCE_1 or BATTLE_1 directly to FINAL_REVIEW only if everyone already has a seat
  if (
    (from === EventStatus.PREFERENCE_1 || from === EventStatus.BATTLE_1) &&
    to === EventStatus.FINAL_REVIEW &&
    ctx.unassignedPresentCount > 0
  ) {
    return {
      allowed: false,
      reason: `未割り当ての生徒が ${ctx.unassignedPresentCount} 名いるため、第2希望受付へ進んでください。`,
    };
  }

  // Guard: FINAL_REVIEW -> COMPLETED strictly requires ALL 5 data integrity invariants (Spec 13-4)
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
