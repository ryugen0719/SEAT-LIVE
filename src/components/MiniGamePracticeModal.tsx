import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useModalDialog } from '../hooks/useModalDialog';
import {
  ArrowRight,
  Crown,
  Eye,
  Flame,
  Gamepad2,
  RotateCcw,
  Sparkles,
  Timer,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  createTournamentBattle,
  resolveChickenStopGroupMatch,
  resolveQuickDrawGroupMatch,
  resolveScoreSpeedGroupMatch,
  resolveTimerStopGroupMatch,
  resolveUniqueCardGroupMatch,
} from '../engine/rps';
import {
  ACTIVE_MINI_GAME_TYPES,
  BattleChoice,
  BattleChoicePayload,
  BattleMatch,
  BattleStatus,
  getMatchTimerTargetMs,
  getUniqueCardMax,
  MatchResolution,
  MINI_GAME_SHORT_LABELS,
  MiniGameType,
  SCHEMA_LIMITS,
  SeatBattle,
} from '../engine/types';
import { StudentBattleArena } from './student/StudentBattleArena';
import { ClipSlideTabs } from './MotionPrimitives';
import { playTapSound } from '../utils/sound';

interface Props {
  open: boolean;
  initialGameType?: MiniGameType;
  onClose: () => void;
}

type PracticePlayerCount = 2 | 3 | 4 | 6 | 7;
const PRACTICE_PLAYER_COUNTS: readonly PracticePlayerCount[] = [2, 3, 4, 6, 7];

const PRACTICE_ME_ID = 'practice_me';
const RIVAL_POOL = [
  { id: 'rival_1', name: 'りく（CPU）' },
  { id: 'rival_2', name: 'さくら（CPU）' },
  { id: 'rival_3', name: 'はると（CPU）' },
  { id: 'rival_4', name: 'ゆい（CPU）' },
  { id: 'rival_5', name: 'そうた（CPU）' },
  { id: 'rival_6', name: 'ひなた（CPU）' },
] as const;

const PB_STORAGE_KEY = 'seat_live_practice_bests_v1';

interface PracticePersonalBests {
  chickenBestTenths?: number;
  timerBestDiffMs?: number;
  quickDrawBestMs?: number;
  oddOneOutBestMs?: number;
  uniqueCurrentStreak?: number;
  uniqueBestStreak?: number;
}

function loadPersonalBests(): PracticePersonalBests {
  try {
    const raw = window.localStorage.getItem(PB_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PracticePersonalBests;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function savePersonalBests(bests: PracticePersonalBests) {
  try {
    window.localStorage.setItem(PB_STORAGE_KEY, JSON.stringify(bests));
  } catch {
    // Ignore storage errors in private browsing
  }
}

function formatPersonalBestLabel(
  gameType: MiniGameType,
  bests: PracticePersonalBests,
): string | null {
  if (gameType === MiniGameType.CHICKEN_STOP && bests.chickenBestTenths != null) {
    return `ベスト ${(bests.chickenBestTenths / 10).toFixed(1)}%`;
  }
  if (gameType === MiniGameType.UNIQUE_CARD && (bests.uniqueBestStreak ?? 0) > 0) {
    return `最高 ${bests.uniqueBestStreak}連勝`;
  }
  if (gameType === MiniGameType.TIMER_STOP && bests.timerBestDiffMs != null) {
    return `ベスト ±${(bests.timerBestDiffMs / 1000).toFixed(2)}秒`;
  }
  if (gameType === MiniGameType.QUICK_DRAW && bests.quickDrawBestMs != null) {
    return `ベスト ${(bests.quickDrawBestMs / 1000).toFixed(3)}秒`;
  }
  if (gameType === MiniGameType.ODD_ONE_OUT && bests.oddOneOutBestMs != null) {
    return `ベスト ${(bests.oddOneOutBestMs / 1000).toFixed(2)}秒`;
  }
  return null;
}

function PracticeGameIcon({
  gameType,
  className = 'w-4 h-4',
}: {
  gameType: MiniGameType;
  className?: string;
}) {
  switch (gameType) {
    case MiniGameType.CHICKEN_STOP:
      return <Flame className={className} />;
    case MiniGameType.UNIQUE_CARD:
      return <Crown className={className} />;
    case MiniGameType.TIMER_STOP:
      return <Timer className={className} />;
    case MiniGameType.QUICK_DRAW:
      return <Zap className={className} />;
    case MiniGameType.ODD_ONE_OUT:
      return <Eye className={className} />;
    default:
      return <Gamepad2 className={className} />;
  }
}

function buildPracticeBattle(
  gameType: MiniGameType,
  playerCount: PracticePlayerCount,
  nonce: number,
): SeatBattle {
  const rivals = RIVAL_POOL.slice(0, playerCount - 1);
  const participantIds = [PRACTICE_ME_ID, ...rivals.map((r) => r.id)];
  const participantNames: Record<string, string> = { [PRACTICE_ME_ID]: 'あなた' };
  for (const r of rivals) participantNames[r.id] = r.name;

  return createTournamentBattle({
    battleId: `practice_${gameType}_${nonce}`,
    round: 1,
    targetSeatId: 'R3C3',
    targetSeatLabel: '3-3（おためし）',
    participantIds,
    participantNames,
    rpsTimeLimitSec: 30,
    gameType,
    nowMs: Date.now(),
  });
}

function generateRivalChoice(
  gameType: MiniGameType,
  battleId: string,
  match: BattleMatch,
  rivalId: string,
  participantCount: number,
): BattleChoice {
  const now = Date.now();
  const base = {
    id: `${battleId}_${match.matchId}_${match.subRound}_${rivalId}`,
    battleId,
    matchId: match.matchId,
    subRound: match.subRound,
    studentId: rivalId,
    uid: rivalId,
    submittedAtMs: now,
  };

  if (gameType === MiniGameType.CHICKEN_STOP) {
    const isBurst = Math.random() < 0.2;
    const chickenTenths = isBurst
      ? 1005 + Math.floor(Math.random() * 50)
      : 760 + Math.floor(Math.random() * 233);
    return { ...base, chickenTenths };
  }

  if (gameType === MiniGameType.UNIQUE_CARD) {
    const maxCard = getUniqueCardMax(participantCount);
    const pool: number[] = [];
    for (let n = 1; n <= maxCard; n++) {
      pool.push(n);
      if (n >= Math.max(3, maxCard - 2)) pool.push(n);
    }
    const cardNumber = pool[Math.floor(Math.random() * pool.length)];
    return { ...base, cardNumber };
  }

  if (gameType === MiniGameType.TIMER_STOP) {
    const targetMs = getMatchTimerTargetMs(match);
    const offset = Math.round((Math.random() - 0.5) * 1400);
    return { ...base, elapsedMs: Math.max(2500, targetMs + offset) };
  }

  if (gameType === MiniGameType.QUICK_DRAW) {
    if (Math.random() < 0.12) {
      return { ...base, elapsedMs: SCHEMA_LIMITS.QUICK_DRAW_FALSE_START_MS };
    }
    const elapsedMs = 215 + Math.floor(Math.random() * 215);
    return { ...base, elapsedMs };
  }

  const totalQ =
    match.oddOneOutPuzzle?.questions.length ?? SCHEMA_LIMITS.ODD_ONE_OUT_QUESTION_COUNT;
  const mistakes = Math.random() < 0.35 ? 1 : 0;
  const elapsedMs =
    7200 + Math.floor(Math.random() * 7800) + mistakes * SCHEMA_LIMITS.ODD_ONE_OUT_PENALTY_MS;
  return { ...base, memoryScore: totalQ, elapsedMs };
}

export function MiniGamePracticeModal({
  open,
  initialGameType = MiniGameType.CHICKEN_STOP,
  onClose,
}: Props) {
  const safeInitial = ACTIVE_MINI_GAME_TYPES.includes(initialGameType)
    ? initialGameType
    : MiniGameType.CHICKEN_STOP;

  const [gameType, setGameType] = useState<MiniGameType>(safeInitial);
  const [playerCount, setPlayerCount] = useState<PracticePlayerCount>(3);
  const [sessionNonce, setSessionNonce] = useState(1);
  const [battle, setBattle] = useState<SeatBattle>(() =>
    buildPracticeBattle(safeInitial, 3, 1),
  );
  const [choices, setChoices] = useState<BattleChoice[]>([]);
  const [personalBests, setPersonalBests] = useState<PracticePersonalBests>(() =>
    loadPersonalBests(),
  );
  const [newRecordBanner, setNewRecordBanner] = useState<string | null>(null);

  const practiceParticipantNames = useMemo(() => {
    const map: Record<string, string> = { [PRACTICE_ME_ID]: 'あなた' };
    for (const r of RIVAL_POOL) map[r.id] = r.name;
    return map;
  }, []);

  const resetSession = useCallback(
    (nextGame: MiniGameType, nextCount: PracticePlayerCount) => {
      const nextNonce = Date.now() + Math.floor(Math.random() * 1000);
      setGameType(nextGame);
      setPlayerCount(nextCount);
      setSessionNonce(nextNonce);
      setBattle(buildPracticeBattle(nextGame, nextCount, nextNonce));
      setChoices([]);
      setNewRecordBanner(null);
    },
    [],
  );

  useEffect(() => {
    if (open) {
      const target = ACTIVE_MINI_GAME_TYPES.includes(initialGameType)
        ? initialGameType
        : MiniGameType.CHICKEN_STOP;
      resetSession(target, playerCount);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialGameType]);

  const dialogRef = useRef<HTMLDivElement>(null);
  useModalDialog({
    open,
    onClose,
    containerRef: dialogRef,
  });

  const activePracticeMatch =
    battle.matches.find((m) => m.matchId === battle.currentMatchId) ?? battle.matches[0] ?? null;
  const activePracticeSubRound = activePracticeMatch?.subRound ?? 1;
  const activePracticeDeadlineMs = activePracticeMatch?.deadlineMs ?? null;

  // Enforce the real overall match deadline in Practice Mode across all 5 active mini-games
  useEffect(() => {
    if (
      !open ||
      battle.status !== BattleStatus.IN_PROGRESS ||
      !activePracticeMatch ||
      activePracticeDeadlineMs === null
    ) {
      return;
    }

    const myAlreadySubmitted = choices.some(
      (c) =>
        c.battleId === battle.battleId &&
        c.matchId === activePracticeMatch.matchId &&
        c.subRound === activePracticeSubRound &&
        c.studentId === PRACTICE_ME_ID,
    );
    if (myAlreadySubmitted) return;

    const waitMs = Math.max(0, activePracticeDeadlineMs - Date.now());
    const timer = window.setTimeout(() => {
      const participantIds = activePracticeMatch.groupParticipantIds ?? battle.participantIds;
      const roundChoiceMap = new Map<string, BattleChoice>();
      const rivalChoices: BattleChoice[] = [];
      for (const pid of participantIds) {
        if (pid === PRACTICE_ME_ID) continue; // Timed out => unsubmitted
        const rc = generateRivalChoice(
          battle.gameType,
          battle.battleId,
          activePracticeMatch,
          pid,
          participantIds.length,
        );
        roundChoiceMap.set(pid, rc);
        rivalChoices.push(rc);
      }
      setChoices((prev) => [...prev, ...rivalChoices]);

      let result;
      if (battle.gameType === MiniGameType.CHICKEN_STOP) {
        result = resolveChickenStopGroupMatch({
          match: activePracticeMatch,
          participantIds,
          participantNames: practiceParticipantNames,
          choicesByStudentId: roundChoiceMap,
          timedOut: true,
        });
      } else if (battle.gameType === MiniGameType.UNIQUE_CARD) {
        result = resolveUniqueCardGroupMatch({
          match: activePracticeMatch,
          participantIds,
          participantNames: practiceParticipantNames,
          choicesByStudentId: roundChoiceMap,
          timedOut: true,
          maxConsecutiveDraws: 2,
          rpsTimeLimitSec: SCHEMA_LIMITS.UNIQUE_CARD_TIME_LIMIT_SEC,
          nowMs: Date.now(),
        });
      } else if (battle.gameType === MiniGameType.TIMER_STOP) {
        result = resolveTimerStopGroupMatch({
          match: activePracticeMatch,
          participantIds,
          participantNames: practiceParticipantNames,
          choicesByStudentId: roundChoiceMap,
          timedOut: true,
        });
      } else if (battle.gameType === MiniGameType.QUICK_DRAW) {
        result = resolveQuickDrawGroupMatch({
          match: activePracticeMatch,
          participantIds,
          participantNames: practiceParticipantNames,
          choicesByStudentId: roundChoiceMap,
          timedOut: true,
        });
      } else {
        const totalQ =
          activePracticeMatch.oddOneOutPuzzle?.questions.length ??
          SCHEMA_LIMITS.ODD_ONE_OUT_QUESTION_COUNT;
        result = resolveScoreSpeedGroupMatch({
          match: activePracticeMatch,
          participantIds,
          participantNames: practiceParticipantNames,
          choicesByStudentId: roundChoiceMap,
          timedOut: true,
          maxScore: totalQ,
          winResolution: MatchResolution.ODD_ONE_OUT_WIN,
        });
      }

      if (result.outcome === 'COMPLETED') {
        if (battle.gameType === MiniGameType.UNIQUE_CARD) {
          setPersonalBests((prev) => {
            const next = { ...prev, uniqueCurrentStreak: 0 };
            savePersonalBests(next);
            return next;
          });
        }
        setBattle((prev) => ({
          ...prev,
          status: BattleStatus.COMPLETED,
          winnerStudentId: result.updatedMatch.winnerId,
          currentMatchId: result.updatedMatch.matchId,
          matches: prev.matches.map((m) =>
            m.matchId === result.updatedMatch.matchId ? result.updatedMatch : m,
          ),
        }));
      } else if (result.outcome === 'REMATCH') {
        setBattle((prev) => ({
          ...prev,
          matches: prev.matches.map((m) =>
            m.matchId === result.updatedMatch.matchId ? result.updatedMatch : m,
          ),
        }));
      }
    }, waitMs);

    return () => window.clearTimeout(timer);
  }, [
    open,
    battle,
    activePracticeMatch,
    activePracticeSubRound,
    activePracticeDeadlineMs,
    choices,
    practiceParticipantNames,
  ]);

  if (!open) return null;

  const updatePersonalBest = (
    gt: MiniGameType,
    match: BattleMatch,
    payload: BattleChoicePayload,
    didWin: boolean,
  ) => {
    setPersonalBests((prev) => {
      const next: PracticePersonalBests = { ...prev };
      let recordMsg: string | null = null;

      if (gt === MiniGameType.CHICKEN_STOP && payload.chickenTenths != null) {
        if (
          payload.chickenTenths <= SCHEMA_LIMITS.CHICKEN_TARGET_TENTHS &&
          (prev.chickenBestTenths == null || payload.chickenTenths > prev.chickenBestTenths)
        ) {
          next.chickenBestTenths = payload.chickenTenths;
          recordMsg = `NEW RECORD! ${(payload.chickenTenths / 10).toFixed(1)}%`;
        }
      } else if (gt === MiniGameType.TIMER_STOP && payload.elapsedMs != null) {
        const targetMs = getMatchTimerTargetMs(match);
        const diffMs = Math.abs(payload.elapsedMs - targetMs);
        if (prev.timerBestDiffMs == null || diffMs < prev.timerBestDiffMs) {
          next.timerBestDiffMs = diffMs;
          recordMsg = `NEW RECORD! 誤差 ±${(diffMs / 1000).toFixed(2)}秒`;
        }
      } else if (gt === MiniGameType.QUICK_DRAW && payload.elapsedMs != null) {
        if (
          payload.elapsedMs < SCHEMA_LIMITS.QUICK_DRAW_FALSE_START_MS &&
          (prev.quickDrawBestMs == null || payload.elapsedMs < prev.quickDrawBestMs)
        ) {
          next.quickDrawBestMs = payload.elapsedMs;
          recordMsg = `NEW RECORD! ${(payload.elapsedMs / 1000).toFixed(3)}秒`;
        }
      } else if (gt === MiniGameType.ODD_ONE_OUT && payload.elapsedMs != null) {
        const totalQ =
          match.oddOneOutPuzzle?.questions.length ?? SCHEMA_LIMITS.ODD_ONE_OUT_QUESTION_COUNT;
        if (
          payload.memoryScore === totalQ &&
          (prev.oddOneOutBestMs == null || payload.elapsedMs < prev.oddOneOutBestMs)
        ) {
          next.oddOneOutBestMs = payload.elapsedMs;
          recordMsg = `NEW RECORD! ${(payload.elapsedMs / 1000).toFixed(2)}秒`;
        }
      } else if (gt === MiniGameType.UNIQUE_CARD) {
        const streak = didWin ? (prev.uniqueCurrentStreak ?? 0) + 1 : 0;
        next.uniqueCurrentStreak = streak;
        if (streak > (prev.uniqueBestStreak ?? 0)) {
          next.uniqueBestStreak = streak;
          recordMsg = `NEW RECORD! ${streak}連勝達成！`;
        }
      }

      savePersonalBests(next);
      if (recordMsg) {
        setNewRecordBanner(recordMsg);
      }
      return next;
    });
  };

  const handleSubmitPracticeChoice = async (
    matchId: string,
    subRound: number,
    payload: BattleChoicePayload,
  ) => {
    const activeMatch = battle.matches.find((m) => m.matchId === matchId) ?? battle.matches[0];
    if (!activeMatch) return;

    const myChoice: BattleChoice = {
      id: `${battle.battleId}_${matchId}_${subRound}_${PRACTICE_ME_ID}`,
      battleId: battle.battleId,
      matchId,
      subRound,
      studentId: PRACTICE_ME_ID,
      uid: PRACTICE_ME_ID,
      ...payload,
      submittedAtMs: Date.now(),
    };

    const participantIds = activeMatch.groupParticipantIds ?? battle.participantIds;

    const roundChoiceMap = new Map<string, BattleChoice>();
    roundChoiceMap.set(PRACTICE_ME_ID, myChoice);
    const rivalChoices: BattleChoice[] = [];
    for (const pid of participantIds) {
      if (pid === PRACTICE_ME_ID) continue;
      const rc = generateRivalChoice(
        battle.gameType,
        battle.battleId,
        activeMatch,
        pid,
        participantIds.length,
      );
      roundChoiceMap.set(pid, rc);
      rivalChoices.push(rc);
    }

    setChoices((prev) => [...prev, myChoice, ...rivalChoices]);

    await new Promise((resolve) => setTimeout(resolve, 260));

    let result;
    if (battle.gameType === MiniGameType.CHICKEN_STOP) {
      result = resolveChickenStopGroupMatch({
        match: activeMatch,
        participantIds,
        participantNames: practiceParticipantNames,
        choicesByStudentId: roundChoiceMap,
        timedOut: false,
      });
    } else if (battle.gameType === MiniGameType.UNIQUE_CARD) {
      result = resolveUniqueCardGroupMatch({
        match: activeMatch,
        participantIds,
        participantNames: practiceParticipantNames,
        choicesByStudentId: roundChoiceMap,
        timedOut: false,
        maxConsecutiveDraws: 2,
        rpsTimeLimitSec: SCHEMA_LIMITS.UNIQUE_CARD_TIME_LIMIT_SEC,
        nowMs: Date.now(),
      });
    } else if (battle.gameType === MiniGameType.TIMER_STOP) {
      result = resolveTimerStopGroupMatch({
        match: activeMatch,
        participantIds,
        participantNames: practiceParticipantNames,
        choicesByStudentId: roundChoiceMap,
        timedOut: false,
      });
    } else if (battle.gameType === MiniGameType.QUICK_DRAW) {
      result = resolveQuickDrawGroupMatch({
        match: activeMatch,
        participantIds,
        participantNames: practiceParticipantNames,
        choicesByStudentId: roundChoiceMap,
        timedOut: false,
      });
    } else {
      const totalQ =
        activeMatch.oddOneOutPuzzle?.questions.length ?? SCHEMA_LIMITS.ODD_ONE_OUT_QUESTION_COUNT;
      result = resolveScoreSpeedGroupMatch({
        match: activeMatch,
        participantIds,
        participantNames: practiceParticipantNames,
        choicesByStudentId: roundChoiceMap,
        timedOut: false,
        maxScore: totalQ,
        winResolution: MatchResolution.ODD_ONE_OUT_WIN,
      });
    }

    if (result.outcome === 'COMPLETED') {
      const didWin = result.updatedMatch.winnerId === PRACTICE_ME_ID;
      updatePersonalBest(battle.gameType, activeMatch, payload, didWin);
      setBattle((prev) => ({
        ...prev,
        status: BattleStatus.COMPLETED,
        winnerStudentId: result.updatedMatch.winnerId,
        currentMatchId: result.updatedMatch.matchId,
        matches: prev.matches.map((m) =>
          m.matchId === result.updatedMatch.matchId ? result.updatedMatch : m,
        ),
      }));
    } else if (result.outcome === 'REMATCH') {
      setBattle((prev) => ({
        ...prev,
        matches: prev.matches.map((m) =>
          m.matchId === result.updatedMatch.matchId ? result.updatedMatch : m,
        ),
      }));
    }
  };

  const currentIdx = ACTIVE_MINI_GAME_TYPES.indexOf(gameType);
  const nextGameType =
    ACTIVE_MINI_GAME_TYPES[(currentIdx + 1) % ACTIVE_MINI_GAME_TYPES.length];
  const isFinished = battle.status === BattleStatus.COMPLETED;
  const pbLabel = formatPersonalBestLabel(gameType, personalBests);

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="modal-backdrop-enter fixed inset-0 z-50 bg-[#10243E]/45 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="minigame-practice-title"
      data-testid="minigame-practice-modal"
      onClick={onClose}
    >
      <div
        className="modal-panel-enter w-full max-w-xl bg-[#F3F8FC] rounded-2xl surface-elevated overflow-hidden my-auto max-h-[96dvh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="bg-white border-b border-[#10243E]/[0.07] px-4 py-3 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#F3F8FC] border border-[#10243E]/[0.07] text-[#10243E] flex items-center justify-center shrink-0">
              <Gamepad2 className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="minigame-practice-title" className="font-display text-sm sm:text-base font-bold text-[#10243E] leading-tight truncate">
                ミニゲーム試しプレイ
              </h2>
              <p className="text-[11px] text-[#576E85] truncate">
                本番と同じルール・時間制限で5種を体験できます
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="試しプレイを閉じる"
            className="pressable min-w-[44px] min-h-[44px] rounded-xl text-[#10243E] hover:bg-[#E9F3FA] flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Practice Arena Body */}
        <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-3.5 space-y-3">
          {/* 5-Game Clip-Path Sliding Switcher Strip */}
          <ClipSlideTabs
            scrollable
            ariaLabel="ミニゲーム切替"
            value={gameType}
            onChange={(gt) => resetSession(gt, playerCount)}
            containerClassName="bg-white border border-[#10243E]/[0.07] rounded-xl p-1"
            inactiveClassName="text-[#4A627A] hover:text-[#10243E]"
            activeOverlayClassName="bg-[#10243E] text-white"
            itemClassName="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-bold"
            clipRadiusPx={8}
            items={ACTIVE_MINI_GAME_TYPES.map((gt) => ({
              value: gt,
              label: (
                <>
                  <PracticeGameIcon gameType={gt} className="w-3.5 h-3.5 shrink-0" />
                  <span>{MINI_GAME_SHORT_LABELS[gt]}</span>
                </>
              ),
            }))}
          />

          {/* Compact Player Count & Personal Best Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
            <div className="flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#10243E] shrink-0" aria-hidden="true" />
              <span className="font-bold text-[#4A627A] whitespace-nowrap">対戦人数</span>
              <ClipSlideTabs
                role="radiogroup"
                itemRole="radio"
                ariaLabel="対戦人数"
                value={playerCount}
                onChange={(cnt) => resetSession(gameType, cnt)}
                containerClassName="bg-white border border-[#10243E]/[0.07] rounded-xl p-1"
                inactiveClassName="text-[#4A627A] hover:text-[#10243E]"
                activeOverlayClassName="bg-[#0070C9] text-white"
                itemClassName="min-h-[36px] min-w-[44px] px-2.5 rounded-lg text-xs font-bold tabular-nums"
                clipRadiusPx={8}
                items={PRACTICE_PLAYER_COUNTS.map((cnt) => ({
                  value: cnt,
                  label: `${cnt}人`,
                }))}
              />
            </div>

            {pbLabel && (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-[#10243E] tabular-nums whitespace-nowrap">
                <Trophy className="w-3.5 h-3.5 text-[#10243E] shrink-0" aria-hidden="true" />
                {pbLabel}
              </span>
            )}
          </div>

          {newRecordBanner && (
            <div className="rounded-xl bg-[#FFD000] text-[#10243E] px-3 py-2 flex items-center justify-center gap-1.5 font-display font-bold text-xs sm:text-sm">
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{newRecordBanner}</span>
            </div>
          )}

          {/* Real Student Mini-Game Component */}
          <StudentBattleArena
            key={`${gameType}_${playerCount}_${sessionNonce}`}
            battle={battle}
            myStudentId={PRACTICE_ME_ID}
            myChoices={choices}
            participantNames={practiceParticipantNames}
            onSubmitChoice={handleSubmitPracticeChoice}
          />
        </div>

        {/* Sticky Footer */}
        <div className="bg-white border-t border-[#10243E]/[0.07] px-3 sm:px-4 py-2.5 grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              playTapSound();
              resetSession(gameType, playerCount);
            }}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-colors ${
              isFinished
                ? 'toy-btn-blue'
                : 'pressable bg-[#E9F3FA] hover:bg-[#D6ECFB] text-[#10243E]'
            }`}
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            <span>もう1回</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playTapSound();
              resetSession(nextGameType, playerCount);
            }}
            className="pressable inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#10243E] hover:bg-[#1C375A] text-white text-xs sm:text-sm font-bold min-w-0 whitespace-nowrap transition-colors"
          >
            <span className="truncate">次：{MINI_GAME_SHORT_LABELS[nextGameType]}</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </div>
    </div>
  );
}
