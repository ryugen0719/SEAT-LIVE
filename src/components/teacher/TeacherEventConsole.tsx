import { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useModalDialog } from '../../hooks/useModalDialog';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowUpDown,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  Shuffle,
  Lock,
  XCircle,
  RefreshCw,
  Download,
  Smartphone,
  Swords,
  QrCode,
  Monitor,
  Maximize2,
  UserPlus,
  Trash2,
  Clock,
  Plus,
  SlidersHorizontal,
  ChevronDown,
} from 'lucide-react';
import { verifyDataIntegrity } from '../../engine/allocation';
import { areAllActiveMatchChoicesSubmitted, isGiantKilling } from '../../engine/rps';
import {
  getRoundDecisionAdvice,
  isAttendanceEditable,
  isEventReadOnly,
} from '../../engine/stateMachine';
import {
  ACTIVE_MINI_GAME_MODES,
  ASSIGNMENT_TYPE_LABELS,
  AssignmentType,
  AttendanceStatus,
  BattleStatus,
  EVENT_STATUS_LABELS,
  EventSeat,
  EventStatus,
  getCurrentRoundNumber,
  getRoundMiniGameMode,
  GroupMatchResultEntry,
  hasParticipantSubmittedRound,
  isBattleStatus,
  isGroupMiniGame,
  isPreferenceStatus,
  BattleMatch,
  getMatchTimerTargetMs,
  MatchResolution,
  MINI_GAME_LABELS,
  MINI_GAME_MODE_LABELS,
  MiniGameMode,
  MiniGameType,
  normalizeStudentNumberInput,
  ParticipantStatus,
  RegistrationMode,
  RoundMiniGames,
  RoundNumber,
  RPS_HAND_LABELS,
  SCHEMA_LIMITS,
} from '../../engine/types';
import { EventBundle, SeatLiveRepository } from '../../services/storeTypes';
import { computeClassAwards } from '../../utils/battleReveal';
import { formatUserErrorMessage } from '../../utils/errorFormat';
import { ClassAwardsPanel } from '../ClassAwardsPanel';
import { CountdownTimer } from '../CountdownTimer';
import { HoldConfirmButton, MorphStateLabel } from '../MotionPrimitives';
import { PhaseProgressBar } from '../PhaseProgressBar';
import { SeatBattleOverlay, SeatMap } from '../SeatMap';
import { FinalRandomRouletteModal, RandomRevealItem } from './FinalRandomRouletteModal';
import { QrSpotlightModal } from './QrSpotlightModal';
import { ProjectorStageModal } from './ProjectorStageModal';
import { copyTextToClipboard } from '../../utils/clipboard';
import { playConfirmSound, playTapSound, playWinSound } from '../../utils/sound';

interface Props {
  repo: SeatLiveRepository;
  eventId: string;
  teacherUid: string;
  onBack: () => void;
  onOpenStudentPreview?: (joinCode: string) => void;
  demoActiveStudentId?: string | null;
}

function formatGroupResultScore(
  gameType: MiniGameType,
  entry: GroupMatchResultEntry,
  match?: BattleMatch | null,
): string {
  if (!entry.submitted) return '未提出';
  if (gameType === MiniGameType.CHICKEN_STOP && entry.chickenTenths != null) {
    const pct = `${(entry.chickenTenths / 10).toFixed(1)}%`;
    return entry.isBurst ? `ドボン ${pct}` : `${pct}（セーフ）`;
  }
  if (gameType === MiniGameType.UNIQUE_CARD && entry.cardNumber != null) {
    const tag = entry.isGiantKilling
      ? '下剋上！'
      : entry.wonByTiebreak
        ? '抽選'
        : entry.isUniqueCard
          ? '単独'
          : '被り';
    return `カード［${entry.cardNumber}］${tag}`;
  }
  if (gameType === MiniGameType.TIMER_STOP && entry.elapsedMs != null) {
    const targetMs = getMatchTimerTargetMs(match);
    const sign = entry.elapsedMs >= targetMs ? '+' : '-';
    const diff = (Math.abs(entry.elapsedMs - targetMs) / 1000).toFixed(2);
    return `${(entry.elapsedMs / 1000).toFixed(2)}秒（誤差 ${sign}${diff}秒）`;
  }
  if (gameType === MiniGameType.QUICK_DRAW && entry.elapsedMs != null) {
    if (entry.isBurst || entry.elapsedMs >= SCHEMA_LIMITS.QUICK_DRAW_FALSE_START_MS) {
      return `フライング失敗${entry.wonByTiebreak ? '（抽選勝）' : ''}`;
    }
    return `${(entry.elapsedMs / 1000).toFixed(3)}秒`;
  }
  if (gameType === MiniGameType.ODD_ONE_OUT) {
    const totalQ =
      match?.oddOneOutPuzzle?.questions.length ?? SCHEMA_LIMITS.ODD_ONE_OUT_QUESTION_COUNT;
    return `${entry.memoryScore ?? 0} / ${totalQ}問${
      entry.elapsedMs != null ? ` (${(entry.elapsedMs / 1000).toFixed(2)}秒)` : ''
    }`;
  }
  return `${entry.memoryScore ?? 0} / ${SCHEMA_LIMITS.MEMORY_QUESTION_COUNT}問${
    entry.elapsedMs != null ? ` (${(entry.elapsedMs / 1000).toFixed(1)}秒)` : ''
  }`;
}

export function TeacherEventConsole({
  repo,
  eventId,
  teacherUid,
  onBack,
  onOpenStudentPreview,
  demoActiveStudentId,
}: Props) {
  const [bundle, setBundle] = useState<EventBundle | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'participants' | 'battles'>('overview');
  const [adjustingStudentId, setAdjustingStudentId] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [showQrSpotlight, setShowQrSpotlight] = useState(false);
  const [showProjectorMode, setShowProjectorMode] = useState(false);
  const [flipSeatMap, setFlipSeatMap] = useState(false);
  const [manualNumber, setManualNumber] = useState('');
  const [manualName, setManualName] = useState('');
  const [rouletteItems, setRouletteItems] = useState<RandomRevealItem[] | null>(null);
  const [showRoundConfigMobile, setShowRoundConfigMobile] = useState(false);
  const [nextRoundGameOverride, setNextRoundGameOverride] = useState<MiniGameMode | null>(null);

  const resolvingMatchesRef = useRef<Set<string>>(new Set());
  const pendingRoulettePrevIdsRef = useRef<Set<string> | null>(null);
  const cancelDialogRef = useRef<HTMLDivElement>(null);

  useModalDialog({
    open: confirmCancel,
    onClose: () => setConfirmCancel(false),
    containerRef: cancelDialogRef,
  });

  useEffect(() => {
    return repo.subscribeEventBundle(
      eventId,
      'teacher',
      teacherUid,
      (data) => setBundle(data),
      (err) => setError(formatUserErrorMessage(err, 'イベント情報の取得に失敗しました。')),
    );
  }, [repo, eventId, teacherUid]);

  useEffect(() => {
    const st = bundle?.event?.status;
    if (st === EventStatus.FINAL_REVIEW || st === EventStatus.COMPLETED) {
      setActiveTab('overview');
    }
  }, [bundle?.event?.status]);

  // Host auto-resolution engine: ONLY triggers when 100% of match participants submit (ZERO auto-forfeit)
  useEffect(() => {
    if (!bundle?.event) return;
    if (!isBattleStatus(bundle.event.status)) {
      return;
    }

    for (const battle of bundle.battles) {
      if (battle.status === BattleStatus.COMPLETED || !battle.currentMatchId) continue;
      const activeMatch = battle.matches.find((m) => m.matchId === battle.currentMatchId);
      if (!activeMatch) continue;

      const allReady = areAllActiveMatchChoicesSubmitted(battle, activeMatch, bundle.choices);
      const lockKey = `${battle.battleId}_${activeMatch.matchId}_${activeMatch.subRound}`;
      if (allReady && !resolvingMatchesRef.current.has(lockKey)) {
        resolvingMatchesRef.current.add(lockKey);
        void repo
          .resolveBattleMatch(eventId, battle.battleId, false)
          .catch((err) => setError(formatUserErrorMessage(err, 'ミニゲームの自動判定で通信エラーが発生しました。')))
          .finally(() => {
            setTimeout(() => resolvingMatchesRef.current.delete(lockKey), 800);
          });
      }
    }
  }, [bundle, eventId, repo]);

  // Automatic overall deadline timeout watcher for ALL active mini-game battles (unsubmitted = forfeit)
  useEffect(() => {
    if (!bundle?.event) return;
    if (!isBattleStatus(bundle.event.status)) {
      return;
    }

    const activeDeadlineBattles = bundle.battles.filter((b) => {
      if (b.status === BattleStatus.COMPLETED) {
        return false;
      }
      const activeMatch = b.matches.find((m) => m.matchId === b.currentMatchId);
      return Boolean(activeMatch && activeMatch.deadlineMs != null);
    });

    if (activeDeadlineBattles.length === 0) return;

    const checkDeadlines = () => {
      const now = Date.now();
      for (const battle of activeDeadlineBattles) {
        const activeMatch = battle.matches.find((m) => m.matchId === battle.currentMatchId);
        if (!activeMatch || activeMatch.deadlineMs == null) continue;
        if (now < activeMatch.deadlineMs) continue;

        const timeoutLockKey = `${battle.battleId}_${activeMatch.matchId}_${activeMatch.subRound}_timeout`;
        if (resolvingMatchesRef.current.has(timeoutLockKey)) continue;
        resolvingMatchesRef.current.add(timeoutLockKey);
        void repo
          .resolveBattleMatch(eventId, battle.battleId, true)
          .catch((err) =>
            setError(
              formatUserErrorMessage(err, '制限時間による自動集計で通信エラーが発生しました。'),
            ),
          )
          .finally(() => {
            setTimeout(() => resolvingMatchesRef.current.delete(timeoutLockKey), 1500);
          });
      }
    };

    checkDeadlines();
    const intervalId = window.setInterval(checkDeadlines, 500);
    return () => window.clearInterval(intervalId);
  }, [bundle, eventId, repo]);

  const integrity = useMemo(() => {
    if (!bundle) return null;
    return verifyDataIntegrity({
      participants: bundle.participants,
      seats: bundle.seats,
      assignments: bundle.assignments,
    });
  }, [bundle]);

  const classAwards = useMemo(() => {
    if (!bundle?.event || bundle.event.status !== EventStatus.COMPLETED) return [];
    const present = bundle.participants.filter((p) => p.attendance === AttendanceStatus.PRESENT);
    return computeClassAwards({
      battles: bundle.battles,
      assignments: bundle.assignments,
      cheers: bundle.cheers,
      participants: present,
    });
  }, [bundle]);

  // Launch dramatic Final Random Roulette modal as soon as newly randomized assignments sync in
  useEffect(() => {
    const prevIds = pendingRoulettePrevIdsRef.current;
    if (!prevIds || !bundle) return;
    const newlyRandom = bundle.assignments.filter(
      (a) => !prevIds.has(a.studentId) && a.assignmentType === AssignmentType.RANDOM,
    );
    if (newlyRandom.length === 0) return;

    const nameMap = new Map(bundle.participants.map((p) => [p.studentId, p.displayName]));
    const items: RandomRevealItem[] = newlyRandom.map((a) => ({
      studentId: a.studentId,
      displayName: nameMap.get(a.studentId) ?? a.studentId,
      seatLabel: a.seatLabel,
    }));
    pendingRoulettePrevIdsRef.current = null;
    setRouletteItems(items);
  }, [bundle]);

  const runAction = async (label: string, fn: () => Promise<void>) => {
    if (busyAction) return;
    setError(null);
    setNotice(null);
    setBusyAction(label);
    try {
      await fn();
    } catch (err) {
      setError(formatUserErrorMessage(err, '操作に失敗しました。もう一度お試しください。'));
    } finally {
      setBusyAction(null);
    }
  };

  if (!bundle || !bundle.event) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-12">
        <div className="surface-card rounded-3xl p-8 text-center text-sm text-[#4A627A]">
          イベント情報を読み込んでいます...
        </div>
      </div>
    );
  }

  const { event, participants, seats, battles, assignments, preferences, choices } = bundle;
  const presentParticipants = participants.filter((p) => p.attendance === AttendanceStatus.PRESENT);
  const absentParticipants = participants.filter((p) => p.attendance === AttendanceStatus.ABSENT);
  const joinedCount = presentParticipants.filter(
    (p) => p.participantStatus === ParticipantStatus.JOINED,
  ).length;
  const assignedStudentIds = new Set(assignments.map((a) => a.studentId));
  const unassignedPresent = presentParticipants.filter((p) => !assignedStudentIds.has(p.studentId));

  const currentRound: RoundNumber =
    event.status === EventStatus.FINAL_REVIEW || event.status === EventStatus.COMPLETED
      ? ((Math.max(1, event.round) as RoundNumber) || 1)
      : getCurrentRoundNumber(event.status);
  const currentRoundMiniGameMode = getRoundMiniGameMode(event, currentRound);
  const isPreferencePhase = isPreferenceStatus(event.status);
  const isBattlePhase = isBattleStatus(event.status);
  const remainingOpenSeatsCount = seats.filter(
    (s) => s.enabled && !s.assignedStudentId,
  ).length;
  const roundDecisionAdvice = getRoundDecisionAdvice({
    currentRound,
    assignedCount: assignments.length,
    presentCount: presentParticipants.length,
    remainingSeatsCount: remainingOpenSeatsCount,
  });
  const nextRoundNumber = roundDecisionAdvice.nextRound;
  const effectiveNextRoundGame: MiniGameMode =
    nextRoundGameOverride ??
    (nextRoundNumber
      ? getRoundMiniGameMode(event, nextRoundNumber)
      : currentRoundMiniGameMode);

  const currentRoundPrefs = preferences.filter((p) => p.round === currentRound);
  const prefCountBySeat: Record<string, number> = {};
  for (const p of currentRoundPrefs) {
    prefCountBySeat[p.seatId] = (prefCountBySeat[p.seatId] ?? 0) + 1;
  }

  const currentRoundBattles = battles.filter((b) => b.round === currentRound);
  const incompleteBattles = battles.filter((b) => b.status !== BattleStatus.COMPLETED);
  const completedBattlesCount = battles.length - incompleteBattles.length;
  const contestedSeatIds = new Set(incompleteBattles.map((b) => b.targetSeatId));

  const battleInfoBySeat: Record<string, SeatBattleOverlay> = {};
  for (const battle of currentRoundBattles) {
    const isDone = battle.status === BattleStatus.COMPLETED;
    const activeMatch = battle.matches.find((m) => m.matchId === battle.currentMatchId);
    const isGroup = isGroupMiniGame(battle.gameType);
    const totalCount = activeMatch
      ? isGroup
        ? (activeMatch.groupParticipantIds?.length ?? battle.participantIds.length)
        : [activeMatch.playerAId, activeMatch.playerBId].filter(Boolean).length
      : battle.participantIds.length;
    const submittedCount = activeMatch
      ? new Set(
          choices
            .filter(
              (c) =>
                c.battleId === battle.battleId &&
                c.matchId === activeMatch.matchId &&
                c.subRound === activeMatch.subRound,
            )
            .map((c) => c.studentId),
        ).size
      : 0;
    battleInfoBySeat[battle.targetSeatId] = {
      battleId: battle.battleId,
      gameType: battle.gameType,
      contenderCount: battle.participantIds.length,
      submittedCount,
      totalCount,
      status: isDone ? 'completed' : 'active',
      winnerName: battle.winnerStudentId
        ? participants.find((p) => p.studentId === battle.winnerStudentId)?.displayName ?? null
        : null,
    };
  }

  const isSelfEntry = event.registrationMode === RegistrationMode.SELF_ENTRY;
  const livePresentCount =
    event.status === EventStatus.CHECK_IN ? presentParticipants.length : event.presentCount;

  const roundTargetCount =
    currentRound >= 2
      ? Math.max(unassignedPresent.length, currentRoundPrefs.length)
      : livePresentCount;

  const joinDenominator =
    isSelfEntry && event.status === EventStatus.CHECK_IN
      ? event.availableSeatCount
      : livePresentCount;
  const joinPercent =
    joinDenominator > 0 ? Math.min(100, Math.round((joinedCount / joinDenominator) * 100)) : 0;
  const assignPercent =
    livePresentCount > 0
      ? Math.min(100, Math.round((assignments.length / livePresentCount) * 100))
      : 0;
  const prefPercent =
    roundTargetCount > 0
      ? Math.min(100, Math.round((currentRoundPrefs.length / roundTargetCount) * 100))
      : 0;
  const battlePercent =
    battles.length > 0 ? Math.min(100, Math.round((completedBattlesCount / battles.length) * 100)) : 0;

  const attendanceEditable = isAttendanceEditable(event.status) && !isSelfEntry;
  const readOnly = isEventReadOnly(event.status);
  const capacityOk = isSelfEntry
    ? event.availableSeatCount >= 1
    : event.presentCount > 0 && event.availableSeatCount >= event.presentCount;
  const checkInReady =
    livePresentCount >= 1 && livePresentCount <= event.availableSeatCount;

  const joinUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?join=${event.joinCode}${repo.mode === 'demo' ? '&mode=demo' : ''}`
      : `/?join=${event.joinCode}`;

  const handleCopyCode = async () => {
    const ok = await copyTextToClipboard(joinUrl);
    if (ok) {
      playTapSound();
      setCopiedCode(true);
      setNotice('参加URLをコピーしました！そのままLINEに貼り付けて共有できます。');
      setTimeout(() => setCopiedCode(false), 2400);
    } else {
      setNotice(`参加URL: ${joinUrl}`);
    }
  };

  const handleExportCsv = () => {
    const header = ['座席番号', '列', '行', '出席番号', '氏名', '割り当て方法'];
    const numMap = new Map(participants.map((p) => [p.studentId, p.studentNumber]));
    const rows = seats
      .filter((s) => s.enabled)
      .map((s) => [
        s.label,
        String(s.column + 1),
        String(s.row + 1),
        s.assignedStudentId ? String(numMap.get(s.assignedStudentId) ?? '') : '',
        s.assignedStudentName ?? '空席',
        s.assignmentType ? ASSIGNMENT_TYPE_LABELS[s.assignmentType] : '空席',
      ]);
    const csv = [header, ...rows].map((r) => r.join(',')).join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${event.title.replace(/\s+/g, '_')}_座席表.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSeatClick = (seat: EventSeat) => {
    if (event.status === EventStatus.SETUP) {
      void runAction('seat-toggle', () =>
        repo.setSeatEnabled(event.id, seat.seatId, !seat.enabled),
      );
    } else if (event.status === EventStatus.FINAL_REVIEW && adjustingStudentId) {
      void runAction('manual-adjust', async () => {
        await repo.manualAdjustSeat(event.id, adjustingStudentId, seat.seatId);
        setAdjustingStudentId(null);
        setNotice(`座席 ${seat.label} に手動割り当てを行いました。`);
      });
    }
  };

  // Unified primary & secondary phase progression controls (shared between Console, Projector, and QR Modal)
  const primaryPhaseControl = (() => {
    if (event.status === EventStatus.SETUP) {
      return {
        label:
          busyAction === 'start-checkin'
            ? '開始中...'
            : isSelfEntry
              ? '参加受付を開始する（生徒入力オープン）'
              : '参加受付を開始する（出席固定）',
        tone: 'emerald' as const,
        disabled: !capacityOk || busyAction !== null,
        onClick: () =>
          void runAction('start-checkin', async () => {
            await repo.startCheckIn(event.id);
            playConfirmSound();
          }),
      };
    }
    if (event.status === EventStatus.CHECK_IN) {
      return {
        label: isSelfEntry
          ? `第1希望受付を開始する（${livePresentCount}名で確定）`
          : '第1希望受付を開始する',
        tone: 'emerald' as const,
        disabled: !checkInReady || busyAction !== null,
        onClick: () =>
          void runAction('start-pref-1', async () => {
            await repo.startPreferenceRound(event.id, 1);
            playConfirmSound();
            setShowQrSpotlight(false);
          }),
      };
    }
    if (isPreferencePhase) {
      return {
        label: `第${currentRound}希望を締め切って判定する`,
        tone: 'blue' as const,
        disabled: busyAction !== null,
        onClick: () =>
          void runAction(`close-pref-${currentRound}`, async () => {
            const res = await repo.closePreferenceRound(event.id, currentRound);
            playConfirmSound();
            setNextRoundGameOverride(null);
            setNotice(
              `第${currentRound}希望を締め切りました：単独確定 ${res.autoAssignedCount}名 / 争奪戦 ${res.battleCount}件`,
            );
            if (res.battleCount > 0) setActiveTab('battles');
          }),
      };
    }
    if (isBattlePhase && incompleteBattles.length === 0) {
      if (
        roundDecisionAdvice.canAddAnotherRound &&
        nextRoundNumber &&
        roundDecisionAdvice.recommendedAction !== 'FINAL_RANDOM'
      ) {
        return {
          label: `もう1ラウンドやる（第${nextRoundNumber}希望・${unassignedPresent.length}名）`,
          tone: 'emerald' as const,
          disabled: busyAction !== null,
          onClick: () =>
            void runAction(`start-pref-${nextRoundNumber}`, async () => {
              await repo.startPreferenceRound(
                event.id,
                nextRoundNumber,
                effectiveNextRoundGame,
              );
              setNextRoundGameOverride(null);
              playConfirmSound();
              setActiveTab('overview');
            }),
        };
      }
      return {
        label: '最終割り当て・確認へ進む',
        tone: 'emerald' as const,
        disabled: busyAction !== null,
        onClick: () =>
          void runAction('enter-final', async () => {
            await repo.enterFinalReview(event.id);
            setNextRoundGameOverride(null);
            setActiveTab('overview');
          }),
      };
    }
    if (event.status === EventStatus.FINAL_REVIEW) {
      return {
        label: '座席表を確定する',
        tone: 'emerald' as const,
        disabled: !integrity?.valid || busyAction !== null,
        onClick: () =>
          void runAction('confirm-final', async () => {
            await repo.confirmFinalSeating(event.id);
            playWinSound();
            setNotice('座席表を確定しました！生徒の画面にも最終結果が公開されました。');
          }),
      };
    }
    return null;
  })();

  const secondaryPhaseControl = (() => {
    if (event.status === EventStatus.FINAL_REVIEW && unassignedPresent.length > 0) {
      return {
        label: `未割り当て(${unassignedPresent.length}名)をランダム割り当て`,
        icon: 'shuffle' as const,
        disabled: busyAction !== null,
        onClick: () =>
          void runAction('final-random', async () => {
            pendingRoulettePrevIdsRef.current = new Set(assignments.map((a) => a.studentId));
            const count = await repo.runFinalRandom(event.id);
            if (count === 0) {
              pendingRoulettePrevIdsRef.current = null;
            }
            playConfirmSound();
            setNotice(`未割り当ての ${count} 名にランダムで座席を割り当てました。`);
          }),
      };
    }
    // Always surface the complementary choice after a battle round completes when unassigned students remain
    if (
      isBattlePhase &&
      incompleteBattles.length === 0 &&
      roundDecisionAdvice.canAddAnotherRound &&
      nextRoundNumber
    ) {
      if (roundDecisionAdvice.recommendedAction === 'FINAL_RANDOM') {
        return {
          label: `もう1ラウンドやる（第${nextRoundNumber}希望へ）`,
          icon: 'shuffle' as const,
          disabled: busyAction !== null,
          onClick: () =>
            void runAction(`start-pref-${nextRoundNumber}`, async () => {
              await repo.startPreferenceRound(
                event.id,
                nextRoundNumber,
                effectiveNextRoundGame,
              );
              setNextRoundGameOverride(null);
              playConfirmSound();
              setActiveTab('overview');
            }),
        };
      }
      return {
        label: 'ここで切り上げてランダム割当へ',
        icon: 'shuffle' as const,
        disabled: busyAction !== null,
        onClick: () =>
          void runAction('skip-to-final', async () => {
            await repo.enterFinalReview(event.id);
            setNextRoundGameOverride(null);
            setActiveTab('overview');
          }),
      };
    }
    return null;
  })();

  const demoPhaseAction = (() => {
    if (!repo.demoHelpers || readOnly || event.status === EventStatus.SETUP) return null;
    if (event.status === EventStatus.CHECK_IN) {
      if (isSelfEntry) {
        return {
          label: '他生徒をセルフ登録させる',
          onClick: () =>
            void runAction('demo-self-entry', async () => {
              const target = Math.max(2, Math.min(39, event.availableSeatCount - 1));
              await repo.demoHelpers!.simulateSelfEntryStudents(event.id, target);
              setNotice(`テスト用生徒を合計 ${target}名 までセルフ登録しました（1席分は手動テスト用に空けています）。`);
            }),
        };
      }
      return {
        label: '他の生徒を一括参加させる',
        onClick: () =>
          void runAction('demo-checkin', async () => {
            await repo.demoHelpers!.simulateOtherStudentsCheckIn(
              event.id,
              demoActiveStudentId ?? undefined,
            );
            setNotice('テスト用1名を除き、他の出席生徒を参加済みにしました。');
          }),
      };
    }
    if (isPreferencePhase) {
      const r: RoundNumber = currentRound;
      return {
        label: '他の生徒の希望を一括提出',
        onClick: () =>
          void runAction('demo-pref', async () => {
            await repo.demoHelpers!.simulateOtherStudentsPreferences(
              event.id,
              r,
              demoActiveStudentId ?? undefined,
            );
            setNotice(`他の未提出生徒の第${r}希望を送信しました（重複席も自動生成）。`);
          }),
      };
    }
    if (isBattlePhase) {
      return {
        label: '他生徒のミニゲーム回答を送信',
        onClick: () =>
          void runAction('demo-rps', async () => {
            await repo.demoHelpers!.simulateOtherStudentsRpsChoices(
              event.id,
              demoActiveStudentId ?? undefined,
            );
            setNotice('進行中のミニゲームに他生徒の回答を送信しました。');
          }),
      };
    }
    return null;
  })();

  // Single focal metric tailored to the active phase (replaces 4 heavy progress boxes)
  const focalMetric = (() => {
    if (event.status === EventStatus.SETUP) {
      if (isSelfEntry) {
        return {
          label: '有効座席（生徒セルフ入力）',
          value: `${event.availableSeatCount}席`,
          sub: '受付開始後に生徒が登録',
          percent: capacityOk ? 100 : 0,
          barColor: capacityOk ? 'bg-[#007D63]' : 'bg-[#D1204E]',
        };
      }
      return {
        label: '有効座席 / 出席予定',
        value: `${event.availableSeatCount}席`,
        sub: `/ 出席 ${event.presentCount}名`,
        percent: capacityOk
          ? 100
          : Math.min(100, Math.round((event.availableSeatCount / Math.max(1, event.presentCount)) * 100)),
        barColor: capacityOk ? 'bg-[#007D63]' : 'bg-[#D1204E]',
      };
    }
    if (event.status === EventStatus.CHECK_IN) {
      if (isSelfEntry) {
        const regPercent =
          event.availableSeatCount > 0
            ? Math.min(100, Math.round((livePresentCount / event.availableSeatCount) * 100))
            : 0;
        return {
          label: '生徒セルフ登録済み',
          value: `${livePresentCount}名`,
          sub: `/ 上限 ${event.availableSeatCount}席`,
          percent: regPercent,
          barColor: livePresentCount > event.availableSeatCount ? 'bg-[#D1204E]' : 'bg-[#007D63]',
        };
      }
      return {
        label: '参加済み（出席者）',
        value: `${joinedCount}`,
        sub: `/ ${livePresentCount}名（${joinPercent}%）`,
        percent: joinPercent,
        barColor: 'bg-[#007D63]',
      };
    }
    if (isPreferencePhase) {
      return {
        label: `第${currentRound}希望 提出済み`,
        value: `${currentRoundPrefs.length}`,
        sub: `/ ${roundTargetCount}名（${prefPercent}%）`,
        percent: prefPercent,
        barColor: 'bg-[#0070C9]',
      };
    }
    if (isBattlePhase) {
      return {
        label: 'ミニゲーム争奪戦',
        value: `${completedBattlesCount}`,
        sub: `/ ${battles.length}件完了（残 ${incompleteBattles.length}）`,
        percent: battlePercent,
        barColor: incompleteBattles.length > 0 ? 'bg-[#C94A00]' : 'bg-[#007D63]',
      };
    }
    return {
      label: '座席確定済み',
      value: `${assignments.length}`,
      sub: `/ ${livePresentCount}名（${assignPercent}%）`,
      percent: assignPercent,
      barColor: 'bg-[#007D63]',
    };
  })();

  const phaseGuidanceText = (() => {
    if (event.status === EventStatus.SETUP) {
      return isSelfEntry
        ? '座席をクリックで使用不可にできます。準備ができたら参加受付を開始すると、生徒が名前と出席番号を入力できるようになります。'
        : '座席をクリックで使用不可にできます。準備ができたら参加受付を開始してください（出席が固定されます）。';
    }
    if (event.status === EventStatus.CHECK_IN) {
      return isSelfEntry
        ? `QRコードまたは参加コード（${event.joinCode}）を共有してください。生徒が名前と出席番号を登録し終えたら「第1希望受付を開始」で人数を確定します。`
        : `QRコードまたは参加コード（${event.joinCode}）を共有し、準備ができたら第1希望受付を開始してください。`;
    }
    if (isPreferencePhase) {
      return `生徒が第${currentRound}希望を提出中です。締め切ると単独希望は即確定し、重複席は全員一斉「${MINI_GAME_MODE_LABELS[currentRoundMiniGameMode]}」で決着します。`;
    }
    if (isBattlePhase) {
      return incompleteBattles.length > 0
        ? `残り ${incompleteBattles.length} 件の争奪戦が進行中です。全員提出または上限時間で自動決着します。`
        : currentRoundBattles.length === 0
          ? `第${currentRound}希望は重複なしで集計完了しました。下の進行判断から、もう1ラウンド行うかランダム割当へ進むか選べます。`
          : `第${currentRound}希望の争奪戦がすべて決着しました！下の進行判断から、もう1ラウンド行うか最終確認へ進むか選べます。`;
    }
    if (event.status === EventStatus.FINAL_REVIEW) {
      return unassignedPresent.length > 0
        ? `未割り当ての出席生徒が ${unassignedPresent.length} 名残っています。ランダム割り当てを実行するか、もう1ラウンド希望を追加できます。`
        : '全員の仮割り当てが完了しました。下の整合性チェックを確認して座席表を確定してください。';
    }
    if (event.status === EventStatus.COMPLETED) {
      return '座席表は確定済みです（読み取り専用）。すべての出席生徒に重複なく1席ずつ割り当てられました。';
    }
    return 'このイベントは中止されました。';
  })();

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-3 sm:py-4 space-y-3.5 sm:space-y-4">
      {/* BAND 1: Unified Slim Command Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] lg:min-h-[40px] px-3 rounded-xl bg-white hover:bg-[#E9F3FA] shadow-[0_2px_8px_rgba(16,36,62,0.05)] text-xs font-bold text-[#10243E] transition-colors inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4 text-[#4A627A]" aria-hidden="true" />
            一覧へ
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-base sm:text-xl font-extrabold text-[#10243E] truncate leading-tight">
              {event.title}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-xs text-[#576E85] tabular-nums mt-0.5">
              <span>{event.className}</span>
              <span aria-hidden="true">·</span>
              <span>
                コード <strong className="font-mono text-[#10243E]">{event.joinCode}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {isSelfEntry && event.status === EventStatus.SETUP
                  ? 'セルフ入力'
                  : isSelfEntry
                    ? `登録 ${livePresentCount}名`
                    : `出席 ${livePresentCount}名 / 欠席 ${absentParticipants.length}名`}
              </span>
              <span aria-hidden="true">·</span>
              <span>有効 {event.availableSeatCount}席</span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span className="hidden sm:inline">
                第{currentRound}戦{' '}
                <strong className="text-[#10243E]">
                  {MINI_GAME_MODE_LABELS[currentRoundMiniGameMode]}
                </strong>
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-nowrap overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0 items-center gap-1.5 sm:gap-2 shrink-0">
          {event.status !== EventStatus.CANCELLED && (
            <>
              <button
                type="button"
                onClick={() => setShowProjectorMode(true)}
                className="pressable inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl bg-[#007D63] text-white text-xs font-bold hover:bg-[#006852] transition-colors whitespace-nowrap shrink-0"
              >
                <Monitor className="w-4 h-4" aria-hidden="true" />
                プロジェクター
              </button>
              <button
                type="button"
                onClick={handleCopyCode}
                aria-live="polite"
                className={`pressable inline-flex items-center justify-center min-h-[44px] lg:min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  copiedCode
                    ? 'bg-[#E3FCF4] text-[#006B56]'
                    : 'bg-[#EAF7FF] text-[#005EA8] hover:bg-[#D6F0FF]'
                }`}
              >
                <MorphStateLabel stateKey={copiedCode ? 'copied' : 'copy'}>
                  {copiedCode ? (
                    <>
                      <Check className="w-4 h-4 text-[#007D63]" aria-hidden="true" />
                      <span>コピー済み</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" aria-hidden="true" />
                      <span>参加URL</span>
                    </>
                  )}
                </MorphStateLabel>
              </button>
              <button
                type="button"
                onClick={() => setShowQrSpotlight(true)}
                className="pressable inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl bg-[#E3FCF4] text-xs font-bold text-[#006B56] hover:bg-[#C6F6E7] transition-colors whitespace-nowrap shrink-0"
              >
                <QrCode className="w-4 h-4" aria-hidden="true" />
                QR拡大
              </button>
            </>
          )}
          {onOpenStudentPreview &&
            event.status !== EventStatus.SETUP &&
            event.status !== EventStatus.CANCELLED && (
              <button
                type="button"
                onClick={() => onOpenStudentPreview(event.joinCode)}
                className="pressable inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl bg-white hover:bg-[#E9F3FA] border border-[#10243E]/[0.08] shadow-[0_2px_8px_rgba(16,36,62,0.04)] text-xs font-bold text-[#10243E] transition-colors whitespace-nowrap shrink-0"
              >
                <Smartphone className="w-4 h-4 text-[#10243E]" aria-hidden="true" />
                生徒画面
              </button>
            )}
          {event.status === EventStatus.COMPLETED && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="pressable inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl bg-white hover:bg-[#E9F3FA] border border-[#10243E]/[0.08] shadow-[0_2px_8px_rgba(16,36,62,0.04)] text-xs font-bold text-[#10243E] transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4 text-[#10243E]" aria-hidden="true" />
              CSV出力
            </button>
          )}
          {(event.status === EventStatus.SETUP ||
            event.status === EventStatus.COMPLETED ||
            event.status === EventStatus.CANCELLED) && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                void runAction('toggle-archive', async () => {
                  const nextArchived = !event.archived;
                  await repo.setEventArchived(event.id, nextArchived);
                  setNotice(
                    nextArchived
                      ? 'この席替えイベントをアーカイブしました（先生管理のアーカイブタブからいつでも確認できます）。'
                      : 'この席替えイベントのアーカイブを解除しました。',
                  );
                })
              }
              className="pressable inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl bg-white hover:bg-[#E9F3FA] border border-[#10243E]/[0.08] shadow-[0_2px_8px_rgba(16,36,62,0.04)] text-xs font-bold text-[#10243E] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {event.archived ? (
                <>
                  <ArchiveRestore className="w-4 h-4 text-[#10243E]" aria-hidden="true" />
                  アーカイブ解除
                </>
              ) : (
                <>
                  <Archive className="w-4 h-4 text-[#10243E]" aria-hidden="true" />
                  アーカイブ
                </>
              )}
            </button>
          )}
          {!readOnly && (
            <button
              type="button"
              onClick={() => setConfirmCancel(true)}
              className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-[40px] px-3 py-2 rounded-xl bg-[#E9F3FA] text-xs font-semibold text-[#4A627A] hover:bg-[#FFE0E9] hover:text-[#A6143C] transition-colors whitespace-nowrap shrink-0"
            >
              <XCircle className="w-4 h-4" aria-hidden="true" />
              中止
            </button>
          )}
        </div>
      </div>

      {/* BAND 2: Integrated Phase Progress + Focal Live Metric + Single Primary Next Action */}
      <div className="surface-card rounded-3xl px-3.5 sm:px-5 py-3.5 sm:py-4 space-y-3">
        <PhaseProgressBar status={event.status} maxRounds={event.maxRounds} variant="compact" />

        <div className="rounded-2xl bg-[#F3F8FC] px-3.5 sm:px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          {/* Left: Active Phase & Crisp Guidance */}
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2 className="font-display text-sm sm:text-base font-extrabold text-[#10243E]">
                {EVENT_STATUS_LABELS[event.status]}
              </h2>
              {isPreferencePhase && (
                <>
                  <CountdownTimer deadlineMs={event.phaseDeadlineMs} label="目安" compact />
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      void runAction('extend-30s', async () => {
                        await repo.extendPhaseDeadline(event.id, 30);
                        setNotice('受付目安タイマーを +30秒 延長しました。');
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-[#D6F0FF] text-[11px] font-bold text-[#005EA8] transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                    30秒延長
                  </button>
                </>
              )}
            </div>
            <p className="text-xs sm:text-sm text-[#4A627A] leading-snug">{phaseGuidanceText}</p>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[#576E85] font-mono tabular-nums pt-0.5">
              <span>
                参加 {joinedCount}/{livePresentCount}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                確定 {assignments.length}/{livePresentCount}
              </span>
              <span aria-hidden="true">·</span>
              <span>未割当 {unassignedPresent.length}</span>
              {battles.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    争奪戦 完{completedBattlesCount}/全{battles.length}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Right: Focal Metric + Primary Next-Step CTA */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 shrink-0">
            <div className="sm:min-w-[160px] space-y-1">
              <div className="flex items-baseline justify-between sm:block gap-2">
                <div className="text-[11px] font-semibold text-[#576E85]">{focalMetric.label}</div>
                <div className="font-mono tabular-nums text-sm sm:text-base font-extrabold text-[#10243E] leading-none sm:mt-1">
                  {focalMetric.value}
                  <span className="text-xs font-medium text-[#576E85] ml-1">{focalMetric.sub}</span>
                </div>
              </div>
              <div className="h-2 w-full bg-[#DCEBF7] rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 rounded-full ${focalMetric.barColor}`}
                  style={{ width: `${focalMetric.percent}%` }}
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
              {demoPhaseAction && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={demoPhaseAction.onClick}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#D6F0FF] text-xs font-bold text-[#10243E] disabled:opacity-40 transition-colors whitespace-nowrap shadow-[0_2px_6px_rgba(16,36,62,0.05)]"
                >
                  テスト：{demoPhaseAction.label}
                </button>
              )}

              {secondaryPhaseControl && (
                <button
                  type="button"
                  disabled={secondaryPhaseControl.disabled}
                  onClick={secondaryPhaseControl.onClick}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl bg-[#0070C9] text-white text-xs sm:text-sm font-bold hover:bg-[#005EA8] disabled:opacity-40 transition-colors whitespace-nowrap"
                >
                  <Shuffle className="w-4 h-4" />
                  {secondaryPhaseControl.label}
                </button>
              )}

              {primaryPhaseControl && (
                <button
                  type="button"
                  disabled={primaryPhaseControl.disabled}
                  onClick={primaryPhaseControl.onClick}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-5 py-2 rounded-xl text-white text-xs sm:text-sm font-extrabold disabled:opacity-40 transition-colors whitespace-nowrap ${
                    primaryPhaseControl.tone === 'blue'
                      ? 'bg-[#0070C9] hover:bg-[#005EA8]'
                      : 'bg-[#007D63] hover:bg-[#006852]'
                  }`}
                >
                  {event.status === EventStatus.FINAL_REVIEW && <Lock className="w-4 h-4" />}
                  {primaryPhaseControl.label}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Capacity error banner in SETUP or CHECK_IN */}
        {event.status === EventStatus.SETUP && !capacityOk && (
          <div className="surface-clay rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-medium flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {isSelfEntry
              ? '使用可能な座席が0席です。座席をクリックして1席以上有効にしてください。'
              : `使用可能な座席数（${event.availableSeatCount}席）が出席者数（${event.presentCount}名）より少ないため、受付を開始できません。座席を有効化するか出席設定を見直してください。`}
          </div>
        )}
        {event.status === EventStatus.CHECK_IN && !checkInReady && (
          <div className="surface-warm rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-medium flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {livePresentCount === 0
              ? 'まだ参加登録した生徒がいません。生徒が1名以上登録すると第1希望受付を開始できます。'
              : `登録人数（${livePresentCount}名）が有効座席数（${event.availableSeatCount}席）を超えています。「出席・参加名簿」タブから重複・誤入力を削除してください。`}
          </div>
        )}

        {/* Interactive Teacher Round Decision Card (shown whenever a round settles or unassigned remain in FINAL_REVIEW) */}
        {!readOnly &&
          ((isBattlePhase && incompleteBattles.length === 0) ||
            (event.status === EventStatus.FINAL_REVIEW &&
              unassignedPresent.length > 0 &&
              roundDecisionAdvice.canAddAnotherRound)) && (
            <div
              data-testid="round-decision-card"
              className="rounded-2xl bg-[#E9F3FA] p-4 space-y-3"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                        roundDecisionAdvice.recommendedAction === 'ANOTHER_ROUND'
                          ? 'bg-[#007D63] text-white'
                          : roundDecisionAdvice.recommendedAction === 'FINAL_RANDOM'
                            ? 'bg-[#0070C9] text-white'
                            : roundDecisionAdvice.recommendedAction === 'COMPLETE'
                              ? 'bg-[#007D63] text-white'
                              : 'bg-white text-[#005EA8]'
                      }`}
                    >
                      {roundDecisionAdvice.badge}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-[#4A627A]">
                      第{currentRound}ラウンド時点 · 確定 {roundDecisionAdvice.assignedCount}/
                      {roundDecisionAdvice.presentCount}名（{roundDecisionAdvice.assignedPercent}%） ·
                      未決定 {roundDecisionAdvice.unassignedCount}名 · 空き席{' '}
                      {roundDecisionAdvice.remainingSeatsCount}席
                    </span>
                  </div>
                  <h3 className="font-display text-sm sm:text-base font-extrabold text-[#10243E]">
                    {roundDecisionAdvice.headline}
                  </h3>
                  <p className="text-xs text-[#4A627A] leading-relaxed">
                    {roundDecisionAdvice.detail}
                  </p>
                </div>

                {/* Visual Settlement Progress Meter */}
                <div className="md:w-44 shrink-0 space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#4A627A]">
                    <span>席の決まり具合</span>
                    <strong className="text-[#10243E]">{roundDecisionAdvice.assignedPercent}%</strong>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-white overflow-hidden">
                    <div
                      className="h-full bg-[#007D63] rounded-full transition-all duration-300"
                      style={{ width: `${roundDecisionAdvice.assignedPercent}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Action Row: Choose Next Round (with inline mini-game selector) vs Finish with Random */}
              <div className="pt-1 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                {roundDecisionAdvice.canAddAnotherRound && nextRoundNumber ? (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 min-h-[42px] rounded-xl bg-white text-xs">
                      <span className="font-bold text-[#4A627A] whitespace-nowrap">
                        第{nextRoundNumber}戦の種目
                      </span>
                      <select
                        aria-label={`第${nextRoundNumber}希望のミニゲーム`}
                        value={effectiveNextRoundGame}
                        disabled={busyAction !== null}
                        onChange={(e) => setNextRoundGameOverride(e.target.value as MiniGameMode)}
                        className="bg-transparent font-bold text-[#10243E] focus:outline-none"
                      >
                        {ACTIVE_MINI_GAME_MODES.map((m) => (
                          <option key={m} value={m}>
                            {MINI_GAME_MODE_LABELS[m]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void runAction(`decision-next-r${nextRoundNumber}`, async () => {
                          await repo.startPreferenceRound(
                            event.id,
                            nextRoundNumber,
                            effectiveNextRoundGame,
                          );
                          setNextRoundGameOverride(null);
                          playConfirmSound();
                          setActiveTab('overview');
                          setNotice(
                            `第${nextRoundNumber}希望受付を開始しました（種目：${MINI_GAME_MODE_LABELS[effectiveNextRoundGame]}）。`,
                          );
                        })
                      }
                      className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-extrabold transition-colors whitespace-nowrap disabled:opacity-40 ${
                        roundDecisionAdvice.recommendedAction === 'ANOTHER_ROUND'
                          ? 'bg-[#007D63] hover:bg-[#006852] text-white'
                          : 'bg-white text-[#006B56] hover:bg-[#DFF8F0]'
                      }`}
                    >
                      もう1ラウンドやる（第{nextRoundNumber}希望・対象 {unassignedPresent.length}名）
                    </button>
                  </div>
                ) : (
                  <div className="text-xs text-[#576E85]">
                    {unassignedPresent.length === 0
                      ? '未決定の生徒はいません。最終確認へ進んで確定できます。'
                      : `最大 ${SCHEMA_LIMITS.MAX_SUPPORTED_ROUNDS} ラウンドまで実施済みです。`}
                  </div>
                )}

                {isBattlePhase ? (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      void runAction('decision-enter-final', async () => {
                        await repo.enterFinalReview(event.id);
                        setNextRoundGameOverride(null);
                        setActiveTab('overview');
                      })
                    }
                    className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-extrabold transition-colors whitespace-nowrap disabled:opacity-40 ${
                      roundDecisionAdvice.recommendedAction === 'FINAL_RANDOM' ||
                      roundDecisionAdvice.recommendedAction === 'COMPLETE'
                        ? 'bg-[#0070C9] hover:bg-[#005EA8] text-white'
                        : 'bg-white text-[#10243E] hover:bg-[#D6F0FF]'
                    }`}
                  >
                    {unassignedPresent.length === 0
                      ? '最終確認へ進んで確定する'
                      : `ここで切り上げてランダム割当へ（残り ${unassignedPresent.length}名）`}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      void runAction('decision-run-random', async () => {
                        pendingRoulettePrevIdsRef.current = new Set(
                          assignments.map((a) => a.studentId),
                        );
                        const count = await repo.runFinalRandom(event.id);
                        if (count === 0) {
                          pendingRoulettePrevIdsRef.current = null;
                        }
                        playConfirmSound();
                        setNotice(`未割り当ての ${count} 名にランダムで座席を割り当てました。`);
                      })
                    }
                    className="min-h-[44px] px-4 rounded-xl bg-[#0070C9] hover:bg-[#005EA8] text-white text-xs sm:text-sm font-extrabold transition-colors whitespace-nowrap disabled:opacity-40"
                  >
                    残り {unassignedPresent.length}名をランダム割り当て
                  </button>
                )}
              </div>
            </div>
          )}

        {/* Live Per-Round Mini-Game & Max Rounds Config Strip (collapsible on < md) */}
        {!readOnly && event.status !== EventStatus.FINAL_REVIEW && (
          <div className="rounded-2xl bg-[#F3F8FC] px-3 py-2.5 text-xs">
            <button
              type="button"
              onClick={() => setShowRoundConfigMobile((v) => !v)}
              aria-expanded={showRoundConfigMobile}
              className="md:hidden w-full flex items-center justify-between gap-2 py-1 text-left font-bold text-[#10243E]"
            >
              <span className="inline-flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#10243E]" aria-hidden="true" />
                進行中の設定（R{currentRound}：{MINI_GAME_MODE_LABELS[currentRoundMiniGameMode]} / 目安{event.maxRounds}回）
              </span>
              <ChevronDown
                className={`w-4 h-4 text-[#10243E] transition-transform ${
                  showRoundConfigMobile ? 'rotate-180' : ''
                }`}
              />
            </button>

            <div
              className={`${
                showRoundConfigMobile ? 'flex mt-2.5' : 'hidden'
              } md:flex flex-wrap items-center justify-between gap-2.5`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="hidden md:inline-flex items-center gap-1 font-bold text-[#10243E]">
                  <Clock className="w-3.5 h-3.5 text-[#10243E]" aria-hidden="true" />
                  種目設定：
                </span>
                {([1, 2, 3, 4, 5] as RoundNumber[])
                  .filter((r) => r <= Math.max(3, event.maxRounds, currentRound))
                  .map((r) => {
                    const key = `round${r}` as keyof RoundMiniGames;
                    const alreadyStartedBattle =
                      r < currentRound || (r === currentRound && isBattlePhase);
                    const active = r <= Math.max(event.maxRounds, currentRound);
                    return (
                      <label
                        key={r}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white ${
                          !active ? 'opacity-45' : ''
                        }`}
                      >
                        <span className="font-bold text-[#006B56] whitespace-nowrap">R{r}</span>
                        <select
                          aria-label={`第${r}希望のミニゲーム`}
                          disabled={busyAction !== null || alreadyStartedBattle}
                          value={getRoundMiniGameMode(event, r)}
                          onChange={(e) => {
                            const nextMode = e.target.value as MiniGameMode;
                            const nextMap: RoundMiniGames = {
                              ...event.roundMiniGames,
                              [key]: nextMode,
                            };
                            void runAction(`live-game-r${r}`, async () => {
                              await repo.updateLiveEventConfig(event.id, {
                                roundMiniGames: nextMap,
                                ...(r === 1 ? { miniGameMode: nextMode } : {}),
                              });
                              setNotice(
                                `第${r}希望のミニゲームを「${MINI_GAME_MODE_LABELS[nextMode]}」に変更しました。`,
                              );
                            });
                          }}
                          className="bg-transparent text-xs font-semibold text-[#10243E] focus:outline-none max-w-[148px]"
                        >
                          {ACTIVE_MINI_GAME_MODES.map((m) => (
                            <option key={m} value={m}>
                              {MINI_GAME_MODE_LABELS[m]}
                            </option>
                          ))}
                        </select>
                      </label>
                    );
                  })}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[11px] font-semibold text-[#576E85]">ラウンド目安：</span>
                {([1, 2, 3, 4, 5] as RoundNumber[]).map((r) => {
                  const disabled = busyAction !== null || r < currentRound;
                  return (
                    <button
                      key={r}
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        void runAction(`live-max-rounds-${r}`, async () => {
                          await repo.updateLiveEventConfig(event.id, { maxRounds: r });
                          setNotice(`ラウンド数の目安を「${r}回」に変更しました（各ラウンド終了時にも変更可能です）。`);
                        })
                      }
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors disabled:opacity-40 ${
                        event.maxRounds === r
                          ? 'bg-[#007D63] text-white'
                          : 'bg-white text-[#4A627A] hover:bg-[#D6F0FF]'
                      }`}
                    >
                      {r}回
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Inline Alerts */}
      {error && (
        <div role="alert" className="surface-clay rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-medium flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="min-h-[36px] px-2 text-xs font-bold underline shrink-0"
          >
            閉じる
          </button>
        </div>
      )}
      {notice && (
        <div
          aria-live="polite"
          aria-atomic="true"
          className="surface-notice rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-medium flex items-center justify-between gap-3"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="min-h-[36px] px-2 text-xs font-bold underline shrink-0"
          >
            閉じる
          </button>
        </div>
      )}

      {/* View Switcher Tabs + SeatMap Quick Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div
          className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 bg-[#EAF2F9] rounded-xl w-full sm:w-fit"
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'overview'}
            onClick={() => setActiveTab('overview')}
            className={`px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap text-center ${
              activeTab === 'overview'
                ? 'bg-white text-[#10243E]'
                : 'text-[#4A627A] hover:text-[#10243E]'
            }`}
          >
            <span className="sm:hidden">座席表</span>
            <span className="hidden sm:inline">座席表（大表示）</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'participants'}
            onClick={() => setActiveTab('participants')}
            className={`px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap text-center ${
              activeTab === 'participants'
                ? 'bg-white text-[#10243E]'
                : 'text-[#4A627A] hover:text-[#10243E]'
            }`}
          >
            <span className="sm:hidden">名簿（{participants.length}）</span>
            <span className="hidden sm:inline">出席・参加名簿（{participants.length}名）</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'battles'}
            onClick={() => setActiveTab('battles')}
            className={`px-2.5 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap text-center ${
              activeTab === 'battles'
                ? 'bg-white text-[#10243E]'
                : incompleteBattles.length > 0
                  ? 'text-[#D95800] hover:text-[#9A3D00]'
                  : 'text-[#4A627A] hover:text-[#10243E]'
            }`}
          >
            <span className="sm:hidden">
              争奪戦{incompleteBattles.length > 0 ? `(${incompleteBattles.length})` : ''}
            </span>
            <span className="hidden sm:inline">
              ミニゲーム争奪戦（{battles.length}件
              {incompleteBattles.length > 0 ? ` · 残${incompleteBattles.length}` : ''}）
            </span>
          </button>
        </div>

        {activeTab === 'overview' && (
          <div className="flex items-center justify-end gap-2">
            {adjustingStudentId && (
              <button
                type="button"
                onClick={() => setAdjustingStudentId(null)}
                className="px-3.5 py-1.5 rounded-xl surface-clay text-xs font-bold hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                手動調整をキャンセル
              </button>
            )}
            <button
              type="button"
              onClick={() => setFlipSeatMap((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-[#E9F3FA] shadow-[0_2px_8px_rgba(16,36,62,0.05)] text-xs font-bold text-[#10243E] transition-colors whitespace-nowrap"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-[#4A627A]" />
              {flipSeatMap ? '黒板を上へ' : '黒板を下へ反転'}
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: Full-Width Giant Classroom SeatMap + Contextual Bottom Panels */}
      {activeTab === 'overview' && (
        <div className="space-y-4">
          {/* Giant Full-Width Classroom Seat Map */}
          <div className="surface-card rounded-3xl p-3 sm:p-5 lg:p-6">
            {(event.status === EventStatus.SETUP || adjustingStudentId) && (
              <div className="mb-3.5 rounded-2xl bg-[#FAFDFE] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs font-medium text-[#4A627A]">
                <span>
                  {event.status === EventStatus.SETUP
                    ? '座席をクリックすると「使用不可（空席固定）」を切り替えられます。上のバーから各ラウンドのミニゲームも変更できます。'
                    : '空いている有効座席をクリックして、選択中の生徒を手動割り当てします。'}
                </span>
              </div>
            )}

            <SeatMap
              rows={event.rows}
              cols={event.cols}
              seats={seats}
              size="teacher-large"
              flipView={flipSeatMap}
              showColumnGuides
              mode={
                event.status === EventStatus.SETUP
                  ? 'teacher-setup'
                  : adjustingStudentId
                    ? 'teacher-adjust'
                    : 'teacher-live'
              }
              contestedSeatIds={contestedSeatIds}
              battleInfoBySeat={isBattlePhase ? battleInfoBySeat : undefined}
              onFocusSeat={isBattlePhase ? () => setActiveTab('battles') : undefined}
              preferenceCountBySeat={isPreferencePhase ? prefCountBySeat : undefined}
              onSelectSeat={handleSeatClick}
            />
          </div>

          {/* Secondary Contextual Row Below SeatMap */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Contextual Panel: Final Integrity Audit OR Quick QR Card */}
            <div className={unassignedPresent.length > 0 && event.status !== EventStatus.SETUP ? 'lg:col-span-7' : 'lg:col-span-12'}>
              {event.status === EventStatus.FINAL_REVIEW || event.status === EventStatus.COMPLETED ? (
                integrity && (
                  <div
                    className="surface-card rounded-3xl p-5 sm:p-6 space-y-4"
                    data-testid="integrity-audit-panel"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display text-base font-bold text-[#10243E]">
                        データ整合性チェック
                      </h3>
                      <span
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                          integrity.valid
                            ? 'bg-[#D2FAEE] text-[#006B56]'
                            : 'bg-[#FFE0E9] text-[#A6143C]'
                        }`}
                      >
                        {integrity.valid ? '全5項目クリア' : '未完了項目あり'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {integrity.checks.map((c) => (
                        <div
                          key={c.key}
                          className={`rounded-2xl p-3 flex items-start gap-2.5 ${
                            c.passed ? 'bg-[#FAFDFE]' : 'surface-clay'
                          }`}
                        >
                          {c.passed ? (
                            <CheckCircle2 className="w-4 h-4 text-[#007D63] shrink-0 mt-0.5" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-[#A6143C] shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#10243E]">{c.label}</div>
                            <div className="text-xs text-[#576E85] mt-0.5 tabular-nums">
                              {c.detail}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-[#4A627A] tabular-nums px-1">
                      <span>空席となる有効座席: {integrity.emptyEnabledSeatCount}席</span>
                      <span>使用不可の座席: {integrity.disabledSeatCount}席</span>
                    </div>

                    {/* Manual Teacher Adjust in FINAL_REVIEW */}
                    {event.status === EventStatus.FINAL_REVIEW && (
                      <div className="rounded-2xl bg-[#FAFDFE] p-3.5 flex flex-col sm:flex-row sm:items-center gap-3">
                        <div className="text-xs font-bold text-[#10243E] shrink-0">
                          先生による個別調整（確定前のみ）：
                        </div>
                        <label htmlFor="manual-adjust-student" className="sr-only">
                          調整する生徒を選択
                        </label>
                        <select
                          id="manual-adjust-student"
                          value={adjustingStudentId ?? ''}
                          onChange={(e) => setAdjustingStudentId(e.target.value || null)}
                          className="h-10 px-3 rounded-xl bg-white text-xs text-[#10243E] flex-1 max-w-sm"
                        >
                          <option value="">調整する出席生徒を選択...</option>
                          {presentParticipants.map((p) => (
                            <option key={p.studentId} value={p.studentId}>
                              {p.studentNumber}番 {p.displayName}
                              {assignedStudentIds.has(p.studentId) ? '（割当済）' : '（未割当）'}
                            </option>
                          ))}
                        </select>
                        {adjustingStudentId && (
                          <span className="text-xs font-bold text-[#0070C9]">
                            上の座席表から移動先の空席をクリック
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )
              ) : (
                /* Compact Horizontal QR & Join Link Bar */
                <div className="surface-card rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => setShowQrSpotlight(true)}
                      aria-label="QRコードを大きく拡大表示する"
                      className="p-3 bg-[#FAFDFE] rounded-2xl hover:bg-[#D2FAEE] transition-colors shrink-0"
                    >
                      <QRCodeSVG value={joinUrl} size={96} level="M" />
                    </button>
                    <div className="space-y-1">
                      <h3 className="font-display text-sm font-bold text-[#10243E]">
                        生徒参加用 QR・参加コード
                      </h3>
                      <div className="text-2xl font-extrabold font-mono tracking-[0.2em] text-[#10243E] tabular-nums">
                        {event.joinCode}
                      </div>
                      <p className="text-xs text-[#576E85]">
                        教室投影時は右の「QRを大きく表示」を使うと最後列からも読み取れます。
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap sm:flex-col gap-2 w-full sm:w-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowQrSpotlight(true)}
                      className="pressable flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#007D63] text-white text-xs font-bold hover:bg-[#006852] transition-colors whitespace-nowrap"
                    >
                      <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                      QRを大きく表示
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      aria-live="polite"
                      className={`pressable flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
                        copiedCode
                          ? 'bg-[#D2FAEE] text-[#006B56]'
                          : 'bg-[#EAF7FF] text-[#005EA8] hover:bg-[#D6F0FF]'
                      }`}
                    >
                      <MorphStateLabel stateKey={copiedCode ? 'copied' : 'copy'}>
                        {copiedCode ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#007D63]" aria-hidden="true" />
                            <span>コピー済み（LINEに貼れます）</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>参加URLをコピー（LINE用）</span>
                          </>
                        )}
                      </MorphStateLabel>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Right Contextual Panel: Quick Unassigned List */}
            {unassignedPresent.length > 0 && event.status !== EventStatus.SETUP && (
              <div className="lg:col-span-5 surface-card rounded-3xl p-4 sm:p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-display text-sm font-bold text-[#10243E]">未割り当ての出席生徒</h3>
                  <span className="text-xs font-mono tabular-nums font-bold text-[#007D63]">
                    {unassignedPresent.length}名
                  </span>
                </div>
                <div className="max-h-44 overflow-y-auto grid grid-cols-2 gap-1.5 text-xs">
                  {unassignedPresent.map((p) => (
                    <div
                      key={p.studentId}
                      className="px-2.5 py-1.5 rounded-xl bg-[#FAFDFE] flex items-center justify-between gap-2"
                    >
                      <span className="text-[#10243E] font-medium truncate">
                        <span className="font-mono text-[#576E85] mr-1.5">{p.studentNumber}</span>
                        {p.displayName}
                      </span>
                      <span className="text-[11px] text-[#576E85] shrink-0">
                        {p.participantStatus === ParticipantStatus.JOINED ? '参加済' : '未参加'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          {/* Class Awards Ceremony Panel in Console on COMPLETED */}
          {event.status === EventStatus.COMPLETED && classAwards.length > 0 && (
            <ClassAwardsPanel awards={classAwards} variant="student" />
          )}
        </div>
      )}

      {/* TAB 2: Attendance & Participant Management Table */}
      {activeTab === 'participants' && (
        <div className="surface-card rounded-3xl overflow-hidden">
          <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-[#10243E]">
                {isSelfEntry ? 'セルフ登録済み生徒一覧' : '出席・参加ステータス一覧'}
              </h3>
              <p className="text-xs text-[#576E85] mt-0.5">
                {isSelfEntry
                  ? event.status === EventStatus.CHECK_IN
                    ? '参加受付中です。スマホ未所持の生徒を手動追加したり、入力ミスの登録を取り消せます。'
                    : event.status === EventStatus.SETUP
                      ? '参加受付を開始すると、生徒が名前と出席番号を入力して登録できるようになります。'
                      : '参加人数は確定済みです。'
                  : attendanceEditable
                    ? '受付開始前のため、出席・欠席をここで切り替えられます。'
                    : '参加受付開始済みのため、出席・欠席は固定されています。'}
              </p>
            </div>
            <div className="text-xs font-semibold text-[#4A627A] tabular-nums">
              {isSelfEntry
                ? `登録 ${presentParticipants.length}名 / 有効座席 ${event.availableSeatCount}席`
                : `出席 ${presentParticipants.length}名 · 欠席 ${absentParticipants.length}名`}
            </div>
          </div>

          {/* Inline Teacher Manual Add Bar for SELF_ENTRY during CHECK_IN */}
          {isSelfEntry && event.status === EventStatus.CHECK_IN && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsedNum = normalizeStudentNumberInput(manualNumber);
                if (!parsedNum) {
                  setError('出席番号は1〜200の数字で入力してください。');
                  return;
                }
                if (!manualName.trim()) {
                  setError('氏名を入力してください。');
                  return;
                }
                void runAction('manual-add-student', async () => {
                  await repo.addManualParticipant(event.id, parsedNum, manualName.trim());
                  setManualNumber('');
                  setManualName('');
                  setNotice(`${parsedNum}番 ${manualName.trim()} さんを手動追加しました。`);
                });
              }}
              className="mx-5 mb-4 px-4 py-3 bg-[#D2FAEE]/65 rounded-2xl flex flex-wrap items-center gap-2.5"
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#006B56] shrink-0">
                <UserPlus className="w-4 h-4" />
                スマホ未所持の生徒を手動追加:
              </span>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={manualNumber}
                onChange={(e) => setManualNumber(e.target.value)}
                placeholder="番号(例:15)"
                aria-label="手動追加する生徒の出席番号"
                className="w-24 min-h-[44px] px-2.5 rounded-xl bg-white text-sm font-mono text-[#10243E]"
              />
              <input
                type="text"
                autoComplete="off"
                value={manualName}
                maxLength={SCHEMA_LIMITS.DISPLAY_NAME_MAX}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="氏名（例: 佐藤 花子）"
                aria-label="手動追加する生徒の氏名"
                className="flex-1 min-w-[160px] max-w-xs min-h-[44px] px-3 rounded-xl bg-white text-sm text-[#10243E]"
              />
              <button
                type="submit"
                disabled={busyAction !== null}
                className="min-h-[44px] px-4 rounded-xl bg-[#007D63] text-white text-xs font-bold hover:bg-[#006852] disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                生徒を追加
              </button>
            </form>
          )}

          <div className="overflow-x-auto px-3 pb-4">
            {participants.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#576E85]">
                {isSelfEntry
                  ? 'まだ登録された生徒がいません。参加受付を開始すると、生徒の入力内容がリアルタイムでここに並びます。'
                  : '参加対象の生徒が登録されていません。'}
              </div>
            ) : (
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-[#576E85]">
                  <tr>
                    <th className="py-2 px-4 font-semibold w-16">番号</th>
                    <th className="py-2 px-4 font-semibold">氏名</th>
                    <th className="py-2 px-4 font-semibold">出欠</th>
                    <th className="py-2 px-4 font-semibold">参加状態</th>
                    <th className="py-2 px-4 font-semibold">希望提出</th>
                    <th className="py-2 px-4 font-semibold">確定座席</th>
                    <th className="py-2 px-4 font-semibold text-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {participants.map((p, idx) => {
                    const assignment = assignments.find((a) => a.studentId === p.studentId);
                    const isAbsent = p.attendance === AttendanceStatus.ABSENT;
                    return (
                      <tr
                        key={p.studentId}
                        className={
                          isAbsent
                            ? 'bg-[#FAFDFE]/60 text-[#576E85]'
                            : idx % 2 === 0
                              ? 'bg-[#F4FAFF]'
                              : 'bg-white'
                        }
                      >
                        <td className="py-2.5 px-4 font-mono tabular-nums text-xs rounded-l-xl">
                          {p.studentNumber}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-[#10243E]">
                          <span className={isAbsent ? 'line-through text-[#576E85]' : ''}>
                            {p.displayName}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-xs">
                          {attendanceEditable ? (
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() =>
                                runAction('toggle-attendance', () =>
                                  repo.setParticipantAttendance(
                                    event.id,
                                    p.studentId,
                                    isAbsent ? AttendanceStatus.PRESENT : AttendanceStatus.ABSENT,
                                  ),
                                )
                              }
                              aria-label={`${p.displayName}の出欠を切り替え`}
                              className={`px-2.5 py-1 rounded-lg font-bold transition-colors ${
                                isAbsent
                                  ? 'bg-[#FFE0E9] text-[#A6143C] hover:bg-[#FFC2D4]'
                                  : 'bg-[#D2FAEE] text-[#006B56] hover:bg-[#B5F5E3]'
                              }`}
                            >
                              {isAbsent ? '欠席' : '出席'}
                            </button>
                          ) : (
                            <span className={isAbsent ? 'text-[#A6143C] font-semibold' : 'text-[#4A627A]'}>
                              {isAbsent ? '欠席（除外）' : '出席'}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-[#4A627A]">
                          {isAbsent
                            ? '—'
                            : p.participantStatus === ParticipantStatus.JOINED ||
                                p.participantStatus === ParticipantStatus.RECONNECT_REQUESTED
                              ? '参加済み'
                              : '未参加（手動追加）'}
                        </td>
                        <td className="py-2.5 px-4 text-xs tabular-nums text-[#4A627A]">
                          {isAbsent
                            ? '—'
                            : ([1, 2, 3, 4, 5] as RoundNumber[])
                                .filter((r) => r <= Math.max(event.maxRounds, currentRound))
                                .map((r) =>
                                  hasParticipantSubmittedRound(p, r) ? `第${r}済` : `第${r}未`,
                                )
                                .join(' / ')}
                        </td>
                        <td className="py-2.5 px-4 text-xs font-mono tabular-nums">
                          {assignment ? (
                            <span className="font-bold text-[#007D63]">
                              {assignment.seatLabel}（{ASSIGNMENT_TYPE_LABELS[assignment.assignmentType]}）
                            </span>
                          ) : (
                            <span className="text-[#576E85]">未確定</span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right text-xs rounded-r-xl">
                          <div className="inline-flex items-center justify-end gap-3">
                            {!isAbsent && !readOnly && p.uid && (
                              <button
                                type="button"
                                onClick={() =>
                                  runAction('reset-bind', () =>
                                    repo.resetStudentBinding(event.id, p.studentId),
                                  )
                                }
                                className="inline-flex items-center gap-1 text-[#4A627A] hover:text-[#10243E] underline"
                              >
                                <RefreshCw className="w-3 h-3" />
                                端末紐付解除
                              </button>
                            )}
                            {isSelfEntry && event.status === EventStatus.CHECK_IN && (
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() =>
                                  runAction('remove-self-entry', () =>
                                    repo.removeSelfEntryParticipant(event.id, p.studentId),
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[#A6143C] hover:bg-[#FFE0E9] transition-colors font-semibold"
                              >
                                <Trash2 className="w-3 h-3" />
                                登録取消
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Live Mini-Game Battles Monitor */}
      {activeTab === 'battles' && (
        <div className="space-y-4">
          {incompleteBattles.length > 0 && (
            <div className="surface-warm rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs sm:text-sm font-bold text-[#9A3D00]">
                進行中の争奪戦：{incompleteBattles.length}件（全員提出または上限時間で自動決着）
              </div>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  void runAction('close-all-battles', async () => {
                    for (const b of incompleteBattles) {
                      await repo.resolveBattleMatch(event.id, b.battleId, true);
                    }
                    setNotice(`未完了だった ${incompleteBattles.length} 件の争奪戦を一括締切・判定しました。`);
                  })
                }
                className="px-4 py-2 rounded-xl bg-[#C94A00] text-white text-xs font-bold hover:bg-[#D95800] disabled:opacity-45 transition-colors whitespace-nowrap"
              >
                未完了を一括締切・判定（{incompleteBattles.length}件）
              </button>
            </div>
          )}

          {battles.length === 0 ? (
            <div className="surface-card rounded-3xl p-8 text-center text-sm text-[#576E85]">
              争奪戦はまだ発生していません。複数の生徒が同じ席を希望した場合、ここに独立した対戦が表示されます。
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
              {battles.map((battle) => {
                const activeMatch = battle.matches.find((m) => m.matchId === battle.currentMatchId);
                const isGroup = isGroupMiniGame(battle.gameType);
                const matchChoices = activeMatch
                  ? choices.filter(
                      (c) =>
                        c.battleId === battle.battleId &&
                        c.matchId === activeMatch.matchId &&
                        c.subRound === activeMatch.subRound,
                    )
                  : [];
                const submittedIdSet = new Set(matchChoices.map((c) => c.studentId));
                const expectedIds = isGroup
                  ? (activeMatch?.groupParticipantIds ?? battle.participantIds)
                  : [activeMatch?.playerAId, activeMatch?.playerBId].filter((x): x is string => Boolean(x));
                const expectedCount = expectedIds.length;
                const unsubmittedNames = expectedIds
                  .filter((pid) => !submittedIdSet.has(pid))
                  .map((pid) => participants.find((p) => p.studentId === pid)?.displayName ?? pid);
                const winnerName = battle.winnerStudentId
                  ? participants.find((p) => p.studentId === battle.winnerStudentId)?.displayName
                  : null;
                const groupResults =
                  battle.matches[0]?.revealedGroupResults && battle.matches[0].revealedGroupResults.length > 0
                    ? battle.matches[0].revealedGroupResults
                    : null;

                return (
                  <div
                    key={battle.battleId}
                    className="surface-card rounded-3xl p-4 sm:p-5 space-y-3.5"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Swords className="w-4 h-4 text-[#10243E] shrink-0" aria-hidden="true" />
                          <h3 className="font-display text-sm sm:text-base font-bold text-[#10243E]">
                            座席 {battle.targetSeatLabel}（第{battle.round}希望）
                          </h3>
                          <span className="text-[11px] font-bold text-[#9A3D00] bg-[#FFF4BF] rounded-md px-2 py-0.5 whitespace-nowrap">
                            {MINI_GAME_LABELS[battle.gameType]}
                          </span>
                        </div>
                        <p className="text-xs text-[#576E85] mt-1 tabular-nums">
                          対象者 {battle.participantIds.length}名（{isGroup ? '全員一斉決着' : '1対1'}） ·{' '}
                          {battle.status === BattleStatus.COMPLETED
                            ? winnerName
                              ? `勝者: ${winnerName}`
                              : '勝者なし（空席へ返却）'
                            : '進行中'}
                        </p>
                      </div>
                      {activeMatch?.deadlineMs && battle.status !== BattleStatus.COMPLETED && (
                        <CountdownTimer
                          deadlineMs={activeMatch.deadlineMs}
                          label={battle.gameType === MiniGameType.UNIQUE_CARD ? '制限' : '目安'}
                          compact
                        />
                      )}
                    </div>

                    {/* Active Match Progress */}
                    {activeMatch && battle.status !== BattleStatus.COMPLETED && (
                      <div className="bg-[#FAFDFE] rounded-2xl p-4 space-y-2.5">
                        <div className="flex items-center justify-between text-xs text-[#4A627A]">
                          <span>
                            {isGroup
                              ? `全員同時チャレンジ中${
                                  activeMatch.subRound > 1 ? `（第${activeMatch.subRound}戦・再戦）` : ''
                                }`
                              : `${activeMatch.bracketRound}回戦 · ${activeMatch.subRound}本目${
                                  activeMatch.consecutiveDraws > 0
                                    ? `（引き分け ${activeMatch.consecutiveDraws}回）`
                                    : ''
                                }`}
                          </span>
                          <span className="font-mono tabular-nums font-bold text-[#10243E]">
                            提出 {submittedIdSet.size} / {expectedCount}名
                          </span>
                        </div>

                        {isGroup ? (
                          <div className="flex flex-wrap gap-1.5">
                            {expectedIds.map((pid) => {
                              const pName =
                                participants.find((p) => p.studentId === pid)?.displayName ?? pid;
                              const done = submittedIdSet.has(pid);
                              return (
                                <span
                                  key={pid}
                                  className={`px-2.5 py-1 rounded-xl text-xs font-bold ${
                                    done
                                      ? 'bg-[#D2FAEE] text-[#006B56]'
                                      : 'bg-white text-[#4A627A]'
                                  }`}
                                >
                                  {pName}：{done ? '提出済' : '入力中'}
                                </span>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="flex items-center justify-between text-sm font-bold text-[#10243E]">
                            <span>{activeMatch.playerAName}</span>
                            <span className="text-xs font-bold text-[#C94A00]">VS</span>
                            <span>{activeMatch.playerBName}</span>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] text-[#576E85]">
                            {unsubmittedNames.length > 0
                              ? `未提出: ${unsubmittedNames.join('、')}`
                              : '全員提出済み（自動判定中）'}
                          </span>
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() =>
                              runAction(`timeout-${battle.battleId}`, () =>
                                repo.resolveBattleMatch(event.id, battle.battleId, true),
                              )
                            }
                            className="px-3.5 py-1.5 rounded-xl bg-white text-xs font-bold text-[#A6143C] hover:bg-[#FFE0E9] transition-colors shrink-0"
                          >
                            未提出を締切・判定
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Completed Group Podium OR Bracket Match History */}
                    {isGroup && groupResults ? (
                      <div className="space-y-1">
                        {groupResults.map((r) => (
                          <div
                            key={r.studentId}
                            className={`flex items-center justify-between text-xs px-3 py-2 rounded-xl ${
                              r.studentId === battle.winnerStudentId
                                ? 'bg-[#D2FAEE] font-extrabold text-[#006B56]'
                                : 'bg-[#F4FAFF] text-[#4A627A]'
                            }`}
                          >
                            <span>
                              {r.submitted ? `${r.rank}位` : '未'}: {r.displayName}
                            </span>
                            <span className="font-mono tabular-nums">
                              {formatGroupResultScore(battle.gameType, r, battle.matches[0])}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : !isGroup ? (
                      <div className="space-y-1">
                        {battle.matches.map((m) => (
                          <div
                            key={m.matchId}
                            className="flex items-center justify-between text-xs px-3 py-2 rounded-xl bg-[#F4FAFF]"
                          >
                            <span className="text-[#10243E] font-medium">
                              R{m.bracketRound}: {m.playerAName ?? '—'}
                              {m.playerBName ? ` vs ${m.playerBName}` : '（不戦勝）'}
                            </span>
                            <span className="text-[#4A627A] tabular-nums">
                              {m.resolution === MatchResolution.BYE
                                ? '不戦勝'
                                : m.winnerId
                                  ? `勝: ${
                                      m.winnerId === m.playerAId ? m.playerAName : m.playerBName
                                    }${
                                      m.revealedHandA && m.revealedHandB
                                        ? ` (${RPS_HAND_LABELS[m.revealedHandA]}/${RPS_HAND_LABELS[m.revealedHandB]})`
                                        : m.revealedCardA != null && m.revealedCardB != null
                                          ? ` ([${m.revealedCardA}] vs [${m.revealedCardB}]${
                                              isGiantKilling(m.revealedCardA, m.revealedCardB) ? ' 逆転!' : ''
                                            })`
                                          : ''
                                    }`
                                  : m.resolution === MatchResolution.DOUBLE_FORFEIT
                                    ? '両者不戦敗'
                                    : m.matchId === battle.currentMatchId
                                      ? '対戦中'
                                      : '待機中'}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Classroom Projector Stage Mode */}
      {showProjectorMode && (
        <ProjectorStageModal
          bundle={bundle}
          joinUrl={joinUrl}
          flipView={flipSeatMap}
          onToggleFlipView={() => setFlipSeatMap((v) => !v)}
          onOpenQrSpotlight={() => setShowQrSpotlight(true)}
          onClose={() => setShowProjectorMode(false)}
          primaryControl={primaryPhaseControl}
          secondaryControl={secondaryPhaseControl}
          onResolveBattleTimeout={(battleId) =>
            void runAction(`timeout-${battleId}`, () =>
              repo.resolveBattleMatch(event.id, battleId, true),
            )
          }
          busyAction={busyAction}
          demoAction={demoPhaseAction}
        />
      )}

      {/* Final Random Seat Roulette Reveal (renders above Console & Projector Mode) */}
      {rouletteItems && rouletteItems.length > 0 && (
        <FinalRandomRouletteModal
          items={rouletteItems}
          onClose={() => setRouletteItems(null)}
        />
      )}

      {/* Giant QR Spotlight Modal */}
      {showQrSpotlight && (
        <QrSpotlightModal
          title={event.title}
          className={event.className}
          joinCode={event.joinCode}
          joinUrl={joinUrl}
          status={event.status}
          registrationMode={event.registrationMode}
          availableSeatCount={event.availableSeatCount}
          joinedCount={isSelfEntry && event.status === EventStatus.CHECK_IN ? livePresentCount : joinedCount}
          presentCount={livePresentCount}
          onClose={() => setShowQrSpotlight(false)}
          primaryActionLabel={
            event.status === EventStatus.SETUP || event.status === EventStatus.CHECK_IN
              ? primaryPhaseControl?.label
              : undefined
          }
          onPrimaryAction={
            event.status === EventStatus.SETUP || event.status === EventStatus.CHECK_IN
              ? primaryPhaseControl?.onClick
              : undefined
          }
          primaryActionDisabled={primaryPhaseControl?.disabled}
        />
      )}

      {/* Cancel Event Confirmation Modal */}
      {confirmCancel && (
        <div
          ref={cancelDialogRef}
          tabIndex={-1}
          className="modal-backdrop-enter fixed inset-0 z-50 bg-[#10243E]/45 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-event-dialog-title"
          aria-describedby="cancel-event-dialog-desc"
        >
          <div className="modal-panel-enter surface-elevated rounded-3xl max-w-md w-full p-6 space-y-4">
            <h3 id="cancel-event-dialog-title" className="font-display text-lg font-bold text-[#10243E]">
              この席替えを中止しますか？
            </h3>
            <p id="cancel-event-dialog-desc" className="text-sm text-[#4A627A] leading-relaxed">
              席替えを中止すると参加コードは無効になり、生徒は操作できなくなります。やり直す場合は新しい席替えを作成してください。誤操作防止のため、中止ボタンを約1秒長押ししてください。
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmCancel(false)}
                className="pressable min-h-[44px] px-4 rounded-xl bg-[#E9F3FA] text-sm font-bold text-[#10243E] hover:bg-[#DCECF8] transition-colors"
              >
                キャンセル
              </button>
              <HoldConfirmButton
                label="長押しで席替えを中止"
                holdingLabel="そのまま長押しで中止…"
                busyLabel="中止処理中..."
                busy={busyAction === 'cancel'}
                onConfirm={() => {
                  setConfirmCancel(false);
                  void runAction('cancel', () => repo.cancelEvent(event.id));
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
