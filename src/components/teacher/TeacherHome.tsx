import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  Gamepad2,
  Grid3X3,
  Pencil,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { useModalDialog } from '../../hooks/useModalDialog';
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
import { ClipSlideTabs, HoldConfirmButton } from '../MotionPrimitives';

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
  const [pendingDeleteClass, setPendingDeleteClass] = useState<Classroom | null>(null);
  const [deletingClass, setDeletingClass] = useState(false);
  const [eventHistoryTab, setEventHistoryTab] = useState<'active' | 'archived'>('active');
  const [archivingEventId, setArchivingEventId] = useState<string | null>(null);
  const [archiveNotice, setArchiveNotice] = useState<{
    eventId: string;
    title: string;
    archived: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const deleteDialogRef = useRef<HTMLDivElement>(null);

  useModalDialog({
    open: pendingDeleteClass !== null,
    canClose: !deletingClass,
    onClose: () => setPendingDeleteClass(null),
    containerRef: deleteDialogRef,
  });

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

  const { activeEvents, archivedEvents } = useMemo(() => {
    const active: SeatEvent[] = [];
    const archived: SeatEvent[] = [];
    for (const evt of events) {
      if (evt.archived) {
        archived.push(evt);
      } else {
        active.push(evt);
      }
    }
    return { activeEvents: active, archivedEvents: archived };
  }, [events]);

  const displayedEvents = eventHistoryTab === 'active' ? activeEvents : archivedEvents;

  const canArchiveEvent = (evt: SeatEvent) =>
    evt.status === EventStatus.SETUP ||
    evt.status === EventStatus.COMPLETED ||
    evt.status === EventStatus.CANCELLED;

  const handleToggleArchiveEvent = async (evt: SeatEvent, nextArchived: boolean) => {
    if (archivingEventId) return;
    setArchivingEventId(evt.id);
    setError(null);
    try {
      await repo.setEventArchived(evt.id, nextArchived);
      setArchiveNotice({ eventId: evt.id, title: evt.title, archived: nextArchived });
    } catch (err) {
      setError(
        formatUserErrorMessage(
          err,
          nextArchived
            ? 'イベントのアーカイブに失敗しました。'
            : 'イベントのアーカイブ解除に失敗しました。',
        ),
      );
    } finally {
      setArchivingEventId(null);
    }
  };

  const handleSeedDemo = async () => {
    if (!repo.demoHelpers) return;
    setError(null);
    const id = await repo.demoHelpers.seedDemoClassroom(teacherUid);
    setSelectedClassId(id);
  };

  const handleConfirmDeleteClass = async () => {
    if (!pendingDeleteClass || deletingClass) return;
    const target = pendingDeleteClass;
    setDeletingClass(true);
    setError(null);
    if (selectedClassId === target.id) {
      const fallback = classes.find((c) => c.id !== target.id)?.id ?? null;
      setSelectedClassId(fallback);
      setSelectedClassStudents([]);
      // Yield a microtask/frame so React unsubscribes from classes/{classId}/students
      // before the parent class document is deleted.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    try {
      await repo.deleteClass(target.id);
      setPendingDeleteClass(null);
    } catch (err) {
      setError(formatUserErrorMessage(err, 'クラスの削除に失敗しました。'));
    } finally {
      setDeletingClass(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-3.5 sm:px-6 py-5 sm:py-8 space-y-6 sm:space-y-8">
      {error && (
        <div role="alert" className="surface-clay rounded-xl px-4 py-3 text-xs sm:text-sm font-medium">
          {error}
        </div>
      )}

      {/* Top Welcome & Primary Action */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-xl sm:text-3xl font-extrabold text-[#10243E] tracking-tight">
            先生管理
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[#4A627A]">
            クラス名簿・座席表の管理と、席替えの作成・履歴確認を行います。
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
          {onOpenPractice && (
            <button
              type="button"
              onClick={() => onOpenPractice()}
              data-testid="teacher-practice-minigames-btn"
              className="pressable inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#E9F3FA] border border-[#10243E]/[0.08] shadow-[0_2px_8px_rgba(16,36,62,0.04)] text-xs sm:text-sm font-bold text-[#10243E] transition-colors whitespace-nowrap"
            >
              <Gamepad2 className="w-4 h-4 text-[#10243E] shrink-0" aria-hidden="true" />
              <span>試しプレイ</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setEditingClass('new')}
            className="pressable inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#E9F3FA] border border-[#10243E]/[0.08] shadow-[0_2px_8px_rgba(16,36,62,0.04)] text-xs sm:text-sm font-bold text-[#10243E] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-[#10243E] shrink-0" aria-hidden="true" />
            <span>クラスを作成</span>
          </button>
          {activeClass && (
            <button
              type="button"
              onClick={() => setCreatingEventForClass(activeClass)}
              className="toy-btn-mint col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap"
            >
              <span>新しい席替えを作成</span>
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Main 2-column Workspace: Classes & Event History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Classes Section */}
        <section className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="font-display text-base font-extrabold text-[#10243E]">登録クラス</h2>
            <span className="text-xs font-medium text-[#576E85] tabular-nums">
              {classes.length} クラス
            </span>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2].map((n) => (
                <div
                  key={n}
                  className="h-24 rounded-2xl bg-white animate-pulse"
                />
              ))}
            </div>
          ) : classes.length === 0 ? (
            <div className="surface-card rounded-3xl p-6 text-center space-y-4">
              <p className="text-xs sm:text-sm text-[#4A627A] leading-relaxed">
                まだクラスが登録されていません。名簿と座席配置を登録して席替えを開始しましょう。
              </p>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingClass('new')}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#007D63] text-white text-sm font-bold hover:bg-[#006852] transition-colors"
                >
                  最初のクラスを作成
                </button>
                {repo.demoHelpers && (
                  <button
                    type="button"
                    onClick={handleSeedDemo}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#EAF7FF] text-sm font-semibold text-[#10243E] hover:bg-[#D6F0FF] transition-colors"
                  >
                    サンプル（2年3組・40名）を読込
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {classes.map((cls) => {
                const isSelected = cls.id === selectedClassId;
                const enabledSeatCount = cls.rows * cls.cols - cls.disabledSeatIds.length;
                return (
                  <div
                    key={cls.id}
                    className={`rounded-2xl p-4 transition-colors ${
                      isSelected
                        ? 'bg-[#DFF8F0] shadow-[0_4px_14px_rgba(0,184,148,0.12)]'
                        : 'surface-card card-hover-lift hover:bg-[#FAFDFE]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <button
                        type="button"
                        onClick={() => setSelectedClassId(cls.id)}
                        className="text-left flex-1 min-w-0"
                      >
                        <h3 className="font-display text-base font-extrabold text-[#10243E] truncate">
                          {cls.name}
                        </h3>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#4A627A] tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3.5 h-3.5 text-[#576E85]" />
                            {cls.registrationMode === RegistrationMode.SELF_ENTRY
                              ? '生徒セルフ入力'
                              : `登録 ${cls.studentCount}名`}
                          </span>
                          <span aria-hidden="true" className="text-[#A5BCD0]">
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Grid3X3 className="w-3.5 h-3.5 text-[#576E85]" />
                            有効 {enabledSeatCount}席（{cls.cols}×{cls.rows}）
                          </span>
                        </div>
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedClassId(cls.id);
                            setEditingClass(cls);
                          }}
                          aria-label={`${cls.name}を編集`}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#4A627A] hover:bg-white/80 hover:text-[#10243E] transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteClass(cls)}
                          aria-label={`${cls.name}を削除`}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#576E85] hover:bg-[#FFE0E9] hover:text-[#A6143C] transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {isSelected && (
                      <div className="mt-3 rounded-xl bg-white/75 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#006B56]">選択中</span>
                        <button
                          type="button"
                          onClick={() => setCreatingEventForClass(cls)}
                          className="inline-flex items-center gap-1 text-xs font-extrabold text-[#006B56] hover:text-[#004D3E] transition-colors"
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
        <section className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-0.5">
            <h2 className="font-display text-base font-extrabold text-[#10243E]">
              席替えイベント履歴
            </h2>
            <ClipSlideTabs
              ariaLabel="イベント履歴の表示切り替え"
              value={eventHistoryTab}
              onChange={(val) => {
                setEventHistoryTab(val);
                setArchiveNotice(null);
              }}
              itemClassName="min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold tabular-nums"
              items={[
                { value: 'active' as const, label: `表示中 (${activeEvents.length})` },
                { value: 'archived' as const, label: `アーカイブ (${archivedEvents.length})` },
              ]}
            />
          </div>

          {archiveNotice && (
            <div
              role="status"
              className="rounded-2xl bg-[#E9F3FA] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#10243E]"
            >
              <span className="font-medium">
                {archiveNotice.archived
                  ? `「${archiveNotice.title}」をアーカイブに移動しました。`
                  : `「${archiveNotice.title}」を表示中一覧に戻しました。`}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={archivingEventId !== null}
                  onClick={() => {
                    const target = events.find((e) => e.id === archiveNotice.eventId);
                    if (target) {
                      void handleToggleArchiveEvent(target, !archiveNotice.archived);
                    }
                  }}
                  className="font-bold text-[#0070C9] hover:underline whitespace-nowrap disabled:opacity-50"
                >
                  元に戻す
                </button>
                <button
                  type="button"
                  onClick={() => setArchiveNotice(null)}
                  className="text-[#576E85] hover:text-[#10243E] font-bold whitespace-nowrap"
                >
                  閉じる
                </button>
              </div>
            </div>
          )}

          {displayedEvents.length === 0 ? (
            <div className="surface-card rounded-3xl p-7 text-center space-y-3">
              <p className="text-xs sm:text-sm text-[#4A627A] leading-relaxed">
                {eventHistoryTab === 'archived'
                  ? 'アーカイブ済みの席替えイベントはありません。終了・中止・未開始のイベントを整理して保管できます。'
                  : archivedEvents.length > 0
                    ? '表示中の席替えイベントはありません。「新しい席替えを作成」から開始するか、アーカイブを確認してください。'
                    : 'まだ席替えイベントがありません。「新しい席替えを作成」から開始してください。'}
              </p>
              {eventHistoryTab === 'active' && archivedEvents.length > 0 && (
                <button
                  type="button"
                  onClick={() => setEventHistoryTab('archived')}
                  className="pressable inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[#E9F3FA] hover:bg-[#DCECF8] text-xs font-bold text-[#10243E] transition-colors"
                >
                  <Archive className="w-3.5 h-3.5 text-[#10243E]" aria-hidden="true" />
                  <span>アーカイブを見る（{archivedEvents.length}件）</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {displayedEvents.map((evt) => {
                const statusBadgeStyle =
                  evt.status === EventStatus.COMPLETED
                    ? 'bg-[#DFF8F0] text-[#006B56]'
                    : evt.status === EventStatus.CANCELLED
                      ? 'bg-[#FFE0E9] text-[#A6143C]'
                      : 'bg-[#E9F3FA] text-[#005EA8]';
                const isArchived = Boolean(evt.archived);
                const archivable = canArchiveEvent(evt);
                const isBusy = archivingEventId === evt.id;

                return (
                  <div
                    key={evt.id}
                    className={`card-hover-lift surface-card rounded-2xl px-4 py-3.5 hover:bg-[#FAFDFE] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isArchived ? 'opacity-90' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenEvent(evt.id)}
                      className="min-w-0 flex-1 text-left space-y-1 cursor-pointer"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold shrink-0 ${statusBadgeStyle}`}
                        >
                          {EVENT_STATUS_LABELS[evt.status]}
                        </span>
                        {isArchived && (
                          <span className="px-2 py-0.5 rounded-md bg-[#E9F3FA] text-[#4A627A] text-[11px] font-bold shrink-0">
                            アーカイブ済
                          </span>
                        )}
                        <span className="text-sm sm:text-base font-extrabold text-[#10243E] truncate">
                          {evt.title}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#576E85] tabular-nums">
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
                    </button>

                    <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                      {archivable && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleArchiveEvent(evt, !isArchived)}
                          aria-label={
                            isArchived
                              ? `「${evt.title}」のアーカイブを解除`
                              : `「${evt.title}」をアーカイブ`
                          }
                          title={isArchived ? '表示中一覧に戻す' : 'アーカイブに整理'}
                          className="pressable inline-flex items-center justify-center gap-1 min-h-[38px] px-3 rounded-xl bg-white hover:bg-[#E9F3FA] border border-[#10243E]/[0.08] text-xs font-bold text-[#4A627A] hover:text-[#10243E] transition-colors whitespace-nowrap disabled:opacity-50"
                        >
                          {isArchived ? (
                            <>
                              <ArchiveRestore className="w-3.5 h-3.5 text-[#10243E]" aria-hidden="true" />
                              <span>元に戻す</span>
                            </>
                          ) : (
                            <>
                              <Archive className="w-3.5 h-3.5 text-[#10243E]" aria-hidden="true" />
                              <span>アーカイブ</span>
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenEvent(evt.id)}
                        className="pressable inline-flex items-center justify-center gap-1 min-h-[38px] px-3 rounded-xl bg-[#F3F8FC] hover:bg-[#DCECF8] text-xs font-bold text-[#10243E] transition-colors whitespace-nowrap"
                      >
                        <span>開く</span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#10243E]" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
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
      {pendingDeleteClass && (
        <div
          ref={deleteDialogRef}
          tabIndex={-1}
          className="modal-backdrop-enter fixed inset-0 z-50 bg-[#10243E]/45 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-class-dialog-title"
          aria-describedby="delete-class-dialog-desc"
        >
          <div className="modal-panel-enter surface-elevated rounded-3xl max-w-md w-full p-6 space-y-4">
            <h2
              id="delete-class-dialog-title"
              className="font-display text-lg font-bold text-[#10243E]"
            >
              「{pendingDeleteClass.name}」を削除しますか？
            </h2>
            <p id="delete-class-dialog-desc" className="text-sm text-[#4A627A] leading-relaxed">
              このクラスに登録されている座席設定と名簿（
              {pendingDeleteClass.registrationMode === RegistrationMode.SELF_ENTRY
                ? '生徒セルフ入力'
                : `${pendingDeleteClass.studentCount}名`}
              ）は完全に削除され、元に戻せません。誤操作防止のため、削除ボタンを約1秒長押ししてください。
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deletingClass}
                onClick={() => setPendingDeleteClass(null)}
                className="pressable min-h-[44px] px-4 rounded-xl bg-[#E9F3FA] text-sm font-bold text-[#10243E] hover:bg-[#DCECF8] transition-colors disabled:opacity-50"
              >
                キャンセル
              </button>
              <HoldConfirmButton
                label="長押しでクラスを削除"
                holdingLabel="そのまま長押しで削除…"
                busyLabel="削除中..."
                busy={deletingClass}
                onConfirm={handleConfirmDeleteClass}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
