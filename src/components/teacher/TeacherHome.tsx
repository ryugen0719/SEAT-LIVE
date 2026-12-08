import { useEffect, useState } from 'react';
import { Plus, Users, Grid3X3, ArrowRight, Pencil, Trash2, Gamepad2 } from 'lucide-react';
import {
  Classroom,
  ClassStudent,
  EVENT_STATUS_LABELS,
  EventStatus,
  MiniGameType,
  RegistrationMode,
  SeatEvent,
} from '../../engine/types';
import { SeatLiveRepository } from '../../services/storeTypes';
import { formatUserErrorMessage } from '../../utils/errorFormat';
import { ClassEditorModal } from './ClassEditorModal';
import { CreateEventModal } from './CreateEventModal';

interface Props {
  repo: SeatLiveRepository;
  teacherUid: string;
  onOpenEvent: (eventId: string) => void;
  onOpenPractice?: (gameType?: MiniGameType) => void;
}

export function TeacherHome({ repo, teacherUid, onOpenEvent, onOpenPractice }: Props) {
  const [classes, setClasses] = useState<Classroom[]>([]);
  const [events, setEvents] = useState<SeatEvent[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [selectedClassStudents, setSelectedClassStudents] = useState<ClassStudent[]>([]);
  const [editingClass, setEditingClass] = useState<Classroom | null | 'new'>(null);
  const [creatingEventForClass, setCreatingEventForClass] = useState<Classroom | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    const u1 = repo.subscribeClasses(
      teacherUid,
      (list) => {
        setClasses(list);
        setLoading(false);
        setSelectedClassId((prev) => {
          if (prev && list.some((c) => c.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
      },
      (err) => {
        setError(formatUserErrorMessage(err, 'クラス一覧の読み込みに失敗しました。'));
        setLoading(false);
      },
    );
    const u2 = repo.subscribeTeacherEvents(
      teacherUid,
      (list) => setEvents(list),
      (err) => setError(formatUserErrorMessage(err, 'イベント履歴の読み込みに失敗しました。')),
    );
    return () => {
      u1();
      u2();
    };
  }, [repo, teacherUid]);

  useEffect(() => {
    if (!selectedClassId) {
      setSelectedClassStudents([]);
      return;
    }
    return repo.subscribeClassStudents(
      selectedClassId,
      (list) => setSelectedClassStudents(list),
      (err) => setError(formatUserErrorMessage(err, '生徒名簿の読み込みに失敗しました。')),
    );
  }, [repo, selectedClassId]);

  const activeClass = classes.find((c) => c.id === selectedClassId) ?? null;

  const handleSeedDemo = async () => {
    if (!repo.demoHelpers) return;
    setError(null);
    const id = await repo.demoHelpers.seedDemoClassroom(teacherUid);
    setSelectedClassId(id);
  };

  const handleDeleteClass = async (classId: string) => {
    setError(null);
    if (selectedClassId === classId) {
      const fallback = classes.find((c) => c.id !== classId)?.id ?? null;
      setSelectedClassId(fallback);
      setSelectedClassStudents([]);
      // Yield a microtask/frame so React unsubscribes from classes/{classId}/students
      // before the parent class document is deleted.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    try {
      await repo.deleteClass(classId);
    } catch (err) {
      setError(formatUserErrorMessage(err, 'クラスの削除に失敗しました。'));
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      {error && (
        <div className="surface-clay rounded-2xl px-4 py-3 text-sm font-medium">
          {error}
        </div>
      )}

      {/* Top Welcome & Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#10243E] tracking-tight">
            先生用 管理ホーム
          </h1>
          <p className="mt-1.5 text-sm text-[#4A627A]">
            クラス名簿・座席表の管理と、席替えイベントの作成・履歴確認を行います。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onOpenPractice && (
            <button
              type="button"
              onClick={() => onOpenPractice()}
              data-testid="teacher-practice-minigames-btn"
              className="toy-btn-sun inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-extrabold whitespace-nowrap"
            >
              <Gamepad2 className="w-4 h-4" />
              ミニゲーム試しプレイ
            </button>
          )}
          <button
            type="button"
            onClick={() => setEditingClass('new')}
            className="toy-btn-white inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-[#0095FF]" />
            クラスを作成
          </button>
          {activeClass && (
            <button
              type="button"
              onClick={() => setCreatingEventForClass(activeClass)}
              className="toy-btn-mint inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-extrabold whitespace-nowrap"
            >
              新しい席替えを作成
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main 2-column Workspace: Classes & Event History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Classes Section */}
        <section className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-display text-base font-bold text-[#10243E]">登録クラス</h2>
            <span className="text-xs font-medium text-[#7A90A6] tabular-nums">
              {classes.length} クラス
            </span>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2].map((n) => (
                <div key={n} className="h-24 rounded-2xl surface-card animate-pulse" />
              ))}
            </div>
          ) : classes.length === 0 ? (
            <div className="surface-card rounded-3xl p-7 text-center space-y-4">
              <p className="text-sm text-[#4A627A] leading-relaxed">
                まだクラスが登録されていません。名簿と座席配置を登録して席替えを開始しましょう。
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingClass('new')}
                  className="px-5 py-2.5 rounded-xl bg-[#00B894] text-white text-sm font-bold hover:bg-[#009E7E] transition-colors"
                >
                  最初のクラスを作成
                </button>
                {repo.demoHelpers && (
                  <button
                    type="button"
                    onClick={handleSeedDemo}
                    className="px-4 py-2.5 rounded-xl bg-[#EAF7FF] text-sm font-semibold text-[#10243E] hover:bg-[#D6F0FF] transition-colors"
                  >
                    サンプル（2年3組・40名）を読込
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {classes.map((cls) => {
                const isSelected = cls.id === selectedClassId;
                const enabledSeatCount = cls.rows * cls.cols - cls.disabledSeatIds.length;
                return (
                  <div
                    key={cls.id}
                    className={`rounded-2xl p-4 sm:p-5 transition-colors ${
                      isSelected
                        ? 'bg-[#D2FAEE] shadow-[0_4px_18px_rgba(0,184,148,0.08)]'
                        : 'surface-card hover:bg-[#F4FAFF]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setSelectedClassId(cls.id)}
                        className="text-left flex-1 min-w-0"
                      >
                        <h3 className="font-display text-base font-bold text-[#10243E] truncate">
                          {cls.name}
                        </h3>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#4A627A] tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3.5 h-3.5 text-[#7A90A6]" />
                            {cls.registrationMode === RegistrationMode.SELF_ENTRY
                              ? '生徒セルフ入力'
                              : `登録 ${cls.studentCount}名`}
                          </span>
                          <span aria-hidden="true" className="text-[#A5BCD0]">
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Grid3X3 className="w-3.5 h-3.5 text-[#7A90A6]" />
                            有効座席 {enabledSeatCount}席（{cls.cols}×{cls.rows}）
                          </span>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedClassId(cls.id);
                            setEditingClass(cls);
                          }}
                          aria-label={`${cls.name}を編集`}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#4A627A] hover:bg-white/80 hover:text-[#10243E] transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void handleDeleteClass(cls.id);
                          }}
                          aria-label={`${cls.name}を削除`}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#7A90A6] hover:bg-[#FFE0E9] hover:text-[#A6143C] transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {isSelected && (
                      <div className="mt-4 pt-3 flex items-center justify-between bg-white/65 rounded-xl px-3.5 py-2.5">
                        <span className="text-xs font-semibold text-[#006B56]">
                          選択中のクラス
                        </span>
                        <button
                          type="button"
                          onClick={() => setCreatingEventForClass(cls)}
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#00B894] hover:text-[#006B56] transition-colors"
                        >
                          このクラスで席替えを作成
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Event History Section */}
        <section className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-display text-base font-bold text-[#10243E]">席替えイベント履歴</h2>
            <span className="text-xs font-medium text-[#7A90A6] tabular-nums">{events.length} 件</span>
          </div>

          {events.length === 0 ? (
            <div className="surface-card rounded-3xl p-8 text-center">
              <p className="text-sm text-[#4A627A]">
                まだ席替えイベントがありません。「新しい席替えを作成」から開始してください。
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {events.map((evt) => {
                const statusBadgeStyle =
                  evt.status === EventStatus.COMPLETED
                    ? 'bg-[#D2FAEE] text-[#006B56]'
                    : evt.status === EventStatus.CANCELLED
                      ? 'bg-[#FFE0E9] text-[#A6143C]'
                      : 'bg-[#D6F0FF] text-[#005EA8]';
                return (
                  <button
                    key={evt.id}
                    type="button"
                    onClick={() => onOpenEvent(evt.id)}
                    className="w-full text-left surface-card rounded-2xl px-5 py-4 hover:bg-[#F4FAFF] hover:shadow-[0_6px_22px_rgba(16,36,62,0.07)] transition-all flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${statusBadgeStyle}`}>
                          {EVENT_STATUS_LABELS[evt.status]}
                        </span>
                        <span className="text-sm sm:text-base font-bold text-[#10243E] truncate">
                          {evt.title}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#7A90A6] tabular-nums">
                        <span>{evt.className}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {evt.registrationMode === RegistrationMode.SELF_ENTRY &&
                          (evt.status === EventStatus.SETUP || evt.status === EventStatus.CHECK_IN)
                            ? `生徒セルフ入力 / 有効 ${evt.availableSeatCount}席`
                            : `出席 ${evt.presentCount}名 / 有効 ${evt.availableSeatCount}席`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[#4A627A]">コード: {evt.joinCode}</span>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#EAF7FF] text-xs font-bold text-[#10243E] whitespace-nowrap shrink-0">
                      開く
                      <ArrowRight className="w-3.5 h-3.5 text-[#00B894]" />
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Modals */}
      {editingClass !== null && (
        <ClassEditorModal
          initialClass={editingClass === 'new' ? null : editingClass}
          initialStudents={editingClass === 'new' ? [] : selectedClassStudents}
          onClose={() => setEditingClass(null)}
          onSave={async (payload) => {
            setError(null);
            if (editingClass === 'new') {
              const id = await repo.createClass({
                ...payload,
                teacherUid,
              });
              setSelectedClassId(id);
            } else {
              await repo.updateClass(editingClass.id, payload);
            }
          }}
        />
      )}

      {creatingEventForClass && (
        <CreateEventModal
          classroom={creatingEventForClass}
          students={selectedClassStudents}
          onClose={() => setCreatingEventForClass(null)}
          onOpenPractice={onOpenPractice}
          onCreate={async (payload) => {
            const evt = await repo.createEvent({
              ...payload,
              classroom: creatingEventForClass,
              students: selectedClassStudents,
              hostUid: teacherUid,
            });
            onOpenEvent(evt.id);
          }}
        />
      )}
    </div>
  );
}
