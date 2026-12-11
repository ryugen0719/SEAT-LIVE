import { useMemo, useRef, useState } from 'react';
import { useModalDialog } from '../../hooks/useModalDialog';
import {
  X,
  AlertTriangle,
  Crown,
  Flame,
  Gamepad2,
  Timer,
  Zap,
  Eye,
  Shuffle,
  UserPlus,
  Smartphone,
  Clock,
} from 'lucide-react';
import {
  AbsentSeatPolicy,
  ACTIVE_MINI_GAME_MODES,
  Classroom,
  ClassStudent,
  DEFAULT_ROUND_MINI_GAMES,
  EventSeat,
  makeSeatId,
  makeSeatLabel,
  MINI_GAME_MODE_DESCRIPTIONS,
  MINI_GAME_MODE_LABELS,
  MiniGameMode,
  MiniGameType,
  PACING_PRESETS,
  parseRegistrationMode,
  REGISTRATION_MODE_DESCRIPTIONS,
  REGISTRATION_MODE_LABELS,
  RegistrationMode,
  RoundMiniGames,
  RoundNumber,
  SCHEMA_LIMITS,
} from '../../engine/types';
import { formatUserErrorMessage } from '../../utils/errorFormat';
import { SeatMap } from '../SeatMap';

interface Props {
  classroom: Classroom;
  students: ClassStudent[];
  onClose: () => void;
  onOpenPractice?: (gameType?: MiniGameType) => void;
  onCreate: (payload: {
    title: string;
    absentStudentIds: string[];
    disabledSeatIds: string[];
    absentSeatPolicy: AbsentSeatPolicy;
    registrationMode: RegistrationMode;
    miniGameMode: MiniGameMode;
    roundMiniGames: RoundMiniGames;
    maxRounds: RoundNumber;
    maxConsecutiveDraws: number;
    preferenceTimeLimitSec: number;
    rpsTimeLimitSec: number;
  }) => Promise<void>;
}

const MINI_GAME_ICON_MAP: Partial<Record<MiniGameMode, typeof Flame>> = {
  [MiniGameMode.CHICKEN_STOP]: Flame,
  [MiniGameMode.UNIQUE_CARD]: Crown,
  [MiniGameMode.TIMER_STOP]: Timer,
  [MiniGameMode.QUICK_DRAW]: Zap,
  [MiniGameMode.ODD_ONE_OUT]: Eye,
  [MiniGameMode.RANDOM]: Shuffle,
};

export function CreateEventModal({
  classroom,
  students,
  onClose,
  onOpenPractice,
  onCreate,
}: Props) {
  const todayLabel = new Date().toLocaleDateString('ja-JP', {
    month: 'numeric',
    day: 'numeric',
  });
  const [title, setTitle] = useState(`${classroom.name} 席替え (${todayLabel})`);
  const [registrationMode, setRegistrationMode] = useState<RegistrationMode>(() => {
    const classDefault = parseRegistrationMode(classroom.registrationMode);
    if (classDefault === RegistrationMode.SELF_ENTRY) return RegistrationMode.SELF_ENTRY;
    return students.length === 0 ? RegistrationMode.SELF_ENTRY : RegistrationMode.PRE_REGISTERED;
  });
  const [absentIds, setAbsentIds] = useState<Set<string>>(() => new Set());
  const [absentSeatPolicy, setAbsentSeatPolicy] = useState<AbsentSeatPolicy>(
    AbsentSeatPolicy.ALL_OPEN,
  );
  const [selectedPresetId, setSelectedPresetId] = useState<'fast' | 'standard' | 'relaxed'>('standard');
  const [maxRounds, setMaxRounds] = useState<RoundNumber>(SCHEMA_LIMITS.DEFAULT_MAX_ROUNDS);
  const [maxConsecutiveDraws, setMaxConsecutiveDraws] = useState<number>(
    SCHEMA_LIMITS.MAX_CONSECUTIVE_DRAWS,
  );
  const [roundMiniGames, setRoundMiniGames] = useState<RoundMiniGames>({
    ...DEFAULT_ROUND_MINI_GAMES,
  });
  const [disabledSeatIds, setDisabledSeatIds] = useState<Set<string>>(
    () => new Set(classroom.disabledSeatIds),
  );
  const [prefTimeSec, setPrefTimeSec] = useState<number>(SCHEMA_LIMITS.DEFAULT_PREF_TIME_SEC);
  const [rpsTimeSec, setRpsTimeSec] = useState<number>(SCHEMA_LIMITS.DEFAULT_RPS_TIME_SEC);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSelfEntry = registrationMode === RegistrationMode.SELF_ENTRY;
  const presentCount = isSelfEntry ? 0 : students.length - absentIds.size;
  const totalSeats = classroom.rows * classroom.cols;
  const availableSeats = totalSeats - disabledSeatIds.size;
  const emptySeatRemainder = availableSeats - presentCount;
  const hasCapacityError = isSelfEntry
    ? availableSeats < 1
    : presentCount <= 0 || availableSeats < presentCount;

  const previewSeats: EventSeat[] = useMemo(() => {
    const list: EventSeat[] = [];
    for (let r = 0; r < classroom.rows; r++) {
      for (let c = 0; c < classroom.cols; c++) {
        const seatId = makeSeatId(r, c);
        list.push({
          seatId,
          row: r,
          column: c,
          label: makeSeatLabel(r, c),
          enabled: !disabledSeatIds.has(seatId),
          assignedStudentId: null,
          assignedStudentName: null,
          assignmentType: null,
        });
      }
    }
    return list;
  }, [classroom.rows, classroom.cols, disabledSeatIds]);

  const applyPreset = (presetId: 'fast' | 'standard' | 'relaxed') => {
    const preset = PACING_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(presetId);
    setMaxRounds(preset.maxRounds);
    setPrefTimeSec(preset.preferenceTimeLimitSec);
    setRpsTimeSec(preset.rpsTimeLimitSec);
    setMaxConsecutiveDraws(preset.maxConsecutiveDraws);
  };

  const toggleAbsent = (studentId: string) => {
    setAbsentIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  };

  const toggleSeat = (seat: EventSeat) => {
    setDisabledSeatIds((prev) => {
      const next = new Set(prev);
      if (next.has(seat.seatId)) next.delete(seat.seatId);
      else next.add(seat.seatId);
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError('イベント名を入力してください。');
      return;
    }
    if (!isSelfEntry && students.length === 0) {
      setError(
        'このクラスには事前登録された名簿がありません。「生徒が参加時に名前・番号を入力」を選ぶか、クラス編集から名簿を登録してください。',
      );
      return;
    }
    if (availableSeats < 1) {
      setError('使用可能な座席を1席以上残してください。');
      return;
    }
    setSubmitting(true);
    try {
      await onCreate({
        title: title.trim(),
        absentStudentIds: isSelfEntry ? [] : [...absentIds],
        disabledSeatIds: [...disabledSeatIds],
        absentSeatPolicy,
        registrationMode,
        miniGameMode: roundMiniGames.round1,
        roundMiniGames,
        maxRounds,
        maxConsecutiveDraws,
        preferenceTimeLimitSec: prefTimeSec,
        rpsTimeLimitSec: rpsTimeSec,
      });
      onClose();
    } catch (err) {
      setError(formatUserErrorMessage(err, 'イベントの作成に失敗しました。'));
    } finally {
      setSubmitting(false);
    }
  };

  const roundSlots: { key: 'round1' | 'round2' | 'round3'; round: RoundNumber; label: string }[] = [
    { key: 'round1', round: 1, label: '第1希望の争奪戦' },
    { key: 'round2', round: 2, label: '第2希望の争奪戦' },
    { key: 'round3', round: 3, label: '第3希望の争奪戦' },
  ];

  const dialogRef = useRef<HTMLDivElement>(null);
  useModalDialog({
    open: true,
    canClose: !submitting,
    onClose,
    containerRef: dialogRef,
  });

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="fixed inset-0 z-50 bg-[#10243E]/45 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-event-title"
    >
      <div className="surface-elevated rounded-3xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 bg-[#F3F8FC]/80">
          <div>
            <h2 id="create-event-title" className="font-display text-lg font-bold text-[#10243E]">
              新しい席替えを作成
            </h2>
            <p className="text-xs text-[#576E85] mt-0.5">
              対象クラス: {classroom.name} ·{' '}
              {students.length > 0 ? `登録名簿 ${students.length}名` : '名簿未登録（セルフ入力対応）'}{' '}
              · 進行中もラウンド別ミニゲームを変更できます
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#4A627A] hover:bg-[#E9F3FA] hover:text-[#10243E] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 sm:p-6 space-y-6">
          {error && (
            <div role="alert" className="surface-clay rounded-2xl px-4 py-3 text-sm font-medium">{error}</div>
          )}

          {/* Capacity Summary Strip */}
          <div
            className={`rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-4 ${
              hasCapacityError ? 'surface-clay' : 'bg-[#FAFDFE] text-[#10243E]'
            }`}
          >
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm tabular-nums">
              {isSelfEntry ? (
                <>
                  <span>
                    参加方式: <strong>生徒セルフ入力</strong>
                  </span>
                  <span>
                    使用可能な席: <strong>{availableSeats}席</strong>（最大 {availableSeats}名まで登録可能）
                  </span>
                  <span>
                    使用不可の席: <strong>{disabledSeatIds.size}席</strong>
                  </span>
                </>
              ) : (
                <>
                  <span>
                    出席者: <strong>{presentCount}名</strong>
                  </span>
                  <span>
                    欠席者: <strong>{absentIds.size}名</strong>
                  </span>
                  <span>
                    使用可能な席: <strong>{availableSeats}席</strong>
                  </span>
                  <span>
                    使用不可の席: <strong>{disabledSeatIds.size}席</strong>
                  </span>
                  <span>
                    最終空席予定: <strong>{Math.max(0, emptySeatRemainder)}席</strong>
                  </span>
                </>
              )}
            </div>
            {hasCapacityError && (
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#A6143C]">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {isSelfEntry
                  ? '使用可能な座席を1席以上残してください'
                  : '使用可能な座席数が出席者数より少ないため、このままでは開始できません'}
              </div>
            )}
          </div>

          {/* Time Pacing Presets (Fast 8m / Standard 12m / Relaxed 15m) */}
          <fieldset className="space-y-2.5">
            <legend className="text-sm font-semibold text-[#10243E] flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-[#10243E]" aria-hidden="true" />
              クラスの空き時間に合わせた進行ペース
            </legend>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {PACING_PRESETS.map((preset) => {
                const selected = selectedPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    className={`text-left p-4 rounded-2xl transition-colors space-y-1 ${
                      selected
                        ? 'bg-[#D2FAEE] shadow-[0_4px_14px_rgba(0,184,148,0.1)]'
                        : 'bg-[#FAFDFE] hover:bg-[#EAF7FF]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#10243E]">{preset.label}</span>
                      <span
                        className={`font-mono text-xs font-extrabold px-2 py-0.5 rounded-lg ${
                          selected
                            ? 'bg-[#007D63] text-white'
                            : 'bg-white text-[#007D63]'
                        }`}
                      >
                        {preset.durationBadge}
                      </span>
                    </div>
                    <p className="text-xs text-[#4A627A] leading-snug">{preset.description}</p>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Per-Round Wii Party-Style Mini-Game Selection */}
          <fieldset className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <legend className="text-sm font-semibold text-[#10243E]">
                ラウンド数と各回のミニゲーム（自動スタート＆上限時間つき）
              </legend>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-[#576E85]">目安ラウンド数：</span>
                {([1, 2, 3] as RoundNumber[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setMaxRounds(r)}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-colors ${
                      maxRounds === r
                        ? 'bg-[#007D63] text-white'
                        : 'bg-[#FAFDFE] text-[#4A627A] hover:bg-[#EAF7FF]'
                    }`}
                  >
                    {r}回
                  </button>
                ))}
              </div>
            </div>
            <p className="text-xs text-[#576E85]">
              進行中の決まり具合を見ながら、最大5ラウンドまでの延長や途中でのランダム割当への切替も選べます。
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {roundSlots.map(({ key, round, label }) => {
                const enabled = round <= maxRounds;
                const currentMode = roundMiniGames[key];
                const Icon = MINI_GAME_ICON_MAP[currentMode] ?? Crown;
                const desc = MINI_GAME_MODE_DESCRIPTIONS[currentMode];
                return (
                  <div
                    key={key}
                    className={`rounded-2xl p-4 space-y-2.5 transition-opacity ${
                      enabled ? 'bg-[#FAFDFE]' : 'bg-[#FAFDFE]/45 opacity-55'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor={`round-game-${round}`}
                        className="text-xs font-extrabold text-[#007D63]"
                      >
                        {label}
                      </label>
                      <span className="font-mono text-[11px] font-bold text-[#576E85]">
                        {enabled ? desc.durationLabel : '未使用'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl bg-white text-[#007D63] flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <select
                        id={`round-game-${round}`}
                        disabled={!enabled}
                        value={currentMode}
                        onChange={(e) => {
                          const nextVal = e.target.value as MiniGameMode;
                          setRoundMiniGames((prev) => ({ ...prev, [key]: nextVal }));
                        }}
                        className="flex-1 min-w-0 h-10 px-2.5 rounded-xl bg-white text-xs font-bold text-[#10243E]"
                      >
                        {ACTIVE_MINI_GAME_MODES.map((mode) => (
                          <option key={mode} value={mode}>
                            {MINI_GAME_MODE_LABELS[mode]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <p className="text-[11px] text-[#4A627A] leading-snug">{desc.summary}</p>
                    {enabled && onOpenPractice && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenPractice(
                            currentMode === MiniGameMode.RANDOM
                              ? MiniGameType.CHICKEN_STOP
                              : (currentMode as unknown as MiniGameType),
                          )
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#005EA8] hover:text-[#0070C9] transition-colors"
                      >
                        <Gamepad2 className="w-3.5 h-3.5" />
                        このゲームを試しプレイ →
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-[#576E85]">
              ※ 全5種が「全員同時進行・準備10秒で自動スタート・全体上限で自動締切」に対応。進行中でも次のラウンドのミニゲームを変更できます。
            </p>
          </fieldset>

          {/* Title & Time Guidelines */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="event-title-input"
                className="block text-sm font-semibold text-[#10243E] mb-1.5"
              >
                イベント名
              </label>
              <input
                id="event-title-input"
                type="text"
                value={title}
                maxLength={SCHEMA_LIMITS.EVENT_TITLE_MAX}
                onChange={(e) => setTitle(e.target.value)}
                className="input-well w-full h-11 px-3.5 rounded-xl text-sm text-[#10243E]"
              />
            </div>

            <div>
              <label
                htmlFor="pref-time-select"
                className="block text-sm font-semibold text-[#10243E] mb-1.5"
              >
                希望受付の目安時間
              </label>
              <select
                id="pref-time-select"
                value={prefTimeSec}
                onChange={(e) => setPrefTimeSec(Number(e.target.value))}
                className="input-well w-full h-11 px-3.5 rounded-xl text-sm text-[#10243E]"
              >
                <option value={45}>45秒（サクッと）</option>
                <option value={60}>60秒（標準・おすすめ）</option>
                <option value={75}>75秒（じっくり）</option>
                <option value={90}>90秒（1分30秒）</option>
                <option value={120}>120秒（2分）</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="rps-time-select"
                className="block text-sm font-semibold text-[#10243E] mb-1.5"
              >
                争奪戦の目安時間
              </label>
              <select
                id="rps-time-select"
                value={rpsTimeSec}
                onChange={(e) => setRpsTimeSec(Number(e.target.value))}
                className="input-well w-full h-11 px-3.5 rounded-xl text-sm text-[#10243E]"
              >
                <option value={20}>20秒</option>
                <option value={25}>25秒</option>
                <option value={30}>30秒（標準）</option>
                <option value={35}>35秒</option>
                <option value={45}>45秒</option>
              </select>
            </div>
          </div>

          {/* Registration Mode Selector */}
          <fieldset className="space-y-2.5">
            <legend className="text-sm font-semibold text-[#10243E]">生徒の参加・名簿方式</legend>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[
                { mode: RegistrationMode.PRE_REGISTERED, icon: UserPlus },
                { mode: RegistrationMode.SELF_ENTRY, icon: Smartphone },
              ].map(({ mode, icon: Icon }) => {
                const selected = registrationMode === mode;
                const desc = REGISTRATION_MODE_DESCRIPTIONS[mode];
                return (
                  <label
                    key={mode}
                    className={`flex items-start gap-3 p-4 rounded-2xl cursor-pointer transition-colors ${
                      selected ? 'bg-[#D2FAEE]' : 'bg-[#FAFDFE] hover:bg-[#EAF7FF]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="eventRegistrationMode"
                      value={mode}
                      checked={selected}
                      onChange={() => setRegistrationMode(mode)}
                      className="sr-only"
                    />
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        selected ? 'bg-[#007D63] text-white' : 'bg-white text-[#4A627A]'
                      }`}
                    >
                      <Icon className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#10243E] leading-tight">
                        {REGISTRATION_MODE_LABELS[mode]}
                      </div>
                      <div className="text-[11px] font-bold text-[#007D63] mt-0.5">
                        {mode === RegistrationMode.PRE_REGISTERED
                          ? '事前名簿・出欠管理あり'
                          : '名簿入力不要・当日入力'}
                      </div>
                      <p className="text-xs text-[#4A627A] mt-1 leading-snug">{desc}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {/* Absent Seat Policy */}
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-[#10243E]">
              余った座席・欠席分の扱い
            </legend>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label
                className={`flex items-start gap-3 p-4 rounded-2xl cursor-pointer transition-colors ${
                  absentSeatPolicy === AbsentSeatPolicy.ALL_OPEN
                    ? 'bg-[#D2FAEE]'
                    : 'bg-[#FAFDFE] hover:bg-[#EAF7FF]'
                }`}
              >
                <input
                  type="radio"
                  name="absentSeatPolicy"
                  checked={absentSeatPolicy === AbsentSeatPolicy.ALL_OPEN}
                  onChange={() => setAbsentSeatPolicy(AbsentSeatPolicy.ALL_OPEN)}
                  className="mt-1 accent-[#007D63]"
                />
                <div>
                  <div className="text-sm font-bold text-[#10243E]">
                    A. すべての有効座席を希望可能にする（標準）
                  </div>
                  <p className="text-xs text-[#4A627A] mt-0.5">
                    出席者が全有効席から選択します。最後に余った席が空席になります。
                  </p>
                </div>
              </label>

              <label
                className={`flex items-start gap-3 p-4 rounded-2xl cursor-pointer transition-colors ${
                  absentSeatPolicy === AbsentSeatPolicy.LOCK_SPECIFIC
                    ? 'bg-[#D2FAEE]'
                    : 'bg-[#FAFDFE] hover:bg-[#EAF7FF]'
                }`}
              >
                <input
                  type="radio"
                  name="absentSeatPolicy"
                  checked={absentSeatPolicy === AbsentSeatPolicy.LOCK_SPECIFIC}
                  onChange={() => setAbsentSeatPolicy(AbsentSeatPolicy.LOCK_SPECIFIC)}
                  className="mt-1 accent-[#007D63]"
                />
                <div>
                  <div className="text-sm font-bold text-[#10243E]">
                    B. 指定席を空席として固定する
                  </div>
                  <p className="text-xs text-[#4A627A] mt-0.5">
                    下の座席表で特定の席をクリックして「使用不可」に設定します。希望・ランダムの対象外になります。
                  </p>
                </div>
              </label>
            </div>
          </fieldset>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column: Attendance Selector OR Self-Entry Guidance */}
            <div className="lg:col-span-5">
              {isSelfEntry ? (
                <div className="h-full rounded-2xl surface-notice p-5 space-y-3">
                  <div className="inline-flex items-center gap-2 text-sm font-bold text-[#006B56]">
                    <Smartphone className="w-4 h-4" />
                    参加受付時に生徒が名前・番号を入力
                  </div>
                  <p className="text-xs sm:text-sm text-[#10243E] leading-relaxed">
                    参加受付を開始すると、生徒がQRコードまたは参加コードから自分の
                    <strong>出席番号と氏名</strong>を登録できます。出席した生徒だけが登録されるため、事前の欠席チェックは不要です。
                  </p>
                  <ul className="space-y-1.5 text-xs text-[#4A627A]">
                    <li>・全員の登録が揃ったタイミングで「第1希望受付を開始」を押すと人数が確定します</li>
                    <li>・スマホ未所持の生徒は、受付中に先生の管理画面から手動で追加できます</li>
                    <li>・入力ミスや重複があった場合も、受付中に先生の画面から削除できます</li>
                  </ul>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between mb-2 px-1">
                    <span className="text-sm font-semibold text-[#10243E]">
                      本日の出席・欠席設定
                    </span>
                    <span className="text-xs text-[#576E85]">欠席者は生徒画面に表示されません</span>
                  </div>
                  {students.length === 0 ? (
                    <div className="surface-warm rounded-2xl p-4 space-y-3 text-xs">
                      <p className="font-semibold">
                        このクラスには事前登録された生徒名簿がありません。
                      </p>
                      <button
                        type="button"
                        onClick={() => setRegistrationMode(RegistrationMode.SELF_ENTRY)}
                        className="px-3.5 py-2 rounded-xl bg-[#007D63] text-white font-bold hover:bg-[#006852] transition-colors"
                      >
                        「生徒が参加時に名前・番号を入力」に切り替える
                      </button>
                    </div>
                  ) : (
                    <div className="bg-[#FAFDFE] rounded-2xl p-2 space-y-1 max-h-80 overflow-y-auto">
                      {students.map((stu) => {
                        const isAbsent = absentIds.has(stu.id);
                        return (
                          <div
                            key={stu.id}
                            className={`flex items-center justify-between px-3 py-2 rounded-xl text-sm transition-colors ${
                              isAbsent ? 'bg-transparent' : 'bg-white'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="font-mono tabular-nums text-xs text-[#576E85] w-6">
                                {stu.studentNumber}
                              </span>
                              <span
                                className={`truncate ${
                                  isAbsent
                                    ? 'text-[#576E85] line-through'
                                    : 'text-[#10243E] font-medium'
                                }`}
                              >
                                {stu.displayName}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => toggleAbsent(stu.id)}
                              aria-label={`${stu.displayName}を${isAbsent ? '出席' : '欠席'}に変更`}
                              className={`min-h-[44px] min-w-[60px] px-3.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                                isAbsent
                                  ? 'bg-[#FFE0E9] text-[#A6143C] hover:bg-[#FFC2D4]'
                                  : 'bg-[#DFF8F0] text-[#006B56] hover:bg-[#C2F2E3]'
                              }`}
                            >
                              {isAbsent ? '欠席' : '出席'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Disabled Seat Grid */}
            <div className="lg:col-span-7">
              <div className="flex items-center justify-between mb-2 px-1">
                <span className="text-sm font-semibold text-[#10243E]">
                  使用不可座席の設定（タップで切替）
                </span>
                <span className="text-xs text-[#576E85] tabular-nums">
                  有効 {availableSeats}席 / 全 {totalSeats}席
                </span>
              </div>
              <SeatMap
                rows={classroom.rows}
                cols={classroom.cols}
                seats={previewSeats}
                mode="teacher-setup"
                onSelectSeat={toggleSeat}
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-[#EAF7FF] text-sm font-semibold text-[#4A627A] hover:bg-[#D6F0FF] transition-colors"
            >
              キャンセル
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 rounded-xl bg-[#007D63] text-white text-sm font-bold hover:bg-[#006852] disabled:opacity-50 transition-colors"
            >
              {submitting ? '作成中...' : 'イベントを作成して設定画面へ'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
