import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  UserCheck,
  AlertCircle,
  RefreshCw,
  Search,
  Check,
  X,
  AlertTriangle,
} from 'lucide-react';
import {
  AttendanceStatus,
  EVENT_STATUS_LABELS,
  EventStatus,
  normalizeStudentNumberInput,
  ParticipantStatus,
  RegistrationMode,
  SCHEMA_LIMITS,
} from '../../engine/types';
import { EventBundle, SeatLiveRepository } from '../../services/storeTypes';
import { FIREBASE_PROJECT_ID, signInTeacherWithGoogle } from '../../services/firebase';
import { formatUserErrorMessage } from '../../utils/errorFormat';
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
  const prefersReducedMotion = useReducedMotion();
  const [joinCode, setJoinCode] = useState(initialJoinCode.toUpperCase());
  const [eventId, setEventId] = useState<string | null>(null);
  const [bundle, setBundle] = useState<EventBundle | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [rosterQuery, setRosterQuery] = useState<string>('');
  const [selfNumberInput, setSelfNumberInput] = useState<string>('');
  const [selfNameInput, setSelfNameInput] = useState<string>('');
  const [numberConflict, setNumberConflict] = useState<{
    studentId: string;
    studentNumber: number;
    conflictDisplayName: string;
  } | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [joining, setJoining] = useState(false);
  const [takeoverTarget, setTakeoverTarget] = useState<{
    studentId: string;
    studentNumber?: number;
    displayName: string;
  } | null>(null);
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
        // Auto-restore if teacher approved reconnect OR device was already bound
        const alreadyBound = data.participants.find(
          (p) => p.uid === studentUid && p.attendance === AttendanceStatus.PRESENT,
        );
        if (alreadyBound) {
          onJoined(eventId, alreadyBound.studentId);
        }
      },
      (err) => setError(formatUserErrorMessage(err, 'イベント情報の読み込みに失敗しました。')),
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
      setError(formatUserErrorMessage(err, 'イベント検索に失敗しました。'));
    } finally {
      setLookingUp(false);
    }
  };

  const handleConfirmJoin = async (overrideStudentId?: string, forceTakeover = false) => {
    const targetId = overrideStudentId ?? selectedStudentId;
    if (!eventId || !studentUid || !targetId) {
      setError('名簿から自分の名前をタップして選択してください。');
      return;
    }
    setError(null);
    setNumberConflict(null);
    setJoining(true);
    try {
      const result = await repo.joinAsStudent(eventId, targetId, studentUid, { forceTakeover });
      if (result.status === 'JOINED') {
        setTakeoverTarget(null);
        playConfirmSound();
        onJoined(eventId, result.studentId ?? targetId);
      } else if (result.status === 'ALREADY_JOINED_OTHER') {
        const matched = bundle?.participants.find((p) => p.studentId === targetId);
        setTakeoverTarget({
          studentId: result.studentId ?? targetId,
          studentNumber: matched?.studentNumber,
          displayName: result.conflictDisplayName ?? matched?.displayName ?? '',
        });
      } else {
        setError(result.message);
      }
    } catch (err) {
      setError(formatUserErrorMessage(err, '参加処理に失敗しました。もう一度お試しください。'));
    } finally {
      setJoining(false);
    }
  };

  const handleSelfRegister = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!eventId || !studentUid || joining) return;
    setError(null);
    setNumberConflict(null);

    const parsedNum = normalizeStudentNumberInput(selfNumberInput);
    if (!parsedNum) {
      setError('出席番号は 1〜200 の数字で入力してください。');
      return;
    }
    const cleanName = selfNameInput.trim().slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX);
    if (!cleanName) {
      setError('氏名を入力してください。');
      return;
    }

    setJoining(true);
    try {
      const result = await repo.selfRegisterStudent(eventId, parsedNum, cleanName, studentUid);
      if (result.status === 'JOINED' && result.studentId) {
        playConfirmSound();
        onJoined(eventId, result.studentId);
      } else if (result.status === 'NUMBER_TAKEN' && result.studentId) {
        setNumberConflict({
          studentId: result.studentId,
          studentNumber: parsedNum,
          conflictDisplayName: result.conflictDisplayName ?? '',
        });
      } else {
        setError(result.message);
      }
    } catch (err) {
      setError(formatUserErrorMessage(err, '登録に失敗しました。もう一度お試しください。'));
    } finally {
      setJoining(false);
    }
  };

  // If Anonymous Auth is not yet enabled in Firebase Console, offer immediate Google fallback
  if (!studentUid && anonymousAuthDisabled) {
    return (
      <div className="max-w-md mx-auto px-4 py-10">
        <div className="surface-card rounded-3xl p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl surface-warm flex items-center justify-center shrink-0">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-base font-bold text-[#10243E]">
                匿名ログインの有効化が必要です
              </h1>
              <p className="text-xs text-[#4A627A] mt-1 leading-relaxed">
                Firebase コンソール（プロジェクト:{' '}
                <code className="font-mono">{FIREBASE_PROJECT_ID}</code>）の
                「Authentication → Sign-in method」から「匿名（Anonymous）」を有効にすると、生徒はアカウント不要で参加できます。
              </p>
            </div>
          </div>
          <p className="text-xs text-[#4A627A]">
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
              className="w-full min-h-[48px] rounded-2xl bg-[#007D63] text-white text-sm font-bold hover:bg-[#006852] transition-colors"
            >
              Googleアカウントで参加する
            </button>
            <button
              type="button"
              onClick={onBackHome}
              className="w-full min-h-[44px] rounded-2xl bg-[#EAF7FF] text-sm font-semibold text-[#10243E] hover:bg-[#D6F0FF] transition-colors"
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
        <div className="surface-card rounded-3xl p-6 sm:p-7 space-y-6">
          <div>
            <div className="text-xs font-bold text-[#007D63]">ステップ 1 / 2</div>
            <h1 className="font-display text-2xl font-bold text-[#10243E] mt-1">
              席替えに参加
            </h1>
            <p className="mt-1.5 text-sm text-[#4A627A] leading-relaxed">
              プロジェクターや黒板に表示されている6文字の参加コードを入力してください。
            </p>
          </div>

          {error && (
            <div role="alert" className="surface-clay rounded-2xl px-4 py-3 text-sm font-medium leading-relaxed">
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
                className="block text-sm font-bold text-[#10243E] mb-2"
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
                spellCheck={false}
                enterKeyHint="go"
                className="input-well w-full h-14 px-4 rounded-2xl text-center text-2xl font-extrabold font-mono tracking-[0.25em] text-[#10243E] placeholder:text-[#576E85]/60"
              />
            </div>

            <button
              type="submit"
              disabled={lookingUp || !studentUid}
              className="pressable w-full min-h-[52px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#007D63] text-white text-base font-bold hover:bg-[#006852] transition-colors disabled:opacity-40"
            >
              {!studentUid ? '接続準備中...' : lookingUp ? '確認中...' : '次へ進む'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <button
            type="button"
            onClick={onBackHome}
            className="w-full min-h-[44px] rounded-2xl text-xs font-semibold text-[#576E85] hover:bg-[#EAF7FF] hover:text-[#10243E] transition-colors"
          >
            トップページへ戻る
          </button>
        </div>
      </div>
    );
  }

  // Step 2: Confirm Event & Either Self-Entry Form (SELF_ENTRY during CHECK_IN) OR Roster Selection
  const { event } = bundle;
  const isBlockedStatus =
    event.status === EventStatus.SETUP || event.status === EventStatus.CANCELLED;
  const isSelfEntryForm =
    event.registrationMode === RegistrationMode.SELF_ENTRY &&
    event.status === EventStatus.CHECK_IN;
  const registeredCount = bundle.participants.filter(
    (p) => p.attendance === AttendanceStatus.PRESENT,
  ).length;
  const parsedSelfNum = normalizeStudentNumberInput(selfNumberInput);
  const canSubmitSelfEntry = Boolean(parsedSelfNum && selfNameInput.trim().length > 0 && !joining);

  return (
    <div className="max-w-md mx-auto px-3.5 sm:px-4 pt-4 pb-28 space-y-3">
      <button
        type="button"
        onClick={() => {
          setEventId(null);
          setBundle(null);
          setSelectedStudentId('');
          setError(null);
          setTakeoverTarget(null);
          setNumberConflict(null);
        }}
        className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-white shadow-[0_2px_8px_rgba(16,36,62,0.05)] text-xs font-bold text-[#4A627A] hover:text-[#10243E] transition-colors"
      >
        <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
        参加コード入力に戻る
      </button>

      <div className="surface-card rounded-3xl p-4 sm:p-6 space-y-5">
        <div className="rounded-2xl bg-[#F3F8FC] px-3.5 py-3 space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[#007D63] truncate">
              {isSelfEntryForm
                ? 'ステップ 2 / 2 · 出席番号と氏名を入力'
                : 'ステップ 2 / 2 · 自分の名前を選ぶ'}
            </span>
            <span className="font-medium text-[#576E85] shrink-0 whitespace-nowrap">{event.className}</span>
          </div>
          <h1 className="font-display text-lg font-bold text-[#10243E]">{event.title}</h1>
          <div className="pt-0.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#4A627A]">
            <span>
              現在の状況：
              <strong className="text-[#007D63]">{EVENT_STATUS_LABELS[event.status]}</strong>
            </span>
            {isSelfEntryForm && (
              <span className="font-mono tabular-nums text-[#576E85]">
                登録 {registeredCount}/{event.availableSeatCount}席
              </span>
            )}
          </div>
        </div>

        {error && (
          <div role="alert" className="surface-clay rounded-2xl px-4 py-3 text-sm font-medium leading-relaxed">
            {error}
          </div>
        )}

        {takeoverTarget ? (
          <div className="py-2 space-y-4">
            <div className="surface-warm rounded-2xl p-4 sm:p-5 space-y-2.5">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-white/90 text-[#C94A00] flex items-center justify-center shrink-0">
                  <RefreshCw className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="space-y-1 min-w-0">
                  <h2 className="font-display text-base font-bold text-[#9A3D00]">
                    この端末へ切り替えますか？
                  </h2>
                  <p className="text-sm font-bold text-[#10243E]">
                    {takeoverTarget.studentNumber ? `${takeoverTarget.studentNumber}番 ` : ''}
                    {takeoverTarget.displayName}
                  </p>
                  <p className="text-xs text-[#9A3D00]/90 leading-relaxed">
                    この名前はすでに別端末で参加中です。自分の名前であれば、下のボタンからこの端末へすぐ切り替えられます（元の端末は自動で切断されます）。
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                disabled={joining}
                onClick={() => void handleConfirmJoin(takeoverTarget.studentId, true)}
                className="pressable w-full min-h-[48px] px-4 rounded-2xl bg-[#007D63] text-white text-sm font-bold hover:bg-[#006852] transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                {joining ? '切り替え中...' : 'この端末へ切り替える'}
              </button>
              <button
                type="button"
                disabled={joining}
                onClick={() => {
                  setTakeoverTarget(null);
                  setError(null);
                }}
                className="w-full min-h-[44px] px-4 rounded-2xl bg-[#EAF7FF] text-sm font-bold text-[#10243E] hover:bg-[#D6F0FF] transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                キャンセル
              </button>
            </div>
          </div>
        ) : isBlockedStatus ? (
          <div className="py-6 text-center space-y-2">
            <p className="text-sm font-medium text-[#4A627A]">
              {event.status === EventStatus.SETUP
                ? '先生が参加受付を開始するまで、このままお待ちください。'
                : 'このイベントは中止されました。'}
            </p>
          </div>
        ) : isSelfEntryForm ? (
          /* SELF_ENTRY Form (Number + Name input, 16px inputs to prevent iOS auto-zoom) */
          <form onSubmit={handleSelfRegister} className="space-y-4">
            <p className="text-xs text-[#4A627A] leading-relaxed">
              自分の<strong className="text-[#10243E]">出席番号</strong>と
              <strong className="text-[#10243E]">氏名</strong>を入力して参加してください。入力した名前は座席表に表示されます。
            </p>

            <div>
              <label
                htmlFor="self-entry-number"
                className="block text-sm font-bold text-[#10243E] mb-1.5"
              >
                出席番号（数字）
              </label>
              <input
                id="self-entry-number"
                type="text"
                inputMode="numeric"
                value={selfNumberInput}
                onChange={(e) => {
                  setSelfNumberInput(e.target.value);
                  setNumberConflict(null);
                }}
                placeholder="例: 12"
                autoComplete="off"
                enterKeyHint="next"
                className="input-well w-full h-13 px-4 rounded-2xl text-base font-mono font-bold text-[#10243E] placeholder:text-[#576E85]/60"
              />
            </div>

            <div>
              <label
                htmlFor="self-entry-name"
                className="block text-sm font-bold text-[#10243E] mb-1.5"
              >
                氏名
              </label>
              <input
                id="self-entry-name"
                type="text"
                value={selfNameInput}
                maxLength={SCHEMA_LIMITS.DISPLAY_NAME_MAX}
                onChange={(e) => setSelfNameInput(e.target.value)}
                placeholder="例: 佐藤 太郎"
                autoComplete="name"
                enterKeyHint="done"
                className="input-well w-full h-13 px-4 rounded-2xl text-base font-bold text-[#10243E] placeholder:text-[#576E85]/60"
              />
            </div>

            {/* Duplicate Number Conflict Resolution Card */}
            {numberConflict && (
              <div className="surface-warm rounded-2xl p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-[#C94A00]" />
                  <div className="text-xs leading-relaxed">
                    <div className="font-bold text-sm text-[#9A3D00]">
                      出席番号 {numberConflict.studentNumber}番
                      {numberConflict.conflictDisplayName
                        ? `（${numberConflict.conflictDisplayName}）`
                        : ''}
                      はすでに登録されています
                    </div>
                    <p className="mt-1 text-[#9A3D00]/90">
                      番号の入力間違いの場合は修正してください。別端末からこの端末へ引き継ぐ場合は、下のボタンですぐに切り替えられます（元の端末は自動で切断されます）。
                    </p>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={() => setNumberConflict(null)}
                    className="flex-1 min-h-[44px] px-3 rounded-xl bg-white text-xs font-bold text-[#10243E] hover:bg-[#FAFDFE] transition-colors whitespace-nowrap"
                  >
                    番号を修正する
                  </button>
                  <button
                    type="button"
                    disabled={joining}
                    onClick={() => void handleConfirmJoin(numberConflict.studentId, true)}
                    className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#C94A00] text-white text-xs font-bold hover:bg-[#D95800] disabled:opacity-40 transition-colors whitespace-nowrap"
                  >
                    {joining ? '切り替え中...' : 'この端末へ切り替える'}
                  </button>
                </div>
              </div>
            )}
          </form>
        ) : (
          /* PRE_REGISTERED Roster Selection (or late reconnect in SELF_ENTRY after CHECK_IN closed) */
          <div className="space-y-3.5">
            {event.registrationMode === RegistrationMode.SELF_ENTRY && (
              <div className="rounded-2xl bg-[#FAFDFE] px-3.5 py-2.5 text-xs text-[#4A627A] leading-relaxed">
                新規の参加受付は締め切られました。すでに登録済みで再接続する場合は、下の一覧から自分の名前を選んでください。
              </div>
            )}
            {/* Search / Quick Attendance Number Filter (16px font prevents iOS Safari auto-zoom) */}
            <div>
              <label htmlFor="student-roster-filter" className="sr-only">
                出席番号または氏名で絞り込み
              </label>
              <div className="relative">
                <Search
                  className="w-4 h-4 text-[#576E85] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="student-roster-filter"
                  type="search"
                  enterKeyHint="search"
                  value={rosterQuery}
                  onChange={(e) => setRosterQuery(e.target.value)}
                  placeholder="出席番号や名前で絞り込み（例: 5, 佐藤）"
                  className="input-well w-full h-12 pl-10 pr-12 rounded-2xl text-base text-[#10243E] placeholder:text-[#576E85]"
                />
                {rosterQuery && (
                  <button
                    type="button"
                    onClick={() => setRosterQuery('')}
                    aria-label="絞り込みをクリア"
                    className="w-11 h-11 rounded-xl flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 text-[#576E85] hover:text-[#10243E]"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              <p className="mt-1.5 text-[11px] text-[#576E85]">
                自分の名前をタップして下の「参加する」を押してください（他の人の名前は選ばないでください）。
              </p>
            </div>

            {/* Large-Touch Borderless Tappable Roster List (min-h-[54px] per row) */}
            <div
              className="max-h-[46vh] overflow-y-auto space-y-1.5 pr-0.5"
              role="radiogroup"
              aria-label="自分の名前を選択"
            >
              {visibleParticipants.length === 0 ? (
                <div className="rounded-2xl bg-[#FAFDFE] py-8 px-4 text-center text-sm text-[#576E85]">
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
                      className={`pressable w-full min-h-[54px] px-3.5 py-2.5 rounded-2xl flex items-center justify-between gap-3 text-left transition-colors ${
                        isSelected
                          ? 'bg-[#D2FAEE] text-[#006B56]'
                          : 'bg-[#FAFDFE] text-[#10243E] hover:bg-[#EAF7FF]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                            isSelected
                              ? 'bg-[#007D63] text-white'
                              : 'bg-white text-transparent'
                          }`}
                          aria-hidden="true"
                        >
                          {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </span>
                        <span
                          className={`font-mono tabular-nums text-sm font-bold w-8 shrink-0 ${
                            isSelected ? 'text-[#007D63]' : 'text-[#576E85]'
                          }`}
                        >
                          {p.studentNumber}番
                        </span>
                        <span className="text-base font-bold truncate">{p.displayName}</span>
                      </div>

                      {taken && (
                        <span className="text-[11px] font-semibold text-[#576E85] bg-white/80 rounded-lg px-2 py-0.5 shrink-0">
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

      {/* Thumb-Zone Floating Sticky Confirm Bar (upward whisper shadow, drawer slide) */}
      <AnimatePresence>
        {!takeoverTarget && !isBlockedStatus && (
          <motion.div
            key="student-join-confirm-bar"
            role="region"
            aria-label="参加の確定"
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, transform: 'translateY(100%)' }
            }
            animate={{
              opacity: 1,
              transform: 'translateY(0%)',
              transition: { duration: 0.26, ease: [0.32, 0.72, 0, 1] },
            }}
            exit={
              prefersReducedMotion
                ? { opacity: 0, transition: { duration: 0.14 } }
                : {
                    opacity: 0,
                    transform: 'translateY(100%)',
                    transition: { duration: 0.18, ease: [0.32, 0.72, 0, 1] },
                  }
            }
            className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-sm shadow-[0_-6px_24px_rgba(16,36,62,0.07)] px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))]"
          >
            <div className="max-w-md mx-auto">
              {isSelfEntryForm ? (
                <button
                  type="button"
                  disabled={!canSubmitSelfEntry}
                  onClick={() => void handleSelfRegister()}
                  className="pressable w-full min-h-[52px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#007D63] text-white text-base font-bold hover:bg-[#006852] transition-colors disabled:opacity-40 px-4"
                >
                  <UserCheck className="w-5 h-5 shrink-0" />
                  <span className="truncate">
                    {joining
                      ? '登録中...'
                      : parsedSelfNum && selfNameInput.trim()
                        ? `${parsedSelfNum}番 ${selfNameInput.trim()} で登録して参加`
                        : '出席番号と氏名を入力してください'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!selectedStudentId || joining}
                  onClick={() => void handleConfirmJoin()}
                  className="pressable w-full min-h-[52px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#007D63] text-white text-base font-bold hover:bg-[#006852] transition-colors disabled:opacity-40 px-4"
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
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
