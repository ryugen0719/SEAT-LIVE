import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { ArrowRight, Smartphone, ShieldCheck, Volume2, VolumeX, Users, Swords } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { EducationalSiteInfo } from './components/EducationalSiteInfo';
import { TeacherHome } from './components/teacher/TeacherHome';
import { TeacherEventConsole } from './components/teacher/TeacherEventConsole';
import { StudentJoinScreen } from './components/student/StudentJoinScreen';
import { StudentEventApp } from './components/student/StudentEventApp';
import {
  auth,
  signInStudentAnonymously,
  signInTeacherWithGoogle,
  signOutUser,
} from './services/firebase';
import { firestoreRepository } from './services/firestoreRepository';
import { demoRepository } from './services/demoRepository';
import { AppMode, SeatLiveRepository } from './services/storeTypes';
import { isSoundEnabled, setSoundEnabled } from './utils/sound';

type ViewRoute =
  | { kind: 'landing' }
  | { kind: 'teacher-home' }
  | { kind: 'teacher-event'; eventId: string }
  | { kind: 'student-join'; initialCode?: string }
  | { kind: 'student-event'; eventId: string; studentId: string };

const DEMO_TEACHER_UID = 'demo_teacher_host';
const DEMO_STUDENT_UID_KEY = 'seat_live_demo_student_uid';
const STUDENT_SESSION_KEY = 'seat_live_student_session_v1';
const TEACHER_EVENT_SESSION_KEY = 'seat_live_teacher_event_v1';

function getOrCreateDemoStudentUid(): string {
  const existing = localStorage.getItem(DEMO_STUDENT_UID_KEY);
  if (existing) return existing;
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  const uid = `demo_stu_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
  localStorage.setItem(DEMO_STUDENT_UID_KEY, uid);
  return uid;
}

function loadSavedStudentSession(): { mode: AppMode; eventId: string; studentId: string } | null {
  try {
    const raw = localStorage.getItem(STUDENT_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.eventId && parsed.studentId && parsed.mode) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function MainApp() {
  const [mode, setMode] = useState<AppMode>('firebase');
  const [route, setRoute] = useState<ViewRoute>({ kind: 'landing' });
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [anonymousDisabled, setAnonymousDisabled] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [muted, setMuted] = useState(!isSoundEnabled());
  const [lastTeacherEventId, setLastTeacherEventId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(TEACHER_EVENT_SESSION_KEY);
    } catch {
      return null;
    }
  });
  const [demoActiveStudentId, setDemoActiveStudentId] = useState<string | null>(null);

  const repo: SeatLiveRepository = mode === 'demo' ? demoRepository : firestoreRepository;
  const teacherUid = mode === 'demo' ? DEMO_TEACHER_UID : firebaseUser?.uid ?? null;
  const studentUid =
    mode === 'demo' ? getOrCreateDemoStudentUid() : firebaseUser?.uid ?? null;

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFirebaseUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Parse URL params on mount (?join=CODE, ?mode=demo, ?autostart=1) or restore session
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const joinParam = params.get('join');
    const modeParam = params.get('mode');
    const autostart = params.get('autostart');

    if (autostart === '1') {
      setMode('demo');
      void demoRepository.demoHelpers?.seedDemoClassroom(DEMO_TEACHER_UID).then(() => {
        setRoute({ kind: 'teacher-home' });
      });
      return;
    }

    if (joinParam) {
      if (modeParam === 'demo') {
        setMode('demo');
      } else {
        setMode('firebase');
        void signInStudentAnonymously().then((res) => {
          if (res.anonymousDisabled) setAnonymousDisabled(true);
        });
      }
      setRoute({ kind: 'student-join', initialCode: joinParam.toUpperCase() });
      return;
    }

    // Restore saved student session after page reload (Spec 12)
    const savedStudent = loadSavedStudentSession();
    if (savedStudent) {
      setMode(savedStudent.mode);
      setRoute({
        kind: 'student-event',
        eventId: savedStudent.eventId,
        studentId: savedStudent.studentId,
      });
      if (savedStudent.mode === 'demo') {
        setDemoActiveStudentId(savedStudent.studentId);
      }
    }
  }, []);

  // Auto-recover anonymous auth if student reloaded in Firebase mode (e.g., iOS Safari Private Mode)
  useEffect(() => {
    if (!authReady || mode !== 'firebase') return;
    if (route.kind === 'student-event' && !firebaseUser && !anonymousDisabled) {
      void signInStudentAnonymously()
        .then((res) => {
          if (res.anonymousDisabled) setAnonymousDisabled(true);
        })
        .catch(() => {
          // Handled via fallback UI below
        });
    }
  }, [authReady, mode, route.kind, firebaseUser, anonymousDisabled]);

  // Restore teacher event after page reload once auth is ready (Spec 12)
  useEffect(() => {
    if (!authReady) return;
    if (
      route.kind === 'landing' &&
      firebaseUser &&
      !firebaseUser.isAnonymous &&
      firebaseUser.emailVerified
    ) {
      if (lastTeacherEventId) {
        setRoute({ kind: 'teacher-event', eventId: lastTeacherEventId });
      }
    }
  }, [authReady, firebaseUser, lastTeacherEventId, route.kind]);

  const handleOpenTeacherEvent = useCallback((eventId: string) => {
    setLastTeacherEventId(eventId);
    try {
      sessionStorage.setItem(TEACHER_EVENT_SESSION_KEY, eventId);
    } catch {
      // ignore storage errors
    }
    setRoute({ kind: 'teacher-event', eventId });
  }, []);

  const handleTeacherLogin = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      setMode('firebase');
      const user = await signInTeacherWithGoogle();
      if (user) {
        setRoute({ kind: 'teacher-home' });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ログインに失敗しました。';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleEnterDemoMode = async () => {
    setAuthError(null);
    setMode('demo');
    await demoRepository.demoHelpers?.seedDemoClassroom(DEMO_TEACHER_UID);
    setRoute({ kind: 'teacher-home' });
  };

  const handleEnterStudentJoin = async (joinCode?: string, forceDemo = false) => {
    setAuthError(null);
    if (forceDemo) {
      setMode('demo');
      setRoute({ kind: 'student-join', initialCode: joinCode });
      return;
    }
    setMode('firebase');
    setRoute({ kind: 'student-join', initialCode: joinCode });
    try {
      const res = await signInStudentAnonymously();
      if (res.anonymousDisabled) {
        setAnonymousDisabled(true);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : '匿名認証の初期化に失敗しました。');
    }
  };

  const handleStudentJoined = useCallback(
    (eventId: string, studentId: string) => {
      try {
        localStorage.setItem(
          STUDENT_SESSION_KEY,
          JSON.stringify({ mode, eventId, studentId }),
        );
      } catch {
        // ignore
      }
      if (mode === 'demo') {
        setDemoActiveStudentId(studentId);
      }
      setRoute({ kind: 'student-event', eventId, studentId });
    },
    [mode],
  );

  const handleLeaveStudent = () => {
    try {
      localStorage.removeItem(STUDENT_SESSION_KEY);
    } catch {
      // ignore
    }
    setRoute({ kind: 'landing' });
  };

  const handleReconnectStudent = (joinCode?: string) => {
    try {
      localStorage.removeItem(STUDENT_SESSION_KEY);
    } catch {
      // ignore
    }
    setRoute({ kind: 'student-join', initialCode: joinCode });
  };

  const handleSignOut = async () => {
    try {
      sessionStorage.removeItem(TEACHER_EVENT_SESSION_KEY);
      localStorage.removeItem(STUDENT_SESSION_KEY);
    } catch {
      // ignore
    }
    setLastTeacherEventId(null);
    if (mode === 'firebase' && firebaseUser) {
      await signOutUser();
    }
    setMode('firebase');
    setRoute({ kind: 'landing' });
  };

  const toggleSound = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    setSoundEnabled(!nextMuted);
  };

  const isTeacherAuthenticated =
    mode === 'demo' ||
    (firebaseUser !== null && !firebaseUser.isAnonymous && firebaseUser.emailVerified);

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6FA] text-[#0F172A]">
      {/* Top Bar: Strict 3-Zone Borderless Contract */}
      <header className="sticky top-0 z-30 h-15 bg-[#F4F6FA]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              if (route.kind === 'teacher-event') {
                setRoute({ kind: 'teacher-home' });
              } else {
                setRoute({ kind: 'landing' });
              }
            }}
            className="font-display text-xl font-bold tracking-tight text-[#0F766E] whitespace-nowrap shrink-0"
          >
            SEAT LIVE
          </button>

          {/* Zone 2: Concise single-line text nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#475569]">
            <button
              type="button"
              onClick={() => setRoute({ kind: 'landing' })}
              className={`hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0 ${
                route.kind === 'landing' ? 'text-[#0F766E] font-bold' : ''
              }`}
            >
              ホーム
            </button>
            <button
              type="button"
              onClick={() => {
                setRoute({ kind: 'landing' });
                setTimeout(() => {
                  document.getElementById('safety')?.scrollIntoView({ behavior: 'smooth' });
                }, 40);
              }}
              className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0"
            >
              安全性・導入ガイド
            </button>
            <button
              type="button"
              onClick={() => {
                if (isTeacherAuthenticated) {
                  setRoute({ kind: 'teacher-home' });
                } else {
                  void handleTeacherLogin();
                }
              }}
              className={`hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0 ${
                route.kind === 'teacher-home' || route.kind === 'teacher-event'
                  ? 'text-[#0F766E] font-bold'
                  : ''
              }`}
            >
              先生管理
            </button>
            <button
              type="button"
              onClick={() => void handleEnterStudentJoin(undefined, mode === 'demo')}
              className={`hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0 ${
                route.kind === 'student-join' || route.kind === 'student-event'
                  ? 'text-[#0F766E] font-bold'
                  : ''
              }`}
            >
              生徒参加
            </button>
          </nav>

          {/* Zone 3: Single Primary Contextual Action */}
          <div className="flex items-center gap-3 shrink-0">
            {mode === 'demo' &&
              (route.kind === 'student-join' || route.kind === 'student-event') &&
              lastTeacherEventId && (
                <button
                  type="button"
                  onClick={() => setRoute({ kind: 'teacher-event', eventId: lastTeacherEventId })}
                  className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold hover:bg-[#115E59] transition-colors whitespace-nowrap shrink-0"
                >
                  先生画面へ戻る
                </button>
              )}

            {route.kind === 'landing' ? (
              <button
                type="button"
                onClick={() => void handleEnterStudentJoin(undefined, false)}
                className="px-4 py-2.5 rounded-xl bg-[#0F766E] text-white text-xs font-bold hover:bg-[#115E59] transition-colors whitespace-nowrap shrink-0"
              >
                コードで参加
              </button>
            ) : route.kind === 'teacher-home' || route.kind === 'teacher-event' ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="px-4 py-2 rounded-xl bg-[#E9EEF5] text-xs font-bold text-[#475569] hover:bg-[#DCE4F0] hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0"
              >
                {mode === 'demo' ? '体験モード終了' : 'ログアウト'}
              </button>
            ) : !(mode === 'demo' && lastTeacherEventId) ? (
              <button
                type="button"
                onClick={handleLeaveStudent}
                className="px-4 py-2 rounded-xl bg-[#E9EEF5] text-xs font-bold text-[#475569] hover:bg-[#DCE4F0] hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0"
              >
                退出
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {/* Subtle Mode & Sound Utility Strip (single-line, zero wrap on mobile) */}
      {route.kind !== 'landing' && (
        <div className="bg-[#E9EEF5]/75">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-1.5 flex items-center justify-between gap-3 text-xs text-[#475569]">
            <span className="truncate">
              {mode === 'demo' ? '体験モード（事前テスト）' : 'リアルタイム席替え'}
            </span>
            <button
              type="button"
              onClick={toggleSound}
              aria-label={muted ? '効果音をオンにする' : '効果音をミュートにする'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg hover:bg-white/70 text-[#475569] hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              <span>{muted ? '消音' : '効果音オン'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Route Viewport */}
      <main className="flex-1">
        {route.kind === 'landing' && (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-16 space-y-20">
            {authError && (
              <div className="rounded-2xl surface-clay px-5 py-3.5 text-sm font-medium">
                {authError}
              </div>
            )}

            {/* 2-Column Hero Split */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center space-y-7">
                <div className="space-y-4">
                  <div className="text-xs font-bold text-[#0F766E] tracking-wide">
                    学校・学級運営向け リアルタイム席替え支援ツール · プロジェクター投影対応
                  </div>
                  <h1 className="text-[28px] sm:text-4xl lg:text-[32px] font-bold text-[#0F172A] leading-[1.35] tracking-tight">
                    <span className="lg:whitespace-nowrap">プロジェクターと端末で進める、</span>
                    <br className="hidden lg:inline" />
                    <span className="lg:whitespace-nowrap">みんなが笑顔になるクラス席替え。</span>
                  </h1>
                  <p className="text-[15px] text-[#475569] leading-[1.75] max-w-xl">
                    教室前方に大型QRコードと進行画面を投影しながら、生徒全員が自分の端末から希望席を提出。希望が重なった席だけをミニゲームで公平に決定し、欠席者保護や整合性チェックまで一貫して支えます。
                  </p>
                </div>

                {/* Clear Primary & Secondary Role Paths (Borderless Tonal Depth) */}
                <div className="space-y-3 pt-1 max-w-md">
                  <button
                    type="button"
                    onClick={() => void handleEnterStudentJoin(undefined, false)}
                    className="w-full min-h-[56px] px-6 rounded-2xl bg-[#0F766E] text-white text-base font-bold hover:bg-[#115E59] active:scale-[0.99] transition-all shadow-[0_6px_20px_rgba(15,118,110,0.22)] flex items-center justify-between"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Smartphone className="w-5 h-5" />
                      生徒として参加する（コード入力）
                    </span>
                    <ArrowRight className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={() => void handleTeacherLogin()}
                    className="w-full min-h-[54px] px-6 rounded-2xl surface-card text-[#0F172A] text-sm font-bold hover:bg-[#E9EEF5]/80 active:scale-[0.99] transition-all flex items-center justify-between"
                  >
                    <span>
                      {signingIn ? 'ログイン中...' : '先生として管理画面を開く（Googleログイン）'}
                    </span>
                    <ArrowRight className="w-4 h-4 text-[#64748B]" />
                  </button>

                  <div className="pt-2 flex items-center justify-between text-xs text-[#64748B]">
                    <span>ログイン前に40名クラスで全手順を試せます</span>
                    <button
                      type="button"
                      onClick={() => void handleEnterDemoMode()}
                      className="font-bold text-[#0F766E] hover:underline whitespace-nowrap"
                    >
                      体験モードで試す →
                    </button>
                  </div>
                </div>
              </div>

              {/* Right Column: Borderless Friendly Classroom Preview */}
              <div className="lg:col-span-6 surface-card rounded-3xl p-6 sm:p-8 flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs text-[#64748B] pb-4">
                  <span className="font-display text-sm font-bold text-[#0F172A]">
                    2年3組 座席プレビュー
                  </span>
                  <span className="font-mono tabular-nums">出席 36名 · 有効 40席 · 空席 4席</span>
                </div>

                <div className="my-3 rounded-2xl bg-[#F4F6FA] p-4 space-y-3.5">
                  <div className="w-3/4 mx-auto bg-[#0F766E] text-white text-xs font-bold tracking-[0.28em] text-center py-2 rounded-xl">
                    黒 板
                  </div>
                  <div className="grid grid-cols-6 gap-2">
                    {[
                      { label: '1-1', state: 'ok', text: '確定' },
                      { label: '2-1', state: 'rps', text: '争奪戦' },
                      { label: '3-1', state: 'ok', text: '確定' },
                      { label: '4-1', state: 'open', text: '選択可' },
                      { label: '5-1', state: 'ok', text: '確定' },
                      { label: '6-1', state: 'open', text: '選択可' },
                      { label: '1-2', state: 'open', text: '選択可' },
                      { label: '2-2', state: 'mine', text: '自分の席' },
                      { label: '3-2', state: 'open', text: '選択可' },
                      { label: '4-2', state: 'ok', text: '確定' },
                      { label: '5-2', state: 'rps', text: '争奪戦' },
                      { label: '6-2', state: 'ok', text: '確定' },
                      { label: '1-3', state: 'ok', text: '確定' },
                      { label: '2-3', state: 'open', text: '選択可' },
                      { label: '3-3', state: 'ok', text: '確定' },
                      { label: '4-3', state: 'open', text: '選択可' },
                      { label: '5-3', state: 'disabled', text: '使用不可' },
                      { label: '6-3', state: 'disabled', text: '使用不可' },
                    ].map((cell) => {
                      const cls =
                        cell.state === 'mine'
                          ? 'bg-[#0F766E] text-white shadow-sm'
                          : cell.state === 'ok'
                            ? 'bg-[#D9F5EE] text-[#0D524C]'
                            : cell.state === 'rps'
                              ? 'bg-[#FFEDD5] text-[#9A3412]'
                              : cell.state === 'disabled'
                                ? 'bg-[#E2E7EF] text-[#64748B]'
                                : 'bg-white text-[#475569] shadow-[0_1px_3px_rgba(15,23,42,0.05)]';
                      return (
                        <div key={cell.label} className={`rounded-xl px-1 py-2.5 text-center ${cls}`}>
                          <div className="font-mono text-[10px] opacity-70">{cell.label}</div>
                          <div className="text-[11px] font-bold mt-0.5 truncate">{cell.text}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
                  <span>第1希望 → 争奪戦 → 第2希望 → ランダム割当 → 確定</span>
                  <span className="font-mono text-[#0F766E] font-bold">重複割り当て 0件保証</span>
                </div>
              </div>
            </section>

            {/* Core Guarantees Strip (Borderless Open Rhythm) */}
            <section className="grid grid-cols-1 md:grid-cols-3 gap-8 pt-4">
              <div className="space-y-2.5">
                <div className="w-10 h-10 rounded-2xl bg-[#D9F5EE] text-[#0F766E] flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h2 className="text-base font-bold text-[#0F172A]">
                  5項目の自動データ整合性チェック
                </h2>
                <p className="text-sm text-[#475569] leading-relaxed">
                  出席者全員への1席割り当て、座席重複なし、欠席者除外、使用不可席の保護を自動検証。すべて満たすまで確定できません。
                </p>
              </div>
              <div className="space-y-2.5">
                <div className="w-10 h-10 rounded-2xl bg-[#DBEAFE] text-[#2563EB] flex items-center justify-center">
                  <Users className="w-5 h-5" />
                </div>
                <h2 className="text-base font-bold text-[#0F172A]">
                  選べる2通りの名簿方式と欠席者保護
                </h2>
                <p className="text-sm text-[#475569] leading-relaxed">
                  先生が事前に名簿登録する方式と、生徒が参加時に名前・番号を入力するセルフ方式に対応。欠席者の氏名は生徒画面に出ません。
                </p>
              </div>
              <div className="space-y-2.5">
                <div className="w-10 h-10 rounded-2xl bg-[#FFEDD5] text-[#EA580C] flex items-center justify-center">
                  <Swords className="w-5 h-5" />
                </div>
                <h2 className="text-base font-bold text-[#0F172A]">
                  4種類のミニゲームで盛り上がる争奪戦
                </h2>
                <p className="text-sm text-[#475569] leading-relaxed">
                  じゃんけん・数字カード心理戦・5秒ピッタリ止め・記憶力対決（位置記憶）から選択可能。おまかせランダム出題にも対応します。
                </p>
              </div>
            </section>

            {/* Educational Purpose, School Network Safety & FAQ */}
            <EducationalSiteInfo />

            {/* Clean Borderless Educational Site Footer */}
            <footer className="pt-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[#64748B]">
              <div className="space-y-1">
                <div className="font-display font-bold text-[#0F172A]">
                  SEAT LIVE — 学校・学級運営向け リアルタイム席替え支援ツール
                </div>
                <p>
                  中学校・高等学校・教育機関のホームルーム活動支援を目的とした非商用・広告なしのWebツールです。
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-5 shrink-0">
                <a href="#about" className="hover:text-[#0F172A] transition-colors whitespace-nowrap">
                  進行フロー
                </a>
                <a href="#safety" className="hover:text-[#0F172A] transition-colors whitespace-nowrap">
                  安全性・フィルタリング対応
                </a>
                <a href="#faq" className="hover:text-[#0F172A] transition-colors whitespace-nowrap">
                  よくある質問
                </a>
              </div>
            </footer>
          </div>
        )}

        {route.kind === 'teacher-home' && teacherUid && (
          <TeacherHome
            repo={repo}
            teacherUid={teacherUid}
            onOpenEvent={handleOpenTeacherEvent}
          />
        )}

        {route.kind === 'teacher-event' && teacherUid && (
          <TeacherEventConsole
            repo={repo}
            eventId={route.eventId}
            teacherUid={teacherUid}
            onBack={() => setRoute({ kind: 'teacher-home' })}
            onOpenStudentPreview={
              mode === 'demo'
                ? (code) => void handleEnterStudentJoin(code, true)
                : undefined
            }
            demoActiveStudentId={demoActiveStudentId}
          />
        )}

        {route.kind === 'student-join' && (
          <StudentJoinScreen
            repo={repo}
            initialJoinCode={route.initialCode}
            studentUid={studentUid}
            anonymousAuthDisabled={anonymousDisabled && mode === 'firebase'}
            onGoogleFallbackSignIn={async () => {
              await signInTeacherWithGoogle();
              setAnonymousDisabled(false);
            }}
            onJoined={handleStudentJoined}
            onBackHome={() => setRoute({ kind: 'landing' })}
          />
        )}

        {(route.kind === 'teacher-home' || route.kind === 'teacher-event') && !teacherUid && (
          <div className="max-w-md mx-auto px-4 py-12">
            <div className="surface-card rounded-3xl p-7 text-center space-y-4">
              <p className="text-sm text-[#475569]">
                {!authReady
                  ? '先生アカウントの接続を復元しています...'
                  : 'ログイン状態が確認できませんでした。トップページからログインしてください。'}
              </p>
              {authReady && (
                <button
                  type="button"
                  onClick={() => setRoute({ kind: 'landing' })}
                  className="px-5 py-3 rounded-xl bg-[#0F766E] text-white text-sm font-bold hover:bg-[#115E59] transition-colors"
                >
                  トップページへ戻る
                </button>
              )}
            </div>
          </div>
        )}

        {route.kind === 'student-event' && !studentUid && (
          <div className="max-w-md mx-auto px-4 py-12">
            <div className="surface-card rounded-3xl p-7 text-center space-y-4">
              {anonymousDisabled && mode === 'firebase' ? (
                <>
                  <p className="text-sm font-bold text-[#0F172A]">
                    再接続のためにログインが必要です
                  </p>
                  <button
                    type="button"
                    onClick={async () => {
                      await signInTeacherWithGoogle();
                      setAnonymousDisabled(false);
                    }}
                    className="w-full min-h-[48px] rounded-xl bg-[#0F766E] text-white text-sm font-bold hover:bg-[#115E59]"
                  >
                    Googleアカウントで再接続する
                  </button>
                  <button
                    type="button"
                    onClick={handleLeaveStudent}
                    className="w-full min-h-[44px] rounded-xl bg-[#E9EEF5] text-xs font-bold text-[#475569] hover:bg-[#DCE4F0]"
                  >
                    トップへ戻る
                  </button>
                </>
              ) : (
                <p className="text-sm text-[#475569]">接続セッションを復元しています...</p>
              )}
            </div>
          </div>
        )}

        {route.kind === 'student-event' && studentUid && (
          <StudentEventApp
            repo={repo}
            eventId={route.eventId}
            studentId={route.studentId}
            studentUid={studentUid}
            onLeave={handleLeaveStudent}
            onReconnect={handleReconnectStudent}
          />
        )}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}
