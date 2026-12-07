import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  UserCheck,
  AlertCircle,
  RefreshCw,
  Search,
  Check,
  X,
} from 'lucide-react';
import {
  AttendanceStatus,
  EVENT_STATUS_LABELS,
  EventStatus,
  ParticipantStatus,
} from '../../engine/types';
import { EventBundle, SeatLiveRepository } from '../../services/storeTypes';
import { FIREBASE_PROJECT_ID, signInTeacherWithGoogle } from '../../services/firebase';
import { filterRosterEntries } from '../../utils/seatDisplay';
import { playConfirmSound, playTapSound } from '../../utils/sound';

interface Props {
  repo: SeatLiveRepository;
  initialJoinCode?: string;
  studentUid: string | null;
  anonymousAuthDisabled?: boolean;
  onGoogleFallbackSignIn?: () => Promise<void>;
  onJoined: (eventId: string, studentId: string) => void;
  onBackHome: () => void;
}

export function StudentJoinScreen({
  repo,
  initialJoinCode = '',
  studentUid,
  anonymousAuthDisabled = false,
  onGoogleFallbackSignIn,
  onJoined,
  onBackHome,
}: Props) {
  const [joinCode, setJoinCode] = useState(initialJoinCode.toUpperCase());
  const [eventId, setEventId] = useState<string | null>(null);
  const [bundle, setBundle] = useState<EventBundle | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [rosterQuery, setRosterQuery] = useState<string>('');
  const [lookingUp, setLookingUp] = useState(false);
  const [joining, setJoining] = useState(false);
  const [reconnectPending, setReconnectPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Auto-lookup if initialJoinCode was supplied (e.g., via QR code URL)
  useEffect(() => {
    if (initialJoinCode && studentUid && !eventId) {
      void handleLookup(initialJoinCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialJoinCode, studentUid]);

  useEffect(() => {
    if (!eventId || !studentUid) return;
    return repo.subscribeEventBundle(
      eventId,
      'student',
      studentUid,
      (data) => {
        setBundle(data);
        // Auto-restore if teacher approved reconnect OR device was already bound (Spec 12)
        const alreadyBound = data.participants.find(
          (p) => p.uid === studentUid && p.attendance === AttendanceStatus.PRESENT,
        );
        if (alreadyBound) {
          onJoined(eventId, alreadyBound.studentId);
        }
      },
      (err) => setError(err.message),
    );
  }, [repo, eventId, studentUid, onJoined]);

  // Present-only roster filtered by query (absent students are never exposed!)
  const visibleParticipants = useMemo(() => {
    const presentOnly = (bundle?.participants ?? []).filter(
      (p) => p.attendance === AttendanceStatus.PRESENT,
    );
    return filterRosterEntries(presentOnly, rosterQuery);
  }, [bundle?.participants, rosterQuery]);

  const selectedParticipant = useMemo(() => {
    return (bundle?.participants ?? []).find((p) => p.studentId === selectedStudentId) ?? null;
  }, [bundle?.participants, selectedStudentId]);

  const handleLookup = async (codeOverride?: string) => {
    const code = (codeOverride ?? joinCode).trim().toUpperCase();
    setError(null);
    if (code.length < 6) {
      setError('6文字の参加コードを入力してください。');
      return;
    }
    setLookingUp(true);
    try {
      const foundId = await repo.lookupEventByJoinCode(code);
      if (!foundId) {
        setError('該当するイベントが見つかりません。参加コードをご確認ください。');
      } else {
        setEventId(foundId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'イベント検索に失敗しました。');
    } finally {
      setLookingUp(false);
    }
  };

  const handleConfirmJoin = async () => {
    if (!eventId || !studentUid || !selectedStudentId) {
      setError('名簿から自分の名前をタップして選択してください。');
      return;
    }
    setError(null);
    setJoining(true);
    try {
      const result = await repo.joinAsStudent(eventId, selectedStudentId, studentUid);
      if (result.status === 'JOINED') {
        playConfirmSound();
        onJoined(eventId, selectedStudentId);
      } else if (result.status === 'RECONNECT_REQUESTED') {
        setReconnectPending(true);
        setError(result.message);
      } else {
        setError(result.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '参加処理に失敗しました。');
    } finally {
      setJoining(false);
    }
  };

  // If Anonymous Auth is not yet enabled in Firebase Console, offer immediate Google fallback
  if (!studentUid && anonymousAuthDisabled) {
    return (
      <div className="max-w-md mx-auto px-4 py-10">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-start gap-2.5 text-amber-800">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <h1 className="text-base font-bold text-slate-900">
                匿名ログインの有効化が必要です
              </h1>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Firebase コンソール（プロジェクト:{' '}
                <code className="font-mono">{FIREBASE_PROJECT_ID}</code>）の
                「Authentication → Sign-in method」から「匿名（Anonymous）」を有効にすると、生徒はアカウント不要で参加できます。
              </p>
            </div>
          </div>
          <p className="text-xs text-slate-600">
            今すぐ参加テストを行う場合は、Googleアカウントでログインして進むこともできます。
          </p>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={async () => {
                if (onGoogleFallbackSignIn) {
                  await onGoogleFallbackSignIn();
                } else {
                  await signInTeacherWithGoogle();
                }
              }}
              className="w-full min-h-[48px] rounded-xl bg-[#143B2E] text-white text-sm font-semibold hover:bg-[#1B4F3E]"
            >
              Googleアカウントで参加する
            </button>
            <button
              type="button"
              onClick={onBackHome}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              トップへ戻る
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Step 1: Enter Join Code
  if (!eventId || !bundle?.event) {
    return (
      <div className="max-w-md mx-auto px-4 py-8 sm:py-10">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 space-y-6">
          <div>
            <div className="text-xs font-bold text-[#143B2E]">STEP 1 / 2</div>
            <h1 className="text-xl font-extrabold text-slate-900 mt-0.5">
              席替えイベントに参加
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              プロジェクターや黒板に表示されている6文字の参加コードを入力してください。
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleLookup();
            }}
            className="space-y-4"
          >
            <div>
              <label
                htmlFor="join-code-input"
                className="block text-sm font-bold text-slate-800 mb-1.5"
              >
                参加コード（6文字）
              </label>
              <input
                id="join-code-input"
                type="text"
                value={joinCode}
                onChange={(e) =>
                  setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                }
                maxLength={12}
                placeholder="例: A3K9M2"
                autoComplete="off"
                autoCapitalize="characters"
                className="w-full h-14 px-4 rounded-xl border border-slate-300 text-center text-2xl font-extrabold font-mono tracking-[0.25em] text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#143B2E]"
              />
            </div>

            <button
              type="submit"
              disabled={lookingUp || !studentUid}
              className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#143B2E] text-white text-base font-bold hover:bg-[#1B4F3E] active:scale-[0.99] transition-all disabled:opacity-40"
            >
              {lookingUp ? '確認中...' : '次へ進む'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <button
            type="button"
            onClick={onBackHome}
            className="w-full min-h-[44px] text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            トップページへ戻る
          </button>
        </div>
      </div>
    );
  }

  // Step 2: Confirm Event & Tap Own Name from Searchable Large-Touch Roster
  const { event } = bundle;
  const isBlockedStatus =
    event.status === EventStatus.SETUP || event.status === EventStatus.CANCELLED;

  return (
    <div className="max-w-md mx-auto px-4 pt-5 pb-28">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="pb-3.5 border-b border-slate-100">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[#143B2E]">STEP 2 / 2 · 自分の名前を選ぶ</span>
            <span className="font-medium text-slate-500">{event.className}</span>
          </div>
          <h1 className="text-lg font-extrabold text-slate-900 mt-1">{event.title}</h1>
          <div className="mt-1 text-xs text-slate-600">
            現在の状況：
            <strong className="text-[#143B2E]">{EVENT_STATUS_LABELS[event.status]}</strong>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            {error}
          </div>
        )}

        {reconnectPending ? (
          <div className="text-center py-6 space-y-3">
            <RefreshCw className="w-8 h-8 text-[#143B2E] mx-auto animate-spin" />
            <div className="text-base font-bold text-slate-900">先生の承認を待っています</div>
            <p className="text-xs text-slate-600 leading-relaxed">
              先生が管理画面で「再接続を承認する」を押すと、自動的にあなたの画面へ切り替わります。このままお待ちください。
            </p>
          </div>
        ) : isBlockedStatus ? (
          <div className="py-6 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700">
              {event.status === EventStatus.SETUP
                ? '先生が参加受付を開始するまで、このままお待ちください。'
                : 'このイベントは中止されました。'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Search / Quick Attendance Number Filter (16px font prevents iOS Safari auto-zoom) */}
            <div>
              <label htmlFor="student-roster-filter" className="sr-only">
                出席番号または氏名で絞り込み
              </label>
              <div className="relative">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="student-roster-filter"
                  type="search"
                  value={rosterQuery}
                  onChange={(e) => setRosterQuery(e.target.value)}
                  placeholder="出席番号や名前で絞り込み（例: 5, 佐藤）"
                  className="w-full h-12 pl-10 pr-10 rounded-xl border border-slate-300 bg-[#F8FAF9] text-base text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#143B2E]"
                />
                {rosterQuery && (
                  <button
                    type="button"
                    onClick={() => setRosterQuery('')}
                    aria-label="絞り込みをクリア"
                    className="w-9 h-9 flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">
                自分の名前をタップして下の「参加を開始する」を押してください（他の人の名前は選ばないでください）。
              </p>
            </div>

            {/* Large-Touch Tappable Roster List (min-h-[52px] per row) */}
            <div
              className="max-h-[46vh] overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl"
              role="radiogroup"
              aria-label="自分の名前を選択"
            >
              {visibleParticipants.length === 0 ? (
                <div className="py-8 px-4 text-center text-sm text-slate-500">
                  一致する名前が見つかりません。検索文字をご確認ください。
                </div>
              ) : (
                visibleParticipants.map((p) => {
                  const isSelected = selectedStudentId === p.studentId;
                  const taken =
                    p.participantStatus === ParticipantStatus.JOINED && p.uid !== studentUid;
                  return (
                    <button
                      key={p.studentId}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => {
                        playTapSound();
                        setSelectedStudentId(p.studentId);
                      }}
                      className={`w-full min-h-[54px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors active:bg-slate-100 ${
                        isSelected
                          ? 'bg-[#EDF5F1] text-[#143B2E]'
                          : 'bg-white text-slate-900 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                            isSelected
                              ? 'border-[#143B2E] bg-[#143B2E] text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                          aria-hidden="true"
                        >
                          {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </span>
                        <span className="font-mono tabular-nums text-sm font-bold text-slate-400 w-7 shrink-0">
                          {p.studentNumber}番
                        </span>
                        <span className="text-base font-bold truncate">{p.displayName}</span>
                      </div>

                      {taken && (
                        <span className="text-[11px] font-semibold text-slate-400 shrink-0">
                          参加済
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Thumb-Zone Sticky Confirm Bar (<= 15% viewport height, safe-area aware) */}
      {!reconnectPending && !isBlockedStatus && (
        <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-xs border-t border-slate-200 px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] shadow-lg">
          <div className="max-w-md mx-auto">
            <button
              type="button"
              disabled={!selectedStudentId || joining}
              onClick={handleConfirmJoin}
              className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#143B2E] text-white text-base font-extrabold hover:bg-[#1B4F3E] active:scale-[0.99] transition-all disabled:opacity-40 px-4"
            >
              <UserCheck className="w-5 h-5 shrink-0" />
              <span className="truncate">
                {joining
                  ? '参加処理中...'
                  : selectedParticipant
                    ? `${selectedParticipant.studentNumber}番 ${selectedParticipant.displayName} で参加する`
                    : '名前をタップして選んでください'}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
