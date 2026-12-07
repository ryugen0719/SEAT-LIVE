import { useEffect, useState } from 'react';
import { ArrowRight, UserCheck, AlertCircle, RefreshCw } from 'lucide-react';
import {
  AttendanceStatus,
  EVENT_STATUS_LABELS,
  EventStatus,
  ParticipantStatus,
} from '../../engine/types';
import { EventBundle, SeatLiveRepository } from '../../services/storeTypes';
import { FIREBASE_PROJECT_ID, signInTeacherWithGoogle } from '../../services/firebase';
import { playConfirmSound } from '../../utils/sound';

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
      setError('名簿から自分の名前を選択してください。');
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

  // If Anonymous Auth is not yet enabled in Firebase Console, offer immediate Google fallback + console instructions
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
                Firebase コンソール（プロジェクト: <code className="font-mono">{FIREBASE_PROJECT_ID}</code>）の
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
      <div className="max-w-md mx-auto px-4 py-10">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 space-y-6">
          <div>
            <h1 className="text-xl font-bold text-slate-900">席替えイベントに参加</h1>
            <p className="mt-1.5 text-sm text-slate-600">
              黒板や先生の画面に表示されている6文字の参加コードを入力してください。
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
              <label htmlFor="join-code-input" className="block text-sm font-semibold text-slate-800 mb-1.5">
                参加コード（6文字）
              </label>
              <input
                id="join-code-input"
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                maxLength={12}
                placeholder="例: A3K9M2"
                autoComplete="off"
                className="w-full h-14 px-4 rounded-xl border border-slate-300 text-center text-2xl font-bold font-mono tracking-[0.25em] text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#143B2E]"
              />
            </div>

            <button
              type="submit"
              disabled={lookingUp || !studentUid}
              className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#143B2E] text-white text-base font-semibold hover:bg-[#1B4F3E] disabled:opacity-40"
            >
              {lookingUp ? '確認中...' : '次へ進む'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <button
            type="button"
            onClick={onBackHome}
            className="w-full py-2 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            トップページへ戻る
          </button>
        </div>
      </div>
    );
  }

  // Step 2: Confirm Event & Pick Own Name (Present roster only — absent hidden!)
  const { event, participants } = bundle;
  const isBlockedStatus =
    event.status === EventStatus.SETUP || event.status === EventStatus.CANCELLED;

  return (
    <div className="max-w-md mx-auto px-4 py-8">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="pb-4 border-b border-slate-100">
          <div className="text-xs font-medium text-slate-500">{event.className}</div>
          <h1 className="text-xl font-bold text-slate-900 mt-0.5">{event.title}</h1>
          <div className="mt-1.5 text-xs text-slate-600">
            現在の状況: <strong className="text-[#143B2E]">{EVENT_STATUS_LABELS[event.status]}</strong>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            {error}
          </div>
        )}

        {reconnectPending ? (
          <div className="text-center py-4 space-y-3">
            <RefreshCw className="w-8 h-8 text-[#143B2E] mx-auto animate-spin" />
            <div className="text-sm font-bold text-slate-900">先生の承認を待っています</div>
            <p className="text-xs text-slate-600 leading-relaxed">
              先生が管理画面で「再接続を承認する」を押すと、自動的にあなたの画面へ切り替わります。このままお待ちください。
            </p>
          </div>
        ) : isBlockedStatus ? (
          <div className="py-4 text-center space-y-3">
            <p className="text-sm text-slate-700">
              {event.status === EventStatus.SETUP
                ? '先生が参加受付を開始するまで、このままお待ちください。'
                : 'このイベントは中止されました。'}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label htmlFor="student-name-select" className="block text-sm font-semibold text-slate-800 mb-1.5">
                自分の名前を選択してください
              </label>
              <select
                id="student-name-select"
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="w-full h-12 px-3.5 rounded-xl border border-slate-300 text-base text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#143B2E]"
              >
                <option value="">名簿から選択...</option>
                {participants.map((p) => {
                  const taken =
                    p.participantStatus === ParticipantStatus.JOINED && p.uid !== studentUid;
                  return (
                    <option key={p.studentId} value={p.studentId}>
                      {p.studentNumber}番 {p.displayName}
                      {taken ? '（参加済）' : ''}
                    </option>
                  );
                })}
              </select>
              <p className="mt-1.5 text-xs text-slate-500">
                ※ 他の人の名前を選ばないようご注意ください。すでに別端末で参加済みの場合は先生の承認が必要です。
              </p>
            </div>

            <button
              type="button"
              disabled={!selectedStudentId || joining}
              onClick={handleConfirmJoin}
              className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#143B2E] text-white text-base font-semibold hover:bg-[#1B4F3E] disabled:opacity-40"
            >
              <UserCheck className="w-5 h-5" />
              {joining ? '参加処理中...' : '参加を開始する'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
