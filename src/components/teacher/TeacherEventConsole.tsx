import { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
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
} from 'lucide-react';
import { verifyDataIntegrity } from '../../engine/allocation';
import { areAllActiveMatchChoicesSubmitted, isGiantKilling } from '../../engine/rps';
import { isAttendanceEditable, isEventReadOnly } from '../../engine/stateMachine';
import {
  ACTIVE_MINI_GAME_MODES,
  ASSIGNMENT_TYPE_LABELS,
  AttendanceStatus,
  BattleStatus,
  EVENT_STATUS_LABELS,
  EventSeat,
  EventStatus,
  getCurrentRoundNumber,
  getRoundMiniGameMode,
  GroupMatchResultEntry,
  isGroupMiniGame,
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
import { formatUserErrorMessage } from '../../utils/errorFormat';
import { CountdownTimer } from '../CountdownTimer';
import { PhaseProgressBar } from '../PhaseProgressBar';
import { SeatBattleOverlay, SeatMap } from '../SeatMap';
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

function formatGroupResultScore(gameType: MiniGameType, entry: GroupMatchResultEntry): string {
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
    const sign = entry.elapsedMs >= SCHEMA_LIMITS.TIMER_TARGET_MS ? '+' : '-';
    const diff = (Math.abs(entry.elapsedMs - SCHEMA_LIMITS.TIMER_TARGET_MS) / 1000).toFixed(2);
    return `${(entry.elapsedMs / 1000).toFixed(2)}秒（誤差 ${sign}${diff}秒）`;
  }
  if (gameType === MiniGameType.QUICK_DRAW && entry.elapsedMs != null) {
    if (entry.isBurst || entry.elapsedMs >= SCHEMA_LIMITS.QUICK_DRAW_FALSE_START_MS) {
      return `フライング失敗${entry.wonByTiebreak ? '（抽選勝）' : ''}`;
    }
    return `${(entry.elapsedMs / 1000).toFixed(3)}秒`;
  }
  if (gameType === MiniGameType.ODD_ONE_OUT) {
    return `${entry.memoryScore ?? 0} / ${SCHEMA_LIMITS.ODD_ONE_OUT_QUESTION_COUNT}問${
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

  const resolvingMatchesRef = useRef<Set<string>>(new Set());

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
    if (
      bundle.event.status !== EventStatus.BATTLE_1 &&
      bundle.event.status !== EventStatus.BATTLE_2 &&
      bundle.event.status !== EventStatus.BATTLE_3
    ) {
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

  const integrity = useMemo(() => {
    if (!bundle) return null;
    return verifyDataIntegrity({
      participants: bundle.participants,
      seats: bundle.seats,
      assignments: bundle.assignments,
    });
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
  const reconnectRequests = presentParticipants.filter(
    (p) => p.participantStatus === ParticipantStatus.RECONNECT_REQUESTED,
  );
  const assignedStudentIds = new Set(assignments.map((a) => a.studentId));
  const unassignedPresent = presentParticipants.filter((p) => !assignedStudentIds.has(p.studentId));

  const currentRound: RoundNumber = getCurrentRoundNumber(event.status);
  const currentRoundMiniGameMode = getRoundMiniGameMode(event, currentRound);
  const isPreferencePhase =
    event.status === EventStatus.PREFERENCE_1 ||
    event.status === EventStatus.PREFERENCE_2 ||
    event.status === EventStatus.PREFERENCE_3;
  const isBattlePhase =
    event.status === EventStatus.BATTLE_1 ||
    event.status === EventStatus.BATTLE_2 ||
    event.status === EventStatus.BATTLE_3;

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
    event.status === EventStatus.PREFERENCE_2 || event.status === EventStatus.PREFERENCE_3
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
    if (event.status === EventStatus.PREFERENCE_1) {
      return {
        label: '第1希望を締め切って判定する',
        tone: 'blue' as const,
        disabled: busyAction !== null,
        onClick: () =>
          void runAction('close-pref-1', async () => {
            const res = await repo.closePreferenceRound(event.id, 1);
            playConfirmSound();
            setNotice(
              `第1希望を締め切りました：単独確定 ${res.autoAssignedCount}名 / 争奪戦 ${res.battleCount}件`,
            );
            if (res.battleCount > 0) setActiveTab('battles');
          }),
      };
    }
    if (event.status === EventStatus.BATTLE_1 && incompleteBattles.length === 0) {
      if (unassignedPresent.length > 0 && event.maxRounds >= 2) {
        return {
          label: `第2希望受付を開始する（対象 ${unassignedPresent.length}名）`,
          tone: 'emerald' as const,
          disabled: busyAction !== null,
          onClick: () =>
            void runAction('start-pref-2', async () => {
              await repo.startPreferenceRound(event.id, 2);
              playConfirmSound();
              setActiveTab('overview');
            }),
        };
      }
      return {
        label: '最終割り当て・確認へ進む',
        tone: 'emerald' as const,
        disabled: busyAction !== null,
        onClick: () => void runAction('enter-final', () => repo.enterFinalReview(event.id)),
      };
    }
    if (event.status === EventStatus.PREFERENCE_2) {
      return {
        label: '第2希望を締め切って判定する',
        tone: 'blue' as const,
        disabled: busyAction !== null,
        onClick: () =>
          void runAction('close-pref-2', async () => {
            const res = await repo.closePreferenceRound(event.id, 2);
            playConfirmSound();
            setNotice(
              `第2希望を締め切りました：単独確定 ${res.autoAssignedCount}名 / 争奪戦 ${res.battleCount}件`,
            );
            if (res.battleCount > 0) setActiveTab('battles');
          }),
      };
    }
    if (event.status === EventStatus.BATTLE_2 && incompleteBattles.length === 0) {
      if (unassignedPresent.length > 0 && event.maxRounds >= 3) {
        return {
          label: `第3希望受付を開始する（対象 ${unassignedPresent.length}名）`,
          tone: 'emerald' as const,
          disabled: busyAction !== null,
          onClick: () =>
            void runAction('start-pref-3', async () => {
              await repo.startPreferenceRound(event.id, 3);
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
            setActiveTab('overview');
          }),
      };
    }
    if (event.status === EventStatus.PREFERENCE_3) {
      return {
        label: '第3希望を締め切って判定する',
        tone: 'blue' as const,
        disabled: busyAction !== null,
        onClick: () =>
          void runAction('close-pref-3', async () => {
            const res = await repo.closePreferenceRound(event.id, 3);
            playConfirmSound();
            setNotice(
              `第3希望を締め切りました：単独確定 ${res.autoAssignedCount}名 / 争奪戦 ${res.battleCount}件`,
            );
            if (res.battleCount > 0) setActiveTab('battles');
          }),
      };
    }
    if (event.status === EventStatus.BATTLE_3 && incompleteBattles.length === 0) {
      return {
        label: '最終割り当て・確認へ進む',
        tone: 'emerald' as const,
        disabled: busyAction !== null,
        onClick: () =>
          void runAction('enter-final', async () => {
            await repo.enterFinalReview(event.id);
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
            const count = await repo.runFinalRandom(event.id);
            playConfirmSound();
            setNotice(`未割り当ての ${count} 名にランダムで座席を割り当てました。`);
          }),
      };
    }
    // Flexible classroom pacing: let teacher skip straight to final random after Round 1 or 2 battles if short on time
    if (
      ((event.status === EventStatus.BATTLE_1 && event.maxRounds >= 2) ||
        (event.status === EventStatus.BATTLE_2 && event.maxRounds >= 3)) &&
      incompleteBattles.length === 0 &&
      unassignedPresent.length > 0
    ) {
      return {
        label: '最終確認へスキップ（残りランダム）',
        icon: 'shuffle' as const,
        disabled: busyAction !== null,
        onClick: () =>
          void runAction('skip-to-final', async () => {
            await repo.enterFinalReview(event.id);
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
          barColor: capacityOk ? 'bg-[#00B894]' : 'bg-[#FF3B6B]',
        };
      }
      return {
        label: '有効座席 / 出席予定',
        value: `${event.availableSeatCount}席`,
        sub: `/ 出席 ${event.presentCount}名`,
        percent: capacityOk
          ? 100
          : Math.min(100, Math.round((event.availableSeatCount / Math.max(1, event.presentCount)) * 100)),
        barColor: capacityOk ? 'bg-[#00B894]' : 'bg-[#FF3B6B]',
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
          barColor: livePresentCount > event.availableSeatCount ? 'bg-[#FF3B6B]' : 'bg-[#00B894]',
        };
      }
      return {
        label: '参加済み（出席者）',
        value: `${joinedCount}`,
        sub: `/ ${livePresentCount}名（${joinPercent}%）`,
        percent: joinPercent,
        barColor: 'bg-[#00B894]',
      };
    }
    if (isPreferencePhase) {
      return {
        label: `第${currentRound}希望 提出済み`,
        value: `${currentRoundPrefs.length}`,
        sub: `/ ${roundTargetCount}名（${prefPercent}%）`,
        percent: prefPercent,
        barColor: 'bg-[#0095FF]',
      };
    }
    if (isBattlePhase) {
      return {
        label: 'ミニゲーム争奪戦',
        value: `${completedBattlesCount}`,
        sub: `/ ${battles.length}件完了（残 ${incompleteBattles.length}）`,
        percent: battlePercent,
        barColor: incompleteBattles.length > 0 ? 'bg-[#FF6B00]' : 'bg-[#00B894]',
      };
    }
    return {
      label: '座席確定済み',
      value: `${assignments.length}`,
      sub: `/ ${livePresentCount}名（${assignPercent}%）`,
      percent: assignPercent,
      barColor: 'bg-[#00B894]',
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
        ? `残り ${incompleteBattles.length} 件の争奪戦が進行中です。全員提出で即決着します（自動失格なし・未提出は先生のボタンで締切可能）。`
        : 'すべての争奪戦が完了しました！次のラウンドへ進むか、最終確認へスキップできます。';
    }
    if (event.status === EventStatus.FINAL_REVIEW) {
      return unassignedPresent.length > 0
        ? `未割り当ての出席生徒が ${unassignedPresent.length} 名残っています。ランダム割り当てを実行してください。`
        : '全員の仮割り当てが完了しました。下の整合性チェックを確認して座席表を確定してください。';
    }
    if (event.status === EventStatus.COMPLETED) {
      return '座席表は確定済みです（読み取り専用）。すべての出席生徒に重複なく1席ずつ割り当てられました。';
    }
    return 'このイベントは中止されました。';
  })();

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 space-y-4">
      {/* BAND 1: Unified Slim Borderless Command Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[38px] px-3.5 rounded-xl bg-white surface-card text-xs font-semibold text-[#10243E] hover:bg-[#EAF7FF] transition-colors inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4 text-[#4A627A]" />
            一覧へ
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-xl font-bold text-[#10243E] truncate leading-tight">
              {event.title}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#7A90A6] tabular-nums">
              <span>{event.className}</span>
              <span aria-hidden="true">·</span>
              <span>
                コード <strong className="font-mono text-[#10243E]">{event.joinCode}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {isSelfEntry && event.status === EventStatus.SETUP
                  ? '生徒セルフ入力方式'
                  : isSelfEntry
                    ? `登録 ${livePresentCount}名（セルフ入力）`
                    : `出席 ${livePresentCount}名 / 欠席 ${absentParticipants.length}名`}
              </span>
              <span aria-hidden="true">·</span>
              <span>有効 {event.availableSeatCount}席</span>
              <span aria-hidden="true">·</span>
              <span>
                第{currentRound}戦ゲーム{' '}
                <strong className="text-[#10243E]">
                  {MINI_GAME_MODE_LABELS[currentRoundMiniGameMode]}
                </strong>
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {event.status !== EventStatus.CANCELLED && (
            <>
              <button
                type="button"
                onClick={() => setShowProjectorMode(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#00B894] text-white text-xs font-bold hover:bg-[#009E7E] transition-colors whitespace-nowrap"
              >
                <Monitor className="w-4 h-4" />
                プロジェクター表示
              </button>
              <button
                type="button"
                onClick={handleCopyCode}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
                  copiedCode
                    ? 'bg-[#D2FAEE] text-[#006B56]'
                    : 'bg-[#EAF7FF] text-[#005EA8] hover:bg-[#D6F0FF]'
                }`}
              >
                {copiedCode ? (
                  <>
                    <Check className="w-4 h-4 text-[#00B894]" />
                    URLコピー済み
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    参加URLをコピー
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowQrSpotlight(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D2FAEE] text-xs font-bold text-[#006B56] hover:bg-[#B5F5E3] transition-colors whitespace-nowrap"
              >
                <QrCode className="w-4 h-4" />
                QRを大きく表示
              </button>
            </>
          )}
          {onOpenStudentPreview &&
            event.status !== EventStatus.SETUP &&
            event.status !== EventStatus.CANCELLED && (
              <button
                type="button"
                onClick={() => onOpenStudentPreview(event.joinCode)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white surface-card text-xs font-semibold text-[#10243E] hover:bg-[#EAF7FF] transition-colors whitespace-nowrap"
              >
                <Smartphone className="w-4 h-4 text-[#4A627A]" />
                生徒画面を開く
              </button>
            )}
          {event.status === EventStatus.COMPLETED && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white surface-card text-xs font-semibold text-[#10243E] hover:bg-[#EAF7FF] transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-[#00B894]" />
              CSV出力
            </button>
          )}
          {!readOnly && (
            <button
              type="button"
              onClick={() => setConfirmCancel(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#EAF7FF] text-xs font-semibold text-[#4A627A] hover:bg-[#FFE0E9] hover:text-[#A6143C] transition-colors whitespace-nowrap"
            >
              <XCircle className="w-4 h-4" />
              中止
            </button>
          )}
        </div>
      </div>

      {/* BAND 2: Integrated Phase Progress + Focal Live Metric + Single Primary Next Action */}
      <div className="surface-card rounded-3xl px-4 sm:px-5 py-4 space-y-3.5">
        <PhaseProgressBar status={event.status} maxRounds={event.maxRounds} variant="compact" />

        <div className="rounded-2xl bg-[#FAFDFE] px-4 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Left: Active Phase & Crisp Guidance */}
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 className="font-display text-sm sm:text-base font-bold text-[#10243E]">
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
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white text-[11px] font-bold text-[#0095FF] hover:bg-[#D6F0FF] transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                    30秒延長
                  </button>
                </>
              )}
            </div>
            <p className="text-xs sm:text-sm text-[#4A627A] leading-snug">{phaseGuidanceText}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#7A90A6] font-mono tabular-nums pt-0.5">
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
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-4 shrink-0">
            <div className="min-w-[168px] space-y-1.5">
              <div className="text-[11px] font-semibold text-[#7A90A6]">{focalMetric.label}</div>
              <div className="font-mono tabular-nums text-base font-extrabold text-[#10243E] leading-none">
                {focalMetric.value}
                <span className="text-xs font-medium text-[#7A90A6] ml-1">{focalMetric.sub}</span>
              </div>
              <div className="h-2 w-full bg-white rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 rounded-full ${focalMetric.barColor}`}
                  style={{ width: `${focalMetric.percent}%` }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {demoPhaseAction && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={demoPhaseAction.onClick}
                  className="px-3.5 py-2.5 rounded-xl bg-white text-xs font-semibold text-[#10243E] hover:bg-[#EAF7FF] disabled:opacity-40 transition-colors whitespace-nowrap"
                >
                  テスト：{demoPhaseAction.label}
                </button>
              )}

              {secondaryPhaseControl && (
                <button
                  type="button"
                  disabled={secondaryPhaseControl.disabled}
                  onClick={secondaryPhaseControl.onClick}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0095FF] text-white text-xs sm:text-sm font-bold hover:bg-[#007DE0] disabled:opacity-40 transition-colors whitespace-nowrap"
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
                  className={`inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-white text-xs sm:text-sm font-bold disabled:opacity-40 transition-colors whitespace-nowrap ${
                    primaryPhaseControl.tone === 'blue'
                      ? 'bg-[#0095FF] hover:bg-[#007DE0]'
                      : 'bg-[#00B894] hover:bg-[#009E7E]'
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
          <div className="surface-clay rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-medium flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {isSelfEntry
              ? '使用可能な座席が0席です。座席をクリックして1席以上有効にしてください。'
              : `使用可能な座席数（${event.availableSeatCount}席）が出席者数（${event.presentCount}名）より少ないため、受付を開始できません。座席を有効化するか出席設定を見直してください。`}
          </div>
        )}
        {event.status === EventStatus.CHECK_IN && !checkInReady && (
          <div className="surface-warm rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-medium flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {livePresentCount === 0
              ? 'まだ参加登録した生徒がいません。生徒が1名以上登録すると第1希望受付を開始できます。'
              : `登録人数（${livePresentCount}名）が有効座席数（${event.availableSeatCount}席）を超えています。「出席・参加名簿」タブから重複・誤入力を削除してください。`}
          </div>
        )}

        {/* Live Per-Round Mini-Game & Max Rounds Config Strip (editable anytime before final review!) */}
        {!readOnly && event.status !== EventStatus.FINAL_REVIEW && (
          <div className="rounded-2xl bg-[#F4FAFF] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 font-bold text-[#10243E]">
                <Clock className="w-3.5 h-3.5 text-[#00B894]" />
                進行中の設定：
              </span>
              {([1, 2, 3] as RoundNumber[]).map((r) => {
                const key = (`round${r}` as keyof RoundMiniGames);
                const alreadyStartedBattle =
                  (r === 1 &&
                    event.status !== EventStatus.SETUP &&
                    event.status !== EventStatus.CHECK_IN &&
                    event.status !== EventStatus.PREFERENCE_1) ||
                  (r === 2 &&
                    (event.status === EventStatus.BATTLE_2 ||
                      event.status === EventStatus.PREFERENCE_3 ||
                      event.status === EventStatus.BATTLE_3)) ||
                  (r === 3 && event.status === EventStatus.BATTLE_3);
                const active = r <= event.maxRounds;
                return (
                  <label
                    key={r}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white ${
                      !active ? 'opacity-45' : ''
                    }`}
                  >
                    <span className="font-bold text-[#00B894] whitespace-nowrap">R{r}</span>
                    <select
                      aria-label={`第${r}希望のミニゲーム`}
                      disabled={busyAction !== null || alreadyStartedBattle || !active}
                      value={event.roundMiniGames[key]}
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
                      className="bg-transparent text-xs font-semibold text-[#10243E] focus:outline-none max-w-[155px]"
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
              <span className="text-[11px] font-semibold text-[#7A90A6]">最大ラウンド：</span>
              {([1, 2, 3] as RoundNumber[]).map((r) => {
                const disabled =
                  busyAction !== null ||
                  r < currentRound ||
                  (r === 1 && event.status === EventStatus.PREFERENCE_2);
                return (
                  <button
                    key={r}
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      void runAction(`live-max-rounds-${r}`, async () => {
                        await repo.updateLiveEventConfig(event.id, { maxRounds: r });
                        setNotice(`最大ラウンド数を「${r}回」に変更しました。`);
                      })
                    }
                    className={`px-2 py-0.5 rounded-lg text-[11px] font-bold transition-colors disabled:opacity-40 ${
                      event.maxRounds === r
                        ? 'bg-[#00B894] text-white'
                        : 'bg-white text-[#4A627A] hover:bg-[#EAF7FF]'
                    }`}
                  >
                    {r}回
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Inline Alerts */}
      {error && (
        <div className="surface-clay rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-medium flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs font-bold underline shrink-0"
          >
            閉じる
          </button>
        </div>
      )}
      {notice && (
        <div className="surface-notice rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-medium flex items-center justify-between gap-3">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-bold underline shrink-0"
          >
            閉じる
          </button>
        </div>
      )}

      {/* Reconnect Approval Queue (Spec 11) */}
      {reconnectRequests.length > 0 && !readOnly && (
        <div className="surface-warm rounded-2xl px-4 py-3.5 space-y-2.5">
          <div className="text-xs sm:text-sm font-bold">
            別端末からの再接続リクエスト（{reconnectRequests.length}件）
          </div>
          <div className="space-y-1.5">
            {reconnectRequests.map((p) => (
              <div
                key={p.studentId}
                className="flex flex-wrap items-center justify-between gap-3 bg-white/85 rounded-xl px-3.5 py-2.5"
              >
                <span className="text-xs sm:text-sm font-medium text-[#10243E]">
                  {p.studentNumber}番 {p.displayName} — 新しい端末への切り替えを要求中
                </span>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() =>
                    runAction('approve-reconnect', () => repo.approveReconnect(event.id, p.studentId))
                  }
                  className="px-3.5 py-1.5 rounded-xl bg-[#00B894] text-white text-xs font-bold hover:bg-[#009E7E] transition-colors"
                >
                  再接続を承認する
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* View Switcher Tabs + SeatMap Quick Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-1 bg-[#EAF7FF] rounded-2xl w-fit" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'overview'}
            onClick={() => setActiveTab('overview')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
              activeTab === 'overview'
                ? 'bg-white text-[#10243E] shadow-xs'
                : 'text-[#4A627A] hover:text-[#10243E]'
            }`}
          >
            座席表（大表示）
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'participants'}
            onClick={() => setActiveTab('participants')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
              activeTab === 'participants'
                ? 'bg-white text-[#10243E] shadow-xs'
                : 'text-[#4A627A] hover:text-[#10243E]'
            }`}
          >
            出席・参加名簿（{participants.length}名）
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'battles'}
            onClick={() => setActiveTab('battles')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
              activeTab === 'battles'
                ? 'bg-white text-[#10243E] shadow-xs'
                : incompleteBattles.length > 0
                  ? 'text-[#D95800] hover:text-[#9A3D00]'
                  : 'text-[#4A627A] hover:text-[#10243E]'
            }`}
          >
            ミニゲーム争奪戦（{battles.length}件{incompleteBattles.length > 0 ? ` · 残${incompleteBattles.length}` : ''}）
          </button>
        </div>

        {activeTab === 'overview' && (
          <div className="flex items-center gap-2">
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
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white surface-card text-xs font-semibold text-[#10243E] hover:bg-[#EAF7FF] transition-colors whitespace-nowrap"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-[#4A627A]" />
              {flipSeatMap ? '黒板を上へ' : '黒板を下へ反転'}
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: Full-Width Giant Classroom SeatMap + Contextual Bottom Panels */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* Giant Full-Width Classroom Seat Map */}
          <div className="surface-card rounded-3xl p-4 sm:p-5 lg:p-6">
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
                            <CheckCircle2 className="w-4 h-4 text-[#00B894] shrink-0 mt-0.5" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-[#A6143C] shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#10243E]">{c.label}</div>
                            <div className="text-xs text-[#7A90A6] mt-0.5 tabular-nums">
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
                          className="h-10 px-3 rounded-xl bg-white text-xs text-[#10243E] flex-1 max-w-sm focus:outline-none focus:ring-2 focus:ring-[#00B894]/25"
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
                          <span className="text-xs font-bold text-[#0095FF]">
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
                      <p className="text-xs text-[#7A90A6]">
                        教室投影時は右の「QRを大きく表示」を使うと最後列からも読み取れます。
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap sm:flex-col gap-2 w-full sm:w-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowQrSpotlight(true)}
                      className="flex-1 sm:flex-none min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#00B894] text-white text-xs font-bold hover:bg-[#009E7E] transition-colors whitespace-nowrap"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      QRを大きく表示
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className={`flex-1 sm:flex-none min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
                        copiedCode
                          ? 'bg-[#D2FAEE] text-[#006B56]'
                          : 'bg-[#EAF7FF] text-[#005EA8] hover:bg-[#D6F0FF]'
                      }`}
                    >
                      {copiedCode ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#00B894]" />
                          コピー済み（LINEに貼れます）
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          参加URLをコピー（LINE用）
                        </>
                      )}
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
                  <span className="text-xs font-mono tabular-nums font-bold text-[#00B894]">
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
                        <span className="font-mono text-[#7A90A6] mr-1.5">{p.studentNumber}</span>
                        {p.displayName}
                      </span>
                      <span className="text-[11px] text-[#7A90A6] shrink-0">
                        {p.participantStatus === ParticipantStatus.JOINED ? '参加済' : '未参加'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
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
              <p className="text-xs text-[#7A90A6] mt-0.5">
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
                value={manualNumber}
                onChange={(e) => setManualNumber(e.target.value)}
                placeholder="番号(例:15)"
                aria-label="手動追加する生徒の出席番号"
                className="w-24 h-9 px-2.5 rounded-xl bg-white text-xs font-mono text-[#10243E] focus:outline-none focus:ring-2 focus:ring-[#00B894]/30"
              />
              <input
                type="text"
                value={manualName}
                maxLength={SCHEMA_LIMITS.DISPLAY_NAME_MAX}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="氏名（例: 佐藤 花子）"
                aria-label="手動追加する生徒の氏名"
                className="flex-1 min-w-[160px] max-w-xs h-9 px-3 rounded-xl bg-white text-xs text-[#10243E] focus:outline-none focus:ring-2 focus:ring-[#00B894]/30"
              />
              <button
                type="submit"
                disabled={busyAction !== null}
                className="h-9 px-4 rounded-xl bg-[#00B894] text-white text-xs font-bold hover:bg-[#009E7E] disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                生徒を追加
              </button>
            </form>
          )}

          <div className="overflow-x-auto px-3 pb-4">
            {participants.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#7A90A6]">
                {isSelfEntry
                  ? 'まだ登録された生徒がいません。参加受付を開始すると、生徒の入力内容がリアルタイムでここに並びます。'
                  : '参加対象の生徒が登録されていません。'}
              </div>
            ) : (
              <table className="w-full text-sm text-left border-separate border-spacing-y-1">
                <thead className="text-xs text-[#7A90A6]">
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
                            ? 'bg-[#FAFDFE]/60 text-[#7A90A6]'
                            : idx % 2 === 0
                              ? 'bg-[#F4FAFF]'
                              : 'bg-white'
                        }
                      >
                        <td className="py-2.5 px-4 font-mono tabular-nums text-xs rounded-l-xl">
                          {p.studentNumber}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-[#10243E]">
                          <span className={isAbsent ? 'line-through text-[#7A90A6]' : ''}>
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
                            : p.participantStatus === ParticipantStatus.JOINED
                              ? '参加済み'
                              : p.participantStatus === ParticipantStatus.RECONNECT_REQUESTED
                                ? '再接続承認待ち'
                                : '未参加（手動追加）'}
                        </td>
                        <td className="py-2.5 px-4 text-xs tabular-nums text-[#4A627A]">
                          {isAbsent
                            ? '—'
                            : [
                                p.hasSubmittedRound1 ? '第1済' : '第1未',
                                ...(event.maxRounds >= 2
                                  ? [p.hasSubmittedRound2 ? '第2済' : '第2未']
                                  : []),
                                ...(event.maxRounds >= 3
                                  ? [p.hasSubmittedRound3 ? '第3済' : '第3未']
                                  : []),
                              ].join(' / ')}
                        </td>
                        <td className="py-2.5 px-4 text-xs font-mono tabular-nums">
                          {assignment ? (
                            <span className="font-bold text-[#00B894]">
                              {assignment.seatLabel}（{ASSIGNMENT_TYPE_LABELS[assignment.assignmentType]}）
                            </span>
                          ) : (
                            <span className="text-[#7A90A6]">未確定</span>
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
            <div className="surface-warm rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs sm:text-sm font-bold text-[#9A3D00]">
                進行中の争奪戦：{incompleteBattles.length}件（全員提出で自動決着・時間切れ自動失格なし）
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
                className="px-4 py-2 rounded-xl bg-[#FF6B00] text-white text-xs font-bold hover:bg-[#D95800] disabled:opacity-45 transition-colors whitespace-nowrap"
              >
                未完了を一括締切・判定（{incompleteBattles.length}件）
              </button>
            </div>
          )}

          {battles.length === 0 ? (
            <div className="surface-card rounded-3xl p-8 text-center text-sm text-[#7A90A6]">
              争奪戦はまだ発生していません。複数の生徒が同じ席を希望した場合、ここに独立した対戦が表示されます。
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
                    className="surface-card rounded-3xl p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Swords className="w-4 h-4 text-[#00B894]" />
                          <h3 className="font-display text-base font-bold text-[#10243E]">
                            座席 {battle.targetSeatLabel} 争奪戦（第{battle.round}希望）
                          </h3>
                          <span className="text-xs font-bold text-[#9A3D00] bg-[#FFF4BF] rounded-lg px-2.5 py-0.5">
                            {MINI_GAME_LABELS[battle.gameType]}
                          </span>
                        </div>
                        <p className="text-xs text-[#7A90A6] mt-1 tabular-nums">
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
                          label="目安"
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
                            <span className="text-xs font-bold text-[#FF6B00]">VS</span>
                            <span>{activeMatch.playerBName}</span>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] text-[#7A90A6]">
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
                              {formatGroupResultScore(battle.gameType, r)}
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
          className="fixed inset-0 z-50 bg-[#10243E]/45 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="surface-elevated rounded-3xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-[#10243E]">イベントを中止しますか？</h3>
            <p className="text-sm text-[#4A627A] leading-relaxed">
              イベントを中止すると参加コードは無効になり、生徒は操作できなくなります。やり直す場合は新しいイベントを作成してください。
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmCancel(false)}
                className="px-4 py-2.5 rounded-xl bg-[#EAF7FF] text-sm font-semibold text-[#4A627A] hover:bg-[#D6F0FF] transition-colors"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmCancel(false);
                  void runAction('cancel', () => repo.cancelEvent(event.id));
                }}
                className="px-5 py-2.5 rounded-xl bg-[#FF3B6B] text-white text-sm font-bold hover:bg-[#FF3B6B] transition-colors"
              >
                イベントを中止する
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
