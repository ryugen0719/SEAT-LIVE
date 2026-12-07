import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  Classroom,
  ClassStudent,
  EventSeat,
  makeSeatId,
  makeSeatLabel,
  SCHEMA_LIMITS,
} from '../../engine/types';
import { SeatMap } from '../SeatMap';

interface Props {
  initialClass?: Classroom | null;
  initialStudents?: ClassStudent[];
  onClose: () => void;
  onSave: (payload: {
    name: string;
    rows: number;
    cols: number;
    disabledSeatIds: string[];
    students: { id?: string; displayName: string; studentNumber: number }[];
  }) => Promise<void>;
}

export function ClassEditorModal({ initialClass, initialStudents = [], onClose, onSave }: Props) {
  const [name, setName] = useState(initialClass?.name ?? '');
  const [rows, setRows] = useState(initialClass?.rows ?? 6);
  const [cols, setCols] = useState(initialClass?.cols ?? 6);
  const [disabledSeats, setDisabledSeats] = useState<Set<string>>(
    () => new Set(initialClass?.disabledSeatIds ?? []),
  );
  const [rosterText, setRosterText] = useState(() =>
    initialStudents.length > 0
      ? initialStudents.map((s) => s.displayName).join('\n')
      : '',
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedStudents = useMemo(() => {
    const lines = rosterText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    return lines.map((displayName, idx) => ({
      id: initialStudents[idx]?.id,
      displayName: displayName.slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX),
      studentNumber: idx + 1,
    }));
  }, [rosterText, initialStudents]);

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

  const handleGenerateSampleRoster = () => {
    const count = Math.min(40, Math.max(12, availableSeats));
    const lines = Array.from({ length: count }, (_, i) => `出席番号${i + 1}番`);
    setRosterText(lines.join('\n'));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('クラス名を入力してください。');
      return;
    }
    if (parsedStudents.length === 0) {
      setError('生徒名簿を1名以上入力してください（1行につき1名）。');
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
        students: parsedStudents,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存に失敗しました。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="class-editor-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="class-editor-title" className="text-lg font-bold text-slate-900">
            {initialClass ? 'クラス・座席表を編集' : '新しいクラスを作成'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-1">
              <label htmlFor="class-name-input" className="block text-sm font-semibold text-slate-800 mb-1.5">
                クラス名
              </label>
              <input
                id="class-name-input"
                type="text"
                value={name}
                maxLength={SCHEMA_LIMITS.CLASS_NAME_MAX}
                onChange={(e) => setName(e.target.value)}
                placeholder="例: 2年3組"
                className="w-full h-11 px-3.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#143B2E]"
              />
            </div>

            <div>
              <label htmlFor="class-cols-select" className="block text-sm font-semibold text-slate-800 mb-1.5">
                横の列数（左右）
              </label>
              <select
                id="class-cols-select"
                value={cols}
                onChange={(e) => setCols(Number(e.target.value))}
                className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#143B2E]"
              >
                {[3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={n}>
                    {n} 列
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="class-rows-select" className="block text-sm font-semibold text-slate-800 mb-1.5">
                縦の行数（前後）
              </label>
              <select
                id="class-rows-select"
                value={rows}
                onChange={(e) => setRows(Number(e.target.value))}
                className="w-full h-11 px-3 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#143B2E]"
              >
                {[3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={n}>
                    {n} 行
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Roster textarea */}
            <div className="lg:col-span-5 flex flex-col">
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="class-roster-textarea" className="text-sm font-semibold text-slate-800">
                  生徒名簿（1行に1名）
                </label>
                <button
                  type="button"
                  onClick={handleGenerateSampleRoster}
                  className="text-xs font-medium text-[#143B2E] hover:underline"
                >
                  番号で自動入力
                </button>
              </div>
              <textarea
                id="class-roster-textarea"
                rows={12}
                value={rosterText}
                onChange={(e) => setRosterText(e.target.value)}
                placeholder={'青木 陽菜\n石井 蓮\n伊藤 結衣\n...'}
                className="w-full flex-1 p-3.5 rounded-lg border border-slate-300 text-sm text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#143B2E]"
              />
              <div className="mt-2 flex items-center justify-between text-xs text-slate-500 tabular-nums">
                <span>登録生徒数: {parsedStudents.length}名</span>
                <span>有効座席数: {availableSeats}席</span>
              </div>
            </div>

            {/* Interactive Seat Layout Editor */}
            <div className="lg:col-span-7">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-semibold text-slate-800">
                  座席配置（クリックで使用不可を切り替え）
                </span>
                <span className="text-xs text-slate-500 tabular-nums">
                  {cols}列 × {rows}行 = {rows * cols}席（使用不可 {disabledSeats.size}席）
                </span>
              </div>
              <div className="bg-[#F6F8F7] border border-slate-200 rounded-xl p-4">
                <SeatMap
                  rows={rows}
                  cols={cols}
                  seats={previewSeats}
                  mode="teacher-setup"
                  onSelectSeat={toggleSeat}
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              キャンセル
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-lg bg-[#143B2E] text-white text-sm font-semibold hover:bg-[#1B4F3E] disabled:opacity-50"
            >
              {saving ? '保存中...' : 'クラスを保存'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
