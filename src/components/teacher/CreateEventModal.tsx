import { useMemo, useState } from 'react';
import {
  X,
  AlertTriangle,
  Swords,
  Layers,
  Timer,
  Brain,
  Shuffle,
  UserPlus,
  Smartphone,
} from 'lucide-react';
import {
  AbsentSeatPolicy,
  Classroom,
  ClassStudent,
  EventSeat,
  makeSeatId,
  makeSeatLabel,
  MINI_GAME_MODE_DESCRIPTIONS,
  MINI_GAME_MODE_LABELS,
  MiniGameMode,
  parseRegistrationMode,
  REGISTRATION_MODE_DESCRIPTIONS,
  REGISTRATION_MODE_LABELS,
  RegistrationMode,
  SCHEMA_LIMITS,
} from '../../engine/types';
import { formatUserErrorMessage } from '../../utils/errorFormat';
import { SeatMap } from '../SeatMap';

interface Props {
  classroom: Classroom;
  students: ClassStudent[];
  onClose: () => void;
  onCreate: (payload: {
    title: string;
    absentStudentIds: string[];
    disabledSeatIds: string[];
    absentSeatPolicy: AbsentSeatPolicy;
    registrationMode: RegistrationMode;
    miniGameMode: MiniGameMode;
    preferenceTimeLimitSec: number;
    rpsTimeLimitSec: number;
  }) => Promise<void>;
}

const MINI_GAME_OPTIONS: {
  mode: MiniGameMode;
  icon: typeof Swords;
}[] = [
  { mode: MiniGameMode.RPS, icon: Swords },
  { mode: MiniGameMode.NUMBER_CARD, icon: Layers },
  { mode: MiniGameMode.TIMER_STOP, icon: Timer },
  { mode: MiniGameMode.MEMORY_GRID, icon: Brain },
  { mode: MiniGameMode.RANDOM, icon: Shuffle },
];

export function CreateEventModal({ classroom, students, onClose, onCreate }: Props) {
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
  const [miniGameMode, setMiniGameMode] = useState<MiniGameMode>(MiniGameMode.RPS);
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
      setError('このクラスには事前登録された名簿がありません。「生徒が参加時に名前・番号を入力」を選ぶか、クラス編集から名簿を登録してください。');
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
        miniGameMode,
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

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1D2622]/45 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-event-title"
    >
      <div className="surface-elevated rounded-3xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 bg-[#F4F5F2]/80">
          <div>
            <h2 id="create-event-title" className="font-display text-lg font-bold text-[#1D2622]">
              新しい席替えイベントを作成
            </h2>
            <p className="text-xs text-[#6F7D77] mt-0.5">
              対象クラス: {classroom.name} ·{' '}
              {students.length > 0 ? `登録名簿 ${students.length}名` : '名簿未登録（セルフ入力対応）'}{' '}
              · 受付開始前まで座席設定は変更できます
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#4C5953] hover:bg-[#EBEEE9] hover:text-[#1D2622] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="surface-clay rounded-2xl px-4 py-3 text-sm font-medium">
              {error}
            </div>
          )}

          {/* Capacity Summary Strip */}
          <div
            className={`rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-4 ${
              hasCapacityError
                ? 'surface-clay'
                : 'bg-[#F4F5F2] text-[#1D2622]'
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
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#7A3B26]">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {isSelfEntry
                  ? '使用可能な座席を1席以上残してください'
                  : '使用可能な座席数が出席者数より少ないため、このままでは開始できません'}
              </div>
            )}
          </div>

          {/* Registration Mode Selector (Teacher picks per event!) */}
          <fieldset className="space-y-2.5">
            <legend className="text-sm font-semibold text-[#1D2622]">
              生徒の参加・名簿方式
            </legend>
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
                      selected
                        ? 'bg-[#E2F0EB]'
                        : 'bg-[#F4F5F2] hover:bg-[#EBEEE9]'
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
                        selected
                          ? 'bg-[#1F5E4B] text-white'
                          : 'bg-white text-[#4C5953]'
                      }`}
                    >
                      <Icon className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#1D2622] leading-tight">
                        {REGISTRATION_MODE_LABELS[mode]}
                      </div>
                      <div className="text-[11px] font-bold text-[#1F5E4B] mt-0.5">
                        {mode === RegistrationMode.PRE_REGISTERED
                          ? '事前名簿・出欠管理あり'
                          : '名簿入力不要・当日入力'}
                      </div>
                      <p className="text-xs text-[#4C5953] mt-1 leading-snug">{desc}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-1">
              <label htmlFor="event-title-input" className="block text-sm font-semibold text-[#1D2622] mb-1.5">
                イベント名
              </label>
              <input
                id="event-title-input"
                type="text"
                value={title}
                maxLength={SCHEMA_LIMITS.EVENT_TITLE_MAX}
                onChange={(e) => setTitle(e.target.value)}
                className="input-well w-full h-11 px-3.5 rounded-xl text-sm text-[#1D2622]"
              />
            </div>

            <div>
              <label htmlFor="pref-time-select" className="block text-sm font-semibold text-[#1D2622] mb-1.5">
                希望受付の目安時間
              </label>
              <select
                id="pref-time-select"
                value={prefTimeSec}
                onChange={(e) => setPrefTimeSec(Number(e.target.value))}
                className="input-well w-full h-11 px-3.5 rounded-xl text-sm text-[#1D2622]"
              >
                <option value={60}>60秒（1分）</option>
                <option value={90}>90秒（1分30秒）</option>
                <option value={120}>120秒（2分）</option>
                <option value={180}>180秒（3分）</option>
              </select>
            </div>

            <div>
              <label htmlFor="rps-time-select" className="block text-sm font-semibold text-[#1D2622] mb-1.5">
                ミニゲーム制限時間
              </label>
              <select
                id="rps-time-select"
                value={rpsTimeSec}
                onChange={(e) => setRpsTimeSec(Number(e.target.value))}
                className="input-well w-full h-11 px-3.5 rounded-xl text-sm text-[#1D2622]"
              >
                <option value={15}>15秒</option>
                <option value={20}>20秒（標準）</option>
                <option value={30}>30秒</option>
                <option value={45}>45秒</option>
                <option value={60}>60秒</option>
              </select>
            </div>
          </div>

          {/* Mini-Game Mode Selector */}
          <fieldset className="space-y-2.5">
            <legend className="text-sm font-semibold text-[#1D2622]">
              希望重複時のミニゲーム方式
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {MINI_GAME_OPTIONS.map(({ mode, icon: Icon }) => {
                const selected = miniGameMode === mode;
                const desc = MINI_GAME_MODE_DESCRIPTIONS[mode];
                return (
                  <label
                    key={mode}
                    className={`flex items-start gap-3 p-3.5 rounded-2xl cursor-pointer transition-colors ${
                      selected
                        ? 'bg-[#E2F0EB]'
                        : 'bg-[#F4F5F2] hover:bg-[#EBEEE9]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="miniGameMode"
                      value={mode}
                      checked={selected}
                      onChange={() => setMiniGameMode(mode)}
                      className="sr-only"
                    />
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        selected
                          ? 'bg-[#1F5E4B] text-white'
                          : 'bg-white text-[#4C5953]'
                      }`}
                    >
                      <Icon className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#1D2622] leading-tight">
                        {MINI_GAME_MODE_LABELS[mode]}
                      </div>
                      <div className="text-[11px] font-bold text-[#1F5E4B] mt-0.5">
                        {desc.format}
                      </div>
                      <p className="text-xs text-[#4C5953] mt-1 leading-snug">{desc.summary}</p>
                    </div>
                  </label>
                );
              })}
            </div>
            {(miniGameMode === MiniGameMode.MEMORY_GRID || miniGameMode === MiniGameMode.RANDOM) && (
              <p className="text-xs text-[#6F7D77]">
                ※「記憶力対決（位置記憶）」が発生した席では、8秒暗記＋全5問のために自動で50秒以上の制限時間が確保されます。
              </p>
            )}
          </fieldset>

          {/* Absent Seat Policy */}
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-[#1D2622]">
              余った座席・欠席分の扱い
            </legend>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label
                className={`flex items-start gap-3 p-4 rounded-2xl cursor-pointer transition-colors ${
                  absentSeatPolicy === AbsentSeatPolicy.ALL_OPEN
                    ? 'bg-[#E2F0EB]'
                    : 'bg-[#F4F5F2] hover:bg-[#EBEEE9]'
                }`}
              >
                <input
                  type="radio"
                  name="absentSeatPolicy"
                  checked={absentSeatPolicy === AbsentSeatPolicy.ALL_OPEN}
                  onChange={() => setAbsentSeatPolicy(AbsentSeatPolicy.ALL_OPEN)}
                  className="mt-1 accent-[#1F5E4B]"
                />
                <div>
                  <div className="text-sm font-bold text-[#1D2622]">
                    A. すべての有効座席を希望可能にする（標準）
                  </div>
                  <p className="text-xs text-[#4C5953] mt-0.5">
                    出席者が全有効席から選択します。最後に余った席が空席になります。
                  </p>
                </div>
              </label>

              <label
                className={`flex items-start gap-3 p-4 rounded-2xl cursor-pointer transition-colors ${
                  absentSeatPolicy === AbsentSeatPolicy.LOCK_SPECIFIC
                    ? 'bg-[#E2F0EB]'
                    : 'bg-[#F4F5F2] hover:bg-[#EBEEE9]'
                }`}
              >
                <input
                  type="radio"
                  name="absentSeatPolicy"
                  checked={absentSeatPolicy === AbsentSeatPolicy.LOCK_SPECIFIC}
                  onChange={() => setAbsentSeatPolicy(AbsentSeatPolicy.LOCK_SPECIFIC)}
                  className="mt-1 accent-[#1F5E4B]"
                />
                <div>
                  <div className="text-sm font-bold text-[#1D2622]">
                    B. 指定席を空席として固定する
                  </div>
                  <p className="text-xs text-[#4C5953] mt-0.5">
                    右の座席表で特定の席をクリックして「使用不可」に設定します。希望・ランダムの対象外になります。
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
                  <div className="inline-flex items-center gap-2 text-sm font-bold text-[#144335]">
                    <Smartphone className="w-4 h-4" />
                    参加受付時に生徒が名前・番号を入力
                  </div>
                  <p className="text-xs sm:text-sm text-[#1D2622] leading-relaxed">
                    参加受付を開始すると、生徒がQRコードまたは参加コードから自分の
                    <strong>出席番号と氏名</strong>を登録できます。出席した生徒だけが登録されるため、事前の欠席チェックは不要です。
                  </p>
                  <ul className="space-y-1.5 text-xs text-[#4C5953]">
                    <li>・全員の登録が揃ったタイミングで「第1希望受付を開始」を押すと人数が確定します</li>
                    <li>・スマホ未所持の生徒は、受付中に先生の管理画面から手動で追加できます</li>
                    <li>・入力ミスや重複があった場合も、受付中に先生の画面から削除できます</li>
                  </ul>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between mb-2 px-1">
                    <span className="text-sm font-semibold text-[#1D2622]">
                      本日の出席・欠席設定
                    </span>
                    <span className="text-xs text-[#6F7D77]">欠席者は生徒画面に表示されません</span>
                  </div>
                  {students.length === 0 ? (
                    <div className="surface-warm rounded-2xl p-4 space-y-3 text-xs">
                      <p className="font-semibold">
                        このクラスには事前登録された生徒名簿がありません。
                      </p>
                      <button
                        type="button"
                        onClick={() => setRegistrationMode(RegistrationMode.SELF_ENTRY)}
                        className="px-3.5 py-2 rounded-xl bg-[#1F5E4B] text-white font-bold hover:bg-[#184C3C] transition-colors"
                      >
                        「生徒が参加時に名前・番号を入力」に切り替える
                      </button>
                    </div>
                  ) : (
                    <div className="bg-[#F4F5F2] rounded-2xl p-2 space-y-1 max-h-80 overflow-y-auto">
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
                              <span className="font-mono tabular-nums text-xs text-[#6F7D77] w-6">
                                {stu.studentNumber}
                              </span>
                              <span
                                className={`truncate ${
                                  isAbsent
                                    ? 'text-[#8C9892] line-through'
                                    : 'text-[#1D2622] font-medium'
                                }`}
                              >
                                {stu.displayName}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => toggleAbsent(stu.id)}
                              aria-label={`${stu.displayName}を${isAbsent ? '出席' : '欠席'}に変更`}
                              className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                                isAbsent
                                  ? 'bg-[#F9ECE7] text-[#7A3B26] hover:bg-[#F3DDD4]'
                                  : 'bg-[#E2F0EB] text-[#144335] hover:bg-[#D4E8E0]'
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
                <span className="text-sm font-semibold text-[#1D2622]">
                  使用不可座席の設定（タップで切替）
                </span>
                <span className="text-xs text-[#6F7D77] tabular-nums">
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
              className="px-4 py-2.5 rounded-xl bg-[#EBEEE9] text-sm font-semibold text-[#4C5953] hover:bg-[#E1E6DE] transition-colors"
            >
              キャンセル
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 rounded-xl bg-[#1F5E4B] text-white text-sm font-bold hover:bg-[#184C3C] disabled:opacity-50 transition-colors"
            >
              {submitting ? '作成中...' : 'イベントを作成して設定画面へ'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
