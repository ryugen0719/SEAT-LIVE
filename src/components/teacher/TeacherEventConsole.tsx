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
} from 'lucide-react';
import { verifyDataIntegrity } from '../../engine/allocation';
import { isAttendanceEditable, isEventReadOnly } from '../../engine/stateMachine';
import {
  ASSIGNMENT_TYPE_LABELS,
  AttendanceStatus,
  BattleStatus,
  EVENT_STATUS_LABELS,
  EventSeat,
  EventStatus,
  MatchResolution,
  ParticipantStatus,
  RPS_HAND_LABELS,
} from '../../engine/types';
import { EventBundle, SeatLiveRepository } from '../../services/storeTypes';
import { CountdownTimer } from '../CountdownTimer';
import { PhaseProgressBar } from '../PhaseProgressBar';
import { SeatMap } from '../SeatMap';
import { QrSpotlightModal } from './QrSpotlightModal';
import { ProjectorStageModal } from './ProjectorStageModal';
import { playConfirmSound, playWinSound } from '../../utils/sound';

interface Props {
  repo: SeatLiveRepository;
  eventId: string;
  teacherUid: string;
  onBack: () => void;
  onOpenStudentPreview?: (joinCode: string) => void;
  demoActiveStudentId?: string | null;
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

  const resolvingMatchesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    return repo.subscribeEventBundle(
      eventId,
      'teacher',
      teacherUid,
      (data) => setBundle(data),
      (err) => setError(err.message),
    );
  }, [repo, eventId, teacherUid]);

  useEffect(() => {
    const st = bundle?.event?.status;
    if (st === EventStatus.FINAL_REVIEW || st === EventStatus.COMPLETED) {
      setActiveTab('overview');
    }
  }, [bundle?.event?.status]);

  // Host auto-resolution engine for RPS matches when both players have submitted (Spec 10-1)
  useEffect(() => {
    if (!bundle?.event) return;
    if (
      bundle.event.status !== EventStatus.BATTLE_1 &&
      bundle.event.status !== EventStatus.BATTLE_2
    ) {
      return;
    }

    for (const battle of bundle.battles) {
      if (battle.status === BattleStatus.COMPLETED || !battle.currentMatchId) continue;
      const activeMatch = battle.matches.find((m) => m.matchId === battle.currentMatchId);
      if (!activeMatch || !activeMatch.playerAId || !activeMatch.playerBId) continue;

      const hasA = bundle.choices.some(
        (c) =>
          c.battleId === battle.battleId &&
          c.matchId === activeMatch.matchId &&
          c.subRound === activeMatch.subRound &&
          c.studentId === activeMatch.playerAId,
      );
      const hasB = bundle.choices.some(
        (c) =>
          c.battleId === battle.battleId &&
          c.matchId === activeMatch.matchId &&
          c.subRound === activeMatch.subRound &&
          c.studentId === activeMatch.playerBId,
      );

      const lockKey = `${battle.battleId}_${activeMatch.matchId}_${activeMatch.subRound}`;
      if (hasA && hasB && !resolvingMatchesRef.current.has(lockKey)) {
        resolvingMatchesRef.current.add(lockKey);
        void repo
          .resolveBattleMatch(eventId, battle.battleId, false)
          .catch((err) => setError(err instanceof Error ? err.message : String(err)))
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
      setError(err instanceof Error ? err.message : '操作に失敗しました。');
    } finally {
      setBusyAction(null);
    }
  };

  if (!bundle || !bundle.event) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-12">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-600">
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

  const currentRound = event.round === 2 ? 2 : 1;
  const currentRoundPrefs = preferences.filter((p) => p.round === currentRound);
  const prefCountBySeat: Record<string, number> = {};
  for (const p of currentRoundPrefs) {
    prefCountBySeat[p.seatId] = (prefCountBySeat[p.seatId] ?? 0) + 1;
  }

  const currentRoundBattles = battles.filter((b) => b.round === currentRound);
  const incompleteBattles = battles.filter((b) => b.status !== BattleStatus.COMPLETED);
  const completedBattlesCount = battles.length - incompleteBattles.length;
  const contestedSeatIds = new Set(incompleteBattles.map((b) => b.targetSeatId));

  const roundTargetCount =
    event.status === EventStatus.PREFERENCE_2
      ? Math.max(unassignedPresent.length, currentRoundPrefs.length)
      : event.presentCount;

  const joinPercent =
    event.presentCount > 0 ? Math.min(100, Math.round((joinedCount / event.presentCount) * 100)) : 0;
  const assignPercent =
    event.presentCount > 0
      ? Math.min(100, Math.round((assignments.length / event.presentCount) * 100))
      : 0;
  const prefPercent =
    roundTargetCount > 0
      ? Math.min(100, Math.round((currentRoundPrefs.length / roundTargetCount) * 100))
      : 0;
  const battlePercent =
    battles.length > 0 ? Math.min(100, Math.round((completedBattlesCount / battles.length) * 100)) : 0;

  const attendanceEditable = isAttendanceEditable(event.status);
  const readOnly = isEventReadOnly(event.status);
  const capacityOk =
    event.presentCount > 0 && event.availableSeatCount >= event.presentCount;

  const joinUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?join=${event.joinCode}${repo.mode === 'demo' ? '&mode=demo' : ''}`
      : `/?join=${event.joinCode}`;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setNotice(`参加コード: ${event.joinCode}`);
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
        label: busyAction === 'start-checkin' ? '開始中...' : '参加受付を開始する（出席固定）',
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
        label: '第1希望受付を開始する',
        tone: 'emerald' as const,
        disabled: busyAction !== null,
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
      if (unassignedPresent.length > 0) {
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
        label: '最終確認へ進む',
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

  const secondaryPhaseControl =
    event.status === EventStatus.FINAL_REVIEW && unassignedPresent.length > 0
      ? {
          label: `未割り当て(${unassignedPresent.length}名)をランダム割り当て`,
          icon: 'shuffle' as const,
          disabled: busyAction !== null,
          onClick: () =>
            void runAction('final-random', async () => {
              const count = await repo.runFinalRandom(event.id);
              playConfirmSound();
              setNotice(`未割り当ての ${count} 名にランダムで座席を割り当てました。`);
            }),
        }
      : null;

  const demoPhaseAction = (() => {
    if (!repo.demoHelpers || readOnly || event.status === EventStatus.SETUP) return null;
    if (event.status === EventStatus.CHECK_IN) {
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
    if (event.status === EventStatus.PREFERENCE_1 || event.status === EventStatus.PREFERENCE_2) {
      const r = event.status === EventStatus.PREFERENCE_1 ? 1 : 2;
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
    if (event.status === EventStatus.BATTLE_1 || event.status === EventStatus.BATTLE_2) {
      return {
        label: '他生徒のじゃんけんの手を送信',
        onClick: () =>
          void runAction('demo-rps', async () => {
            await repo.demoHelpers!.simulateOtherStudentsRpsChoices(
              event.id,
              demoActiveStudentId ?? undefined,
            );
            setNotice('進行中のじゃんけんに他生徒の手を送信しました。');
          }),
      };
    }
    return null;
  })();

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 space-y-4">
      {/* Top Breadcrumb & Event Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            className="mt-0.5 min-h-[38px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            一覧へ
          </button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 truncate">{event.title}</h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-600 tabular-nums">
              <span>{event.className}</span>
              <span aria-hidden="true">·</span>
              <span>
                参加コード: <strong className="font-mono text-slate-900">{event.joinCode}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>出席 {event.presentCount}名 / 欠席 {absentParticipants.length}名</span>
              <span aria-hidden="true">·</span>
              <span>有効座席 {event.availableSeatCount}席</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {event.status !== EventStatus.CANCELLED && (
            <>
              <button
                type="button"
                onClick={() => setShowProjectorMode(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#143B2E] text-white text-xs font-semibold hover:bg-[#1B4F3E] whitespace-nowrap"
              >
                <Monitor className="w-4 h-4" />
                プロジェクター表示
              </button>
              <button
                type="button"
                onClick={() => setShowQrSpotlight(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#143B2E]/30 bg-[#EDF5F1] text-xs font-semibold text-[#143B2E] hover:bg-[#DFECE6] whitespace-nowrap"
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
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                <Smartphone className="w-4 h-4" />
                生徒画面を開く
              </button>
            )}
          {event.status === EventStatus.COMPLETED && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              CSV出力
            </button>
          )}
          {!readOnly && (
            <button
              type="button"
              onClick={() => setConfirmCancel(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 bg-white text-xs font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap"
            >
              <XCircle className="w-4 h-4" />
              イベント中止
            </button>
          )}
        </div>
      </div>

      {/* Phase Progress Bar + Visual Live Progress Meters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <PhaseProgressBar status={event.status} />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-3.5 border-t border-slate-100">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span>参加済み（出席者）</span>
              <span className="font-mono tabular-nums text-slate-600">{joinPercent}%</span>
            </div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">
              {joinedCount}
              <span className="text-xs font-normal text-slate-400"> / {event.presentCount}名</span>
            </div>
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#143B2E] transition-all duration-300 rounded-full"
                style={{ width: `${joinPercent}%` }}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span>座席確定 / 未割り当て</span>
              <span className="font-mono tabular-nums text-[#143B2E]">{assignPercent}%</span>
            </div>
            <div className="text-lg font-bold text-[#143B2E] font-mono tabular-nums">
              {assignments.length}
              <span className="text-xs font-normal text-slate-400">
                {' '}
                / 未 {unassignedPresent.length}名
              </span>
            </div>
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#143B2E] transition-all duration-300 rounded-full"
                style={{ width: `${assignPercent}%` }}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span>第{currentRound}希望 提出済み</span>
              <span className="font-mono tabular-nums text-[#1D4ED8]">{prefPercent}%</span>
            </div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">
              {currentRoundPrefs.length}
              <span className="text-xs font-normal text-slate-400">
                {' '}
                / {roundTargetCount}名
              </span>
            </div>
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#1D4ED8] transition-all duration-300 rounded-full"
                style={{ width: `${prefPercent}%` }}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
              <span>争奪戦（完了 / 全体）</span>
              <span className="font-mono tabular-nums text-slate-600">
                {battles.length > 0 ? `${battlePercent}%` : '—'}
              </span>
            </div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">
              {completedBattlesCount}
              <span className="text-xs font-normal text-slate-400">
                {' '}
                / {battles.length}件（残 {incompleteBattles.length}）
              </span>
            </div>
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-500 transition-all duration-300 rounded-full"
                style={{ width: `${battlePercent}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Alerts */}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs font-semibold underline shrink-0"
          >
            閉じる
          </button>
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-[#143B2E]/25 bg-[#EDF5F1] px-4 py-2.5 text-sm text-[#143B2E] flex items-center justify-between gap-3">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-semibold underline shrink-0"
          >
            閉じる
          </button>
        </div>
      )}

      {/* Reconnect Approval Queue (Spec 11) */}
      {reconnectRequests.length > 0 && !readOnly && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2.5">
          <div className="text-sm font-bold text-amber-950">
            別端末からの再接続リクエスト（{reconnectRequests.length}件）
          </div>
          <div className="space-y-2">
            {reconnectRequests.map((p) => (
              <div
                key={p.studentId}
                className="flex flex-wrap items-center justify-between gap-3 bg-white border border-amber-200 rounded-lg px-3.5 py-2.5"
              >
                <span className="text-sm font-medium text-slate-900">
                  {p.studentNumber}番 {p.displayName} — 新しい端末への切り替えを要求中
                </span>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() =>
                    runAction('approve-reconnect', () => repo.approveReconnect(event.id, p.studentId))
                  }
                  className="px-3.5 py-1.5 rounded-lg bg-[#143B2E] text-white text-xs font-semibold hover:bg-[#1B4F3E]"
                >
                  再接続を承認する
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Demo Mode Classroom Simulation Controls (only rendered in Demo mode) */}
      {repo.demoHelpers && !readOnly && event.status !== EventStatus.SETUP && (
        <div className="rounded-xl border border-slate-300 bg-slate-100/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-700">
            <strong className="text-slate-900">事前テスト用 操作パネル：</strong>
            他の出席生徒の操作を一括実行して進行をテストできます（先頭1名は生徒画面テスト用に未参加のまま残します）。
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {event.status === EventStatus.CHECK_IN && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction('demo-checkin', async () => {
                    await repo.demoHelpers!.simulateOtherStudentsCheckIn(
                      event.id,
                      demoActiveStudentId ?? undefined,
                    );
                    setNotice('テスト用1名を除き、他の出席生徒を参加済みにしました。');
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                他の生徒を一括参加させる
              </button>
            )}
            {(event.status === EventStatus.PREFERENCE_1 ||
              event.status === EventStatus.PREFERENCE_2) && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction('demo-pref', async () => {
                    const r = event.status === EventStatus.PREFERENCE_1 ? 1 : 2;
                    await repo.demoHelpers!.simulateOtherStudentsPreferences(
                      event.id,
                      r,
                      demoActiveStudentId ?? undefined,
                    );
                    setNotice(`他の未提出生徒の第${r}希望を送信しました（重複席も自動生成）。`);
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                他の生徒の希望を一括提出
              </button>
            )}
            {(event.status === EventStatus.BATTLE_1 || event.status === EventStatus.BATTLE_2) && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction('demo-rps', async () => {
                    await repo.demoHelpers!.simulateOtherStudentsRpsChoices(
                      event.id,
                      demoActiveStudentId ?? undefined,
                    );
                    setNotice('進行中のじゃんけんに他生徒の手を送信しました。');
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                他生徒のじゃんけんの手を送信
              </button>
            )}
          </div>
        </div>
      )}

      {/* Phase Primary Action Card */}
      <div className="bg-white border border-slate-200 rounded-2xl px-5 py-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900">
              現在のフェーズ操作：{EVENT_STATUS_LABELS[event.status]}
            </h2>
            {event.status === EventStatus.SETUP && (
              <p className="text-sm text-slate-600">
                参加受付を開始すると、出席・欠席情報および使用不可座席が固定されます。開始前に人数と座席数をご確認ください。
              </p>
            )}
            {event.status === EventStatus.CHECK_IN && (
              <p className="text-sm text-slate-600">
                生徒にQRコードまたは参加コード（<strong className="font-mono">{event.joinCode}</strong>）を共有し、準備ができたら第1希望受付を開始してください。
              </p>
            )}
            {(event.status === EventStatus.PREFERENCE_1 ||
              event.status === EventStatus.PREFERENCE_2) && (
              <div className="flex flex-wrap items-center gap-4">
                <p className="text-sm text-slate-600">
                  生徒が希望席を提出中です。締め切ると単独希望は即確定し、重複席のみじゃんけん争奪戦が生成されます。
                </p>
                <CountdownTimer deadlineMs={event.phaseDeadlineMs} label="受付目安" />
              </div>
            )}
            {(event.status === EventStatus.BATTLE_1 || event.status === EventStatus.BATTLE_2) && (
              <p className="text-sm text-slate-600">
                {incompleteBattles.length > 0
                  ? `残り ${incompleteBattles.length} 件の争奪戦が進行中です。両者が手を送信すると自動で勝敗が確定します。`
                  : 'すべての争奪戦が完了しました！次のフェーズへ進んでください。'}
              </p>
            )}
            {event.status === EventStatus.FINAL_REVIEW && (
              <p className="text-sm text-slate-600">
                {unassignedPresent.length > 0
                  ? `未割り当ての出席生徒が ${unassignedPresent.length} 名残っています。ランダム割り当てを実行してください。`
                  : '全員の仮割り当てが完了しました。下の5つの整合性チェックを確認し、座席表を確定してください。'}
              </p>
            )}
            {event.status === EventStatus.COMPLETED && (
              <p className="text-sm text-[#143B2E] font-medium">
                座席表は確定済みです（読み取り専用）。すべての出席生徒に重複なく1席ずつ割り当てられました。
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {event.status === EventStatus.SETUP && (
              <button
                type="button"
                disabled={!capacityOk || busyAction !== null}
                onClick={() =>
                  runAction('start-checkin', async () => {
                    await repo.startCheckIn(event.id);
                    playConfirmSound();
                  })
                }
                className="px-5 py-3 rounded-xl bg-[#143B2E] text-white text-sm font-semibold hover:bg-[#1B4F3E] disabled:opacity-40 whitespace-nowrap"
              >
                {busyAction === 'start-checkin' ? '開始中...' : '参加受付を開始する（出席固定）'}
              </button>
            )}

            {event.status === EventStatus.CHECK_IN && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction('start-pref-1', async () => {
                    await repo.startPreferenceRound(event.id, 1);
                    playConfirmSound();
                  })
                }
                className="px-5 py-3 rounded-xl bg-[#143B2E] text-white text-sm font-semibold hover:bg-[#1B4F3E] disabled:opacity-40 whitespace-nowrap"
              >
                第1希望受付を開始する
              </button>
            )}

            {event.status === EventStatus.PREFERENCE_1 && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction('close-pref-1', async () => {
                    const res = await repo.closePreferenceRound(event.id, 1);
                    playConfirmSound();
                    setNotice(
                      `第1希望を締め切りました：単独確定 ${res.autoAssignedCount}名 / 争奪戦 ${res.battleCount}件`,
                    );
                    if (res.battleCount > 0) setActiveTab('battles');
                  })
                }
                className="px-5 py-3 rounded-xl bg-[#1D4ED8] text-white text-sm font-semibold hover:bg-[#1E40AF] disabled:opacity-40 whitespace-nowrap"
              >
                第1希望を締め切って判定する
              </button>
            )}

            {event.status === EventStatus.BATTLE_1 && incompleteBattles.length === 0 && (
              <>
                {unassignedPresent.length > 0 ? (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      runAction('start-pref-2', async () => {
                        await repo.startPreferenceRound(event.id, 2);
                        playConfirmSound();
                        setActiveTab('overview');
                      })
                    }
                    className="px-5 py-3 rounded-xl bg-[#143B2E] text-white text-sm font-semibold hover:bg-[#1B4F3E] whitespace-nowrap"
                  >
                    第2希望受付を開始する（対象 {unassignedPresent.length}名）
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      runAction('enter-final', () => repo.enterFinalReview(event.id))
                    }
                    className="px-5 py-3 rounded-xl bg-[#143B2E] text-white text-sm font-semibold hover:bg-[#1B4F3E] whitespace-nowrap"
                  >
                    最終確認へ進む
                  </button>
                )}
              </>
            )}

            {event.status === EventStatus.PREFERENCE_2 && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction('close-pref-2', async () => {
                    const res = await repo.closePreferenceRound(event.id, 2);
                    playConfirmSound();
                    setNotice(
                      `第2希望を締め切りました：単独確定 ${res.autoAssignedCount}名 / 争奪戦 ${res.battleCount}件`,
                    );
                    if (res.battleCount > 0) setActiveTab('battles');
                  })
                }
                className="px-5 py-3 rounded-xl bg-[#1D4ED8] text-white text-sm font-semibold hover:bg-[#1E40AF] whitespace-nowrap"
              >
                第2希望を締め切って判定する
              </button>
            )}

            {event.status === EventStatus.BATTLE_2 && incompleteBattles.length === 0 && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction('enter-final', async () => {
                    await repo.enterFinalReview(event.id);
                    setActiveTab('overview');
                  })
                }
                className="px-5 py-3 rounded-xl bg-[#143B2E] text-white text-sm font-semibold hover:bg-[#1B4F3E] whitespace-nowrap"
              >
                最終割り当て・確認へ進む
              </button>
            )}

            {event.status === EventStatus.FINAL_REVIEW && (
              <>
                {unassignedPresent.length > 0 && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      runAction('final-random', async () => {
                        const count = await repo.runFinalRandom(event.id);
                        playConfirmSound();
                        setNotice(`未割り当ての ${count} 名にランダムで座席を割り当てました。`);
                      })
                    }
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#1D4ED8] text-white text-sm font-semibold hover:bg-[#1E40AF] whitespace-nowrap"
                  >
                    <Shuffle className="w-4 h-4" />
                    未割り当て({unassignedPresent.length}名)をランダム割り当て
                  </button>
                )}
                <button
                  type="button"
                  disabled={!integrity?.valid || busyAction !== null}
                  onClick={() =>
                    runAction('confirm-final', async () => {
                      await repo.confirmFinalSeating(event.id);
                      playWinSound();
                      setNotice('座席表を確定しました！生徒の画面にも最終結果が公開されました。');
                    })
                  }
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#143B2E] text-white text-sm font-semibold hover:bg-[#1B4F3E] disabled:opacity-40 whitespace-nowrap"
                >
                  <Lock className="w-4 h-4" />
                  座席表を確定する
                </button>
              </>
            )}
          </div>
        </div>

        {/* Capacity error banner in SETUP */}
        {event.status === EventStatus.SETUP && !capacityOk && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            使用可能な座席数（{event.availableSeatCount}席）が出席者数（{event.presentCount}名）より少ないため、受付を開始できません。座席を有効化するか出席設定を見直してください。
          </div>
        )}
      </div>

      {/* View Switcher Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'overview'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          座席表・進行状況
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('participants')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'participants'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          出席・参加名簿（{participants.length}名）
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('battles')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'battles'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          じゃんけん争奪戦（{battles.length}件）
        </button>
      </div>

      {/* TAB 1: Overview (SeatMap + QR Code OR Integrity Audit) */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Classroom Seat Map */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">教室座席マップ</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {event.status === EventStatus.SETUP
                    ? '座席をクリックすると「使用不可」を切り替えられます。'
                    : adjustingStudentId
                      ? '空いている有効座席をクリックして手動割り当て先を選択してください。'
                      : '黒板側から見た最新の座席割り当て状況です。'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFlipSeatMap((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  {flipSeatMap ? '黒板を上へ' : '黒板を下へ反転'}
                </button>
                {adjustingStudentId && (
                  <button
                    type="button"
                    onClick={() => setAdjustingStudentId(null)}
                    className="text-xs font-semibold text-red-700 hover:underline whitespace-nowrap"
                  >
                    手動調整をキャンセル
                  </button>
                )}
              </div>
            </div>

            <SeatMap
              rows={event.rows}
              cols={event.cols}
              seats={seats}
              flipView={flipSeatMap}
              mode={
                event.status === EventStatus.SETUP
                  ? 'teacher-setup'
                  : adjustingStudentId
                    ? 'teacher-adjust'
                    : 'teacher-live'
              }
              contestedSeatIds={contestedSeatIds}
              preferenceCountBySeat={
                event.status === EventStatus.PREFERENCE_1 ||
                event.status === EventStatus.PREFERENCE_2
                  ? prefCountBySeat
                  : undefined
              }
              onSelectSeat={handleSeatClick}
            />
          </div>

          {/* Right Panel: QR Code OR Final Integrity Audit */}
          <div className="lg:col-span-4 space-y-6">
            {event.status === EventStatus.FINAL_REVIEW || event.status === EventStatus.COMPLETED ? (
              integrity && (
                <div
                  className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
                  data-testid="integrity-audit-panel"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-slate-900">
                      データ整合性チェック
                    </h3>
                    <span
                      className={`text-xs font-bold ${
                        integrity.valid ? 'text-[#143B2E]' : 'text-red-700'
                      }`}
                    >
                      {integrity.valid ? '全項目クリア' : '未完了項目あり'}
                    </span>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {integrity.checks.map((c) => (
                      <div key={c.key} className="py-2.5 flex items-start gap-2.5">
                        {c.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-[#143B2E] shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900">{c.label}</div>
                          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            {c.detail}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="pt-2 border-t border-slate-100 text-xs text-slate-600 tabular-nums space-y-1">
                    <div>空席となる有効座席: {integrity.emptyEnabledSeatCount}席</div>
                    <div>使用不可の座席: {integrity.disabledSeatCount}席</div>
                  </div>

                  {/* Manual Teacher Adjust in FINAL_REVIEW (Spec 3-4, 8-5) */}
                  {event.status === EventStatus.FINAL_REVIEW && (
                    <div className="pt-3 border-t border-slate-200 space-y-2">
                      <div className="text-xs font-bold text-slate-800">
                        先生による個別調整（確定前のみ）
                      </div>
                      <label htmlFor="manual-adjust-student" className="sr-only">
                        調整する生徒を選択
                      </label>
                      <select
                        id="manual-adjust-student"
                        value={adjustingStudentId ?? ''}
                        onChange={(e) => setAdjustingStudentId(e.target.value || null)}
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs bg-white"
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
                        <p className="text-xs text-[#1D4ED8]">
                          左の座席表から移動先の空席をクリックしてください。
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )
            ) : (
              /* QR Code & Join Info Card */
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">生徒参加用 QRコード</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      クリックまたはボタンで教室投影用に大きく拡大できます。
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowQrSpotlight(true)}
                  aria-label="QRコードを大きく拡大表示する"
                  className="w-full flex flex-col items-center justify-center p-4 bg-[#F6F8F7] border border-slate-200 rounded-xl hover:border-[#143B2E] transition-colors group"
                >
                  <div className="p-2 bg-white rounded-lg">
                    <QRCodeSVG value={joinUrl} size={184} level="M" />
                  </div>
                  <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#143B2E] group-hover:underline">
                    <Maximize2 className="w-3.5 h-3.5" />
                    クリックして大きく表示
                  </span>
                </button>

                <div className="text-center space-y-1">
                  <div className="text-xs text-slate-500">参加コード</div>
                  <div className="text-3xl font-bold font-mono tracking-[0.2em] text-slate-900 tabular-nums">
                    {event.joinCode}
                  </div>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setShowQrSpotlight(true)}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#143B2E] text-white text-xs font-bold hover:bg-[#1B4F3E]"
                  >
                    <QrCode className="w-4 h-4" />
                    プロジェクター用にQRを大きく表示
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="w-4 h-4 text-[#143B2E]" />
                        参加URLをコピーしました
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        参加URLをコピー
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Quick Unassigned List */}
            {unassignedPresent.length > 0 && event.status !== EventStatus.SETUP && (
              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-bold text-slate-900">未割り当ての出席生徒</h3>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {unassignedPresent.length}名
                  </span>
                </div>
                <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 text-xs">
                  {unassignedPresent.map((p) => (
                    <div key={p.studentId} className="py-2 flex items-center justify-between">
                      <span className="text-slate-800">
                        <span className="font-mono text-slate-400 mr-2">{p.studentNumber}</span>
                        {p.displayName}
                      </span>
                      <span className="text-slate-500">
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

      {/* TAB 2: Attendance & Participant Management Table (Spec 7-3) */}
      {activeTab === 'participants' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900">出席・参加ステータス一覧</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {attendanceEditable
                  ? '受付開始前のため、出席・欠席をここで切り替えられます。'
                  : '参加受付開始済みのため、出席・欠席は固定されています（仕様 3-1）。'}
              </p>
            </div>
            <div className="text-xs text-slate-600 tabular-nums">
              出席 {presentParticipants.length}名 · 欠席 {absentParticipants.length}名
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F6F8F7] border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold w-16">番号</th>
                  <th className="py-3 px-4 font-semibold">氏名</th>
                  <th className="py-3 px-4 font-semibold">出欠</th>
                  <th className="py-3 px-4 font-semibold">参加状態</th>
                  <th className="py-3 px-4 font-semibold">希望提出</th>
                  <th className="py-3 px-4 font-semibold">確定座席</th>
                  <th className="py-3 px-4 font-semibold text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {participants.map((p) => {
                  const assignment = assignments.find((a) => a.studentId === p.studentId);
                  const isAbsent = p.attendance === AttendanceStatus.ABSENT;
                  return (
                    <tr key={p.studentId} className={isAbsent ? 'bg-slate-50/70 text-slate-400' : ''}>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-xs">
                        {p.studentNumber}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        <span className={isAbsent ? 'line-through text-slate-400' : ''}>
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
                            className={`px-2.5 py-1 rounded-md font-semibold ${
                              isAbsent
                                ? 'bg-red-100 text-red-800 hover:bg-red-200'
                                : 'bg-[#EDF5F1] text-[#143B2E] hover:bg-[#DFECE6]'
                            }`}
                          >
                            {isAbsent ? '欠席' : '出席'}
                          </button>
                        ) : (
                          <span className={isAbsent ? 'text-red-700 font-semibold' : 'text-slate-700'}>
                            {isAbsent ? '欠席（除外）' : '出席'}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs">
                        {isAbsent
                          ? '—'
                          : p.participantStatus === ParticipantStatus.JOINED
                            ? '参加済み'
                            : p.participantStatus === ParticipantStatus.RECONNECT_REQUESTED
                              ? '再接続承認待ち'
                              : '未参加'}
                      </td>
                      <td className="py-2.5 px-4 text-xs tabular-nums">
                        {isAbsent
                          ? '—'
                          : `${p.hasSubmittedRound1 ? '第1済' : '第1未'} / ${
                              p.hasSubmittedRound2 ? '第2済' : '第2未'
                            }`}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-mono tabular-nums">
                        {assignment ? (
                          <span className="font-semibold text-[#143B2E]">
                            {assignment.seatLabel}（{ASSIGNMENT_TYPE_LABELS[assignment.assignmentType]}）
                          </span>
                        ) : (
                          <span className="text-slate-400">未確定</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right text-xs">
                        {!isAbsent && !readOnly && p.uid && (
                          <button
                            type="button"
                            onClick={() =>
                              runAction('reset-bind', () =>
                                repo.resetStudentBinding(event.id, p.studentId),
                              )
                            }
                            className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 underline"
                          >
                            <RefreshCw className="w-3 h-3" />
                            端末紐付解除
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Live RPS Battles Monitor */}
      {activeTab === 'battles' && (
        <div className="space-y-4">
          {battles.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
              争奪戦はまだ発生していません。複数の生徒が同じ席を希望した場合、ここに独立した対戦が表示されます。
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {battles.map((battle) => {
                const activeMatch = battle.matches.find((m) => m.matchId === battle.currentMatchId);
                const submittedCount = activeMatch
                  ? choices.filter(
                      (c) =>
                        c.battleId === battle.battleId &&
                        c.matchId === activeMatch.matchId &&
                        c.subRound === activeMatch.subRound,
                    ).length
                  : 0;
                const winnerName = battle.winnerStudentId
                  ? participants.find((p) => p.studentId === battle.winnerStudentId)?.displayName
                  : null;

                return (
                  <div
                    key={battle.battleId}
                    className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <Swords className="w-4 h-4 text-[#143B2E]" />
                          <h3 className="text-base font-bold text-slate-900">
                            座席 {battle.targetSeatLabel} 争奪戦（第{battle.round}希望）
                          </h3>
                        </div>
                        <p className="text-xs text-slate-500 mt-1 tabular-nums">
                          対象者 {battle.participantIds.length}名 ·{' '}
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
                          label="制限"
                          compact
                          onExpire={() => {
                            void repo.resolveBattleMatch(event.id, battle.battleId, true);
                          }}
                        />
                      )}
                    </div>

                    {/* Active Match Progress */}
                    {activeMatch && battle.status !== BattleStatus.COMPLETED && (
                      <div className="bg-[#F6F8F7] border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between text-xs text-slate-600">
                          <span>
                            {activeMatch.bracketRound}回戦 · {activeMatch.subRound}本目
                            {activeMatch.consecutiveDraws > 0
                              ? `（あいこ ${activeMatch.consecutiveDraws}回）`
                              : ''}
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-slate-900">
                            提出 {submittedCount} / 2名
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-sm font-bold text-slate-900">
                          <span>{activeMatch.playerAName}</span>
                          <span className="text-xs font-normal text-slate-400">VS</span>
                          <span>{activeMatch.playerBName}</span>
                        </div>
                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() =>
                              runAction(`timeout-${battle.battleId}`, () =>
                                repo.resolveBattleMatch(event.id, battle.battleId, true),
                              )
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            時間切れ判定を実行
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Match History / Bracket */}
                    <div className="space-y-1.5">
                      {battle.matches.map((m) => (
                        <div
                          key={m.matchId}
                          className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 last:border-b-0"
                        >
                          <span className="text-slate-700">
                            R{m.bracketRound}: {m.playerAName ?? '—'}
                            {m.playerBName ? ` vs ${m.playerBName}` : '（不戦勝）'}
                          </span>
                          <span className="text-slate-500 tabular-nums">
                            {m.resolution === MatchResolution.BYE
                              ? '不戦勝'
                              : m.winnerId
                                ? `勝: ${
                                    m.winnerId === m.playerAId ? m.playerAName : m.playerBName
                                  }${
                                    m.revealedHandA && m.revealedHandB
                                      ? ` (${RPS_HAND_LABELS[m.revealedHandA]}/${RPS_HAND_LABELS[m.revealedHandB]})`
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

      {/* Giant QR Spotlight Modal (stacks cleanly above both Console & Projector Mode) */}
      {showQrSpotlight && (
        <QrSpotlightModal
          title={event.title}
          className={event.className}
          joinCode={event.joinCode}
          joinUrl={joinUrl}
          status={event.status}
          joinedCount={joinedCount}
          presentCount={event.presentCount}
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
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">イベントを中止しますか？</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              イベントを中止すると参加コードは無効になり、生徒は操作できなくなります。やり直す場合は新しいイベントを作成してください。
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmCancel(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmCancel(false);
                  void runAction('cancel', () => repo.cancelEvent(event.id));
                }}
                className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-semibold hover:bg-red-700"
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
