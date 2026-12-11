import { useMemo, useRef, useState } from 'react';
import { X, Plus, Trash2, UserPlus, Smartphone, ListOrdered, FileText } from 'lucide-react';
import {
  Classroom,
  ClassStudent,
  EventSeat,
  makeSeatId,
  makeSeatLabel,
  normalizeStudentNumberInput,
  parseRegistrationMode,
  REGISTRATION_MODE_DESCRIPTIONS,
  REGISTRATION_MODE_LABELS,
  RegistrationMode,
  SCHEMA_LIMITS,
} from '../../engine/types';
import { formatUserErrorMessage } from '../../utils/errorFormat';
import { useModalDialog } from '../../hooks/useModalDialog';
import { SeatMap } from '../SeatMap';

interface StudentDraftRow {
  rowKey: string;
  id?: string;
  studentNumber: string;
  displayName: string;
}

interface Props {
  initialClass?: Classroom | null;
  initialStudents?: ClassStudent[];
  onClose: () => void;
  onSave: (payload: {
    name: string;
    rows: number;
    cols: number;
    disabledSeatIds: string[];
    registrationMode: RegistrationMode;
    students: { id?: string; displayName: string; studentNumber: number }[];
  }) => Promise<void>;
}

function makeRowKey(seed: number): string {
  return `row_${Date.now()}_${seed}_${Math.random().toString(36).slice(2, 6)}`;
}

function createInitialRows(initialStudents: ClassStudent[]): StudentDraftRow[] {
  if (initialStudents.length > 0) {
    return initialStudents.map((s, idx) => ({
      rowKey: `init_${s.id}_${idx}`,
      id: s.id,
      studentNumber: String(s.studentNumber),
      displayName: s.displayName,
    }));
  }
  return Array.from({ length: 3 }, (_, idx) => ({
    rowKey: `blank_${idx}`,
    studentNumber: String(idx + 1),
    displayName: '',
  }));
}

export function ClassEditorModal({ initialClass, initialStudents = [], onClose, onSave }: Props) {
  const [name, setName] = useState(initialClass?.name ?? '');
  const [rows, setRows] = useState(initialClass?.rows ?? 6);
  const [cols, setCols] = useState(initialClass?.cols ?? 6);
  const [registrationMode, setRegistrationMode] = useState<RegistrationMode>(() =>
    parseRegistrationMode(initialClass?.registrationMode),
  );
  const [inputTab, setInputTab] = useState<'one-by-one' | 'bulk'>('one-by-one');
  const [studentRows, setStudentRows] = useState<StudentDraftRow[]>(() =>
    createInitialRows(initialStudents),
  );
  const [rosterText, setRosterText] = useState(() =>
    initialStudents.length > 0 ? initialStudents.map((s) => s.displayName).join('\n') : '',
  );
  const [disabledSeats, setDisabledSeats] = useState<Set<string>>(
    () => new Set(initialClass?.disabledSeatIds ?? []),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const parsedStudents = useMemo(() => {
    if (registrationMode === RegistrationMode.SELF_ENTRY) {
      return [];
    }
    if (inputTab === 'bulk') {
      const lines = rosterText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);
      return lines.map((displayName, idx) => ({
        id: initialStudents[idx]?.id,
        displayName: displayName.slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
        studentNumber: idx + 1,
      }));
    }
    const valid: { id?: string; displayName: string; studentNumber: number }[] = [];
    studentRows.forEach((row, idx) => {
      const cleanName = row.displayName.trim().slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX);
      if (!cleanName) return;
      const parsedNum = normalizeStudentNumberInput(row.studentNumber);
      valid.push({
        id: row.id,
        displayName: cleanName,
        studentNumber: parsedNum ?? idx + 1,
      });
    });
    return valid;
  }, [registrationMode, inputTab, rosterText, studentRows, initialStudents]);

  const previewSeats: EventSeat[] = useMemo(() => {
    const list: EventSeat[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const seatId = makeSeatId(r, c);
        list.push({
          seatId,
          row: r,
          column: c,
          label: makeSeatLabel(r, c),
          enabled: !disabledSeats.has(seatId),
          assignedStudentId: null,
          assignedStudentName: null,
          assignmentType: null,
        });
      }
    }
    return list;
  }, [rows, cols, disabledSeats]);

  const availableSeats = previewSeats.filter((s) => s.enabled).length;

  const toggleSeat = (seat: EventSeat) => {
    setDisabledSeats((prev) => {
      const next = new Set(prev);
      if (next.has(seat.seatId)) next.delete(seat.seatId);
      else next.add(seat.seatId);
      return next;
    });
  };

  const switchToBulkTab = () => {
    if (inputTab === 'bulk') return;
    const lines = studentRows
      .map((r) => r.displayName.trim())
      .filter((n) => n.length > 0);
    setRosterText(lines.join('\n'));
    setInputTab('bulk');
  };

  const switchToOneByOneTab = () => {
    if (inputTab === 'one-by-one') return;
    const lines = rosterText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length === 0) {
      setStudentRows(createInitialRows([]));
    } else {
      setStudentRows(
        lines.map((displayName, idx) => ({
          rowKey: makeRowKey(idx),
          id: initialStudents[idx]?.id,
          studentNumber: String(idx + 1),
          displayName,
        })),
      );
    }
    setInputTab('one-by-one');
  };

  const handleAddStudentRow = (focusNew = false) => {
    const maxNum = studentRows.reduce((max, r) => {
      const n = normalizeStudentNumberInput(r.studentNumber);
      return n && n > max ? n : max;
    }, 0);
    const nextKey = makeRowKey(studentRows.length + 1);
    setStudentRows((prev) => [
      ...prev,
      {
        rowKey: nextKey,
        studentNumber: String(Math.min(200, maxNum + 1)),
        displayName: '',
      },
    ]);
    if (focusNew) {
      setTimeout(() => {
        nameInputRefs.current[nextKey]?.focus();
      }, 20);
    }
  };

  const handleUpdateRow = (rowKey: string, field: 'studentNumber' | 'displayName', value: string) => {
    setStudentRows((prev) =>
      prev.map((r) => (r.rowKey === rowKey ? { ...r, [field]: value } : r)),
    );
  };

  const handleRemoveRow = (rowKey: string) => {
    setStudentRows((prev) => {
      const next = prev.filter((r) => r.rowKey !== rowKey);
      return next.length > 0 ? next : createInitialRows([]);
    });
  };

  const handleGenerateSampleRoster = () => {
    const count = Math.min(40, Math.max(12, availableSeats));
    const lines = Array.from({ length: count }, (_, i) => `出席番号${i + 1}番`);
    setRosterText(lines.join('\n'));
    setStudentRows(
      lines.map((displayName, idx) => ({
        rowKey: makeRowKey(idx),
        studentNumber: String(idx + 1),
        displayName,
      })),
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('クラス名を入力してください。');
      return;
    }
    if (registrationMode === RegistrationMode.PRE_REGISTERED && parsedStudents.length === 0) {
      setError('「先生が名簿を事前登録」の場合は生徒を1名以上入力してください（または「生徒が参加時に名前・番号を入力」を選んでください）。');
      return;
    }
    if (availableSeats < 1) {
      setError('使用可能な座席を1席以上残してください。');
      return;
    }
    setSaving(true);
    try {
      const validSeatIds = new Set(previewSeats.map((s) => s.seatId));
      const cleanDisabled = [...disabledSeats].filter((id) => validSeatIds.has(id));
      await onSave({
        name: name.trim(),
        rows,
        cols,
        disabledSeatIds: cleanDisabled,
        registrationMode,
        students: parsedStudents,
      });
      onClose();
    } catch (err) {
      setError(formatUserErrorMessage(err, 'クラスの保存に失敗しました。'));
    } finally {
      setSaving(false);
    }
  };

  const dialogRef = useRef<HTMLDivElement>(null);
  useModalDialog({
    open: true,
    canClose: !saving,
    onClose,
    containerRef: dialogRef,
  });

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="fixed inset-0 z-50 bg-[#111111]/60 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="class-editor-title"
    >
      <div className="border border-[#111111] bg-[#FFFFFF] w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden text-left">
        <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 border-b border-[#E4E4E7] bg-[#FFFFFF]">
          <h2 id="class-editor-title" className="text-lg font-bold text-[#111111]">
            {initialClass ? 'クラス・座席表を編集' : '新しいクラスを作成'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#52525B] hover:bg-[#F7F7F8] hover:text-[#111111] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 sm:p-6 space-y-6">
          {error && (
            <div role="alert" className="surface-clay px-4 py-3 text-sm font-medium">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-1">
              <label htmlFor="class-name-input" className="block text-sm font-bold text-[#111111] mb-1.5">
                クラス名
              </label>
              <input
                id="class-name-input"
                type="text"
                value={name}
                maxLength={SCHEMA_LIMITS.CLASS_NAME_MAX}
                onChange={(e) => setName(e.target.value)}
                placeholder="例: 2年3組"
                className="input-well w-full h-11 px-3.5 text-sm text-[#111111]"
              />
            </div>

            <div>
              <label htmlFor="class-cols-select" className="block text-sm font-bold text-[#111111] mb-1.5">
                横の列数（左右）
              </label>
              <select
                id="class-cols-select"
                value={cols}
                onChange={(e) => setCols(Number(e.target.value))}
                className="input-well w-full h-11 px-3.5 text-sm text-[#111111]"
              >
                {[3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={n}>
                    {n} 列
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="class-rows-select" className="block text-sm font-bold text-[#111111] mb-1.5">
                縦の行数（前後）
              </label>
              <select
                id="class-rows-select"
                value={rows}
                onChange={(e) => setRows(Number(e.target.value))}
                className="input-well w-full h-11 px-3.5 text-sm text-[#111111]"
              >
                {[3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={n}>
                    {n} 行
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Registration Mode Selector */}
          <fieldset className="space-y-2.5">
            <legend className="text-sm font-bold text-[#111111]">
              生徒の名簿・参加方式（標準設定）
            </legend>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-[#E4E4E7] border border-[#E4E4E7]">
              {[
                { mode: RegistrationMode.PRE_REGISTERED, icon: UserPlus },
                { mode: RegistrationMode.SELF_ENTRY, icon: Smartphone },
              ].map(({ mode, icon: Icon }) => {
                const selected = registrationMode === mode;
                const desc = REGISTRATION_MODE_DESCRIPTIONS[mode];
                return (
                  <label
                    key={mode}
                    className={`flex items-start gap-3 p-4 cursor-pointer transition-colors ${
                      selected
                        ? 'bg-[#EEF2FB] border-l-2 border-l-[#002FA7]'
                        : 'bg-[#FFFFFF] hover:bg-[#F7F7F8]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="classRegistrationMode"
                      value={mode}
                      checked={selected}
                      onChange={() => setRegistrationMode(mode)}
                      className="sr-only"
                    />
                    <Icon
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        selected ? 'text-[#002FA7]' : 'text-[#52525B]'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#111111] leading-tight">
                        {REGISTRATION_MODE_LABELS[mode]}
                      </div>
                      <div className="text-xs font-bold text-[#002FA7] mt-0.5">
                        {mode === RegistrationMode.PRE_REGISTERED
                          ? '事前名簿・出欠管理あり'
                          : '名簿入力不要・当日入力'}
                      </div>
                      <p className="text-xs text-[#52525B] mt-1 leading-relaxed">{desc}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Roster Panel */}
            <div className="lg:col-span-5 flex flex-col">
              {registrationMode === RegistrationMode.SELF_ENTRY ? (
                <div className="h-full border border-[#E4E4E7] bg-[#F7F7F8] p-5 flex flex-col justify-between space-y-4">
                  <div className="space-y-2.5">
                    <div className="inline-flex items-center gap-2 text-sm font-bold text-[#002FA7]">
                      <Smartphone className="w-4 h-4 shrink-0" />
                      事前の名簿入力は不要です
                    </div>
                    <p className="text-xs sm:text-sm text-[#111111] leading-relaxed">
                      席替え当日にQRコードを読み取った生徒が、自分のスマートフォンで
                      <strong>「出席番号」と「氏名」</strong>を入力して参加します。
                    </p>
                    <ul className="space-y-1.5 text-xs text-[#52525B] pt-1">
                      <li>・同じ出席番号の重複入力は自動でブロックされます</li>
                      <li>・スマホを持たない生徒は、受付中に先生の画面から手動追加できます</li>
                      <li>・座席数（有効 {availableSeats}席）を超える登録も自動で防ぎます</li>
                    </ul>
                  </div>
                  <div className="pt-3 border-t border-[#E4E4E7] flex items-center justify-between text-xs font-bold text-[#111111] tabular-nums">
                    <span>参加方式：生徒セルフ入力</span>
                    <span>有効座席：{availableSeats}席</span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col h-full">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <div
                      role="tablist"
                      aria-label="名簿の入力方式"
                      className="inline-flex items-center border border-[#E4E4E7] bg-[#F7F7F8]"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={inputTab === 'one-by-one'}
                        onClick={switchToOneByOneTab}
                        className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                          inputTab === 'one-by-one'
                            ? 'bg-[#111111] text-white'
                            : 'text-[#52525B] hover:text-[#111111]'
                        }`}
                      >
                        <ListOrdered className="w-3.5 h-3.5" aria-hidden="true" />
                        1人ずつ入力
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={inputTab === 'bulk'}
                        onClick={switchToBulkTab}
                        className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                          inputTab === 'bulk'
                            ? 'bg-[#111111] text-white'
                            : 'text-[#52525B] hover:text-[#111111]'
                        }`}
                      >
                        <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                        まとめて貼付
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleGenerateSampleRoster}
                      className="min-h-[40px] px-2 text-xs font-bold text-[#002FA7] hover:underline whitespace-nowrap"
                    >
                      番号で自動入力
                    </button>
                  </div>

                  {inputTab === 'one-by-one' ? (
                    <div className="border border-[#E4E4E7] bg-[#FFFFFF] flex flex-col overflow-hidden">
                      <div className="grid grid-cols-12 gap-2 px-3.5 py-2.5 bg-[#F7F7F8] border-b border-[#E4E4E7] text-xs font-bold text-[#52525B]">
                        <span className="col-span-3">番号</span>
                        <span className="col-span-7">氏名</span>
                        <span className="col-span-2 text-right">削除</span>
                      </div>
                      <div className="max-h-72 overflow-y-auto px-2.5 py-2 space-y-1.5">
                        {studentRows.map((row, idx) => (
                          <div key={row.rowKey} className="grid grid-cols-12 gap-2 items-center">
                            <input
                              type="text"
                              inputMode="numeric"
                              autoComplete="off"
                              aria-label={`${idx + 1}行目の出席番号`}
                              value={row.studentNumber}
                              onChange={(e) =>
                                handleUpdateRow(row.rowKey, 'studentNumber', e.target.value)
                              }
                              className="input-well col-span-3 h-10 px-2 text-sm tabular-nums text-left text-[#111111]"
                              placeholder={String(idx + 1)}
                            />
                            <input
                              ref={(el) => {
                                nameInputRefs.current[row.rowKey] = el;
                              }}
                              type="text"
                              autoComplete="off"
                              aria-label={`${idx + 1}行目の氏名`}
                              value={row.displayName}
                              maxLength={SCHEMA_LIMITS.DISPLAY_NAME_MAX}
                              onChange={(e) =>
                                handleUpdateRow(row.rowKey, 'displayName', e.target.value)
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  if (idx === studentRows.length - 1) {
                                    handleAddStudentRow(true);
                                  } else {
                                    const nextRow = studentRows[idx + 1];
                                    if (nextRow) nameInputRefs.current[nextRow.rowKey]?.focus();
                                  }
                                }
                              }}
                              placeholder="例: 生徒名"
                              className="input-well col-span-7 h-10 px-3 text-sm text-[#111111]"
                            />
                            <div className="col-span-2 flex justify-end">
                              <button
                                type="button"
                                onClick={() => handleRemoveRow(row.rowKey)}
                                aria-label={`${idx + 1}行目を削除`}
                                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-[#52525B] hover:bg-[#FEF2F2] hover:text-[#B91C1C] transition-colors"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="p-2.5 border-t border-[#E4E4E7] bg-[#F7F7F8]">
                        <button
                          type="button"
                          onClick={() => handleAddStudentRow(true)}
                          className="toy-btn-ghost w-full min-h-[44px] text-xs font-bold inline-flex items-center justify-center gap-1.5"
                        >
                          <Plus className="w-3.5 h-3.5 text-[#002FA7]" />
                          生徒を1名追加（Enterキーでも追加できます）
                        </button>
                      </div>
                    </div>
                  ) : (
                    <textarea
                      id="class-roster-textarea"
                      rows={12}
                      value={rosterText}
                      onChange={(e) => setRosterText(e.target.value)}
                      placeholder={'1行に1名ずつ入力してください\n例:\n出席番号1番\n出席番号2番'}
                      className="input-well w-full flex-1 p-3.5 text-sm text-[#111111] leading-relaxed"
                    />
                  )}

                  <div className="mt-2 flex items-center justify-between text-xs text-[#52525B] tabular-nums">
                    <span>登録生徒数：{parsedStudents.length}名</span>
                    <span>有効座席数：{availableSeats}席</span>
                  </div>
                </div>
              )}
            </div>

            {/* Interactive Seat Layout Editor */}
            <div className="lg:col-span-7">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
                <span className="text-sm font-bold text-[#111111]">
                  座席配置（クリックで使用不可を切り替え）
                </span>
                <span className="text-xs text-[#52525B] tabular-nums">
                  {cols}列 × {rows}行 = {rows * cols}席（使用不可 {disabledSeats.size}席）
                </span>
              </div>
              <SeatMap
                rows={rows}
                cols={cols}
                seats={previewSeats}
                mode="teacher-setup"
                onSelectSeat={toggleSeat}
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#E4E4E7]">
            <button
              type="button"
              onClick={onClose}
              className="toy-btn-ghost min-h-[44px] px-4 py-2.5 text-sm font-bold whitespace-nowrap"
            >
              キャンセル
            </button>
            <button
              type="submit"
              disabled={saving}
              className="toy-btn-primary min-h-[44px] px-6 py-2.5 text-sm font-bold disabled:opacity-50 whitespace-nowrap"
            >
              {saving ? '保存中...' : 'クラスを保存'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
