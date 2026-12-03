import React, { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './services/firebase';
import { useAppStore } from './stores/useAppStore';
import { Navbar } from './components/navigation/Navbar';
import { BottomNav } from './components/navigation/BottomNav';
import { HabitsView } from './components/habits/HabitsView';
import { Habit, FrequencyType } from './types/habit';
import {
  subscribeUserProfile,
  subscribeCategories,
  subscribeHabits,
  subscribeLogs,
  subscribeHabitBreaks,
  subscribeChallenges,
} from './services/firestoreService';
import { InstallPromptBanner } from './components/pwa/InstallPromptBanner';
import { DashboardFooter } from './components/navigation/DashboardFooter';
import type { BrandLegalTab } from './components/brand/BrandLegalModal';
import { isModalHandlingPopState, closeTopModal } from './components/ui/Modal';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { useShallow } from 'zustand/react/shallow';
import { DirectOta, isDirectOtaAvailable } from './services/directOta';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { Button } from './components/ui/Button';
import { AlertCircle } from 'lucide-react';
import { StartupAnchorSplash } from './components/startup/StartupAnchorSplash';
import { useTodayKey } from './hooks/useTodayKey';

// Lazy-load secondary views and modals to cut initial JS bundle parse time on cold app launch
const LandingPage = lazy(() =>
  import('./components/auth/LandingPage').then((m) => ({ default: m.LandingPage }))
);
const OnboardingModal = lazy(() =>
  import('./components/onboarding/OnboardingModal').then((m) => ({ default: m.OnboardingModal }))
);
const ZeroVitalityPurgeModal = lazy(() =>
  import('./components/gamification/ZeroVitalityPurgeModal').then((m) => ({
    default: m.ZeroVitalityPurgeModal,
  }))
);
const ChallengesView = lazy(() =>
  import('./components/challenges/ChallengesView').then((m) => ({ default: m.ChallengesView }))
);
const HabitBreakHub = lazy(() =>
  import('./components/habit-break/HabitBreakHub').then((m) => ({ default: m.HabitBreakHub }))
);
const OverallAnalyticsView = lazy(() =>
  import('./components/analytics/OverallAnalyticsView').then((m) => ({
    default: m.OverallAnalyticsView,
  }))
);
const CreateHabitModal = lazy(() =>
  import('./components/habit-creation/CreateHabitModal').then((m) => ({
    default: m.CreateHabitModal,
  }))
);
const HabitDetailsModal = lazy(() =>
  import('./components/analytics/HabitDetailsModal').then((m) => ({
    default: m.HabitDetailsModal,
  }))
);
const ProfileModal = lazy(() =>
  import('./components/profile/ProfileModal').then((m) => ({ default: m.ProfileModal }))
);
const AchievementsModal = lazy(() =>
  import('./components/achievements/AchievementsModal').then((m) => ({
    default: m.AchievementsModal,
  }))
);
const MotivationalReelsModal = lazy(() =>
  import('./components/reels/MotivationalReelsModal').then((m) => ({
    default: m.MotivationalReelsModal,
  }))
);
const BrandLegalModal = lazy(() =>
  import('./components/brand/BrandLegalModal').then((m) => ({ default: m.BrandLegalModal }))
);
const OtaUpdateModal = lazy(() =>
  import('./components/updates/OtaUpdateModal').then((m) => ({ default: m.OtaUpdateModal }))
);

type AppTab = 'habits' | 'challenges' | 'tracking' | 'breaks' | 'analytics';

export const App: React.FC = () => {
  const {
    currentUser,
    authLoading,
    setCurrentUser,
    setAuthLoading,
    profileLoading,
    profileStatus,
    syncError,
    setUser,
    setProfileLoading,
    setProfileStatus,
    setSyncError,
    setCloudSyncMeta,
    setCategories,
    setHabits,
    setLogs,
    setHabitBreaks,
    setChallenges,
    resetStore,
    checkAndEnforceMidnightRollover,
    user,
    habitsLoaded,
    logsLoaded,
    challengesLoaded,
    habitBreaksLoaded,
    selectedDate,
    setSelectedDate,
  } = useAppStore(
    useShallow((s) => ({
      currentUser: s.currentUser,
      authLoading: s.authLoading,
      setCurrentUser: s.setCurrentUser,
      setAuthLoading: s.setAuthLoading,
      profileLoading: s.profileLoading,
      profileStatus: s.profileStatus,
      syncError: s.syncError,
      setUser: s.setUser,
      setProfileLoading: s.setProfileLoading,
      setProfileStatus: s.setProfileStatus,
      setSyncError: s.setSyncError,
      setCloudSyncMeta: s.setCloudSyncMeta,
      setCategories: s.setCategories,
      setHabits: s.setHabits,
      setLogs: s.setLogs,
      setHabitBreaks: s.setHabitBreaks,
      setChallenges: s.setChallenges,
      resetStore: s.resetStore,
      checkAndEnforceMidnightRollover: s.checkAndEnforceMidnightRollover,
      user: s.user,
      habitsLoaded: s.habitsLoaded,
      logsLoaded: s.logsLoaded,
      challengesLoaded: s.challengesLoaded,
      habitBreaksLoaded: s.habitBreaksLoaded,
      selectedDate: s.selectedDate,
      setSelectedDate: s.setSelectedDate,
    }))
  );

  const liveTodayKey = useTodayKey();
  const prevLiveTodayRef = useRef(liveTodayKey);

  // When the local calendar day rolls over past midnight, advance selectedDate from yesterday -> today automatically
  useEffect(() => {
    if (prevLiveTodayRef.current !== liveTodayKey) {
      const yesterdayKey = prevLiveTodayRef.current;
      prevLiveTodayRef.current = liveTodayKey;
      if (selectedDate === yesterdayKey || selectedDate < liveTodayKey) {
        setSelectedDate(liveTodayKey);
      }
    }
  }, [liveTodayKey, selectedDate, setSelectedDate]);

  const [activeTab, setActiveTab] = useState<AppTab>('habits');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [isCreateHabitOpen, setIsCreateHabitOpen] = useState(false);
  const [createHabitInitialFrequency, setCreateHabitInitialFrequency] = useState<FrequencyType | undefined>(undefined);
  const [inspectedHabit, setInspectedHabit] = useState<Habit | null>(null);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isAchievementsOpen, setIsAchievementsOpen] = useState(false);
  const [isReelsOpen, setIsReelsOpen] = useState(false);
  const [isBrandLegalOpen, setIsBrandLegalOpen] = useState(false);
  const [brandLegalTab, setBrandLegalTab] = useState<BrandLegalTab>('explore');
  const [splashTimedOut, setSplashTimedOut] = useState(false);
  const [userProceeded, setUserProceeded] = useState(false);
  const [enteredOfflineWithoutAuth, setEnteredOfflineWithoutAuth] = useState(false);
  const [pwaApplyUpdate, setPwaApplyUpdate] = useState<(() => void) | null>(null);
  const [showExitToast, setShowExitToast] = useState(false);
  const exitToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastBackPressTimeRef = useRef<number>(0);

  const navStateRef = useRef<{ tab: AppTab; category: string }>({
    tab: 'habits',
    category: 'all',
  });
  navStateRef.current = { tab: activeTab, category: selectedCategory };

  // Navigate to a tab and push browser history so mobile back gesture goes back instead of closing the app
  const handleSelectTab = useCallback((nextTab: AppTab) => {
    const current = navStateRef.current;
    if (current.tab === nextTab && (nextTab !== 'habits' || current.category === 'all')) {
      return;
    }
    const nextCategory =
      nextTab === 'habits' ? 'all' : nextTab === 'tracking' ? 'cat-just-tracking' : current.category;
    setActiveTab(nextTab);
    if (nextTab === 'habits') {
      setSelectedCategory('all');
    } else if (nextTab === 'tracking') {
      setSelectedCategory('cat-just-tracking');
    }
    if (typeof window !== 'undefined') {
      window.history.pushState(
        { tab: nextTab, category: nextCategory, isAppNav: true },
        ''
      );
    }
  }, []);

  // Navigate to a category within HabitsView and push browser history so back gesture returns to 'all'
  const handleSelectCategory = useCallback((nextCategory: string) => {
    const current = navStateRef.current;
    if (current.category === nextCategory) return;
    setSelectedCategory(nextCategory);
    if (typeof window !== 'undefined') {
      window.history.pushState(
        { tab: current.tab, category: nextCategory, isAppNav: true },
        ''
      );
    }
  }, []);

  // Inform native updaters AFTER App mounts cleanly, & listen for non-intrusive PWA refresh prompt
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      CapacitorUpdater.notifyAppReady().catch((e) => {
        console.warn('CapacitorUpdater notifyAppReady error:', e);
      });
      if (isDirectOtaAvailable()) {
        DirectOta.markBootHealthy().catch(() => {});
      }
    }
    const handlePwaReady = (e: Event) => {
      const fn = (e as CustomEvent).detail;
      if (typeof fn === 'function') {
        setPwaApplyUpdate(() => fn);
      }
    };
    window.addEventListener('hs-pwa-update-ready', handlePwaReady);
    const timer = setTimeout(() => {
      void import('./stores/useUpdateStore')
        .then((m) => m.useUpdateStore.getState().initStartupCheck())
        .catch(() => {});
    }, 1500);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('hs-pwa-update-ready', handlePwaReady);
    };
  }, []);

  // Global mobile back-gesture (popstate) listener
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Seed initial root state + guard entry so back gesture inside the app never immediately exits
    if (!window.history.state || !window.history.state.isAppNav) {
      window.history.replaceState(
        { tab: 'habits', category: 'all', isAppNav: true, isRoot: true },
        ''
      );
      window.history.pushState(
        { tab: 'habits', category: 'all', isAppNav: true },
        ''
      );
    }

    const handlePopState = (event: PopStateEvent) => {
      // 1. If any modal is open (or cleaning up its own history entry), let Modal handle it
      if (isModalHandlingPopState()) {
        return;
      }

      const state = event.state;
      const current = navStateRef.current;

      // 2. If history state has explicit tab/category, restore it
      if (state && state.isAppNav && !state.isRoot) {
        setActiveTab(state.tab || 'habits');
        setSelectedCategory(state.category || 'all');
        return;
      }

      // 3. If user hit the root guard entry while on a sub-category or non-home tab, step back gracefully
      if (current.tab === 'habits' && current.category !== 'all') {
        setSelectedCategory('all');
        window.history.pushState(
          { tab: 'habits', category: 'all', isAppNav: true },
          ''
        );
        return;
      }

      if (current.tab !== 'habits') {
        setActiveTab('habits');
        setSelectedCategory('all');
        window.history.pushState(
          { tab: 'habits', category: 'all', isAppNav: true },
          ''
        );
        return;
      }

      // 4. On Home ('habits' + 'all'): Double-back to exit
      const now = Date.now();
      if (now - lastBackPressTimeRef.current < 2000) {
        window.history.back();
        return;
      }

      lastBackPressTimeRef.current = now;
      setShowExitToast(true);
      if (exitToastTimerRef.current) clearTimeout(exitToastTimerRef.current);
      exitToastTimerRef.current = setTimeout(() => setShowExitToast(false), 2000);

      window.history.pushState(
        { tab: 'habits', category: 'all', isAppNav: true },
        ''
      );
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Incrementally cache only newly added or modified motivational reels in the background
  useEffect(() => {
    if (!currentUser || !user?.isOnboarded) return;
    const timer = setTimeout(() => {
      void import('./utils/motivationalReels')
        .then((m) => m.syncChangedReels())
        .catch(() => {});
    }, 8000);
    return () => clearTimeout(timer);
  }, [currentUser, user?.isOnboarded]);

  // Native Android Hardware Back Gesture & Back Button Listener (Capacitor)
  useEffect(() => {
    let removeListener: (() => void) | null = null;

    CapacitorApp.addListener('backButton', () => {
      // 1. If any modal is open, dismiss the topmost modal first
      if (closeTopModal() || isModalHandlingPopState()) {
        return;
      }

      const current = navStateRef.current;

      // 2. If filtering a sub-category in Habits, revert to 'all'
      if (current.tab === 'habits' && current.category !== 'all') {
        setSelectedCategory('all');
        return;
      }

      // 3. If on a secondary tab, navigate back to 'habits'
      if (current.tab !== 'habits') {
        setActiveTab('habits');
        setSelectedCategory('all');
        return;
      }

      // 4. On Home screen with no modals open: double-press back to exit app
      const now = Date.now();
      if (now - lastBackPressTimeRef.current < 2000) {
        CapacitorApp.exitApp();
        return;
      }

      lastBackPressTimeRef.current = now;
      setShowExitToast(true);
      if (exitToastTimerRef.current) clearTimeout(exitToastTimerRef.current);
      exitToastTimerRef.current = setTimeout(() => setShowExitToast(false), 2000);
    }).then((handle) => {
      removeListener = () => handle.remove();
    }).catch((err) => {
      console.warn('Capacitor backButton listener registration warning:', err);
    });

    return () => {
      if (removeListener) removeListener();
    };
  }, []);

  // Initialize Lenis smooth scroll ONLY on desktop browsers (Android native WebView scrolling is hardware-accelerated without 60fps JS RAF overhead)
  useEffect(() => {
    if (Capacitor.isNativePlatform()) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) return;

    let cancelled = false;
    let rafId = 0;
    let lenisInstance: any = null;

    Promise.all([import('lenis'), import('lenis/dist/lenis.css')])
      .then(([mod]) => {
        if (cancelled) return;
        const LenisCtor = mod.default;
        lenisInstance = new LenisCtor({
          duration: 0.9,
          easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
          orientation: 'vertical',
          gestureOrientation: 'vertical',
          smoothWheel: true,
          touchMultiplier: 1.2,
        });

        const raf = (time: number) => {
          lenisInstance?.raf(time);
          rafId = requestAnimationFrame(raf);
        };
        rafId = requestAnimationFrame(raf);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      lenisInstance?.destroy?.();
    };
  }, []);

  // Splash screen safety timer: if cloud connection exceeds 2.5s, surface offline/retry controls
  useEffect(() => {
    const isConnecting = authLoading || (Boolean(currentUser) && profileLoading);
    if (!isConnecting) {
      setSplashTimedOut(false);
      return;
    }

    const timer = setTimeout(() => {
      setSplashTimedOut(true);
    }, 2500);

    return () => clearTimeout(timer);
  }, [authLoading, currentUser, profileLoading]);

  // 1. Listen to Firebase Authentication State
  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (firebaseUser) => {
      setCurrentUser(firebaseUser);
      setAuthLoading(false);
      if (!firebaseUser) {
        resetStore();
      }
    });

    return () => unsubscribeAuth();
  }, [setCurrentUser, setAuthLoading, resetStore]);

  // 2. Real-time Cloud Firestore Subscriptions for Authenticated User
  const currentUid = currentUser?.uid;

  useEffect(() => {
    if (!currentUid) {
      return;
    }

    setProfileLoading(true);
    const userId = currentUid;

    const unsubProfile = subscribeUserProfile(
      userId,
      (profile, meta) => {
        setCloudSyncMeta('profile', meta);
        setUser(profile);
        if (profile) {
          setProfileStatus('exists');
        } else if (!meta.fromCache) {
          setProfileStatus('missing');
        }
      },
      (err) => {
        setSyncError(err.message);
      },
      () => {
        setProfileStatus('unknown');
        setProfileLoading(false);
      }
    );

    const unsubCategories = subscribeCategories(
      userId,
      (cats, meta) => {
        setCloudSyncMeta('categories', meta);
        setCategories(cats);
      },
      (err) => {
        setSyncError(err.message);
      }
    );

    const unsubHabits = subscribeHabits(
      userId,
      (habits, meta) => {
        setCloudSyncMeta('habits', meta);
        setHabits(habits);
      },
      (err) => {
        setSyncError(err.message);
      }
    );

    const unsubLogs = subscribeLogs(
      userId,
      (logs, meta) => {
        setCloudSyncMeta('logs', meta);
        setLogs(logs);
      },
      (err) => {
        setSyncError(err.message);
      }
    );

    const unsubBreaks = subscribeHabitBreaks(
      userId,
      (breaks, meta) => {
        setCloudSyncMeta('breaks', meta);
        setHabitBreaks(breaks);
      },
      (err) => {
        setSyncError(err.message);
      }
    );

    const unsubChallenges = subscribeChallenges(
      userId,
      (challenges, meta) => {
        setCloudSyncMeta('challenges', meta);
        setChallenges(challenges);
      },
      (err) => {
        setSyncError(err.message);
      }
    );

    return () => {
      unsubProfile();
      unsubCategories();
      unsubHabits();
      unsubLogs();
      unsubBreaks();
      unsubChallenges();
    };
  }, [
    currentUid,
    setUser,
    setProfileLoading,
    setSyncError,
    setCloudSyncMeta,
    setCategories,
    setHabits,
    setLogs,
    setHabitBreaks,
    setChallenges,
    setProfileStatus,
  ]);

  // Midnight rollover enforcement effect: ONLY runs after initial habits, logs & challenges have hydrated
  useEffect(() => {
    if (!currentUser || !user?.isOnboarded || !habitsLoaded || !logsLoaded || !challengesLoaded) {
      return;
    }

    checkAndEnforceMidnightRollover().catch((err) => {
      console.warn('Midnight rollover check deferred:', err);
    });

    // Schedule check at 12:00:02 AM every midnight
    let timerId: ReturnType<typeof setTimeout>;
    const scheduleMidnightRollover = () => {
      const now = new Date();
      const tomorrowMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        0,
        0,
        2
      );
      const msUntilMidnight = Math.max(1000, tomorrowMidnight.getTime() - now.getTime());
      timerId = setTimeout(() => {
        checkAndEnforceMidnightRollover().catch(() => {});
        scheduleMidnightRollover();
      }, msUntilMidnight);
    };
    scheduleMidnightRollover();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkAndEnforceMidnightRollover().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearTimeout(timerId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [
    currentUser,
    user?.isOnboarded,
    habitsLoaded,
    logsLoaded,
    challengesLoaded,
    checkAndEnforceMidnightRollover,
  ]);

  // Startup Splash Screen with Anchor Date, Anime Quotes & Manual User "Proceed" Button
  if (!userProceeded || authLoading || (currentUser && profileLoading)) {
    return (
      <StartupAnchorSplash
        splashTimedOut={splashTimedOut}
        syncError={syncError}
        isReady={!authLoading && (!currentUser || !profileLoading)}
        onProceed={() => {
          setUserProceeded(true);
        }}
        onContinueOffline={() => {
          setUserProceeded(true);
          setAuthLoading(false);
          setProfileStatus('unknown');
          setProfileLoading(false);
          try {
            const cached = localStorage.getItem('hs_boot_cache_v1');
            if (cached && !currentUser) {
              setEnteredOfflineWithoutAuth(true);
            }
          } catch {}
        }}
        onReload={() => window.location.reload()}
      />
    );
  }

  // If offline mode was forced before Firebase restored an existing cached user, don't flash Landing
  if (!currentUser && enteredOfflineWithoutAuth) {
    return (
      <div className="min-h-dvh bg-canvas text-ink flex flex-col items-center justify-center p-6 text-center space-y-4">
        <div className="max-w-sm bg-surface-card border border-hairline rounded-3xl p-6 shadow-md space-y-3">
          <AlertCircle size={28} className="text-amber-600 mx-auto" />
          <h2 className="font-display font-bold text-lg text-ink">Waiting for Offline Auth Session</h2>
          <p className="text-xs text-charcoal leading-relaxed">
            Your previous account session couldn&apos;t verify while offline. Reconnect and retry, or go to sign in.
          </p>
          <div className="flex gap-2 pt-2">
            <Button variant="outline" size="sm" className="flex-1" onClick={() => setEnteredOfflineWithoutAuth(false)}>
              Sign In Page
            </Button>
            <Button variant="primary" size="sm" className="flex-1" onClick={() => window.location.reload()}>
              Retry Connection
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // If NOT authenticated, strictly display the Landing Page
  if (!currentUser) {
    return (
      <Suspense
        fallback={
          <div className="min-h-dvh bg-canvas text-ink flex flex-col items-center justify-center gap-3 p-6">
            <img
              src="/android-chrome-192x192.png"
              alt="HabitSeen"
              className="w-10 h-10 rounded-2xl object-contain shadow-2xs"
            />
            <span className="text-xs font-mono uppercase tracking-wider text-stone">
              Loading HabitSeen...
            </span>
          </div>
        }
      >
        <LandingPage />
      </Suspense>
    );
  }

  const isOnboardingActive =
    Boolean(currentUser) &&
    (profileStatus === 'missing' || (profileStatus === 'exists' && user?.isOnboarded === false));

  const showZeroVitalityPurge =
    Boolean(currentUser) &&
    Boolean(user?.isOnboarded) &&
    habitsLoaded &&
    logsLoaded &&
    challengesLoaded &&
    habitBreaksLoaded &&
    typeof user?.gamification?.hearts === 'number' &&
    user.gamification.hearts <= 0;

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col selection:bg-primary selection:text-white">
      {/* PWA 1-TAP INSTALLATION PROMPT */}
      <InstallPromptBanner />

      {/* NON-INTRUSIVE PWA UPDATE READY PILL */}
      {pwaApplyUpdate && (
        <div className="fixed bottom-24 right-4 z-[90] bg-ink text-white px-3.5 py-2 rounded-full shadow-lg border border-white/15 flex items-center gap-2.5 text-xs">
          <span className="font-semibold">App update ready</span>
          <button
            type="button"
            onClick={() => pwaApplyUpdate()}
            className="px-2.5 py-0.5 rounded-full bg-primary text-white font-bold cursor-pointer"
          >
            Reload
          </button>
          <button
            type="button"
            onClick={() => setPwaApplyUpdate(null)}
            className="text-stone hover:text-white cursor-pointer"
            aria-label="Dismiss update prompt"
          >
            ×
          </button>
        </div>
      )}

      {/* ONBOARDING MODAL (Pops only when user has not completed onboarding in Firestore) */}
      {isOnboardingActive && (
        <Suspense fallback={null}>
          <OnboardingModal />
        </Suspense>
      )}

      {/* SUDDEN DEATH 0-LIVES 10S COUNTDOWN PURGE MODAL */}
      {showZeroVitalityPurge && (
        <Suspense fallback={null}>
          <ZeroVitalityPurgeModal />
        </Suspense>
      )}

      {/* TOP DESKTOP & MOBILE NAVBAR */}
      <Navbar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onOpenCreateHabit={() => {
          setEditingHabit(null);
          setIsCreateHabitOpen(true);
        }}
        onOpenProfile={() => setIsProfileOpen(true)}
        onOpenReels={() => setIsReelsOpen(true)}
      />

      {/* MAIN CONTAINER */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 pb-36 md:pb-16 space-y-4">
        {syncError && (
          <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-2xl flex items-center justify-between gap-3 text-xs text-amber-900 shadow-2xs">
            <div className="flex items-center gap-2">
              <AlertCircle size={16} className="text-amber-600 shrink-0" />
              <span>
                <strong>Cloud Sync Alert:</strong> {syncError} (operating in local offline cache mode)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSyncError(null)}
              className="text-amber-700 hover:text-amber-900 underline font-semibold shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        <ErrorBoundary fallbackTitle="An error occurred rendering this section">
          {(activeTab === 'habits' || activeTab === 'tracking') && (
            <HabitsView
              isJustTrackingOnly={activeTab === 'tracking'}
              selectedCategory={activeTab === 'tracking' ? 'cat-just-tracking' : selectedCategory}
              onSelectCategory={(cat) => {
                if (activeTab === 'tracking') {
                  setActiveTab('habits');
                }
                handleSelectCategory(cat);
              }}
              onOpenChallengesTab={() => handleSelectTab('challenges')}
              onOpenReels={() => setIsReelsOpen(true)}
              onOpenCreateHabit={() => {
                setEditingHabit(null);
                setCreateHabitInitialFrequency(activeTab === 'tracking' ? 'JUST_TRACKING' : undefined);
                setIsCreateHabitOpen(true);
              }}
              onOpenCreateHabitWithFrequency={(freq) => {
                setEditingHabit(null);
                setCreateHabitInitialFrequency(freq);
                setIsCreateHabitOpen(true);
              }}
              onOpenHabitDetails={(habit) => setInspectedHabit(habit)}
              onEditHabit={(habit) => {
                setEditingHabit(habit);
                setIsCreateHabitOpen(true);
              }}
            />
          )}

          {activeTab === 'challenges' && (
            <Suspense fallback={<div className="py-12 text-center text-xs text-stone">Loading challenges...</div>}>
              <ChallengesView />
            </Suspense>
          )}

          {activeTab === 'breaks' && (
            <Suspense fallback={<div className="py-12 text-center text-xs text-stone">Loading quit timers...</div>}>
              <HabitBreakHub />
            </Suspense>
          )}

          {activeTab === 'analytics' && (
            <Suspense fallback={<div className="py-12 text-center text-xs text-stone">Loading analytics...</div>}>
              <OverallAnalyticsView
                onOpenHabitDetails={(habit) => setInspectedHabit(habit)}
              />
            </Suspense>
          )}
        </ErrorBoundary>
      </main>

      {/* DASHBOARD AUTHENTICATED FOOTER: 100 ACHIEVEMENTS & ARIGATO LABS BRANDING */}
      {!isOnboardingActive && (
        <DashboardFooter
          onOpenAchievements={() => setIsAchievementsOpen(true)}
          onOpenBrandLegal={(tab) => {
            setBrandLegalTab(tab);
            setIsBrandLegalOpen(true);
          }}
        />
      )}

      {/* MOBILE BOTTOM NAVIGATION BAR (Hidden during Onboarding and Fullscreen Reels) */}
      {!isOnboardingActive && !isReelsOpen && (
        <BottomNav
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          onOpenCreateHabit={() => {
            setEditingHabit(null);
            setIsCreateHabitOpen(true);
          }}
        />
      )}

      {/* USER PROFILE MODAL */}
      {isProfileOpen && (
        <Suspense fallback={null}>
          <ProfileModal
            isOpen={isProfileOpen}
            onClose={() => setIsProfileOpen(false)}
            onOpenAchievements={() => setIsAchievementsOpen(true)}
            onOpenBrandLegal={(tab) => {
              setBrandLegalTab(tab);
              setIsBrandLegalOpen(true);
            }}
          />
        </Suspense>
      )}

      {/* 100 HARDCORE ACHIEVEMENTS MODAL */}
      {isAchievementsOpen && (
        <Suspense fallback={null}>
          <AchievementsModal
            isOpen={isAchievementsOpen}
            onClose={() => setIsAchievementsOpen(false)}
          />
        </Suspense>
      )}

      {/* MOTIVATIONAL REELS PLAYER MODAL */}
      {isReelsOpen && (
        <Suspense fallback={null}>
          <MotivationalReelsModal
            isOpen={isReelsOpen}
            onClose={() => setIsReelsOpen(false)}
          />
        </Suspense>
      )}

      {/* ARIGATO LABS COMPANY & LEGAL MODAL */}
      {isBrandLegalOpen && (
        <Suspense fallback={null}>
          <BrandLegalModal
            isOpen={isBrandLegalOpen}
            initialTab={brandLegalTab}
            onClose={() => setIsBrandLegalOpen(false)}
          />
        </Suspense>
      )}

      {/* CREATE & EDIT HABIT WIZARD MODAL */}
      {isCreateHabitOpen && (
        <Suspense fallback={null}>
          <CreateHabitModal
            isOpen={isCreateHabitOpen}
            habitToEdit={editingHabit}
            initialFrequencyType={createHabitInitialFrequency}
            initialDate={selectedDate}
            onClose={() => {
              setIsCreateHabitOpen(false);
              setEditingHabit(null);
              setCreateHabitInitialFrequency(undefined);
            }}
          />
        </Suspense>
      )}

      {/* HABIT DETAILS & STATISTICS MODAL */}
      {Boolean(inspectedHabit) && (
        <Suspense fallback={null}>
          <HabitDetailsModal
            habit={inspectedHabit}
            isOpen={Boolean(inspectedHabit)}
            onClose={() => setInspectedHabit(null)}
            onEdit={(habit) => {
              setInspectedHabit(null);
              setEditingHabit(habit);
              setIsCreateHabitOpen(true);
            }}
          />
        </Suspense>
      )}

      {/* VERIFIED NATIVE APK & OTA UPDATE MODAL */}
      <Suspense fallback={null}>
        <OtaUpdateModal />
      </Suspense>

      {/* DOUBLE-BACK EXIT TOAST */}
      {showExitToast && (
        <div className="fixed bottom-20 md:bottom-8 left-1/2 -translate-x-1/2 z-50 bg-ink/95 text-white text-xs font-semibold px-4 py-2 rounded-full shadow-lg border border-white/10 animate-in fade-in duration-200 pointer-events-none">
          Press back again to exit
        </div>
      )}
    </div>
  );
};

export default App;
