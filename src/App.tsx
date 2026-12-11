import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  Flame,
  Gamepad2,
  GraduationCap,
  Hash,
  Menu,
  Search,
  Smartphone,
  ShieldCheck,
  Timer,
  Volume2,
  VolumeX,
  Users,
  Swords,
  X,
  Zap,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { EducationalSiteInfo } from './components/EducationalSiteInfo';
import { InteractiveHeroSeatPreview } from './components/InteractiveHeroSeatPreview';
import { MiniGamePracticeModal } from './components/MiniGamePracticeModal';
import { TeacherHome } from './components/teacher/TeacherHome';
import { TeacherEventConsole } from './components/teacher/TeacherEventConsole';
import { StudentJoinScreen } from './components/student/StudentJoinScreen';
import { StudentEventApp } from './components/student/StudentEventApp';
import { MiniGameType } from './engine/types';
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
  const [practiceGameType, setPracticeGameType] = useState<MiniGameType | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  const openPracticeModal = useCallback((gameType?: MiniGameType) => {
    setMobileNavOpen(false);
    setPracticeGameType(gameType ?? MiniGameType.CHICKEN_STOP);
  }, []);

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

  const navigateAndClose = (fn: () => void) => {
    setMobileNavOpen(false);
    fn();
  };

  useEffect(() => {
    if (!mobileNavOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileNavOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileNavOpen]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F8FC] text-[#10243E] overflow-x-hidden">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:min-h-[44px] focus:inline-flex focus:items-center focus:px-4 focus:rounded-xl focus:bg-[#10243E] focus:text-white focus:text-sm focus:font-bold"
      >
        本文へスキップ
      </a>
      {/* Top Bar: Strict 3-Zone Contract + Mobile Slide Drawer */}
      <header className="sticky top-0 z-30 min-h-14 pt-[env(safe-area-inset-top)] bg-white/95 backdrop-blur-md shadow-[0_1px_10px_rgba(16,36,62,0.04)]">
        <div className="max-w-7xl mx-auto h-14 px-[max(0.875rem,env(safe-area-inset-left))] sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single-line Wordmark (icon shown on inner routes to avoid duplicating Hero mark) */}
          <button
            type="button"
            onClick={() =>
              navigateAndClose(() => {
                if (route.kind === 'teacher-event') {
                  setRoute({ kind: 'teacher-home' });
                } else {
                  setRoute({ kind: 'landing' });
                }
              })
            }
            className="inline-flex items-center gap-2 min-h-[44px] font-display text-lg sm:text-xl font-bold tracking-tight text-[#007D63] whitespace-nowrap shrink-0"
          >
            {route.kind !== 'landing' && (
              <img
                src="/assets/aistudio/Gemini_Generated_Image_nz6krcnz6krcnz6k_cb77a30f.png"
                alt=""
                width={32}
                height={32}
                referrerPolicy="no-referrer"
                className="w-7 h-7 sm:w-8 sm:h-8 object-contain shrink-0"
              />
            )}
            <span>SEAT LIVE</span>
          </button>

          {/* Zone 2: 4 Concise Single-Line Desktop Nav Links */}
          <nav
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#4A627A]"
            aria-label="メインナビゲーション"
          >
            <button
              type="button"
              onClick={() => setRoute({ kind: 'landing' })}
              aria-current={route.kind === 'landing' ? 'page' : undefined}
              className={`min-h-[38px] hover:text-[#10243E] transition-colors whitespace-nowrap shrink-0 ${
                route.kind === 'landing' ? 'text-[#007D63] font-bold' : ''
              }`}
            >
              ホーム
            </button>
            <button
              type="button"
              onClick={() => void handleEnterStudentJoin(undefined, mode === 'demo')}
              aria-current={
                route.kind === 'student-join' || route.kind === 'student-event' ? 'page' : undefined
              }
              className={`min-h-[38px] hover:text-[#10243E] transition-colors whitespace-nowrap shrink-0 ${
                route.kind === 'student-join' || route.kind === 'student-event'
                  ? 'text-[#007D63] font-bold'
                  : ''
              }`}
            >
              生徒参加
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
              aria-current={
                route.kind === 'teacher-home' || route.kind === 'teacher-event' ? 'page' : undefined
              }
              className={`min-h-[38px] hover:text-[#10243E] transition-colors whitespace-nowrap shrink-0 ${
                route.kind === 'teacher-home' || route.kind === 'teacher-event'
                  ? 'text-[#007D63] font-bold'
                  : ''
              }`}
            >
              先生管理
            </button>
            <button
              type="button"
              onClick={() => openPracticeModal()}
              className="min-h-[38px] hover:text-[#0070C9] transition-colors whitespace-nowrap shrink-0"
            >
              試しプレイ
            </button>
          </nav>

          {/* Zone 3: Single Primary Contextual Action + Mobile Drawer Trigger */}
          <div className="flex items-center gap-2 shrink-0">
            {mode === 'demo' &&
              (route.kind === 'student-join' || route.kind === 'student-event') &&
              lastTeacherEventId && (
                <button
                  type="button"
                  onClick={() =>
                    navigateAndClose(() =>
                      setRoute({ kind: 'teacher-event', eventId: lastTeacherEventId }),
                    )
                  }
                  className="pressable min-h-[44px] md:min-h-[38px] px-3.5 rounded-xl bg-[#007D63] hover:bg-[#006852] text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                >
                  先生画面へ戻る
                </button>
              )}

            {route.kind === 'landing' ? (
              <button
                type="button"
                onClick={() =>
                  navigateAndClose(() => void handleEnterStudentJoin(undefined, false))
                }
                className="pressable min-h-[44px] md:min-h-[38px] px-3.5 rounded-xl bg-[#0070C9] hover:bg-[#005EA8] text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
              >
                コードで参加
              </button>
            ) : route.kind === 'teacher-home' || route.kind === 'teacher-event' ? (
              <button
                type="button"
                onClick={() => navigateAndClose(() => void handleSignOut())}
                className="pressable min-h-[44px] md:min-h-[38px] px-3.5 rounded-xl bg-[#E9F3FA] hover:bg-[#DCECF8] text-xs font-bold text-[#4A627A] hover:text-[#10243E] transition-colors whitespace-nowrap shrink-0"
              >
                {mode === 'demo' ? '体験終了' : 'ログアウト'}
              </button>
            ) : !(mode === 'demo' && lastTeacherEventId) ? (
              <button
                type="button"
                onClick={() => navigateAndClose(handleLeaveStudent)}
                className="pressable min-h-[44px] md:min-h-[38px] px-3.5 rounded-xl bg-[#E9F3FA] hover:bg-[#DCECF8] text-xs font-bold text-[#4A627A] hover:text-[#10243E] transition-colors whitespace-nowrap shrink-0"
              >
                退出
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-expanded={mobileNavOpen}
              aria-label={mobileNavOpen ? 'メニューを閉じる' : 'メニューを開く'}
              className="pressable md:hidden min-w-[44px] min-h-[44px] rounded-xl bg-[#E9F3FA] text-[#10243E] flex items-center justify-center shrink-0"
            >
              {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Slide-Down Navigation Drawer (< md) */}
        <AnimatePresence>
          {mobileNavOpen && (
            <motion.div
              initial={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, transform: 'translateY(-6px)' }
              }
              animate={{ opacity: 1, transform: 'translateY(0px)' }}
              exit={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, transform: 'translateY(-4px)' }
              }
              transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
              className="md:hidden bg-white shadow-[0_14px_32px_rgba(16,36,62,0.09)] px-4 py-3 space-y-1"
            >
            <button
              type="button"
              onClick={() => navigateAndClose(() => setRoute({ kind: 'landing' }))}
              className={`w-full min-h-[44px] px-3 rounded-xl text-left text-sm font-bold flex items-center justify-between ${
                route.kind === 'landing'
                  ? 'bg-[#EAF7FF] text-[#005EA8]'
                  : 'text-[#10243E] hover:bg-[#F3F8FC]'
              }`}
            >
              <span>ホーム</span>
            </button>
            <button
              type="button"
              onClick={() =>
                navigateAndClose(() => void handleEnterStudentJoin(undefined, mode === 'demo'))
              }
              className={`w-full min-h-[44px] px-3 rounded-xl text-left text-sm font-bold flex items-center justify-between ${
                route.kind === 'student-join' || route.kind === 'student-event'
                  ? 'bg-[#EAF7FF] text-[#005EA8]'
                  : 'text-[#10243E] hover:bg-[#F3F8FC]'
              }`}
            >
              <span>生徒として参加</span>
            </button>
            <button
              type="button"
              onClick={() =>
                navigateAndClose(() => {
                  if (isTeacherAuthenticated) {
                    setRoute({ kind: 'teacher-home' });
                  } else {
                    void handleTeacherLogin();
                  }
                })
              }
              className={`w-full min-h-[44px] px-3 rounded-xl text-left text-sm font-bold flex items-center justify-between ${
                route.kind === 'teacher-home' || route.kind === 'teacher-event'
                  ? 'bg-[#E3FCF4] text-[#006B56]'
                  : 'text-[#10243E] hover:bg-[#F3F8FC]'
              }`}
            >
              <span>先生管理</span>
            </button>
            <button
              type="button"
              onClick={() => openPracticeModal()}
              className="w-full min-h-[44px] px-3 rounded-xl text-left text-sm font-bold text-[#10243E] hover:bg-[#F3F8FC] flex items-center justify-between"
            >
              <span>試しプレイ</span>
            </button>
            {route.kind !== 'landing' && (
              <div className="mt-2 rounded-xl bg-[#F3F8FC] flex items-center justify-between px-3 py-1.5">
                <span className="text-xs text-[#576E85]">
                  {mode === 'demo' ? '体験モード' : 'リアルタイム席替え'}
                </span>
                <button
                  type="button"
                  onClick={toggleSound}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg bg-white text-xs font-bold text-[#4A627A]"
                >
                  {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  <span>{muted ? '消音中' : '効果音オン'}</span>
                </button>
              </div>
            )}
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Subtle Mode & Sound Utility Strip (desktop & active sessions) */}
      {route.kind !== 'landing' && (
        <div className="bg-[#E9F3FA]/70">
          <div className="max-w-7xl mx-auto px-3.5 sm:px-6 py-1 flex items-center justify-between gap-3 text-xs text-[#4A627A]">
            <span className="truncate">
              {mode === 'demo' ? '体験モード' : 'リアルタイム席替え'}
            </span>
            <button
              type="button"
              onClick={toggleSound}
              aria-label={muted ? '効果音をオンにする' : '効果音をミュートにする'}
              className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-2.5 rounded-lg hover:bg-white text-[#4A627A] hover:text-[#10243E] transition-colors whitespace-nowrap shrink-0"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              <span>{muted ? '消音' : '効果音オン'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Route Viewport */}
      <main id="main-content" className="flex-1">
        {route.kind === 'landing' && (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 sm:py-12 space-y-12 sm:space-y-16">
            {authError && (
              <div role="alert" className="rounded-2xl bg-[#FFE0E9] px-4 py-3 text-sm font-medium text-[#A6143C]">
                {authError}
              </div>
            )}

            {/* Hero 2-Column Split: Floating Rocket-Chair Logo + 2-Path Entry (Left) & Interactive Live Seat Preview (Right) */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
              {/* Left Column: Hero Headline + Student/Teacher 2-Path Cards */}
              <div className="lg:col-span-7 flex flex-col justify-between gap-6">
                <div className="stagger-enter stagger-d1 space-y-4">
                  <div className="flex items-center gap-4 sm:gap-5">
                    <motion.img
                      src="/assets/aistudio/Gemini_Generated_Image_nz6krcnz6krcnz6k_cb77a30f.png"
                      alt="SEAT LIVE ロケット椅子ロゴ"
                      className="w-16 h-16 sm:w-20 sm:h-20 object-contain shrink-0 select-none"
                      initial={
                        prefersReducedMotion
                          ? false
                          : { opacity: 0, x: -16, y: 16, rotate: -6 }
                      }
                      animate={
                        prefersReducedMotion
                          ? { opacity: 1 }
                          : {
                              opacity: 1,
                              x: 0,
                              y: [0, -7, 0],
                              rotate: [0, 2, 0],
                            }
                      }
                      transition={
                        prefersReducedMotion
                          ? { duration: 0 }
                          : {
                              opacity: { duration: 0.45, ease: 'easeOut' },
                              x: { duration: 0.55, ease: [0.22, 1, 0.36, 1] },
                              y: {
                                duration: 3.8,
                                repeat: Infinity,
                                ease: 'easeInOut',
                                delay: 0.45,
                              },
                              rotate: {
                                duration: 3.8,
                                repeat: Infinity,
                                ease: 'easeInOut',
                                delay: 0.45,
                              },
                            }
                      }
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="text-xs font-bold text-[#007D63]">
                        みんなで盛り上がるリアルタイム席替え
                      </div>
                      <h1 className="font-display text-[clamp(1.65rem,3vw,2.6rem)] font-bold text-[#10243E] leading-[1.24] tracking-tight">
                        <span className="inline-block">クラス全員で、</span>
                        <span className="inline-block">ワクワクする席替えを。</span>
                      </h1>
                    </div>
                  </div>

                  <p className="text-sm sm:text-[15px] text-[#4A627A] leading-[1.75] max-w-xl">
                    生徒は参加コード・QRからアカウント不要で入室。希望が重なった席だけを全員一斉のミニゲームで決め、重複ゼロで確定します。
                  </p>
                </div>

                {/* 2 Equal Primary Role Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-stretch">
                  {/* Role 1: Student */}
                  <div className="surface-card card-hover-lift stagger-enter stagger-d2 rounded-3xl p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#0070C9]">生徒の方はこちら</span>
                        <Smartphone className="w-4 h-4 text-[#10243E] shrink-0" aria-hidden="true" />
                      </div>
                      <h2 className="font-display text-lg sm:text-xl font-bold text-[#10243E]">
                        生徒として参加
                      </h2>
                      <p className="text-xs sm:text-sm text-[#4A627A] leading-[1.7]">
                        黒板・プロジェクターの6文字コードを入力して、希望席の選択や争奪戦ミニゲームに参加します。
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleEnterStudentJoin(undefined, false)}
                      className="toy-btn-blue w-full min-h-[48px] px-4 rounded-xl text-sm font-bold flex items-center justify-between gap-2 whitespace-nowrap"
                    >
                      <span>参加コードを入力する</span>
                      <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Role 2: Teacher */}
                  <div className="surface-card card-hover-lift stagger-enter stagger-d3 rounded-3xl p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#007D63]">先生・進行役の方はこちら</span>
                        <GraduationCap className="w-4 h-4 text-[#10243E] shrink-0" aria-hidden="true" />
                      </div>
                      <h2 className="font-display text-lg sm:text-xl font-bold text-[#10243E]">
                        先生として管理
                      </h2>
                      <p className="text-xs sm:text-sm text-[#4A627A] leading-[1.7]">
                        名簿・座席表の準備から、大型QR投影・ラウンド進行・整合性チェック・CSV出力まで行えます。
                      </p>
                    </div>
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={signingIn}
                        onClick={() => {
                          if (isTeacherAuthenticated) {
                            setRoute({ kind: 'teacher-home' });
                          } else {
                            void handleTeacherLogin();
                          }
                        }}
                        className="pressable w-full min-h-[48px] px-4 rounded-xl bg-[#10243E] hover:bg-[#1C3557] text-white text-sm font-bold flex items-center justify-between gap-2 transition-colors disabled:opacity-50 whitespace-nowrap shadow-[0_4px_14px_rgba(16,36,62,0.18)]"
                      >
                        <span className="truncate">
                          {signingIn
                            ? 'ログイン中...'
                            : isTeacherAuthenticated
                              ? '先生管理を開く'
                              : 'Googleログインで管理へ'}
                        </span>
                        <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                      </button>
                      <div className="flex items-center justify-between gap-2 text-xs text-[#576E85] px-0.5">
                        <span className="whitespace-nowrap">40名クラスで事前体験</span>
                        <button
                          type="button"
                          onClick={() => void handleEnterDemoMode()}
                          className="min-h-[44px] px-1.5 font-bold text-[#0070C9] hover:underline whitespace-nowrap shrink-0"
                        >
                          体験モードで試す →
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Interactive Live Classroom Seat Preview */}
              <div className="lg:col-span-5 stagger-enter stagger-d4">
                <InteractiveHeroSeatPreview onOpenPractice={openPracticeModal} />
              </div>
            </section>

            {/* Quick Mini-Game Practice Bar (All 5 Games Direct Launch) */}
            <section className="stagger-enter stagger-d5 rounded-3xl bg-[#E9F3FA] border border-[#10243E]/[0.06] p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-white border border-[#10243E]/[0.07] text-[#10243E] flex items-center justify-center shrink-0">
                    <Gamepad2 className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-display text-base sm:text-lg font-bold text-[#10243E]">
                      ミニゲーム試しプレイ（全5種）
                    </h2>
                    <p className="text-xs text-[#4A627A] leading-relaxed">
                      気になる種目をタップすると、本番と同じルール・制限時間ですぐ練習できます。
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openPracticeModal()}
                  data-testid="landing-practice-minigames-btn"
                  className="toy-btn-sun min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <span>試しプレイを開く</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {[
                  {
                    type: MiniGameType.CHICKEN_STOP,
                    title: 'チキン止め',
                    hint: '100寸前で止める',
                    icon: Flame,
                  },
                  {
                    type: MiniGameType.UNIQUE_CARD,
                    title: '数字勝負',
                    hint: '被らず最小を狙う',
                    icon: Hash,
                  },
                  {
                    type: MiniGameType.TIMER_STOP,
                    title: '時間止め',
                    hint: '体内時計でピタリ',
                    icon: Timer,
                  },
                  {
                    type: MiniGameType.QUICK_DRAW,
                    title: '早押し',
                    hint: '合図の瞬間に押す',
                    icon: Zap,
                  },
                  {
                    type: MiniGameType.ODD_ONE_OUT,
                    title: '違い探し',
                    hint: '全5問の瞬間判断',
                    icon: Search,
                  },
                ].map((game) => {
                  const Icon = game.icon;
                  return (
                    <button
                      key={game.type}
                      type="button"
                      onClick={() => openPracticeModal(game.type)}
                      className="pressable group min-h-[58px] px-3 py-2.5 rounded-2xl bg-white hover:bg-[#10243E] border border-[#10243E]/[0.07] text-left flex items-center gap-2.5 transition-colors shadow-[0_2px_6px_rgba(16,36,62,0.04)]"
                    >
                      <span className="w-8 h-8 rounded-xl bg-[#F3F8FC] group-hover:bg-white/15 text-[#10243E] group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs sm:text-sm font-bold text-[#10243E] group-hover:text-white whitespace-nowrap truncate transition-colors">
                          {game.title}
                        </span>
                        <span className="block text-[11px] text-[#576E85] group-hover:text-white/75 whitespace-nowrap truncate transition-colors">
                          {game.hint}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Asymmetric 2+1 Guarantees Section */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* Featured Wide Card */}
              <div className="lg:col-span-7 surface-card rounded-3xl p-6 sm:p-7 flex flex-col justify-between gap-5">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#007D63]">信頼設計</span>
                    <ShieldCheck className="w-4 h-4 text-[#10243E] shrink-0" aria-hidden="true" />
                  </div>
                  <h2 className="font-display text-lg sm:text-xl font-bold text-[#10243E] leading-snug">
                    <span className="inline-block">重複ゼロを保証する</span>
                    <span className="inline-block">5項目の自動整合性チェック</span>
                  </h2>
                  <p className="text-sm text-[#4A627A] leading-[1.75]">
                    すべての席替え結果に対して5項目の整合性チェックを自動実行。不整合が1件でも残っている間は最終確定できない安全設計です。
                  </p>
                </div>

                <ul className="rounded-2xl bg-[#F3F8FC] p-4 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 text-xs sm:text-sm text-[#10243E] font-medium">
                  {[
                    '出席者全員への1席割り当てを確認',
                    '同一座席の重複割り当て0件を保証',
                    '欠席者の誤配置と名前露出を防止',
                    '使用不可席への割り当てをブロック',
                    '全項目クリアまで確定操作をロック',
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <CheckCircle2
                        className="w-4 h-4 text-[#007D63] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Stacked Pair */}
              <div className="lg:col-span-5 flex flex-col gap-5">
                <div className="surface-card rounded-3xl p-5 sm:p-6 flex-1 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0070C9]">運用配慮</span>
                    <Users className="w-4 h-4 text-[#10243E] shrink-0" aria-hidden="true" />
                  </div>
                  <h2 className="font-display text-base sm:text-lg font-bold text-[#10243E] leading-snug">
                    <span className="inline-block">選べる2通りの名簿方式と</span>
                    <span className="inline-block">欠席者保護</span>
                  </h2>
                  <p className="text-sm text-[#4A627A] leading-[1.75]">
                    事前の名簿登録と、生徒のセルフ入力方式に対応。欠席者の氏名は生徒画面やプロジェクターに一切露出しません。
                  </p>
                </div>

                <div className="surface-card rounded-3xl p-5 sm:p-6 flex-1 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#C94A00]">ライブ進行</span>
                    <Swords className="w-4 h-4 text-[#10243E] shrink-0" aria-hidden="true" />
                  </div>
                  <h2 className="font-display text-base sm:text-lg font-bold text-[#10243E] leading-snug">
                    <span className="inline-block">全員一斉・</span>
                    <span className="inline-block">5種のミニゲーム争奪戦</span>
                  </h2>
                  <p className="text-sm text-[#4A627A] leading-[1.75]">
                    チキン止め・15秒数字心理戦・5〜10秒ランダム時間止め・早押し・全5問の違い探しの5種をラウンドごとに切替可能です。
                  </p>
                </div>
              </div>
            </section>

            {/* Educational Purpose, School Network Safety & FAQ */}
            <EducationalSiteInfo />

            {/* Clean Educational Site Footer */}
            <footer className="pt-10 border-t border-[#10243E]/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[#576E85]">
              <div className="space-y-1">
                <div className="font-display font-bold text-[#10243E]">
                  <span className="inline-block">SEAT LIVE — </span>
                  <span className="inline-block">学校・学級運営向け リアルタイム席替え支援ツール</span>
                </div>
                <p>
                  中学校・高等学校・教育機関のホームルーム活動支援を目的とした非商用・広告なしのWebツールです。
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-5 shrink-0">
                <a href="#about" className="hover:text-[#10243E] transition-colors whitespace-nowrap">
                  進行フロー
                </a>
                <a href="#safety" className="hover:text-[#10243E] transition-colors whitespace-nowrap">
                  安全性・フィルタリング対応
                </a>
                <a href="#faq" className="hover:text-[#10243E] transition-colors whitespace-nowrap">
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
            onOpenPractice={openPracticeModal}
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
              <p className="text-sm text-[#4A627A]">
                {!authReady
                  ? '先生アカウントの接続を復元しています...'
                  : 'ログイン状態が確認できませんでした。トップページからログインしてください。'}
              </p>
              {authReady && (
                <button
                  type="button"
                  onClick={() => setRoute({ kind: 'landing' })}
                  className="px-5 py-3 rounded-xl bg-[#007D63] text-white text-sm font-bold hover:bg-[#006852] transition-colors"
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
                  <p className="text-sm font-bold text-[#10243E]">
                    再接続のためにログインが必要です
                  </p>
                  <button
                    type="button"
                    onClick={async () => {
                      await signInTeacherWithGoogle();
                      setAnonymousDisabled(false);
                    }}
                    className="w-full min-h-[48px] rounded-xl bg-[#007D63] text-white text-sm font-bold hover:bg-[#006852]"
                  >
                    Googleアカウントで再接続する
                  </button>
                  <button
                    type="button"
                    onClick={handleLeaveStudent}
                    className="w-full min-h-[44px] rounded-xl bg-[#EAF7FF] text-xs font-bold text-[#4A627A] hover:bg-[#D6F0FF]"
                  >
                    トップへ戻る
                  </button>
                </>
              ) : (
                <p className="text-sm text-[#4A627A]">接続セッションを復元しています...</p>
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

      <MiniGamePracticeModal
        open={practiceGameType !== null}
        initialGameType={practiceGameType ?? MiniGameType.CHICKEN_STOP}
        onClose={() => setPracticeGameType(null)}
      />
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
