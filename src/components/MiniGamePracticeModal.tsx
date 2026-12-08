import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Crown,
  Eye,
  Flame,
  Gamepad2,
  RotateCcw,
  Timer,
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
  BattleStatus,
  MatchResolution,
  MINI_GAME_SHORT_LABELS,
  MiniGameType,
  SCHEMA_LIMITS,
  SeatBattle,
} from '../engine/types';
import { StudentBattleArena } from './student/StudentBattleArena';
import { playTapSound } from '../utils/sound';

interface Props {
  open: boolean;
  initialGameType?: MiniGameType;
  onClose: () => void;
}

const PRACTICE_ME_ID = 'practice_me';
const RIVAL_POOL = [
  { id: 'rival_1', name: 'りく（CPU）' },
  { id: 'rival_2', name: 'さくら（CPU）' },
  { id: 'rival_3', name: 'はると（CPU）' },
] as const;

interface GameMeta {
  headline: string;
  subline: string;
  note: string;
  activeClass: string;
  accentBg: string;
}

const PRACTICE_GAME_META: Record<MiniGameType, GameMeta> = {
  [MiniGameType.CHICKEN_STOP]: {
    headline: '100.0%を超えずに、いちばんギリギリで止めろ！',
    subline: '約8秒 · 全員一斉 · 度胸勝負',
    note: '対戦ごとにスピードが変化！80%から一気に加速し、100.0%を超えるとドボン',
    activeClass: 'toy-btn-orange',
    accentBg: 'bg-[#FFF4BF] text-[#9A3D00]',
  },
  [MiniGameType.UNIQUE_CARD]: {
    headline: '誰とも被らずに、いちばん大きい数字を出せ！',
    subline: '約10秒 · 全員一斉 · 読み合い心理戦',
    note: '3人以上は「被りなし最高数字」、2人対戦は「大きい数字（ただし1は6に勝つ！）」が勝ち',
    activeClass: 'toy-btn-sun',
    accentBg: 'bg-[#FFF4BF] text-[#9A3D00]',
  },
  [MiniGameType.TIMER_STOP]: {
    headline: '途中から消えるタイマーを、5.00秒ピッタリで止めろ！',
    subline: '約10秒 · 全員一斉 · 体内時計勝負',
    note: '2.00秒で表示が隠れます。5.00秒にいちばん近い人の勝ち（±0.10秒以内で神精度！）',
    activeClass: 'toy-btn-blue',
    accentBg: 'bg-[#D6F0FF] text-[#005EA8]',
  },
  [MiniGameType.QUICK_DRAW]: {
    headline: '合図が出た瞬間に、誰よりも速くタップせよ！',
    subline: '約8秒 · 全員一斉 · 反射神経勝負',
    note: '合図の前に押すと一発でフライング失敗！合図後の反応速度（0.001秒単位）で決着',
    activeClass: 'toy-btn-berry',
    accentBg: 'bg-[#FFE0E9] text-[#A6143C]',
  },
  [MiniGameType.ODD_ONE_OUT]: {
    headline: '1つだけ違うイラストを3問連続で最速タップ！',
    subline: '約12秒 · 全員一斉 · 観察スピード勝負',
    note: '3×3 → 4×4 → 4×4決勝へ進化！誤タップは+0.5秒ペナルティ、全問最速クリアの勝ち',
    activeClass: 'toy-btn-mint',
    accentBg: 'bg-[#D2FAEE] text-[#006B56]',
  },
  // Legacy types fall back cleanly
  [MiniGameType.RPS]: {
    headline: 'じゃんけん勝負！',
    subline: '旧形式',
    note: '',
    activeClass: 'toy-btn-blue',
    accentBg: 'bg-[#EAF7FF] text-[#10243E]',
  },
  [MiniGameType.NUMBER_CARD]: {
    headline: '数字カード勝負！',
    subline: '旧形式',
    note: '',
    activeClass: 'toy-btn-blue',
    accentBg: 'bg-[#EAF7FF] text-[#10243E]',
  },
  [MiniGameType.MEMORY_GRID]: {
    headline: '記憶力対決！',
    subline: '旧形式',
    note: '',
    activeClass: 'toy-btn-blue',
    accentBg: 'bg-[#EAF7FF] text-[#10243E]',
  },
};

function PracticeGameIcon({ gameType, className = 'w-4 h-4' }: { gameType: MiniGameType; className?: string }) {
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

function buildPracticeBattle(gameType: MiniGameType, playerCount: 2 | 3 | 4, nonce: number): SeatBattle {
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
  matchId: string,
  subRound: number,
  rivalId: string,
): BattleChoice {
  const now = Date.now();
  const base = {
    id: `${battleId}_${matchId}_${subRound}_${rivalId}`,
    battleId,
    matchId,
    subRound,
    studentId: rivalId,
    uid: rivalId,
    submittedAtMs: now,
  };

  if (gameType === MiniGameType.CHICKEN_STOP) {
    // 80% safe (76.0%..99.2%), 20% dramatic burst (100.5%..105.5%)
    const isBurst = Math.random() < 0.2;
    const chickenTenths = isBurst
      ? 1005 + Math.floor(Math.random() * 50)
      : 760 + Math.floor(Math.random() * 233);
    return { ...base, chickenTenths };
  }

  if (gameType === MiniGameType.UNIQUE_CARD) {
    // Weighted toward mid-high cards (3..6) with occasional cheeky 1 or 2
    const pool = [1, 2, 3, 4, 4, 5, 5, 6, 6];
    const cardNumber = pool[Math.floor(Math.random() * pool.length)];
    return { ...base, cardNumber };
  }

  if (gameType === MiniGameType.TIMER_STOP) {
    // Realistic human spread around 5000ms (±650ms)
    const offset = Math.round((Math.random() - 0.5) * 1300);
    return { ...base, elapsedMs: Math.max(2500, 5000 + offset) };
  }

  if (gameType === MiniGameType.QUICK_DRAW) {
    // 12% dramatic false start, otherwise realistic 215ms..430ms human reactions
    if (Math.random() < 0.12) {
      return { ...base, elapsedMs: SCHEMA_LIMITS.QUICK_DRAW_FALSE_START_MS };
    }
    const elapsedMs = 215 + Math.floor(Math.random() * 215);
    return { ...base, elapsedMs };
  }

  // ODD_ONE_OUT: everyone clears all 3 stages (3x3 -> 4x4 -> 4x4), racing on total time + occasional +0.5s mistake
  const mistakes = Math.random() < 0.3 ? 1 : 0;
  const elapsedMs = 3100 + Math.floor(Math.random() * 3400) + mistakes * SCHEMA_LIMITS.ODD_ONE_OUT_PENALTY_MS;
  return { ...base, memoryScore: SCHEMA_LIMITS.ODD_ONE_OUT_QUESTION_COUNT, elapsedMs };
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
  const [playerCount, setPlayerCount] = useState<2 | 3 | 4>(3);
  const [sessionNonce, setSessionNonce] = useState(1);
  const [battle, setBattle] = useState<SeatBattle>(() =>
    buildPracticeBattle(safeInitial, 3, 1),
  );
  const [choices, setChoices] = useState<BattleChoice[]>([]);

  const resetSession = useCallback(
    (nextGame: MiniGameType, nextCount: 2 | 3 | 4) => {
      const nextNonce = Date.now() + Math.floor(Math.random() * 1000);
      setGameType(nextGame);
      setPlayerCount(nextCount);
      setSessionNonce(nextNonce);
      setBattle(buildPracticeBattle(nextGame, nextCount, nextNonce));
      setChoices([]);
    },
    [],
  );

  // Sync initialGameType whenever modal opens
  useEffect(() => {
    if (open) {
      const target = ACTIVE_MINI_GAME_TYPES.includes(initialGameType)
        ? initialGameType
        : MiniGameType.CHICKEN_STOP;
      resetSession(target, playerCount);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialGameType]);

  // Escape key to close
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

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
    const participantNames: Record<string, string> = { [PRACTICE_ME_ID]: 'あなた' };
    for (const r of RIVAL_POOL) participantNames[r.id] = r.name;

    const roundChoiceMap = new Map<string, BattleChoice>();
    roundChoiceMap.set(PRACTICE_ME_ID, myChoice);
    const rivalChoices: BattleChoice[] = [];
    for (const pid of participantIds) {
      if (pid === PRACTICE_ME_ID) continue;
      const rc = generateRivalChoice(battle.gameType, battle.battleId, matchId, subRound, pid);
      roundChoiceMap.set(pid, rc);
      rivalChoices.push(rc);
    }

    setChoices((prev) => [...prev, myChoice, ...rivalChoices]);

    // Brief dramatic beat (280ms) before revealing AI rivals & official podium
    await new Promise((resolve) => setTimeout(resolve, 280));

    let result;
    if (battle.gameType === MiniGameType.CHICKEN_STOP) {
      result = resolveChickenStopGroupMatch({
        match: activeMatch,
        participantIds,
        participantNames,
        choicesByStudentId: roundChoiceMap,
        timedOut: false,
      });
    } else if (battle.gameType === MiniGameType.UNIQUE_CARD) {
      result = resolveUniqueCardGroupMatch({
        match: activeMatch,
        participantIds,
        participantNames,
        choicesByStudentId: roundChoiceMap,
        timedOut: false,
        maxConsecutiveDraws: 2,
        rpsTimeLimitSec: 30,
        nowMs: Date.now(),
      });
    } else if (battle.gameType === MiniGameType.TIMER_STOP) {
      result = resolveTimerStopGroupMatch({
        match: activeMatch,
        participantIds,
        participantNames,
        choicesByStudentId: roundChoiceMap,
        timedOut: false,
      });
    } else if (battle.gameType === MiniGameType.QUICK_DRAW) {
      result = resolveQuickDrawGroupMatch({
        match: activeMatch,
        participantIds,
        participantNames,
        choicesByStudentId: roundChoiceMap,
        timedOut: false,
      });
    } else {
      result = resolveScoreSpeedGroupMatch({
        match: activeMatch,
        participantIds,
        participantNames,
        choicesByStudentId: roundChoiceMap,
        timedOut: false,
        maxScore: SCHEMA_LIMITS.ODD_ONE_OUT_QUESTION_COUNT,
        winResolution: MatchResolution.ODD_ONE_OUT_WIN,
      });
    }

    if (result.outcome === 'COMPLETED') {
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
      // Unique Card all-collision rematch!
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
  const meta = PRACTICE_GAME_META[gameType];
  const isFinished = battle.status === BattleStatus.COMPLETED;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#10243E]/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="ミニゲーム試しプレイ"
      data-testid="minigame-practice-modal"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[#FAFDFE] rounded-3xl surface-elevated overflow-hidden my-auto max-h-[94vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="bg-white px-5 py-4 flex items-center justify-between gap-3 shrink-0 shadow-[0_2px_10px_rgba(16,36,62,0.05)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#FFD000] text-[#10243E] flex items-center justify-center shrink-0 shadow-[0_3px_0_#D99B00]">
              <Gamepad2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#10243E] leading-tight truncate">
                ミニゲーム試しプレイ
              </h2>
              <p className="text-xs text-[#7A90A6] truncate">
                本番とまったく同じ操作感で5種類のゲームを体験できます（保存はされません）
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="試しプレイを閉じる"
            className="w-10 h-10 rounded-2xl bg-[#EAF7FF] text-[#4A627A] hover:bg-[#D6F0FF] hover:text-[#10243E] flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Practice Arena Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {/* 5-Game Switcher Strip */}
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="ミニゲーム切替">
            {ACTIVE_MINI_GAME_TYPES.map((gt) => {
              const selected = gt === gameType;
              const gtMeta = PRACTICE_GAME_META[gt];
              return (
                <button
                  key={gt}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    playTapSound();
                    resetSession(gt, playerCount);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all whitespace-nowrap ${
                    selected
                      ? gtMeta.activeClass
                      : 'bg-white text-[#4A627A] shadow-[0_2px_0_#CFE3F2] hover:bg-[#EAF7FF] hover:text-[#10243E]'
                  }`}
                >
                  <PracticeGameIcon gameType={gt} className="w-3.5 h-3.5 shrink-0" />
                  <span>{MINI_GAME_SHORT_LABELS[gt]}</span>
                </button>
              );
            })}
          </div>

          {/* 3-Level Copy Hierarchy Rule Card + Player Count Switcher */}
          <div className={`rounded-2xl p-4 space-y-2 ${meta.accentBg}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-0.5 flex-1 min-w-0">
                {/* Lv.1 Strong */}
                <div className="font-display text-base sm:text-lg font-extrabold text-[#10243E] leading-snug">
                  {meta.headline}
                </div>
                {/* Lv.2 Medium */}
                <div className="text-xs font-bold opacity-90">{meta.subline}</div>
              </div>

              {/* Rival Count Toggle */}
              <div className="flex items-center gap-1 p-1 bg-white/75 rounded-xl shrink-0">
                <Users className="w-3.5 h-3.5 text-[#4A627A] ml-1" />
                {([2, 3, 4] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => {
                      playTapSound();
                      resetSession(gameType, cnt);
                    }}
                    className={`px-2 py-1 rounded-lg text-[11px] font-extrabold transition-colors whitespace-nowrap ${
                      playerCount === cnt
                        ? 'bg-[#0095FF] text-white'
                        : 'text-[#4A627A] hover:text-[#10243E]'
                    }`}
                  >
                    {cnt}人
                  </button>
                ))}
              </div>
            </div>
            {/* Lv.3 Quiet */}
            <p className="text-[11px] font-semibold text-[#4A627A] leading-relaxed">
              {meta.note}
            </p>
          </div>

          {/* Real Student Mini-Game Component! */}
          <StudentBattleArena
            key={`${gameType}_${playerCount}_${sessionNonce}`}
            battle={battle}
            myStudentId={PRACTICE_ME_ID}
            myChoices={choices}
            onSubmitChoice={handleSubmitPracticeChoice}
          />
        </div>

        {/* Sticky Practice Action Footer */}
        <div className="bg-white px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-2.5 shrink-0 shadow-[0_-4px_16px_rgba(16,36,62,0.06)]">
          <button
            type="button"
            onClick={() => {
              playTapSound();
              resetSession(gameType, playerCount);
            }}
            className={`inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-2xl text-sm font-extrabold ${
              isFinished ? 'toy-btn-blue flex-1 sm:flex-none' : 'toy-btn-white'
            }`}
          >
            <RotateCcw className="w-4 h-4" />
            もう1回プレイ
          </button>

          <button
            type="button"
            onClick={() => {
              playTapSound();
              resetSession(nextGameType, playerCount);
            }}
            className="toy-btn-sun inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-2xl text-sm font-extrabold flex-1 sm:flex-none whitespace-nowrap"
          >
            <span>次は「{MINI_GAME_SHORT_LABELS[nextGameType]}」</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
